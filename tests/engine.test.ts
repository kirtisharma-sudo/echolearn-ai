import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STRATEGY_ORDER, applyVerdict, chooseStrategy, computeBadges, computeStats, computeStreak,
  defaultStrategy, levelFromXp, masteryLevel, newConcept, normalizeTopic, weeklyActivity,
} from '../learning/engine';
import type { ActivityEvent, ConceptMastery } from '../types';

const DAY = 86_400_000;
const ev = (ts: number, extra: Partial<ActivityEvent> = {}): ActivityEvent => ({ id: String(ts) + Math.random(), ts, kind: 'chat', xp: 2, ...extra });

test('default strategy depends on subject and class', () => {
  assert.equal(defaultStrategy('Maths', 8), 'worked_example');
  assert.equal(defaultStrategy('Science', 3), 'real_life');
  assert.equal(defaultStrategy('Science', 8), 'analogy');
});

test('normalizeTopic collapses case and whitespace', () => {
  assert.equal(normalizeTopic('  Photo   Synthesis '), 'photo synthesis');
});

test('first explanation uses the default strategy and does not count as a switch', () => {
  const r = chooseStrategy(undefined, 'Science', 8);
  assert.equal(r.strategy, 'analogy');
  assert.equal(r.switched, false);
});

test('a wrong answer switches to a NEW strategy each time until all are tried', () => {
  let m = newConcept('Photosynthesis', 'Science');
  const used: string[] = [];
  let strategy = chooseStrategy(m, 'Science', 8).strategy;
  for (let i = 0; i < STRATEGY_ORDER.length; i++) {
    used.push(strategy);
    m = applyVerdict(m, { verdict: 'incorrect', confidence: 0.9, strategy, misconception: 'plants eat soil' });
    const next = chooseStrategy(m, 'Science', 8);
    if (i < STRATEGY_ORDER.length - 1) {
      assert.ok(!used.includes(next.strategy), `step ${i}: ${next.strategy} was already tried (${used.join(',')})`);
      assert.equal(next.switched, true);
    }
    strategy = next.strategy;
  }
  assert.equal(new Set(used).size, STRATEGY_ORDER.length);
  // everything has failed once: must still return a valid strategy, different from the one that just failed
  const after = chooseStrategy(m, 'Science', 8);
  assert.ok(STRATEGY_ORDER.includes(after.strategy));
  assert.notEqual(after.strategy, m.lastStrategy);
});

test('a correct answer keeps the strategy that worked', () => {
  let m = newConcept('Fractions', 'Maths');
  m = applyVerdict(m, { verdict: 'correct', confidence: 0.9, strategy: 'worked_example' });
  const r = chooseStrategy(m, 'Maths', 6);
  assert.equal(r.strategy, 'worked_example');
  assert.equal(r.switched, false);
});

test('mastery rises on correct, falls on incorrect, never leaves 0..1', () => {
  let m = newConcept('Gravity', 'Science');
  const start = m.score;
  m = applyVerdict(m, { verdict: 'correct', confidence: 1 });
  assert.ok(m.score > start);
  for (let i = 0; i < 20; i++) m = applyVerdict(m, { verdict: 'incorrect', confidence: 1 });
  assert.equal(m.score, 0);
  for (let i = 0; i < 20; i++) m = applyVerdict(m, { verdict: 'correct', confidence: 1 });
  assert.equal(m.score, 1);
});

test('"unclear" answers change nothing about mastery or attempts', () => {
  const m0 = newConcept('Atoms', 'Science');
  const m1 = applyVerdict(m0, { verdict: 'unclear', confidence: 0.2 });
  assert.equal(m1.score, m0.score);
  assert.equal(m1.attempts, 0);
  assert.equal(m1.lastVerdict, 'none');
});

test('misconceptions are recorded, de-duplicated (case-insensitive), newest first, capped at 5', () => {
  let m = newConcept('Heat', 'Science');
  m = applyVerdict(m, { verdict: 'incorrect', confidence: 0.8, misconception: 'Heat and temperature are same' });
  m = applyVerdict(m, { verdict: 'incorrect', confidence: 0.8, misconception: 'heat and temperature are same' });
  assert.equal(m.misconceptions.length, 1);
  for (let i = 0; i < 8; i++) m = applyVerdict(m, { verdict: 'partially_correct', confidence: 0.5, misconception: `idea ${i}` });
  assert.equal(m.misconceptions.length, 5);
  assert.equal(m.misconceptions[0], 'idea 7');
  // a correct answer does not record a misconception
  const before = m.misconceptions.length;
  m = applyVerdict(m, { verdict: 'correct', confidence: 1, misconception: 'should be ignored' });
  assert.equal(m.misconceptions.length, before);
});

test('applyVerdict does not mutate its input', () => {
  const m0 = newConcept('Sound', 'Science');
  const snapshot = JSON.stringify(m0);
  applyVerdict(m0, { verdict: 'correct', confidence: 1, strategy: 'analogy', misconception: 'x' });
  assert.equal(JSON.stringify(m0), snapshot);
});

test('"strong" needs a high score AND at least two correct answers', () => {
  let m: ConceptMastery = newConcept('Light', 'Science');
  assert.equal(masteryLevel(m), 'new');
  m = applyVerdict(m, { verdict: 'correct', confidence: 1 });
  m = applyVerdict(m, { verdict: 'correct', confidence: 1 });
  m = applyVerdict(m, { verdict: 'correct', confidence: 1 });
  assert.equal(masteryLevel(m), 'strong');
  // score alone is not enough
  const fake = { ...m, correct: 1 };
  assert.notEqual(masteryLevel(fake), 'strong');
});

test('history is capped at 12 entries', () => {
  let m = newConcept('Waves', 'Science');
  for (let i = 0; i < 30; i++) m = applyVerdict(m, { verdict: 'correct', confidence: 0.5 });
  assert.equal(m.history.length, 12);
});

test('streak counts consecutive days, tolerates "nothing yet today", and resets on a gap', () => {
  const now = new Date(2026, 10, 28, 15, 0, 0).getTime();
  assert.equal(computeStreak([], now), 0);
  assert.equal(computeStreak([ev(now)], now), 1);
  assert.equal(computeStreak([ev(now), ev(now - DAY), ev(now - 2 * DAY)], now), 3);
  assert.equal(computeStreak([ev(now - DAY), ev(now - 2 * DAY)], now), 2, 'yesterday-only still counts');
  assert.equal(computeStreak([ev(now), ev(now - 2 * DAY)], now), 1, 'gap breaks the streak');
  assert.equal(computeStreak([ev(now - 3 * DAY)], now), 0);
});

test('level thresholds', () => {
  assert.equal(levelFromXp(0), 1);
  assert.equal(levelFromXp(49), 1);
  assert.equal(levelFromXp(50), 2);
  assert.equal(levelFromXp(200), 3);
});

test('stats come only from recorded activity and mastery (no fake data when empty)', () => {
  const s = computeStats([], {});
  assert.deepEqual([s.xp, s.streak, s.conceptsSeen, s.checksAnswered, s.accuracy, s.lastTopic], [0, 0, 0, 0, null, null]);
  let m = newConcept('Cells', 'Science');
  m = applyVerdict(m, { verdict: 'correct', confidence: 1 });
  m = applyVerdict(m, { verdict: 'incorrect', confidence: 1 });
  const s2 = computeStats([ev(Date.now(), { kind: 'check', xp: 10, topic: 'Cells' })], { cells: m });
  assert.equal(s2.accuracy, 50);
  assert.equal(s2.lastTopic, 'Cells');
});

test('weekly activity has 7 days, oldest first, counting only that day', () => {
  const now = new Date(2026, 10, 28, 12).getTime();
  const w = weeklyActivity([ev(now), ev(now), ev(now - DAY)], now);
  assert.equal(w.length, 7);
  assert.equal(w[6].activities, 2);
  assert.equal(w[5].activities, 1);
  assert.equal(w[0].activities, 0);
});

test('badges are earned from real events only', () => {
  const none = computeBadges([], {});
  assert.ok(Object.values(none).every((v) => v === false));
  const quiz = computeBadges([ev(Date.now(), { kind: 'quiz', detail: '5/5', xp: 15 })], {});
  assert.equal(quiz.quiz, true);
  const partial = computeBadges([ev(Date.now(), { kind: 'quiz', detail: '4/5', xp: 12 })], {});
  assert.equal(partial.quiz, false);
  const voice = computeBadges([ev(Date.now(), { kind: 'speak' })], {});
  assert.equal(voice.voice, true);
});

import { applyStruggle } from '../learning/engine';
import { buildTurnText, buildTutorSystemPrompt, historyToContents, normalizeTranscription, normalizeTurn } from '../learning/tutorPrompt';
import type { ChatMessage, PendingCheck, StudentProfile } from '../types';

const profile: StudentProfile = { name: 'Asha', classLevel: 7, subject: 'Science', language: 'hinglish', createdAt: 1 };
const pending: PendingCheck = { question: 'Why do leaves look green?', rubric: 'Chlorophyll reflects green light', topic: 'Photosynthesis', strategy: 'analogy', askedAt: 1 };

test('applyStruggle remembers the failed strategy without touching the score', () => {
  const m0 = newConcept('Heat', 'Science');
  const m1 = applyStruggle(m0, 'analogy');
  assert.equal(m1.score, m0.score);
  assert.equal(m1.attempts, 0);
  assert.equal(m1.strategyOutcomes.analogy?.tried, 1);
  assert.equal(m1.strategyOutcomes.analogy?.lastWorked, false);
});

test('system prompt carries class, subject and language rules', () => {
  const p = buildTutorSystemPrompt(profile);
  assert.match(p, /Class 7/);
  assert.match(p, /Science/);
  assert.match(p, /ROMAN script/);
  assert.match(buildTutorSystemPrompt({ ...profile, language: 'hi' }), /Devanagari/);
});

test('turn context includes the check question, rubric and BOTH strategies when a check is pending', () => {
  const t = buildTurnText({ profile, via: 'voice', currentTopic: 'Photosynthesis', pendingCheck: pending, strategy: 'analogy', strugglingStrategy: 'visual', userText: 'pata nahi' });
  assert.match(t, /Why do leaves look green\?/);
  assert.match(t, /Chlorophyll reflects green light/);
  assert.match(t, /STRUGGLING strategy/);
  assert.match(t, /Visual picture/);
  assert.match(t, /Input mode: voice/);
  assert.match(t, /pata nahi$/);
});

test('turn context without a pending check tells the model there is nothing to evaluate', () => {
  const t = buildTurnText({ profile, via: 'text', currentTopic: '', pendingCheck: null, strategy: 'real_life', userText: 'What is gravity?' });
  assert.match(t, /NO previous check question/);
  assert.doesNotMatch(t, /STRUGGLING strategy/);
});

test('explicit "explain differently" ignores the pending check', () => {
  const t = buildTurnText({ profile, via: 'text', currentTopic: 'Atoms', pendingCheck: pending, strategy: 'analogy', strugglingStrategy: 'step_by_step', explicitStruggle: true, userText: 'samajh nahi aaya' });
  assert.match(t, /did not understand/);
  assert.doesNotMatch(t, /PREVIOUS CHECK QUESTION/);
});

test('normalizeTurn: the model cannot award a verdict when no check was pending', () => {
  const raw = { reply: 'Great!', topic: 'X', subject: 'Maths', evaluation: { verdict: 'correct', confidence: 1, misconception: '', whatTheyGotRight: 'all' }, checkQuestion: 'Q?', checkRubric: 'R', suggestions: [] };
  assert.equal(normalizeTurn(raw, false, '').evaluation.verdict, 'none');
  assert.equal(normalizeTurn(raw, true, '').evaluation.verdict, 'correct');
});

test('normalizeTurn repairs bad / missing fields', () => {
  const t = normalizeTurn({ reply: '  Hi  ', evaluation: { verdict: 'amazing', confidence: 7 }, suggestions: ['a', 'b', 'c', 'd', '', 5], checkQuestion: 'Q?' }, true, 'Fallback');
  assert.equal(t.reply, 'Hi');
  assert.equal(t.topic, 'Fallback');
  assert.equal(t.evaluation.verdict, 'none');
  assert.equal(t.evaluation.confidence, 1);
  assert.deepEqual(t.suggestions, ['a', 'b', 'c']);
  assert.ok(t.checkRubric.length > 0, 'a question always has a rubric');
  assert.equal(normalizeTurn({ reply: 'x' }, false, '').checkRubric, '');
});

test('misconceptions only survive on wrong / partial verdicts', () => {
  const mk = (verdict: string) => normalizeTurn({ reply: 'r', evaluation: { verdict, confidence: 0.8, misconception: 'thinks X' } }, true, '');
  assert.equal(mk('incorrect').evaluation.misconception, 'thinks X');
  assert.equal(mk('partially_correct').evaluation.misconception, 'thinks X');
  assert.equal(mk('correct').evaluation.misconception, '');
});

test('historyToContents maps roles, drops errors, limits length and keeps the check question', () => {
  const msgs: ChatMessage[] = [];
  for (let i = 0; i < 30; i++) msgs.push({ id: String(i), role: i % 2 ? 'tutor' : 'user', text: 'm' + i, ts: i, followUp: i === 29 ? 'Why?' : undefined });
  msgs.push({ id: 'e', role: 'tutor', text: 'oops', ts: 99, error: true });
  const c = historyToContents(msgs, 10);
  assert.equal(c.length, 10);
  assert.ok(c.every((x) => x.role === 'user' || x.role === 'model'));
  assert.match(c[c.length - 1].parts[0].text, /Check question asked: Why\?/);
});

test('normalizeTranscription clamps confidence and language', () => {
  assert.deepEqual(normalizeTranscription({ transcript: ' hello ', language: 'xx', confidence: 3 }), { transcript: 'hello', language: 'other', confidence: 1 });
  assert.equal(normalizeTranscription(null).transcript, '');
});

test('"I did not get it" (no answer) still switches strategy and never repeats the failed one first', () => {
  let m = newConcept('Atoms', 'Science');
  const seen: string[] = [];
  let current = chooseStrategy(m, 'Science', 8).strategy; // analogy
  for (let i = 0; i < 3; i++) {
    seen.push(current);
    m = applyStruggle(m, current);
    const next = chooseStrategy(m, 'Science', 8, { forceSwitch: true });
    assert.ok(!seen.includes(next.strategy), `${next.strategy} repeated after ${seen.join(',')}`);
    assert.equal(next.switched, true);
    current = next.strategy;
  }
  assert.equal(m.score, newConcept('Atoms', 'Science').score, 'score untouched');
});
