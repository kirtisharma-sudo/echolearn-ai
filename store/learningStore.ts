// Local-first persistence for EchoLearn. Everything lives in the student's own browser
// (localStorage) – there is no account system and nothing is sent anywhere except the
// messages the student chooses to send to the tutor.
import { useSyncExternalStore } from 'react';
import {
  ActivityEvent,
  ChatMessage,
  ChatSession,
  ConceptMastery,
  PendingCheck,
  StudentProfile,
  TeachingStrategy,
  TodoItem,
  TutorLanguage,
  Verdict,
} from '../types';
import { XP, applyStruggle, applyVerdict, newConcept, normalizeTopic } from '../learning/engine';

const KEYS = {
  profile: 'echolearn.profile.v1',
  mastery: 'echolearn.mastery.v1',
  activity: 'echolearn.activity.v1',
  todos: 'echolearn.todos.v1',
  chat: 'echolearn.chat.v1',
} as const;

export interface LearningState {
  profile: StudentProfile | null;
  mastery: Record<string, ConceptMastery>;
  activity: ActivityEvent[];
  todos: TodoItem[];
  chat: ChatSession;
}

const emptyChat = (): ChatSession => ({ messages: [], pendingCheck: null, currentTopic: '', currentSubject: '' });

// ---- safe storage helpers (storage can be blocked, full, or hold garbage) ----
const read = <T,>(key: string, fallback: T): T => {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
};
const write = (key: string, value: unknown) => {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable – the app keeps working for this session */
  }
};

const LANGS: TutorLanguage[] = ['en', 'hi', 'hinglish'];

function sanitizeProfile(p: any): StudentProfile | null {
  if (!p || typeof p !== 'object') return null;
  const classLevel = Math.round(Number(p.classLevel));
  if (!(classLevel >= 1 && classLevel <= 12)) return null;
  return {
    name: typeof p.name === 'string' ? p.name.slice(0, 40) : '',
    classLevel,
    subject: typeof p.subject === 'string' && p.subject ? p.subject.slice(0, 40) : 'General',
    language: LANGS.includes(p.language) ? p.language : 'en',
    createdAt: Number(p.createdAt) || Date.now(),
  };
}

const isPlainObject = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);

function load(): LearningState {
  // Storage may hold anything (old versions, manual edits, corruption): validate shapes, never trust them.
  const chat = read<any>(KEYS.chat, null);
  const mastery = read<any>(KEYS.mastery, null);
  const activity = read<any>(KEYS.activity, null);
  const todos = read<any>(KEYS.todos, null);
  const concepts: Record<string, ConceptMastery> = {};
  if (isPlainObject(mastery)) {
    for (const [k, v] of Object.entries(mastery)) {
      if (isPlainObject(v) && typeof v.topic === 'string' && Number.isFinite(v.score)) {
        concepts[k] = {
          ...v,
          misconceptions: Array.isArray(v.misconceptions) ? v.misconceptions : [],
          strategyOutcomes: isPlainObject(v.strategyOutcomes) ? v.strategyOutcomes : {},
          history: Array.isArray(v.history) ? v.history : [],
        } as ConceptMastery;
      }
    }
  }
  return {
    profile: sanitizeProfile(read<any>(KEYS.profile, null)),
    mastery: concepts,
    activity: Array.isArray(activity) ? activity.filter((a) => isPlainObject(a) && typeof a.ts === 'number' && typeof a.xp === 'number') : [],
    todos: Array.isArray(todos) ? todos.filter((t) => isPlainObject(t) && typeof t.text === 'string') : [],
    chat: {
      messages: Array.isArray(chat?.messages) ? chat.messages.filter((m: any) => isPlainObject(m) && typeof m.text === 'string') : [],
      pendingCheck: isPlainObject(chat?.pendingCheck) ? chat.pendingCheck : null,
      currentTopic: typeof chat?.currentTopic === 'string' ? chat.currentTopic : '',
      currentSubject: typeof chat?.currentSubject === 'string' ? chat.currentSubject : '',
    },
  };
}

let state: LearningState = typeof window === 'undefined' ? ({ profile: null, mastery: {}, activity: [], todos: [], chat: emptyChat() } as LearningState) : load();
const listeners = new Set<() => void>();

function commit(patch: Partial<LearningState>) {
  state = { ...state, ...patch };
  if ('profile' in patch) write(KEYS.profile, state.profile);
  if ('mastery' in patch) write(KEYS.mastery, state.mastery);
  if ('activity' in patch) write(KEYS.activity, state.activity.slice(-500));
  if ('todos' in patch) write(KEYS.todos, state.todos);
  if ('chat' in patch) {
    // Generated images are large and re-creatable, so they are never persisted.
    const slim: ChatSession = {
      ...state.chat,
      messages: state.chat.messages.slice(-60).map(({ imageUri, ...rest }) => rest),
    };
    write(KEYS.chat, slim);
  }
  listeners.forEach((l) => l());
}

/** Re-read everything from storage (used when another tab changes the data, and by tests to simulate a reload). */
export function rehydrate() {
  state = load();
  listeners.forEach((l) => l());
}
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('storage', (e) => {
    if (!e.key || e.key.startsWith('echolearn.')) rehydrate();
  });
}

export const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const getState = () => state;
export const useLearning = () => useSyncExternalStore(subscribe, getState, getState);

const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

// ---- profile ----
export const saveProfile = (p: Omit<StudentProfile, 'createdAt'> & { createdAt?: number }) => {
  const clean = sanitizeProfile({ ...p, createdAt: p.createdAt ?? state.profile?.createdAt ?? Date.now() });
  if (clean) commit({ profile: clean });
};

// ---- activity ----
const addActivity = (ev: Omit<ActivityEvent, 'id' | 'ts'> & { ts?: number }): ActivityEvent[] =>
  [...state.activity, { id: uid(), ts: ev.ts ?? Date.now(), kind: ev.kind, xp: ev.xp, topic: ev.topic, detail: ev.detail }].slice(-500);

export const recordTutorTurn = (via: 'text' | 'voice', topic?: string) =>
  commit({ activity: addActivity({ kind: via === 'voice' ? 'speak' : 'chat', xp: via === 'voice' ? XP.speakTurn : XP.chatTurn, topic }) });

export const recordToolUse = (feature: string, topic?: string) =>
  commit({ activity: addActivity({ kind: 'tool', xp: XP.tool, detail: feature, topic }) });

// ---- mastery ----
export interface EvaluationRecord {
  topic: string;
  subject: string;
  verdict: Verdict;
  confidence: number;
  misconception?: string;
  strategy?: TeachingStrategy;
}

/** Record one evaluated answer: updates concept mastery + activity (XP). Returns the updated concept. */
export function recordEvaluation(rec: EvaluationRecord): ConceptMastery | null {
  const key = normalizeTopic(rec.topic);
  if (!key) return null;
  const prev = state.mastery[key] ?? newConcept(rec.topic.trim().slice(0, 60), rec.subject);
  const next = applyVerdict(prev, rec);
  const xp = rec.verdict === 'correct' ? XP.checkCorrect : rec.verdict === 'partially_correct' ? XP.checkPartial : rec.verdict === 'incorrect' ? XP.checkIncorrect : 0;
  const patch: Partial<LearningState> = { mastery: { ...state.mastery, [key]: next } };
  if (xp > 0) patch.activity = addActivity({ kind: 'check', xp, topic: next.topic, detail: rec.verdict });
  commit(patch);
  return next;
}

/** The student said "I didn't get it": remember that this strategy did not land (no score change). */
export function recordStruggle(topic: string, subject: string, strategy: TeachingStrategy) {
  const key = normalizeTopic(topic);
  if (!key) return;
  const prev = state.mastery[key] ?? newConcept(topic.trim().slice(0, 60), subject);
  commit({ mastery: { ...state.mastery, [key]: applyStruggle(prev, strategy) } });
}

/** Make sure a concept exists as soon as it is taught (so it shows up in EchoMind as "new"). */
export function touchConcept(topic: string, subject: string) {
  const key = normalizeTopic(topic);
  if (!key) return;
  const prev = state.mastery[key];
  const next = prev ? { ...prev, lastSeen: Date.now() } : newConcept(topic.trim().slice(0, 60), subject);
  commit({ mastery: { ...state.mastery, [key]: next } });
}

/** A finished quiz counts as evidence about its topic (>=80% correct, >=50% partial, else incorrect). */
export function recordQuiz(topic: string, score: number, total: number, subject = '') {
  if (!total) return;
  const ratio = score / total;
  const verdict: Verdict = ratio >= 0.8 ? 'correct' : ratio >= 0.5 ? 'partially_correct' : 'incorrect';
  const key = normalizeTopic(topic);
  const detail = `${Number.isInteger(score) ? score : score.toFixed(1)}/${total}`;
  const xp = Math.round(score * XP.quizPerCorrect);
  const patch: Partial<LearningState> = { activity: addActivity({ kind: 'quiz', xp, topic, detail }) };
  if (key) {
    const prev = state.mastery[key] ?? newConcept(topic.trim().slice(0, 60), subject || state.profile?.subject || 'General');
    patch.mastery = { ...state.mastery, [key]: applyVerdict(prev, { verdict, confidence: 0.8 }) };
  }
  commit(patch);
}

// ---- to-do list (Study Plan) ----
export const setTodos = (todos: TodoItem[]) => commit({ todos });

// ---- chat session ----
export const setChat = (chat: ChatSession) => commit({ chat });
export const updateChat = (fn: (c: ChatSession) => ChatSession) => commit({ chat: fn(state.chat) });
export const appendMessage = (m: ChatMessage) => updateChat((c) => ({ ...c, messages: [...c.messages, m] }));
export const setPendingCheck = (pc: PendingCheck | null) => updateChat((c) => ({ ...c, pendingCheck: pc }));
export const clearChat = () => commit({ chat: emptyChat() });

/** Wipes every EchoLearn value stored in this browser (user-initiated "reset my data"). */
export function resetAllData() {
  for (const k of Object.values(KEYS)) {
    try {
      window.localStorage.removeItem(k);
    } catch {
      /* ignore */
    }
  }
  state = { profile: null, mastery: {}, activity: [], todos: [], chat: emptyChat() };
  listeners.forEach((l) => l());
}

export const newId = uid;
