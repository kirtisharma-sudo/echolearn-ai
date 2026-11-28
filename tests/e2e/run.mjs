// End-to-end checks against a real browser, the real EchoLearn server and a FAKE Gemini upstream.
// Needs Playwright (not a project dependency):  npm run build && node tests/e2e/run.mjs
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { startMock } from './mock-gemini.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const APP = 3121, MOCK = 3122, URL = `http://localhost:${APP}`;
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  -> ' + detail}`); };
const setMock = (o) => fetch(`http://127.0.0.1:${MOCK}/__mock/config`, { method: 'POST', body: JSON.stringify(o) });

const mock = await startMock(MOCK);
const env = { ...process.env, PORT: String(APP), GEMINI_API_KEY: 'fake-test-key', GEMINI_BASE_URL: `http://127.0.0.1:${MOCK}`, RATE_LIMIT_PER_MINUTE: '1000' };
const srv = spawn('node', ['server/index.mjs'], { env, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 1500));

const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 850 }, permissions: ['microphone'], reducedMotion: 'reduce' });
await ctx.addInitScript(() => {
  // count audio playback starts/stops so we can prove playback and interruption really happen
  window.__audio = { started: 0, stopped: 0 };
  const proto = window.AudioBufferSourceNode.prototype;
  const s = proto.start, st = proto.stop;
  proto.start = function (...a) { window.__audio.started++; return s.apply(this, a); };
  proto.stop = function (...a) { window.__audio.stopped++; return st.apply(this, a); };
});
const page = await ctx.newPage();
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(e.message));
const external = [];
page.on('request', (r) => { const u = r.url(); if (!u.startsWith(URL) && !/^(data|blob):/.test(u)) external.push(u); });

const nav = (n) => page.locator('header nav').getByRole('button', { name: n, exact: true }).click().then(() => page.waitForTimeout(300));
const store = (k) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || 'null'), `echolearn.${k}.v1`);
const mastery = async () => Object.values((await store('mastery')) || {})[0];
const xp = async () => ((await store('activity')) || []).reduce((s, a) => s + a.xp, 0);

try {
  await page.goto(URL);
  await page.getByRole('dialog').waitFor();
  check('onboarding dialog shows on first visit', true);
  check('fresh profile: no stored progress', (await store('activity')) === null || (await store('activity')).length === 0);

  await page.locator('#pf-name').fill('Asha');
  await page.getByRole('button', { name: 'Class 8' }).click();
  await page.getByRole('button', { name: 'Maths' }).click();
  await page.getByRole('button', { name: 'Hinglish' }).click();
  await page.getByRole('button', { name: 'Start learning' }).click();
  await page.waitForTimeout(300);
  check('home greets by name', await page.getByText('Hi Asha!').isVisible());
  check('home shows 0 XP / streak 0 (nothing hardcoded)', (await page.getByText('0/50 XP').count()) === 1);
  await page.reload(); await page.waitForTimeout(600);
  check('profile persists after refresh (no dialog, name kept)', (await page.getByRole('dialog').count()) === 0 && (await page.getByText('Hi Asha!').isVisible()));
  const prof = await store('profile');
  check('stored profile has class 8, Maths, hinglish', prof && prof.classLevel === 8 && prof.subject === 'Maths' && prof.language === 'hinglish', JSON.stringify(prof));

  // navigation
  for (const [n, h] of [['EchoChat', 'EchoChat'], ['EchoSpeak', 'EchoSpeak'], ['EchoMind', 'EchoMind'], ['Home', 'Hi Asha!']]) {
    await nav(n);
    check(`navigate to ${n}`, await page.getByRole('heading', { name: h }).first().isVisible());
  }
  await nav('Study Tools');
  check('Study Tools reaches the 8 tools', (await page.getByRole('button', { name: /Concept Explanations|Notes Mode|Flashcards|Quiz Generator|Doubt Solver|Oral Answer Evaluator|Numerical Solver|Mood Booster/ }).count()) === 8);

  // ---- chat + adaptive learning ----
  await nav('EchoChat');
  const input = page.locator('textarea');
  await input.fill('What is a fraction?'); await input.press('Enter');
  await page.getByText('[mock] A fraction is a part of a whole').waitFor();
  check('chat: tutor reply rendered', true);
  check('chat: quick-check question shown', await page.getByText('Mock check: what is 1/2 of 10?').first().isVisible());
  check('chat: no mastery recorded before any answer is evaluated', (await mastery())?.attempts === 0 || (await mastery()) === undefined, JSON.stringify(await mastery()));
  const xp1 = await xp();

  await input.fill('banana'); await input.press('Enter');
  await page.getByText("Let's look at it another way").first().waitFor();
  const m1 = await mastery();
  check('wrong answer: verdict card + possible misunderstanding shown', await page.getByText('Thinks a fraction is just the bigger number').first().isVisible());
  check('wrong answer: attempts=1 correct=0, score stays low', m1.attempts === 1 && m1.correct === 0 && m1.score < 0.1 + 1e-9 + 0.0001, JSON.stringify(m1));
  check('wrong answer: misconception stored', m1.misconceptions.length === 1);
  check('wrong answer: tutor switched strategy (reply names a struggling approach)', /Not quite\. Re-explained using: (Analogy|Real-life example|Visual picture|Worked example|Step-by-step|Simpler words)/i.test(await page.locator('main').innerText()) || (console.log((await page.locator('main').innerText()).slice(0,400)), false));
  check('wrong answer: "New approach: …" notice appears', (await page.getByText(/New approach:/).count()) >= 1);

  await input.fill('CORRECT: half of 10 is 5'); await input.press('Enter');
  await page.getByText('Spot on!').first().waitFor();
  const m2 = await mastery();
  check('correct answer: attempts=2 correct=1', m2.attempts === 2 && m2.correct === 1, JSON.stringify(m2));
  check('correct answer: mastery score rises vs. after wrong answer', m2.score > m1.score, `${m1.score} -> ${m2.score}`);
  check('XP grows from real activity', (await xp()) > xp1);

  await nav('EchoMind');
  check('EchoMind lists the concept with real counts', await page.getByText('1 of 2 checks correct').isVisible());
  check('EchoMind lists the misconception', await page.getByText('Thinks a fraction is just the bigger number').first().isVisible());
  await nav('Home');
  check('home stats reflect real data (concepts=1)', (await page.locator('text=Concepts').locator('xpath=..').innerText()).includes('1'));
  const xpHome = await xp();
  check('home XP matches stored activity', await page.getByText(new RegExp(`${xpHome}/\\d+ XP`)).first().isVisible());

  // ---- retry ----
  await nav('EchoChat');
  await input.fill('FAILME why is sky blue'); await input.press('Enter');
  await page.getByRole('alert').filter({ hasText: /./ }).first().waitFor();
  check('retry: error banner with Try again', await page.getByRole('button', { name: 'Try again' }).isVisible());
  await page.getByRole('button', { name: 'Try again' }).click();
  await page.getByRole('button', { name: 'Try again' }).waitFor({ state: 'hidden', timeout: 15000 });
  await page.waitForFunction(() => /\[mock\]/.test(document.querySelector('main')?.innerText || '') && !/Thinking/.test(document.querySelector('main')?.innerText || ''));
  const userBubbles = await page.getByText('FAILME why is sky blue', { exact: true }).count();
  check('retry: answer arrives and the question is not duplicated', userBubbles === 1, String(userBubbles));

  // ---- explain differently ----
  await page.getByRole('button', { name: 'Explain differently' }).click();
  await page.getByText(/Re-explained using: /).last().waitFor();
  check('"Explain differently" produces a re-explanation with another strategy', true);

  // ---- diagram ----
  await page.getByRole('button', { name: 'Show a diagram' }).last().click();
  await page.locator('main img').first().waitFor({ timeout: 8000 });
  check('diagram generation renders an image', true);

  // ---- voice ----
  await nav('EchoSpeak');
  const orb = page.getByTestId('orb');
  await setMock({ transcript: 'what is a fraction', confidence: 0.92, ttsSeconds: 8, ttsFail: false, transcribeFail: false });
  const turnsBefore = ((await store('chat')).messages || []).length;
  await orb.click();
  await page.getByText(/Listening/).waitFor();
  check('voice: tap starts recording (fake mic)', true);
  await page.waitForTimeout(1500);
  await orb.click();
  await page.getByText('I heard:').waitFor({ timeout: 10000 });
  check('voice: transcript shown for confirmation before sending', await page.getByText('“what is a fraction”').isVisible());
  check('voice: nothing sent to the tutor until confirmed', ((await store('chat')).messages || []).length === turnsBefore);
  await page.getByRole('button', { name: 'Yes, send it' }).click();
  await page.getByText(/Speaking/).first().waitFor({ timeout: 15000 });
  await page.waitForFunction(() => window.__audio.started >= 1, null, { timeout: 10000 }).catch(() => {});
  check('voice: tutor answer is spoken (audio playback started)', (await page.evaluate(() => window.__audio.started)) >= 1);
  const msgs = (await store('chat')).messages;
  check('voice: message stored as voice input', msgs.some((m) => m.role === 'user' && m.via === 'voice'));
  const stoppedBefore = await page.evaluate(() => window.__audio.stopped);
  await orb.click(); // interrupt
  await page.getByText(/Listening/).waitFor();
  check('interruption: tapping the orb while speaking stops audio and starts listening', (await page.evaluate(() => window.__audio.stopped)) > stoppedBefore);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  check('Escape cancels recording', (await page.getByText(/Listening/).count()) === 0);

  // edit + confirm flow
  await orb.click(); await page.waitForTimeout(1200); await orb.click();
  await page.getByText('I heard:').waitFor({ timeout: 10000 });
  await page.getByRole('button', { name: 'Edit' }).click();
  await page.locator('textarea[aria-label="Edit"]').fill('CORRECT: five');
  await page.getByRole('button', { name: 'Yes, send it' }).click();
  await page.getByText('Spot on!').last().waitFor({ timeout: 15000 });
  check('voice: edited transcript is what gets evaluated (correct answer recognised by voice)', true);
  await page.getByRole('button', { name: 'Stop audio' }).click().catch(() => {});

  // low confidence warning + record again
  await setMock({ confidence: 0.3 });
  await orb.click(); await page.waitForTimeout(1200); await orb.click();
  await page.getByText("I'm not sure I heard that correctly.").waitFor({ timeout: 10000 });
  check('voice: low-confidence transcription warns the student', true);
  await page.getByRole('button', { name: 'Record again' }).click();
  await page.getByText(/Listening/).waitFor();
  check('voice: "Record again" restarts listening', true);
  await orb.click(); await page.waitForTimeout(100); await page.keyboard.press('Escape').catch(() => {});

  // transcription failure
  await page.waitForTimeout(1500);
  await setMock({ transcribeFail: true });
  if (await page.getByText(/Listening/).count()) { await page.keyboard.press('Escape'); }
  await orb.click(); await page.waitForTimeout(1200); await orb.click();
  await page.getByRole('alert').first().waitFor({ timeout: 10000 });
  check('voice: transcription failure shows an error, not a crash', await page.getByRole('alert').first().isVisible());
  check('voice: typing fallback available', await page.getByRole('button', { name: 'Type instead' }).isVisible());
  await setMock({ transcribeFail: false });

  // playback failure
  await setMock({ ttsFail: true });
  await page.getByRole('button', { name: 'Type instead' }).click();
  await page.getByPlaceholder('Type your question…').fill('CORRECT five again');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await page.getByText("I couldn't play the answer aloud").waitFor({ timeout: 15000 });
  check('voice: TTS failure shows an honest message; answer still readable', true);
  await setMock({ ttsFail: false });

  // language switch to Hindi UI
  await page.getByRole('button', { name: /English/ }).first().click();
  await page.getByRole('option', { name: 'Hindi' }).click();
  await page.waitForTimeout(300);
  check('UI language switch to Hindi translates navigation', await page.locator('header nav').getByText('होम').isVisible());
  await page.getByRole('button', { name: /Hindi/ }).first().click(); await page.getByRole('option', { name: 'English' }).click();

  // reset data
  await page.locator('header button[aria-label=Profile]').click();
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Reset my data' }).click();
  await page.waitForTimeout(500);
  check('reset: all progress wiped and onboarding returns', (await page.getByRole('dialog').count()) === 1 && !(await store('mastery')) || Object.keys((await store('mastery')) || {}).length === 0);

  check('no requests left the machine (offline-safe)', external.length === 0, external.slice(0, 3).join(', '));
  check('no uncaught page errors', pageErrors.length === 0, pageErrors.join(' | '));

  // mic denied
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 800 }, reducedMotion: 'reduce' });
  await ctx2.addInitScript(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(Object.assign(new Error('x'), { name: 'NotAllowedError' })); });
  const p2 = await ctx2.newPage();
  await p2.goto(URL); await p2.getByRole('button', { name: 'Start learning' }).click();
  await p2.locator('nav.fixed').getByRole('button', { name: 'EchoSpeak' }).click();
  await p2.getByTestId('orb').click();
  await p2.getByText(/Microphone access is blocked/).waitFor({ timeout: 5000 });
  check('mic denied: clear message and text fallback (mobile)', await p2.getByRole('button', { name: 'Type instead' }).isVisible());
} catch (e) {
  check('suite completed without exception', false, e.message.split('\n')[0]);
  console.log('orb debug:', await page.getByTestId('orb').evaluate((e) => ({ disabled: e.disabled, label: e.getAttribute('aria-label'), rect: JSON.stringify(e.getBoundingClientRect()), top: document.elementFromPoint(e.getBoundingClientRect().x + 10, e.getBoundingClientRect().y + 10)?.outerHTML.slice(0, 80) })).catch((x) => String(x)));
  await page.screenshot({ path: process.env.E2E_FAIL_SHOT || '/tmp/e2e-fail.png' }).catch(() => {});
} finally {
  await browser.close(); srv.kill(); mock.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
}
