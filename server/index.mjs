// EchoLearn backend: a small dependency-light Node server that
//   1. keeps the Gemini API key on the server (it never reaches the browser), and
//   2. serves the built React app (dist/) in production / Docker.
//
// It uses only Node built-ins plus the official @google/genai SDK.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config, dispatchApi, HttpError, mapUpstreamError, scrub } from './core.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.resolve(__dirname, '..', 'dist');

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

// ---------- API handler adapter ----------
async function handleApi(req, res, pathname) {
  try {
    const route = pathname.replace(/^\/api\//, '');
    const knownPost = req.method === 'POST' && ['generate', 'tts', 'image'].includes(route);
    const body = knownPost ? await readJson(req) : undefined;
    const result = await dispatchApi({
      method: req.method,
      pathname,
      body,
      isRateLimited: knownPost ? rateLimited(req) : false,
    });
    return json(res, result.status, result.body);
  } catch (err) {
    const mapped = mapUpstreamError(err);
    const route = pathname.replace(/^\/api\//, '');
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
