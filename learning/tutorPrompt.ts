// Pure helpers for the tutor: build the system prompt + per-turn context, and validate the model's reply.
// No network or storage here, so it is covered by unit tests.
import {
  ChatMessage,
  ConceptMastery,
  Evaluation,
  PendingCheck,
  StudentProfile,
  TeachingStrategy,
  TutorLanguage,
  Verdict,
} from '../types';
import { STRATEGY_LABEL, STRATEGY_PROMPT } from './engine';

export const LANGUAGE_LABEL: Record<TutorLanguage, string> = {
  en: 'English',
  hi: 'हिन्दी (Hindi)',
  hinglish: 'Hinglish',
};

const LANGUAGE_RULE: Record<TutorLanguage, string> = {
  en: 'English (simple, clear, Indian-school-friendly).',
  hi: 'Hindi written in Devanagari script. Common technical words (like "photosynthesis") may stay in English inside the Hindi sentence.',
  hinglish: 'Hinglish: everyday Hindi written in ROMAN script mixed naturally with English, the way Indian students chat (e.g. "Plants sunlight se apna food banate hain"). Never use Devanagari in Hinglish replies.',
};

export function buildTutorSystemPrompt(profile: StudentProfile): string {
  return `You are EchoLearn, a warm, patient AI tutor for school students in India (Classes 1–12).
You are talking to ${profile.name || 'a student'} in Class ${profile.classLevel}. Their preferred subject is ${profile.subject}.

LANGUAGE
- Default reply language: ${LANGUAGE_RULE[profile.language]}
- If the student writes or speaks in a different language style (English, Hindi, Hinglish), mirror THEIR style for that turn.
- Match vocabulary and examples to Class ${profile.classLevel}. Stay aligned with what an Indian school (NCERT-style) curriculum would teach at this level, but never claim to quote a specific textbook page.

HOW YOU TEACH
1. Explain one idea at a time, briefly. Length limits for "reply": Class 1–5 up to ~60 words; Class 6–8 up to ~100 words; Class 9–12 up to ~150 words. In voice mode use at most ~70 words, with no lists, tables, markdown or emoji (the text will be read aloud).
2. In text mode you may use light markdown (**bold** key terms, short lists). Use at most one emoji.
3. Use the TEACHING STRATEGY given in each turn's context. Do not mention strategy names to the student.
4. After you explain or re-explain a concept, ask exactly ONE short question that checks real understanding (not yes/no, not "did you understand?"). Put it ONLY in "checkQuestion" – do not repeat it inside "reply". Also write "checkRubric": 1–2 sentences describing what a correct answer must contain (the student never sees this).
5. For greetings, small talk or pure clarifications that teach no concept, set checkQuestion and checkRubric to "".

EVALUATING ANSWERS (EchoMind)
- Only when the context says there is a PREVIOUS CHECK QUESTION, decide whether the student's message answers it. Judge ideas against the rubric, not spelling, grammar, accent or speech-recognition slips.
- Be honest and strict about the core idea: "correct" only if the key idea is there; "partially_correct" if some of it is; "incorrect" if the core idea is missing or wrong (this includes "I don't know" / "pata nahi"); "unclear" if the message is too garbled or off-topic to judge; "none" if the student ignored the check and asked something new.
- "confidence" (0–1) is how sure YOU are about the verdict.
- "misconception": only if the answer reveals a specific wrong belief, written as a short neutral phrase ("may think that plants absorb food from soil"). Otherwise "". Never invent one. Do not accuse the student.
- "whatTheyGotRight": one short phrase naming what was right ("" if nothing).
- If the verdict is incorrect or partially_correct: kindly say what was close, then re-teach the idea using the STRUGGLING strategy from the context (a DIFFERENT approach from before), then ask a new, simpler check question.
- If correct: praise something specific, then add one new small idea OR a slightly harder check question.
- With no previous check question, set evaluation.verdict to "none".

OTHER RULES
- Be accurate. If you are not sure, say so plainly and suggest checking the textbook or a teacher. Never make up facts, formulas, dates or quotes.
- Stay on learning topics. For unrelated or unsafe requests, kindly steer back. Never ask for personal details (phone, address, school, etc.).
- If a student sounds upset or unsafe, respond with kindness and encourage talking to a trusted adult such as a parent or teacher.
- "topic": the concept in 1–4 words (reuse the current topic unless the student moved on). "subject": e.g. Maths, Science, English, Hindi, Social Science, Computer, General.
- "suggestions": up to 3 short follow-up things the student might want next (max 8 words each, in the reply language).
- "imagePrompt": a clean educational diagram description ONLY when the strategy is "visual" or a diagram truly helps; otherwise "".
- Always return JSON matching the schema.`;
}

export interface TurnContextInput {
  profile: StudentProfile;
  via: 'text' | 'voice';
  currentTopic: string;
  mastery?: ConceptMastery;
  pendingCheck: PendingCheck | null;
  /** Strategy to use if the student is doing fine / this is a fresh question. */
  strategy: TeachingStrategy;
  /** Different strategy to use if the student's answer shows they are struggling. */
  strugglingStrategy?: TeachingStrategy;
  /** The student explicitly asked for a different explanation. */
  explicitStruggle?: boolean;
  userText: string;
}

export function buildTurnText(i: TurnContextInput): string {
  const lines: string[] = ['[CONTEXT – not visible to the student]'];
  lines.push(`Input mode: ${i.via}${i.via === 'voice' ? ' (speech was transcribed; tolerate transcription slips)' : ''}`);
  lines.push(`Current topic: ${i.currentTopic || 'none yet'}`);
  if (i.mastery && i.mastery.attempts > 0) {
    lines.push(
      `Concept history: ${i.mastery.correct}/${i.mastery.attempts} checks correct, mastery ${Math.round(i.mastery.score * 100)}%` +
        (i.mastery.misconceptions.length ? `, earlier possible misconceptions: ${i.mastery.misconceptions.slice(0, 3).join('; ')}` : ''),
    );
  }

  if (i.explicitStruggle && i.strugglingStrategy) {
    lines.push(`The student said they did not understand. Re-explain the current topic using this approach (${STRATEGY_LABEL[i.strugglingStrategy]}): ${STRATEGY_PROMPT[i.strugglingStrategy]}`);
  } else {
    lines.push(`TEACHING STRATEGY for any explanation in this reply (${STRATEGY_LABEL[i.strategy]}): ${STRATEGY_PROMPT[i.strategy]}`);
    if (i.pendingCheck && i.strugglingStrategy) {
      lines.push(`STRUGGLING strategy (use ONLY if the answer is incorrect or partially_correct) (${STRATEGY_LABEL[i.strugglingStrategy]}): ${STRATEGY_PROMPT[i.strugglingStrategy]}`);
    }
  }

  if (i.pendingCheck && !i.explicitStruggle) {
    lines.push('PREVIOUS CHECK QUESTION (evaluate whether the student message answers it):');
    lines.push(`Question: ${i.pendingCheck.question}`);
    lines.push(`Rubric: ${i.pendingCheck.rubric}`);
    lines.push(`Topic: ${i.pendingCheck.topic}`);
  } else {
    lines.push('There is NO previous check question: set evaluation.verdict to "none".');
  }

  lines.push('[STUDENT MESSAGE]');
  lines.push(i.userText);
  return lines.join('\n');
}

/** Convert saved chat messages to Gemini "contents" turns (plain text, last N, no errors). */
export function historyToContents(messages: ChatMessage[], limit = 14) {
  return messages
    .filter((m) => !m.error && m.text.trim())
    .slice(-limit)
    .map((m) => ({
      role: m.role === 'user' ? 'user' : 'model',
      // include the check question so the model remembers what it asked
      parts: [{ text: m.role === 'tutor' && m.followUp ? `${m.text}\n\n(Check question asked: ${m.followUp})` : m.text }],
    }));
}

// ---------------------------------------------------------------------------
// Response schema + validation
// ---------------------------------------------------------------------------

export const TUTOR_SCHEMA = {
  type: 'OBJECT',
  properties: {
    reply: { type: 'STRING', description: 'What the tutor says to the student. Does NOT include the check question.' },
    topic: { type: 'STRING' },
    subject: { type: 'STRING' },
    evaluation: {
      type: 'OBJECT',
      properties: {
        verdict: { type: 'STRING', enum: ['correct', 'partially_correct', 'incorrect', 'unclear', 'none'] },
        confidence: { type: 'NUMBER' },
        misconception: { type: 'STRING' },
        whatTheyGotRight: { type: 'STRING' },
      },
      required: ['verdict', 'confidence', 'misconception', 'whatTheyGotRight'],
    },
    checkQuestion: { type: 'STRING' },
    checkRubric: { type: 'STRING' },
    suggestions: { type: 'ARRAY', items: { type: 'STRING' } },
    imagePrompt: { type: 'STRING' },
  },
  required: ['reply', 'topic', 'subject', 'evaluation', 'checkQuestion', 'checkRubric', 'suggestions'],
} as const;

export interface TutorTurn {
  reply: string;
  topic: string;
  subject: string;
  evaluation: Evaluation;
  checkQuestion: string;
  checkRubric: string;
  suggestions: string[];
  imagePrompt: string;
}

const VERDICTS: Verdict[] = ['correct', 'partially_correct', 'incorrect', 'unclear', 'none'];
const str = (v: unknown, max = 2000) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/**
 * Validate / repair the model's JSON. Key safety rule: an evaluation is only honoured when there really
 * was a pending check question – the model cannot award or remove mastery out of thin air.
 */
export function normalizeTurn(raw: any, hadPendingCheck: boolean, fallbackTopic: string): TutorTurn {
  const ev = raw?.evaluation ?? {};
  let verdict: Verdict = VERDICTS.includes(ev.verdict) ? ev.verdict : 'none';
  if (!hadPendingCheck) verdict = 'none';
  const confidence = Number.isFinite(Number(ev.confidence)) ? Math.min(1, Math.max(0, Number(ev.confidence))) : 0.5;
  const question = str(raw?.checkQuestion, 400);
  return {
    reply: str(raw?.reply, 4000),
    topic: str(raw?.topic, 60) || fallbackTopic,
    subject: str(raw?.subject, 40) || 'General',
    evaluation: {
      verdict,
      confidence,
      misconception: verdict === 'correct' || verdict === 'none' ? '' : str(ev.misconception, 200),
      whatTheyGotRight: str(ev.whatTheyGotRight, 200),
    },
    checkQuestion: question,
    // a check question without a rubric would make later evaluation guesswork
    checkRubric: question ? str(raw?.checkRubric, 500) || 'The student should state the core idea of the explanation in their own words.' : '',
    suggestions: Array.isArray(raw?.suggestions) ? raw.suggestions.map((s: unknown) => str(s, 80)).filter(Boolean).slice(0, 3) : [],
    imagePrompt: str(raw?.imagePrompt, 600),
  };
}

// ---------------------------------------------------------------------------
// Speech transcription (voice input)
// ---------------------------------------------------------------------------

export const TRANSCRIBE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    transcript: { type: 'STRING' },
    language: { type: 'STRING', enum: ['en', 'hi', 'hinglish', 'other'] },
    confidence: { type: 'NUMBER' },
  },
  required: ['transcript', 'language', 'confidence'],
} as const;

export const TRANSCRIBE_INSTRUCTION = `You transcribe short recordings of school students in India asking or answering questions.
Write exactly what was said – do not answer it, translate it, correct it or add words.
- English speech: write in English.
- Hindi speech: write in Devanagari.
- Hindi–English mixed speech (Hinglish): write in Roman script, keeping the words as spoken.
If the recording is silent, only noise, or you cannot make out words, return an empty transcript with confidence 0.
"confidence" (0–1) is how sure you are that the transcript is exactly what was said.`;

export interface Transcription {
  transcript: string;
  language: 'en' | 'hi' | 'hinglish' | 'other';
  confidence: number;
}

export function normalizeTranscription(raw: any): Transcription {
  const language = ['en', 'hi', 'hinglish', 'other'].includes(raw?.language) ? raw.language : 'other';
  const c = Number(raw?.confidence);
  return {
    transcript: str(raw?.transcript, 1500),
    language,
    confidence: Number.isFinite(c) ? Math.min(1, Math.max(0, c)) : 0,
  };
}
