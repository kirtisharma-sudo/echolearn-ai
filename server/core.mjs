import { GoogleGenAI } from '@google/genai';
import { normalizeTtsAudio } from './audio.mjs';
import { config } from './config.mjs';

let client = null;

export class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const getClient = () => {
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

export const scrub = (text) => {
  let out = String(text ?? '');
  if (config.apiKey) out = out.split(config.apiKey).join('[redacted]');
  return out.replace(/AIza[0-9A-Za-z_-]{20,}/g, '[redacted]').slice(0, 300);
};

export const withTimeout = (promise, ms) =>
  Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new HttpError(504, 'TIMEOUT', 'The AI took too long to respond.')), ms)),
  ]);

export const mapUpstreamError = (err) => {
  if (err instanceof HttpError) return err;
  const status = Number(err?.status) || 0;
  const msg = scrub(err?.message);
  if (status === 429) return new HttpError(429, 'RATE_LIMITED', 'The AI service is busy or the quota is used up. Please try again shortly.');
  if (status === 400 && /api key|API_KEY_INVALID/i.test(msg)) return new HttpError(502, 'UPSTREAM_AUTH', 'The configured Gemini API key was rejected.');
  if (status === 401 || status === 403) return new HttpError(502, 'UPSTREAM_AUTH', 'The configured Gemini API key was rejected or lacks access to this model.');
  if (status === 404) return new HttpError(502, 'UPSTREAM_MODEL', 'The configured Gemini model was not found. Check GEMINI_MODEL / GEMINI_TTS_MODEL / GEMINI_IMAGE_MODEL.');
  return new HttpError(502, 'UPSTREAM_ERROR', 'The AI service returned an error. Please try again.');
};

export const interactionsInput = (contents) => {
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
  if (contents && typeof contents === 'object' && Array.isArray(contents.parts)) return toContent(contents.parts);
  return String(contents ?? '');
};

export const interactionText = (interaction) => {
  for (const output of interaction?.outputs || []) {
    if (output?.type === 'text' && typeof output.text === 'string') return output.text;
  }
  return '';
};

const requireClient = () => {
  const ai = getClient();
  if (!ai) throw new HttpError(503, 'AI_NOT_CONFIGURED', 'The AI is not configured on this server. Set GEMINI_API_KEY and restart.');
  return ai;
};

export const handlers = {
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

export const dispatchApi = async ({ method, pathname, body, isRateLimited = false }) => {
  if (pathname === '/api/health' && method === 'GET') {
    return {
      status: 200,
      body: { ok: true, aiConfigured: Boolean(config.apiKey), models: config.models },
    };
  }

  const route = pathname.replace(/^\/api\//, '');
  if (method !== 'POST' || !Object.hasOwn(handlers, route)) {
    throw new HttpError(404, 'NOT_FOUND', 'Unknown API route.');
  }
  if (isRateLimited) throw new HttpError(429, 'RATE_LIMITED', 'Too many requests. Please slow down for a moment.');

  const result = await handlers[route](body || {});
  return { status: 200, body: result };
};

export { config };
