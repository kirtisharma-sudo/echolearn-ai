import { config, dispatchApi, HttpError, mapUpstreamError, scrub } from './core.mjs';

const hits = new Map();

const json = (res, status, body) => {
  res.status(status).setHeader('Content-Type', 'application/json; charset=utf-8').setHeader('Cache-Control', 'no-store').send(body);
};

const fail = (res, status, code, message) => json(res, status, { error: message, code });

export const readVercelBody = async (req) => {
  if (req.body !== undefined) {
    if (typeof req.body === 'string') {
      if (!req.body) return {};
      try {
        return JSON.parse(req.body);
      } catch {
        throw new HttpError(400, 'BAD_JSON', 'Request body must be valid JSON.');
      }
    }
    return req.body && typeof req.body === 'object' ? req.body : {};
  }

  if (typeof req[Symbol.asyncIterator] !== 'function' && typeof req.on !== 'function') return {};

  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buf.length;
    if (size > config.maxBodyBytes) throw new HttpError(413, 'TOO_LARGE', 'Request is too large.');
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new HttpError(400, 'BAD_JSON', 'Request body must be valid JSON.');
  }
};

const clientIp = (req) => {
  if (config.trustProxy) {
    const forwarded = req.headers?.['x-forwarded-for'];
    const first = Array.isArray(forwarded) ? forwarded[0] : String(forwarded || '').split(',')[0].trim();
    if (first) return first;
  }
  return req.headers?.['x-vercel-forwarded-for'] || req.socket?.remoteAddress || req.ip || 'unknown';
};

const rateLimited = (req) => {
  const now = Date.now();
  const ip = clientIp(req);
  const recent = (hits.get(ip) || []).filter((time) => now - time < 60_000);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > config.rateLimitPerMinute;
};

export async function handleVercelApi(req, res, pathname) {
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method === 'OPTIONS') {
    res.setHeader('Allow', pathname === '/api/health' ? 'GET, OPTIONS' : 'POST, OPTIONS');
    return res.status(204).end();
  }

  try {
    const route = pathname.replace(/^\/api\//, '');
    const knownPost = req.method === 'POST' && ['generate', 'tts', 'image'].includes(route);
    const body = knownPost ? await readVercelBody(req) : undefined;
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
