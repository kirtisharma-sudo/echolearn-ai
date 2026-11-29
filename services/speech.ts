// Spoken replies for EchoSpeak.
//  1. Preferred: Gemini TTS through the backend (natural voice).
//  2. Fallback:  the browser's built-in speech synthesis, if the AI voice fails (quota, offline model, ...).
// Calling stopSpeaking() (or speak() again) immediately silences whatever is playing and cancels any
// request still in flight, so a late-arriving audio clip can never talk over the student.
import { TutorLanguage } from '../types';
import { generateTTSWithMeta } from './geminiService';
import { ApiError } from './api';
import { playRawAudio, stopAudio } from '../utils/audioUtils';

let token = 0;
let controller: AbortController | null = null;

/** Make text pleasant to hear: no markdown symbols, emoji, URLs or stray formatting. */
export function stripForSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s*/gm, '')
    .replace(/^\s*[-*•]\s+/gm, '')
    .replace(/^\s*\d+[.)]\s+/gm, '')
    .replace(/[*_~>|]/g, '')
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Devanagari text is spoken as Hindi; everything else follows the student's language setting. */
export function speechLangTag(text: string, preferred: TutorLanguage): 'hi-IN' | 'en-IN' {
  if (/[ऀ-ॿ]/.test(text)) return 'hi-IN';
  return preferred === 'hi' && !/[a-zA-Z]{3}/.test(text) ? 'hi-IN' : 'en-IN';
}

export const isDeviceVoiceAvailable = () => typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;

function speakWithDeviceVoice(text: string, lang: string, myToken: number): Promise<boolean> {
  return new Promise((resolve) => {
    if (!isDeviceVoiceAvailable()) return resolve(false);
    try {
      const synth = window.speechSynthesis;
      synth.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = lang;
      const voice = synth.getVoices().find((v) => v.lang.replace('_', '-').toLowerCase() === lang.toLowerCase())
        ?? synth.getVoices().find((v) => v.lang.toLowerCase().startsWith(lang.slice(0, 2).toLowerCase()));
      if (voice) utter.voice = voice;
      utter.rate = 0.95;
      utter.onend = () => resolve(true);
      utter.onerror = () => resolve(myToken === token ? false : true);
      synth.speak(utter);
    } catch {
      resolve(false);
    }
  });
}

export interface SpeakHandlers {
  /** Audio is about to be heard. `voice` says which voice is used. */
  onStart?: (voice: 'ai' | 'device') => void;
  onError?: (error: unknown) => void;
}

export type SpeakResult = 'finished' | 'interrupted' | 'failed';

export async function speak(rawText: string, preferred: TutorLanguage, handlers: SpeakHandlers = {}): Promise<SpeakResult> {
  stopSpeaking();
  const my = ++token;
  const text = stripForSpeech(rawText);
  if (!text) return 'finished';

  const ctrl = new AbortController();
  controller = ctrl;
  try {
    const { audio, sampleRate } = await generateTTSWithMeta(text, ctrl.signal);
    if (my !== token) return 'interrupted';
    handlers.onStart?.('ai');
    await new Promise<void>((resolve) => playRawAudio(audio, resolve, sampleRate));
    return my === token ? 'finished' : 'interrupted';
  } catch (err) {
    if (my !== token || (err instanceof ApiError && err.code === 'ABORTED')) return 'interrupted';
    // AI voice failed: try the device voice before giving up.
    if (isDeviceVoiceAvailable()) {
      handlers.onStart?.('device');
      const ok = await speakWithDeviceVoice(text, speechLangTag(text, preferred), my);
      if (my !== token) return 'interrupted';
      if (ok) return 'finished';
    }
    handlers.onError?.(err);
    return 'failed';
  }
}

/** Silence everything immediately (used when the student interrupts, leaves the screen, or presses Stop). */
export function stopSpeaking() {
  token += 1;
  controller?.abort();
  controller = null;
  stopAudio();
  if (isDeviceVoiceAvailable()) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      /* ignore */
    }
  }
}
