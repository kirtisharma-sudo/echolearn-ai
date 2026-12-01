// Shared server configuration. Reads .env.local / .env (if present) without
// overriding variables that are already set in the real environment
// (so Docker / hosting-provider variables always win).
for (const file of ['.env.local', '.env']) {
  try {
    process.loadEnvFile(file);
  } catch {
    /* file not present – that's fine */
  }
}

const str = (name, fallback = '') => (process.env[name] ?? '').trim() || fallback;
const num = (name, fallback) => {
  const n = Number(str(name));
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

const rawKey = str('GEMINI_API_KEY');
// Treat the README/.env.example placeholder as "not configured".
const placeholder = /^(your[_-]?api[_-]?key|your_api_key_here|changeme|xxx+)$/i;

export const config = {
  port: num('PORT', 8787),
  host: str('HOST', '0.0.0.0'),
  apiKey: rawKey && !placeholder.test(rawKey) ? rawKey : '',
  baseUrl: str('GEMINI_BASE_URL'), // advanced / testing only
  apiVersion: str('GEMINI_API_VERSION', 'v1beta'),
  models: {
    text: str('GEMINI_MODEL', 'gemini-3.8-flash'),
    tts: str('GEMINI_TTS_MODEL', 'gemini-3.8-flash-tts'),
    image: str('GEMINI_IMAGE_MODEL', 'gemini-2.5-flash-image'),
  },
  ttsVoice: str('GEMINI_TTS_VOICE', 'Kore'),
  // Optional: set to 0 to turn off "thinking" on models that support it (faster replies).
  thinkingBudget: str('GEMINI_THINKING_BUDGET') === '' ? null : Number(str('GEMINI_THINKING_BUDGET')),
  rateLimitPerMinute: num('RATE_LIMIT_PER_MIN', 60),
  maxBodyBytes: num('MAX_BODY_MB', 12) * 1024 * 1024,
  upstreamTimeoutMs: num('UPSTREAM_TIMEOUT_MS', 60000),
  trustProxy: str('TRUST_PROXY') === '1',
};
