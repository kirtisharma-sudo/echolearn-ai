// EchoLearn backend: a small dependency-light Node server that
//   1. keeps the Gemini API key on the server (it never reaches the browser), and
//   2. serves the built React app (dist/) in production / Docker.
//
// It uses only Node built-ins plus the official @google/genai SDK.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import { normalizeTtsAudio } from './audio.mjs';
import { config } from './config.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.resolve(__dirname, '..', 'dist');

// ---------- Gemini client (created lazily so the server starts without a key) ----------
let client = null;
const getClient = () => {
  if (!config.apiKey) return null;
  if (!client) {
    client = new GoogleGenAI({
      apiKey: config.apiKey,
      httpOptions: {
        ...(config.baseUrl ? { baseUrl: config.baseUrl } : {}),
        apiVersion: config.apiVersion,
      },
    });
  }
  return client;
};

// ---------- helpers ----------
const json = (res, status, body) => {
  const data = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(data),
    'Cache-Control': 'no-store',
  });
  res.end(data);
};

const fail = (res, status, code, message) => json(res, status, { error: message, code });

class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// Remove anything that looks like the key from text before logging / returning it.
const scrub = (text) => {
  let out = String(text ?? '');
  if (config.apiKey) out = out.split(config.apiKey).join('[redacted]');
  return out.replace(/AIza[0-9A-Za-z_-]{20,}/g, '[redacted]').slice(0, 300);
};

const readJson = (req) =>
  new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > config.maxBodyBytes) {
        reject(new HttpError(413, 'TOO_LARGE', 'Request is too large.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
      } catch {
        reject(new HttpError(400, 'BAD_JSON', 'Request body must be valid JSON.'));
      }
    });
    req.on('error', reject);
  });

const interactionsInput = (contents) => {
  const toContent = (parts, prefix = '') => {
    const out = [];
    for (const part of Array.isArray(parts) ? parts : []) {
      const inline = part.inlineData || part.inline_data;
      if (inline?.data) {
        out.push({ type: 'audio', data: inline.data, mime_type: inline.mimeType || inline.mime_type || 'audio/webm' });
      } else if (typeof part.text === 'string') {
        out.push({ type: 'text', text: `${prefix}${part.text}` });
      }
    }
    return out;
  };

  if (typeof contents === 'string') return contents;
  if (Array.isArray(contents)) {
    return contents.flatMap((turn) => {
      const role = turn?.role ? `[${String(turn.role).toUpperCase()}]\n` : '';
      return toContent(turn?.parts, role);
    });
  }
  if (contents && typeof contents === 'object') {
    if (Array.isArray(contents.parts)) return toContent(contents.parts);
  }
  return String(contents ?? '');
};

const interactionText = (interaction) => {
  for (const output of interaction?.outputs || []) {
    if (output?.type === 'text' && typeof output.text === 'string') return output.text;
  }
  return '';
};

const withTimeout = (promise, ms) =>
  Promise.race([
    promise,
    new Promise((_, rej) => setTimeout(() => rej(new HttpError(504, 'TIMEOUT', 'The AI took too long to respond.')), ms)),
  ]);

// Map SDK / network errors to safe, useful responses.
const mapUpstreamError = (err) => {
  if (err instanceof HttpError) return err;
  const status = Number(err?.status) || 0;
  const msg = scrub(err?.message);
  if (status === 429) return new HttpError(429, 'RATE_LIMITED', 'The AI service is busy or the quota is used up. Please try again shortly.');
  if (status === 400 && /api key|API_KEY_INVALID/i.test(msg)) return new HttpError(502, 'UPSTREAM_AUTH', 'The configured Gemini API key was rejected.');
  if (status === 401 || status === 403) return new HttpError(502, 'UPSTREAM_AUTH', 'The configured Gemini API key was rejected or lacks access to this model.');
  if (status === 404) return new HttpError(502, 'UPSTREAM_MODEL', 'The configured Gemini model was not found. Check GEMINI_MODEL / GEMINI_TTS_MODEL / GEMINI_IMAGE_MODEL.');
  return new HttpError(502, 'UPSTREAM_ERROR', 'The AI service returned an error. Please try again.');
};

// ---------- simple per-IP rate limiting ----------
const hits = new Map();
const clientIp = (req) =>
  (config.trustProxy && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress || 'unknown';

const rateLimited = (req) => {
  const now = Date.now();
  const ip = clientIp(req);
  const recent = (hits.get(ip) || []).filter((t) => now - t < 60_000);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > config.rateLimitPerMinute;
};
setInterval(() => {
  const now = Date.now();
  for (const [ip, list] of hits) {
    const recent = list.filter((t) => now - t < 60_000);
    recent.length ? hits.set(ip, recent) : hits.delete(ip);
  }
}, 60_000).unref();

// ---------- API handlers ----------
const requireClient = () => {
  const ai = getClient();
  if (!ai) throw new HttpError(503, 'AI_NOT_CONFIGURED', 'The AI is not configured on this server. Set GEMINI_API_KEY and restart.');
  return ai;
};

const handlers = {
  async generate(body) {
    const ai = requireClient();
    const { contents, systemInstruction, schema } = body;
    if (contents === undefined || contents === null || contents === '') throw new HttpError(400, 'BAD_REQUEST', '"contents" is required.');
    let temperature = Number(body.temperature);
    if (!Number.isFinite(temperature)) temperature = 0.4;
    temperature = Math.min(2, Math.max(0, temperature));


    const params = {
      model: config.models.text,
      input: interactionsInput(contents),
      generation_config: {
        temperature,
        ...(config.thinkingBudget !== null && Number.isFinite(config.thinkingBudget)
          ? { thinking_level: config.thinkingBudget }
          : {}),
      },
      ...(typeof systemInstruction === 'string' && systemInstruction ? { system_instruction: systemInstruction.slice(0, 20000) } : {}),
      ...(schema && typeof schema === 'object'
        ? { response_format: { type: 'text', mime_type: 'application/json', schema } }
        : {}),
    };
    const response = await withTimeout(ai.interactions.create(params), config.upstreamTimeoutMs);
    const text = interactionText(response);
    if (!text) throw new HttpError(502, 'EMPTY_RESPONSE', 'The AI returned an empty response.');
    return { text };
  },

  async tts(body) {
    const ai = requireClient();
    const text = String(body.text ?? '').trim().slice(0, 2500);
    if (!text) throw new HttpError(400, 'BAD_REQUEST', '"text" is required.');

    const response = await withTimeout(ai.interactions.create({
      model: config.models.tts,
      input: text,
      response_modalities: ['audio'],
      generation_config: { speech_config: [{ voice: config.ttsVoice }] },
    }), config.upstreamTimeoutMs);
    const part = (response?.outputs || []).find((output) => output?.type === 'audio' && output?.data);
    if (!part) throw new HttpError(502, 'EMPTY_RESPONSE', 'No audio was generated.');
    const mimeType = part.mime_type || 'audio/wav';
    const { audio, sampleRate } = normalizeTtsAudio(part.data, mimeType);
    return { audio, mimeType, sampleRate };
  },

  async image(body) {
    const ai = requireClient();
    const prompt = String(body.prompt ?? '').trim().slice(0, 1200);
    if (!prompt) throw new HttpError(400, 'BAD_REQUEST', '"prompt" is required.');

    const response = await withTimeout(ai.interactions.create({
      model: config.models.image,
      input: prompt,
      response_modalities: ['image'],
      generation_config: { image_config: { aspect_ratio: '4:3' } },
    }), config.upstreamTimeoutMs);
    const part = (response?.outputs || []).find((output) => output?.type === 'image' && output?.data);
    if (!part) throw new HttpError(502, 'EMPTY_RESPONSE', 'No image was generated.');
    return { image: `data:${part.mime_type || 'image/png'};base64,${part.data}` };
  },
};

async function handleApi(req, res, pathname) {
  if (pathname === '/api/health' && req.method === 'GET') {
    return json(res, 200, {
      ok: true,
      aiConfigured: Boolean(config.apiKey),
      models: config.models,
    });
  }

  const route = pathname.replace(/^\/api\//, '');
  if (req.method !== 'POST' || !Object.hasOwn(handlers, route)) {
    return fail(res, 404, 'NOT_FOUND', 'Unknown API route.');
  }

  if (rateLimited(req)) return fail(res, 429, 'RATE_LIMITED', 'Too many requests. Please slow down for a moment.');

  try {
    const body = await readJson(req);
    const result = await handlers[route](body);
    return json(res, 200, result);
  } catch (err) {
    const mapped = mapUpstreamError(err);
    if (!(err instanceof HttpError)) {
      console.error(`[api/${route}] upstream error: status=${err?.status ?? '?'} ${scrub(err?.message)}`);
    }
    return fail(res, mapped.status, mapped.code, mapped.message);
  }
}

// ---------- static files (production build) ----------
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json',
};

function serveStatic(req, res, pathname) {
  if (!fs.existsSync(path.join(DIST, 'index.html'))) {
    res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Frontend not built. Run "npm run build" first, or use "npm run dev" for development.');
  }
  let rel;
  try {
    rel = decodeURIComponent(pathname);
  } catch {
    rel = '/';
  }
  let file = path.join(DIST, rel);
  // Block path traversal.
  if (!file.startsWith(DIST + path.sep) && file !== DIST) {
    res.writeHead(403);
    return res.end();
  }
  let isIndex = false;
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    // SPA fallback for navigation requests, 404 for missing assets.
    if (path.extname(rel)) {
      res.writeHead(404);
      return res.end('Not found');
    }
    file = path.join(DIST, 'index.html');
    isIndex = true;
  }
  const ext = path.extname(file).toLowerCase();
  const headers = {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'microphone=(self)',
    'Cache-Control': isIndex || ext === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable',
  };
  res.writeHead(200, headers);
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(file).pipe(res);
}

// ---------- server ----------
const server = http.createServer((req, res) => {
  const { pathname } = new URL(req.url || '/', 'http://localhost');
  if (pathname.startsWith('/api/')) {
    handleApi(req, res, pathname).catch((err) => {
      console.error('[server] unexpected error:', scrub(err?.message));
      if (!res.headersSent) fail(res, 500, 'INTERNAL', 'Internal server error.');
    });
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405);
    return res.end();
  }
  serveStatic(req, res, pathname);
});

server.listen(config.port, config.host, () => {
  console.log(`EchoLearn server listening on http://localhost:${config.port}`);
  console.log(
    config.apiKey
      ? `Gemini: configured (text model "${config.models.text}")`
      : 'Gemini: NOT configured – the app will start, but AI features need GEMINI_API_KEY (see .env.example).',
  );
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => server.close(() => process.exit(0)));
}
