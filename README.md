# EchoLearn

**EchoLearn doesn't just answer what students ask. It understands what they haven't understood yet.**

EchoLearn is a multimodal AI learning companion for Class 1–12 students in India, built for the Scaler × Wispr *India Runs on Voice* hackathon. It runs on React 19 + TypeScript + Vite with a small Node backend that proxies Google Gemini, so the API key never reaches the browser.

## The three experiences

| | What it does |
|---|---|
| **EchoChat** | Text tutor with message history, follow-ups, "explain differently", optional diagrams and doubt solving. |
| **EchoSpeak** | Voice-first tutor. Tap to talk → the app transcribes → **you confirm or edit what it heard** → the tutor answers and reads the answer aloud. Interrupt any time (tap the orb, or Esc to stop audio), replay, retry, or type instead. Chat and voice share one conversation. |
| **EchoMind** | Adaptive layer. After an explanation the tutor asks one check question; the AI evaluates your answer, names a *possible* misconception, and a rule-based engine switches teaching strategy (analogy → real-life → visual → worked example → step-by-step → simpler words) when you struggle. Concept mastery, XP, streak and badges are computed **only from your real interactions** — nothing is pre-filled. |

All eight original study tools (Explain, Notes, Quiz, Flashcards, Doubt Solver, Numerical Solver, Mood Booster, and the oral-answer evaluator, now labelled *Oral Answer Evaluator*) are kept on the Home screen under **Study Tools**.

Student profile (name, class 1–12, favourite subject, explanation language: English / Hindi / Hinglish) and all progress are stored **only in the browser's localStorage**. "Reset my data" is in the profile dialog.

## Run it

Requires Node ≥ 20.12.

```bash
npm install
cp .env.example .env      # then put your key in GEMINI_API_KEY
npm run dev               # backend on :8787 + Vite on :5173 (open the Vite URL)
```

The app **starts and the main screen loads without an API key**; AI features show a clear "not set up" notice until a key is added. Get a key at https://aistudio.google.com/apikey.

Check that your key and model names work (the exact Gemini model IDs are configurable and were *not* verified in development, because no key was available):

```bash
npm run check:gemini
```

### Production / Docker

```bash
npm run build && npm start          # serves dist + API on PORT (default 8787)

# or
cp .env.example .env
docker compose up --build           # http://localhost:3000
```

Environment variables (see `.env.example`): `GEMINI_API_KEY`, `GEMINI_MODEL`, `PORT`, `HOST_PORT`, rate-limit and timeout settings. The key is read by the server only; the build contains no secret (verified by scanning `dist/` for a canary key).

The microphone needs **https or localhost**.

## Scripts

`npm run dev` · `build` · `start` · `typecheck` · `test` (38 unit/plumbing tests) · `check:gemini` · `test:e2e`

`npm run test:e2e` drives a real browser (Playwright, installed separately: `npm i -g playwright` or similar) against the built app, a **fake** Gemini server (`tests/e2e/mock-gemini.mjs`, test-only) and Chromium's fake microphone: profile persistence, navigation, chat, retry, voice record → confirm → playback → interruption, wrong/correct answers changing mastery, failure states, and zero external network requests. It proves the app's logic and plumbing, not Gemini's real answer quality or real speech recognition.

## Project layout

- `server/` – Node proxy (`/api/health`, `/api/generate`, `/api/tts`, `/api/image`), rate limiting, error mapping, static serving
- `services/` – API client, Gemini study tools, tutor turns & transcription, speech playback
- `learning/` – pure EchoMind engine (strategy choice, mastery, XP) and tutor prompt/schema
- `store/` – local-first persistence
- `hooks/` – `useTutor` (shared chat/voice session), `useRecorder`
- `components/` – EchoChat, EchoSpeak, EchoMind, Dashboard (Home), ProfileModal, existing tools
- `i18n.ts` – UI strings (English, Hindi, plus the original languages)

## Honest status & limitations

- **Real Gemini calls have not been tested** (no API key in the dev environment). The proxy was tested against a mock upstream; run `npm run check:gemini` with your key. Model IDs are defaults you can override.
- **`docker compose up --build` was not run.** The dev sandbox had no running Docker daemon and its network policy blocked Docker Hub (HTTP 403 pulling `node:22-alpine`). The compose file validates and the runtime layout was simulated, but treat the Docker build as untested.
- **Languages:** English, Hindi and Hinglish are the targeted languages. Hindi/Hinglish transcription and voice quality are untested; the Hindi UI strings have not been reviewed by a native speaker. The older UI languages (Spanish, French, German, Chinese, Japanese) are inherited from the original app and untested here.
- Safari/iOS recording (audio/mp4) acceptance by Gemini is unverified.
- Styles and fonts (Poppins, Montserrat) are built into the app — no CDN. Montserrat has no Devanagari glyphs, so Hindi headings use the system fallback font.
- Mastery scores are AI-judged estimates, not exam results. AI answers can be wrong.
- There is no canned "demo mode": without a key the AI features are simply unavailable.
- No login: progress lives in one browser and is not synced between devices.
