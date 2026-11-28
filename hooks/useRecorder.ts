// Push-to-talk recorder: start() on tap, stop() on the next tap. Handles permissions, unsupported
// browsers, too-short recordings, a maximum length, and exposes a live input level for the UI.
import { useCallback, useEffect, useRef, useState } from 'react';
import { pickRecorderMime } from '../utils/audioUtils';

export type RecorderPhase = 'idle' | 'recording';
export type RecorderErrorCode = 'unsupported' | 'insecure' | 'denied' | 'no-device' | 'failed' | 'too-short';

export interface RecordingResult {
  blob: Blob;
  durationMs: number;
}

interface Options {
  maxMs?: number;   // auto-stop (default 45 s)
  minMs?: number;   // shorter recordings are rejected (default 600 ms)
  onAutoStop?: (result: RecordingResult | null) => void;
}

export function useRecorder({ maxMs = 45_000, minMs = 600, onAutoStop }: Options = {}) {
  const [phase, setPhase] = useState<RecorderPhase>('idle');
  const [level, setLevel] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<RecorderErrorCode | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedRef = useRef(0);
  const ctxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const tickRef = useRef<number | null>(null);
  const maxTimerRef = useRef<number | null>(null);
  const resolveRef = useRef<((r: RecordingResult | null) => void) | null>(null);
  const autoStopRef = useRef(onAutoStop);
  autoStopRef.current = onAutoStop;

  const teardown = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    if (tickRef.current) window.clearInterval(tickRef.current);
    if (maxTimerRef.current) window.clearTimeout(maxTimerRef.current);
    rafRef.current = tickRef.current = maxTimerRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    ctxRef.current?.close().catch(() => undefined);
    ctxRef.current = null;
    setLevel(0);
  }, []);

  useEffect(() => () => {
    // leaving the screen: discard any recording in progress
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.onstop = null;
      try { rec.stop(); } catch { /* ignore */ }
    }
    resolveRef.current = null;
    teardown();
  }, [teardown]);

  const finish = useCallback((): Promise<RecordingResult | null> => {
    return new Promise((resolve) => {
      const rec = recorderRef.current;
      if (!rec || rec.state === 'inactive') return resolve(null);
      resolveRef.current = resolve;
      try {
        rec.stop();
      } catch {
        resolveRef.current = null;
        resolve(null);
      }
    });
  }, []);

  const start = useCallback(async (): Promise<boolean> => {
    setError(null);
    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      setError('insecure');
      return false;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('unsupported');
      return false;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      streamRef.current = stream;

      const mime = pickRecorderMime();
      const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      recorderRef.current = rec;
      chunksRef.current = [];
      rec.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
      };
      rec.onstop = () => {
        const durationMs = Date.now() - startedRef.current;
        const type = rec.mimeType || mime || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type });
        teardown();
        setPhase('idle');
        const resolve = resolveRef.current;
        resolveRef.current = null;
        let result: RecordingResult | null = { blob, durationMs };
        if (durationMs < minMs || blob.size === 0) {
          setError('too-short');
          result = null;
        }
        if (resolve) resolve(result);
        else autoStopRef.current?.(result); // stopped by the max-length timer
      };

      // live input level (for the pulsing orb)
      try {
        const AC = window.AudioContext || (window as any).webkitAudioContext;
        const ctx: AudioContext = new AC();
        ctxRef.current = ctx;
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        ctx.createMediaStreamSource(stream).connect(analyser);
        const data = new Uint8Array(analyser.fftSize);
        const loop = () => {
          analyser.getByteTimeDomainData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i++) {
            const v = (data[i] - 128) / 128;
            sum += v * v;
          }
          setLevel(Math.min(1, Math.sqrt(sum / data.length) * 4));
          rafRef.current = requestAnimationFrame(loop);
        };
        loop();
      } catch {
        /* level meter is optional */
      }

      startedRef.current = Date.now();
      setSeconds(0);
      tickRef.current = window.setInterval(() => setSeconds(Math.floor((Date.now() - startedRef.current) / 1000)), 250);
      maxTimerRef.current = window.setTimeout(() => { void finish(); }, maxMs);
      rec.start(250);
      setPhase('recording');
      return true;
    } catch (err: any) {
      teardown();
      const name = err?.name as string | undefined;
      if (name === 'NotAllowedError' || name === 'SecurityError') setError('denied');
      else if (name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'DevicesNotFoundError') setError('no-device');
      else setError('failed');
      return false;
    }
  }, [finish, maxMs, minMs, teardown]);

  /** Stop and resolve with the recording (null if it was too short or nothing was recorded). */
  const stop = useCallback(() => finish(), [finish]);

  const cancel = useCallback(() => {
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.onstop = null;
      try { rec.stop(); } catch { /* ignore */ }
    }
    resolveRef.current = null;
    teardown();
    setPhase('idle');
  }, [teardown]);

  return { phase, level, seconds, error, clearError: () => setError(null), start, stop, cancel };
}
