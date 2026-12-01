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

### Windows PowerShell

```powershell
# 1. Local development (needs Node 20.12+)
npm install
Copy-Item .env.example .env
notepad .env                       # put your key after GEMINI_API_KEY= , save, close
npm run check:gemini               # real Gemini check (see below)
npm run dev                        # open the URL Vite prints (http://localhost:5173)

# 2. Docker (Docker Desktop must be running)
Copy-Item .env.example .env        # skip this line to start WITHOUT a key
notepad .env
docker compose up --build          # http://localhost:3000
Invoke-RestMethod http://localhost:3000/api/health   # aiConfigured: True/False
docker compose down
```

`.env` is git-ignored; only `.env.example` (no secret) is committed. The key is read by the Node server only and is never in the browser bundle.

### Check your real Gemini setup

```powershell
npm run check:gemini               # tests text, JSON, voice (TTS) and image with YOUR key
npm run check:gemini -- --list     # lists the model IDs your key can use
```

Default models: text `gemini-3.8-flash`, voice `gemini-3.8-flash-tts`, diagrams `gemini-2.5-flash-image` (override with `GEMINI_MODEL`, `GEMINI_TTS_MODEL`, `GEMINI_IMAGE_MODEL`). The backend uses `@google/genai` 3.6.1 and `client.interactions.create()` with the `v1beta` API version. Google retires models often, so real integration is valid only after `npm run check:gemini` prints `All checks passed`.

### Production / Docker

```bash
npm run build && npm start          # serves dist + API on PORT (default 8787)
docker compose up --build           # http://localhost:3000 (change with HOST_PORT)
```

### Vercel deployment

The frontend and existing API routes are deployed together through Vercel Functions:

1. Import this repository into Vercel and select the `echolearn-multimodal` branch.
2. Vercel detects Vite. The project build is `npm run build` and the output directory is `dist`.
3. In **Project Settings → Environment Variables**, add `GEMINI_API_KEY` for Production and any Preview environments that need AI. Do not use a `VITE_` prefix.
4. Set `UPSTREAM_TIMEOUT_MS=50000` in Vercel to leave time for the function to return its timeout response before the configured 60-second maximum. Optional model and server variables include `GEMINI_MODEL`, `GEMINI_TTS_MODEL`, `GEMINI_IMAGE_MODEL`, `GEMINI_API_VERSION`, `GEMINI_TTS_VOICE`, `GEMINI_THINKING_BUDGET`, `RATE_LIMIT_PER_MIN` and `TRUST_PROXY`.
5. Deploy. `/api/health`, `/api/generate`, `/api/tts` and `/api/image` are handled by serverless functions; the browser continues to use relative `/api/*` URLs.

The serverless rate limiter is process-local and therefore best-effort across Vercel instances. It does not replace a shared production rate limiter. API handlers do not serve `dist/`, listen on a port or keep durable server state.

The app **starts and the main screen loads without an API key**; AI features show a clear "not set up" notice until a key is added. Get a key at https://aistudio.google.com/apikey. Environment variables: see `.env.example`. The microphone needs **https or localhost**.

## Scripts

`npm run dev` · `build` · `start` · `typecheck` · `test` (41 unit/plumbing tests) · `check:gemini` · `test:e2e`

`npm run test:e2e` drives a real browser (Playwright is a project dev dependency) against the built app, a **fake** Interactions API server (`tests/e2e/mock-gemini.mjs`, test-only) and Chromium's fake microphone: profile persistence, navigation, chat, retry, voice record → confirm → playback → interruption, wrong/correct answers changing mastery, failure states, and zero external network requests. The suite contains 48 browser checks. Install Chromium once with `npx playwright install chromium`. It proves app logic and plumbing, not Gemini answer quality or real speech recognition.

## Project layout

- `server/` – Node proxy (`/api/health`, `/api/generate`, `/api/tts`, `/api/image`), rate limiting, error mapping, static serving
- `services/` – API client, Gemini study tools, tutor turns & transcription, speech playback
- `learning/` – pure EchoMind engine (strategy choice, mastery, XP) and tutor prompt/schema
- `store/` – local-first persistence
- `hooks/` – `useTutor` (shared chat/voice session), `useRecorder`
- `components/` – EchoChat, EchoSpeak, EchoMind, Dashboard (Home), ProfileModal, existing tools
- `i18n.ts` – UI strings (English, Hindi, plus the original languages)

## Honest status & limitations

- **Real Gemini calls:** last run used the configured key, but text requests were blocked by temporary 503/daily quota responses and image/TTS quota exhausted or returned no usable TTS output. The real API checks therefore remain `UNVERIFIED`/quota-blocked; only run `npm run check:gemini` with quota available.
- **Docker:** `docker`/Docker Compose was not available in this environment, so compose config/build/run remain `UNVERIFIED`. Do not claim the image was built here.
- **Languages:** English, Hindi and Hinglish are the targeted languages. Hindi/Hinglish transcription and voice quality are untested; the Hindi UI strings have not been reviewed by a native speaker. The older UI languages (Spanish, French, German, Chinese, Japanese) are inherited from the original app and untested here.
- **Gemini 3.8 voice API shape remains unverified with a real key.** The app now uses `client.interactions.create()` and normalises returned WAV/PCM audio before the `/api/tts` player contract. The last real check returned no usable TTS output and did not prove browser playback. Set `GEMINI_TTS_MODEL` to another model from `-- --list` if needed; the app falls back to the browser voice when AI voice fails.
- Safari/iOS recording (audio/mp4) acceptance by Gemini is unverified.
- Styles and fonts (Poppins, Montserrat) are built into the app — no CDN. Montserrat has no Devanagari glyphs, so Hindi headings use the system fallback font.
- Mastery scores are AI-judged estimates, not exam results. AI answers can be wrong.
- There is no canned "demo mode": without a key the AI features are simply unavailable.
- No login: progress lives in one browser and is not synced between devices.
