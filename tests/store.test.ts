import test from 'node:test';
import assert from 'node:assert/strict';

// Minimal in-memory localStorage so the store can be exercised in Node.
class MemStorage {
  data = new Map<string, string>();
  getItem(k: string) { return this.data.has(k) ? this.data.get(k)! : null; }
  setItem(k: string, v: string) { this.data.set(k, String(v)); }
  removeItem(k: string) { this.data.delete(k); }
}
const storage = new MemStorage();
(globalThis as any).window = { localStorage: storage };

import * as store from '../store/learningStore';
// "Reloading the page" = re-reading whatever is in storage.
const fresh = async () => { store.rehydrate(); return store; };

test('starts empty: no profile, no fake stats', async () => {
  storage.data.clear();
  const s = await fresh();
  const st = s.getState();
  assert.equal(st.profile, null);
  assert.deepEqual(st.mastery, {});
  assert.equal(st.activity.length, 0);
});

test('profile is validated and persists across a reload', async () => {
  storage.data.clear();
  let s = await fresh();
  s.saveProfile({ name: 'Asha', classLevel: 7, subject: 'Science', language: 'hinglish' });
  s = await fresh();
  assert.equal(s.getState().profile?.name, 'Asha');
  assert.equal(s.getState().profile?.language, 'hinglish');
  // invalid class is rejected (profile unchanged)
  s.saveProfile({ name: 'Bad', classLevel: 20, subject: 'Maths', language: 'en' });
  assert.equal(s.getState().profile?.name, 'Asha');
  // unknown language falls back to English
  s.saveProfile({ name: 'Asha', classLevel: 7, subject: 'Science', language: 'klingon' as any });
  assert.equal(s.getState().profile?.language, 'en');
});

test('an evaluated answer creates a concept, awards XP and persists', async () => {
  storage.data.clear();
  let s = await fresh();
  const m = s.recordEvaluation({ topic: 'Photosynthesis', subject: 'Science', verdict: 'incorrect', confidence: 0.9, misconception: 'plants eat soil', strategy: 'analogy' });
  assert.ok(m && m.attempts === 1 && m.misconceptions[0] === 'plants eat soil');
  s.recordEvaluation({ topic: ' photosynthesis ', subject: 'Science', verdict: 'correct', confidence: 0.9, strategy: 'real_life' });
  s = await fresh();
  const concepts = Object.values(s.getState().mastery);
  assert.equal(concepts.length, 1, 'same topic with different case/spacing is one concept');
  assert.equal(concepts[0].attempts, 2);
  assert.equal(concepts[0].correct, 1);
  assert.equal(s.getState().activity.reduce((a, e) => a + e.xp, 0), 2 + 10);
});

test('unclear verdicts award no XP and do not count as attempts', async () => {
  storage.data.clear();
  const s = await fresh();
  s.recordEvaluation({ topic: 'Atoms', subject: 'Science', verdict: 'unclear', confidence: 0.1 });
  assert.equal(Object.values(s.getState().mastery)[0].attempts, 0);
  assert.equal(s.getState().activity.length, 0);
});

test('quiz results feed mastery and activity', async () => {
  storage.data.clear();
  const s = await fresh();
  s.recordQuiz('Fractions', 5, 5, 'Maths');
  const m = Object.values(s.getState().mastery)[0];
  assert.equal(m.lastVerdict, 'correct');
  assert.equal(s.getState().activity[0].detail, '5/5');
  s.recordQuiz('Decimals', 1, 5, 'Maths');
  assert.equal(s.getState().mastery['decimals'].lastVerdict, 'incorrect');
  s.recordQuiz('Empty', 0, 0);
  assert.equal(s.getState().mastery['empty'], undefined, 'zero-question quiz is ignored');
});

test('chat session persists but generated images are stripped', async () => {
  storage.data.clear();
  let s = await fresh();
  s.appendMessage({ id: '1', role: 'tutor', text: 'hello', ts: 1, imageUri: 'data:image/png;base64,AAAA' });
  s.setPendingCheck({ question: 'Why?', rubric: 'because', topic: 'x', strategy: 'analogy', askedAt: 1 });
  s = await fresh();
  assert.equal(s.getState().chat.messages.length, 1);
  assert.equal(s.getState().chat.messages[0].imageUri, undefined);
  assert.equal(s.getState().chat.pendingCheck?.question, 'Why?');
});

test('corrupted storage does not crash the app', async () => {
  storage.data.clear();
  storage.setItem('echolearn.profile.v1', '{not json');
  storage.setItem('echolearn.mastery.v1', '"a string"');
  storage.setItem('echolearn.activity.v1', '{"oops":1}');
  storage.setItem('echolearn.chat.v1', 'null');
  const s = await fresh();
  assert.equal(s.getState().profile, null);
  assert.ok(Array.isArray(s.getState().activity));
  assert.ok(Array.isArray(s.getState().chat.messages));
  assert.deepEqual(s.getState().mastery, {});
});

test('resetAllData wipes everything', async () => {
  storage.data.clear();
  const s = await fresh();
  s.saveProfile({ name: 'A', classLevel: 5, subject: 'Maths', language: 'en' });
  s.recordTutorTurn('voice', 'Fractions');
  s.resetAllData();
  assert.equal(s.getState().profile, null);
  assert.equal(s.getState().activity.length, 0);
  assert.equal(storage.data.size, 0);
});

test('the chat history is capped when persisted', async () => {
  storage.data.clear();
  let s = await fresh();
  for (let i = 0; i < 100; i++) s.appendMessage({ id: String(i), role: 'user', text: 'm' + i, ts: i });
  s = await fresh();
  assert.equal(s.getState().chat.messages.length, 60);
  assert.equal(s.getState().chat.messages.at(-1)!.text, 'm99');
});
