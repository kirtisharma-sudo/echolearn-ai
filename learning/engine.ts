// EchoMind's deterministic core. Everything here is pure (no React, no network, no storage) so it is
// easy to test and easy to explain: the AI *judges* an answer; this code decides what that means
// for mastery, which teaching strategy to try next, and which XP / streak / badges the student earned.
import {
  ActivityEvent,
  ConceptMastery,
  TeachingStrategy,
  Verdict,
} from '../types';

// ---------------------------------------------------------------------------
// Teaching strategies
// ---------------------------------------------------------------------------

export const STRATEGY_ORDER: TeachingStrategy[] = [
  'analogy',
  'real_life',
  'visual',
  'worked_example',
  'step_by_step',
  'simpler_words',
];

export const STRATEGY_LABEL: Record<TeachingStrategy, string> = {
  analogy: 'Analogy',
  real_life: 'Real-life example',
  visual: 'Visual picture',
  worked_example: 'Worked example',
  step_by_step: 'Small steps',
  simpler_words: 'Simpler words',
};

/** Instruction injected into the tutor prompt for each strategy. */
export const STRATEGY_PROMPT: Record<TeachingStrategy, string> = {
  analogy: 'Explain with ONE simple analogy to something a student already knows, then connect it back to the idea.',
  real_life: 'Explain through a concrete everyday example from an Indian student\'s life (home, school, market, festival, cricket, kitchen, travel).',
  visual: 'Explain by helping the student picture it: describe a simple diagram or drawing step by step ("imagine a ... with ... on top"). Offer an imagePrompt for a clean educational diagram.',
  worked_example: 'Explain by solving one small, complete worked example, narrating each step and why it is done.',
  step_by_step: 'Break the idea into 3–4 very small numbered steps. Give one step at a time with a tiny check at the end.',
  simpler_words: 'Re-explain in the simplest possible words and very short sentences, avoiding technical terms (introduce at most one new term).',
};

export const normalizeTopic = (topic: string) => topic.trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 60);

export function defaultStrategy(subject: string, classLevel: number): TeachingStrategy {
  if (/math|गणित|ganit/i.test(subject)) return 'worked_example';
  if (classLevel <= 5) return 'real_life';
  return 'analogy';
}

/**
 * Pick the teaching strategy for the NEXT explanation of a concept.
 *  - first time: a sensible default for the subject / class
 *  - last answer was correct: keep what works
 *  - last answer was partial / incorrect: switch to a strategy not yet tried for this concept
 *  - everything tried: go back to the historically best one, or fall back to small steps / simpler words
 */
export function chooseStrategy(
  mastery: ConceptMastery | undefined,
  subject: string,
  classLevel: number,
  opts: { forceSwitch?: boolean } = {},
): { strategy: TeachingStrategy; reason: string; switched: boolean } {
  const def = defaultStrategy(subject, classLevel);
  const hasEvidence = !!mastery && (mastery.attempts > 0 || Object.keys(mastery.strategyOutcomes).length > 0);
  if (!mastery || !hasEvidence) {
    return { strategy: def, reason: 'first explanation of this idea', switched: false };
  }
  const last = mastery.lastStrategy ?? def;
  // forceSwitch: the student said "I didn't get it" (no answer to evaluate, but we know the approach failed).
  const struggling = !!opts.forceSwitch || mastery.lastVerdict === 'incorrect' || mastery.lastVerdict === 'partially_correct';
  if (!struggling) {
    return { strategy: last, reason: 'this approach is working', switched: false };
  }

  const untried = [def, ...STRATEGY_ORDER].find((s) => !mastery.strategyOutcomes[s]);
  if (untried) {
    return {
      strategy: untried,
      reason: `${STRATEGY_LABEL[last]} did not fully land, so trying: ${STRATEGY_LABEL[untried]}`,
      switched: untried !== last,
    };
  }

  // All strategies tried at least once: prefer the best historical ratio, excluding the one that just failed.
  const ranked = STRATEGY_ORDER.filter((s) => s !== last)
    .map((s) => {
      const o = mastery.strategyOutcomes[s]!;
      return { s, ratio: o.tried ? o.worked / o.tried : 0 };
    })
    .sort((a, b) => b.ratio - a.ratio);
  const best = ranked[0];
  if (best && best.ratio > 0) {
    return { strategy: best.s, reason: `${STRATEGY_LABEL[best.s]} worked best before`, switched: true };
  }
  const fallback: TeachingStrategy = last === 'step_by_step' ? 'simpler_words' : 'step_by_step';
  return { strategy: fallback, reason: 'breaking it into smaller pieces', switched: fallback !== last };
}

// ---------------------------------------------------------------------------
// Mastery updates
// ---------------------------------------------------------------------------

const clamp = (n: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, n));

export const newConcept = (topic: string, subject: string, now = Date.now()): ConceptMastery => ({
  topic,
  subject,
  score: 0.1, // "seen it once" – real mastery must be earned through answers
  attempts: 0,
  correct: 0,
  firstSeen: now,
  lastSeen: now,
  misconceptions: [],
  strategyOutcomes: {},
  lastVerdict: 'none',
  history: [],
});

export interface VerdictInput {
  verdict: Verdict;
  confidence: number;
  misconception?: string;
  strategy?: TeachingStrategy;
  now?: number;
}

/** Returns an updated copy of the concept after one evaluated answer. */
export function applyVerdict(prev: ConceptMastery, input: VerdictInput): ConceptMastery {
  const now = input.now ?? Date.now();
  const conf = clamp(Number.isFinite(input.confidence) ? input.confidence : 0.5);
  const m: ConceptMastery = {
    ...prev,
    misconceptions: [...prev.misconceptions],
    strategyOutcomes: { ...prev.strategyOutcomes },
    history: [...prev.history],
    lastSeen: now,
  };

  // "unclear" / "none": nothing was actually demonstrated, so mastery does not change.
  if (input.verdict === 'none' || input.verdict === 'unclear') {
    m.history.push({ ts: now, verdict: input.verdict, strategy: input.strategy });
    m.history = m.history.slice(-12);
    return m;
  }

  let delta = 0;
  if (input.verdict === 'correct') delta = 0.15 + 0.1 * conf;
  else if (input.verdict === 'partially_correct') delta = 0.05;
  else if (input.verdict === 'incorrect') delta = -(0.08 + 0.06 * conf);

  m.score = clamp(m.score + delta);
  m.attempts += 1;
  if (input.verdict === 'correct') m.correct += 1;
  m.lastVerdict = input.verdict;
  if (input.strategy) {
    const o = m.strategyOutcomes[input.strategy] ?? { tried: 0, worked: 0, lastWorked: false };
    m.strategyOutcomes[input.strategy] = {
      tried: o.tried + 1,
      worked: o.worked + (input.verdict === 'correct' ? 1 : 0),
      lastWorked: input.verdict === 'correct',
    };
    m.lastStrategy = input.strategy;
  }

  const mis = (input.misconception ?? '').trim();
  if (mis && input.verdict !== 'correct') {
    m.misconceptions = [mis, ...m.misconceptions.filter((x) => x.toLowerCase() !== mis.toLowerCase())].slice(0, 5);
  }
  m.history.push({ ts: now, verdict: input.verdict, strategy: input.strategy });
  m.history = m.history.slice(-12);
  return m;
}

/**
 * The student said "I didn't get it" without answering a check question. No score change (nothing was
 * demonstrated), but the strategy that just failed to land is remembered so it is not picked again first.
 */
export function applyStruggle(prev: ConceptMastery, strategy: TeachingStrategy, now = Date.now()): ConceptMastery {
  const o = prev.strategyOutcomes[strategy] ?? { tried: 0, worked: 0, lastWorked: false };
  return {
    ...prev,
    lastSeen: now,
    lastStrategy: strategy,
    strategyOutcomes: { ...prev.strategyOutcomes, [strategy]: { tried: o.tried + 1, worked: o.worked, lastWorked: false } },
  };
}

export type MasteryLevel = 'new' | 'learning' | 'practising' | 'strong';

/** Honest label: "strong" needs both a high score AND at least two correct answers. */
export function masteryLevel(m: ConceptMastery): MasteryLevel {
  if (m.attempts === 0) return 'new';
  if (m.score >= 0.7 && m.correct >= 2) return 'strong';
  if (m.score >= 0.4) return 'practising';
  return 'learning';
}

// ---------------------------------------------------------------------------
// XP, streaks, stats, badges – all derived from real activity events
// ---------------------------------------------------------------------------

export const XP = {
  chatTurn: 2,
  speakTurn: 3,
  checkCorrect: 10,
  checkPartial: 5,
  checkIncorrect: 2, // effort counts
  quizPerCorrect: 3,
  tool: 2,
};

export const levelFromXp = (xp: number) => Math.floor(Math.sqrt(Math.max(0, xp) / 50)) + 1;
export const xpForLevelStart = (level: number) => 50 * (level - 1) * (level - 1);
export const xpForNextLevel = (level: number) => 50 * level * level;

export const dayKey = (ts: number) => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Consecutive days with at least one activity, ending today (or yesterday if nothing yet today). */
export function computeStreak(activity: ActivityEvent[], now = Date.now()): number {
  const days = new Set(activity.map((a) => dayKey(a.ts)));
  const cursor = new Date(now);
  if (!days.has(dayKey(cursor.getTime()))) cursor.setDate(cursor.getDate() - 1);
  let streak = 0;
  while (days.has(dayKey(cursor.getTime()))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export interface LearningStats {
  xp: number;
  level: number;
  levelStartXp: number;
  nextLevelXp: number;
  streak: number;
  conceptsSeen: number;
  conceptsStrong: number;
  checksAnswered: number;
  checksCorrect: number;
  accuracy: number | null; // 0–100, null until at least one check was answered
  tutorTurns: number;
  voiceTurns: number;
  lastTopic: string | null;
}

export function computeStats(
  activity: ActivityEvent[],
  mastery: Record<string, ConceptMastery>,
  now = Date.now(),
): LearningStats {
  const xp = activity.reduce((s, a) => s + a.xp, 0);
  const level = levelFromXp(xp);
  const concepts = Object.values(mastery);
  const checksAnswered = concepts.reduce((s, c) => s + c.attempts, 0);
  const checksCorrect = concepts.reduce((s, c) => s + c.correct, 0);
  const lastTopicEvent = [...activity].reverse().find((a) => a.topic);
  return {
    xp,
    level,
    levelStartXp: xpForLevelStart(level),
    nextLevelXp: xpForNextLevel(level),
    streak: computeStreak(activity, now),
    conceptsSeen: concepts.length,
    conceptsStrong: concepts.filter((c) => masteryLevel(c) === 'strong').length,
    checksAnswered,
    checksCorrect,
    accuracy: checksAnswered ? Math.round((checksCorrect / checksAnswered) * 100) : null,
    tutorTurns: activity.filter((a) => a.kind === 'chat' || a.kind === 'speak').length,
    voiceTurns: activity.filter((a) => a.kind === 'speak').length,
    lastTopic: lastTopicEvent?.topic ?? null,
  };
}

/** Activity counts for the last 7 days (oldest first) – used by the progress chart. */
export function weeklyActivity(activity: ActivityEvent[], now = Date.now()) {
  const out: { day: string; date: string; activities: number; xp: number }[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    const key = dayKey(d.getTime());
    const items = activity.filter((a) => dayKey(a.ts) === key);
    out.push({
      day: d.toLocaleDateString('en-IN', { weekday: 'short' }),
      date: key,
      activities: items.length,
      xp: items.reduce((s, a) => s + a.xp, 0),
    });
  }
  return out;
}

export type BadgeId = 'streak' | 'quiz' | 'early' | 'solver' | 'first' | 'voice' | 'cracker';

export function computeBadges(
  activity: ActivityEvent[],
  mastery: Record<string, ConceptMastery>,
  now = Date.now(),
): Record<BadgeId, boolean> {
  const stats = computeStats(activity, mastery, now);
  const doubts = activity.filter((a) => a.kind === 'chat' || a.kind === 'speak' || (a.kind === 'tool' && /DOUBT|SOLVER/.test(a.detail ?? ''))).length;
  return {
    streak: stats.streak >= 7,
    quiz: activity.some((a) => a.kind === 'quiz' && /^(\d+)\/\1$/.test(a.detail ?? '') && !/^0\/0$/.test(a.detail ?? '')),
    early: activity.some((a) => new Date(a.ts).getHours() < 8),
    solver: doubts >= 50,
    first: stats.tutorTurns >= 1,
    voice: stats.voiceTurns >= 1,
    cracker: stats.checksCorrect >= 3,
  };
}
