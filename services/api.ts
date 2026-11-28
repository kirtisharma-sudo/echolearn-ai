// Thin client for the EchoLearn backend (/api/*).
// The browser never talks to Gemini directly and never sees the API key.

export type ApiErrorCode =
  | 'AI_NOT_CONFIGURED'
  | 'RATE_LIMITED'
  | 'UPSTREAM_AUTH'
  | 'UPSTREAM_MODEL'
  | 'UPSTREAM_ERROR'
  | 'EMPTY_RESPONSE'
  | 'TIMEOUT'
  | 'TOO_LARGE'
  | 'NETWORK'
  | 'ABORTED'
  | 'BAD_RESPONSE'
  | string;

export class ApiError extends Error {
  code: ApiErrorCode;
  status: number;
  constructor(code: ApiErrorCode, message: string, status = 0) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
  }
}

async function request<T>(path: string, init: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, init);
  } catch (err: any) {
    if (err?.name === 'AbortError') throw new ApiError('ABORTED', 'Request cancelled.');
    throw new ApiError('NETWORK', 'Could not reach the EchoLearn server. Check your connection.');
  }
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    /* non-JSON body */
  }
  if (!res.ok) {
    throw new ApiError(data?.code || 'UPSTREAM_ERROR', data?.error || `Request failed (${res.status}).`, res.status);
  }
  if (data === null) throw new ApiError('BAD_RESPONSE', 'The server sent an unreadable response.', res.status);
  return data as T;
}

const post = <T>(path: string, body: unknown, signal?: AbortSignal) =>
  request<T>(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });

export interface Health {
  ok: boolean;
  aiConfigured: boolean;
  models?: { text: string; tts: string; image: string };
}

export const getHealth = (signal?: AbortSignal) => request<Health>('/api/health', { signal });

export interface GenerateRequest {
  // Gemini "contents": either {parts:[...]} or an array of {role, parts} turns.
  contents: unknown;
  systemInstruction?: string;
  schema?: Record<string, unknown>;
  temperature?: number;
}

export const apiGenerate = (req: GenerateRequest, signal?: AbortSignal) =>
  post<{ text: string }>('/api/generate', req, signal).then((r) => r.text);

export const apiTTS = (text: string, signal?: AbortSignal) =>
  post<{ audio: string; mimeType: string; sampleRate: number }>('/api/tts', { text }, signal);

export const apiImage = (prompt: string, signal?: AbortSignal) =>
  post<{ image: string }>('/api/image', { prompt }, signal).then((r) => r.image);

/** Parse a JSON model reply defensively (models occasionally wrap JSON in code fences). */
export function parseModelJson<T>(text: string): T {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1)) as T;
      } catch {
        /* fall through */
      }
    }
    throw new ApiError('BAD_RESPONSE', 'The AI reply could not be understood. Please try again.');
  }
}

/** Friendly, student-facing message for an error. */
export function describeError(err: unknown): string {
  if (err instanceof ApiError) {
    switch (err.code) {
      case 'AI_NOT_CONFIGURED':
        return 'The AI is not set up yet. Ask the app owner to add a Gemini API key (see README).';
      case 'RATE_LIMITED':
        return 'Too many requests right now. Wait a few seconds and try again.';
      case 'UPSTREAM_AUTH':
        return 'The AI key was rejected. The app owner needs to check the Gemini API key.';
      case 'UPSTREAM_MODEL':
        return 'The configured AI model is unavailable. The app owner needs to check the model names.';
      case 'NETWORK':
        return 'Could not reach the server. Check your internet connection and try again.';
      case 'TIMEOUT':
        return 'The AI took too long to answer. Please try again.';
      default:
        return err.message || 'Something went wrong. Please try again.';
    }
  }
  return 'Something went wrong. Please try again.';
}
