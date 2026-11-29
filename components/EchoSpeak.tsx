import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, Keyboard, MessageSquare, Pencil, RotateCcw, Square, Volume2, VolumeX } from 'lucide-react';
import { StudentProfile } from '../types';
import { TutorApi } from '../hooks/useTutor';
import { useRecorder, RecordingResult } from '../hooks/useRecorder';
import { transcribeAudio } from '../services/tutorService';
import { speak, stopSpeaking } from '../services/speech';
import { unlockAudio } from '../utils/audioUtils';
import { describeError } from '../services/api';
import Recorder, { OrbState } from './Recorder';
import MessageBubble from './MessageBubble';

interface EchoSpeakProps {
  tutor: TutorApi;
  profile: StudentProfile;
  translations: any;
  aiReady: boolean;
  onSwitchToChat: () => void;
}

type Phase = 'idle' | 'recording' | 'transcribing' | 'confirming' | 'thinking' | 'speaking';

const EchoSpeak: React.FC<EchoSpeakProps> = ({ tutor, profile, translations: t, aiReady, onSwitchToChat }) => {
  const [phase, setPhase] = useState<Phase>('idle');
  const [heard, setHeard] = useState('');
  const [lowConf, setLowConf] = useState(false);
  const [editing, setEditing] = useState(false);
  const [typing, setTyping] = useState(false);
  const [autoPlay, setAutoPlay] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deviceVoice, setDeviceVoice] = useState(false);
  const mounted = useRef(true);
  const lastSpokenId = useRef<string | null>(null);
  const transcribeCtrl = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const phaseRef = useRef<Phase>('idle');
  phaseRef.current = phase;
  const autoPlayRef = useRef(autoPlay);
  autoPlayRef.current = autoPlay;

  const lastTutor = [...tutor.messages].reverse().find((m) => m.role === 'tutor');

  useEffect(() => {
    mounted.current = true;
    // do not read out an old answer when the screen is opened
    lastSpokenId.current = lastTutor?.id ?? null;
    return () => {
      mounted.current = false;
      stopSpeaking();
      transcribeCtrl.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [tutor.messages.length, phase]);

  const say = useCallback(async (text: string) => {
    setDeviceVoice(false);
    setPhase('speaking');
    const res = await speak(text, profile.language, {
      onStart: (v) => { if (mounted.current) setDeviceVoice(v === 'device'); },
      onError: () => { if (mounted.current) setNotice(t.speakPlayFailed); },
    });
    if (mounted.current && res !== 'interrupted' && phaseRef.current === 'speaking') setPhase('idle');
  }, [profile.language, t]);

  // speak each new tutor reply that arrives while this screen is open
  useEffect(() => {
    if (!lastTutor || lastTutor.id === lastSpokenId.current) return;
    lastSpokenId.current = lastTutor.id;
    if (autoPlayRef.current) {
      const q = lastTutor.followUp ? `${lastTutor.text}. ${lastTutor.followUp}` : lastTutor.text;
      void say(q);
    } else setPhase('idle');
  }, [lastTutor, say]);

  const submit = useCallback(async (text: string) => {
    setHeard(''); setEditing(false); setTyping(false); setError(null); setNotice(null);
    setPhase('thinking');
    const reply = await tutor.send(text, { via: 'voice' });
    if (!reply && mounted.current) setPhase('idle');
  }, [tutor]);

  const handleResult = useCallback(async (res: RecordingResult | null) => {
    if (!mounted.current) return;
    if (!res) { setPhase('idle'); return; }
    setPhase('transcribing');
    const ctrl = new AbortController();
    transcribeCtrl.current = ctrl;
    try {
      const out = await transcribeAudio(res.blob, ctrl.signal);
      if (!mounted.current || ctrl.signal.aborted) return;
      if (!out.transcript.trim()) { setError(t.speakNothing); setPhase('idle'); return; }
      setHeard(out.transcript);
      setLowConf(out.confidence < 0.6);
      setEditing(false);
      setPhase('confirming');
    } catch (e) {
      if (!mounted.current || ctrl.signal.aborted) return;
      setError(describeError(e));
      setPhase('idle');
    }
  }, [t]);

  const rec = useRecorder({ onAutoStop: (r) => { void handleResult(r); } });

  const recError = rec.error
    ? { insecure: t.speakInsecure, unsupported: t.speakUnsupported, denied: t.speakMicDenied, 'no-device': t.speakNoMic, 'too-short': t.speakTooShort, failed: t.speakFailed }[rec.error]
    : null;

  const onOrb = useCallback(async () => {
    unlockAudio(); // must happen inside the tap so later playback is allowed
    setError(null); setNotice(null); rec.clearError();
    if (phase === 'recording') {
      const res = await rec.stop();
      await handleResult(res);
      return;
    }
    if (phase === 'speaking') stopSpeaking(); // interruption: silence first, then listen
    if (phase === 'confirming') { setHeard(''); }
    if (phase === 'thinking' || phase === 'transcribing') return;
    setTyping(false);
    const ok = await rec.start();
    if (ok) setPhase('recording'); else setPhase('idle');
  }, [phase, rec, handleResult]);

  const onOrbRef = useRef(onOrb);
  onOrbRef.current = onOrb;

  // Space = tap the orb, Escape = cancel/stop
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const inField = el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'BUTTON' || el.isContentEditable);
      if (e.code === 'Space' && !inField) { e.preventDefault(); void onOrbRef.current(); }
      if (e.key === 'Escape') {
        if (phaseRef.current === 'recording') { rec.cancel(); setPhase('idle'); }
        else if (phaseRef.current === 'speaking') { stopSpeaking(); setPhase('idle'); }
      }
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, [rec]);

  const stopAudio = () => { stopSpeaking(); setPhase('idle'); };
  const replay = () => { if (lastTutor) { unlockAudio(); void say(lastTutor.followUp ? `${lastTutor.text}. ${lastTutor.followUp}` : lastTutor.text); } };

  const orbState: OrbState = !aiReady ? 'disabled'
    : phase === 'recording' ? 'recording'
    : phase === 'speaking' ? 'speaking'
    : phase === 'transcribing' || phase === 'thinking' ? 'busy'
    : 'idle';

  const orbLabel = phase === 'recording' ? t.speakTapToStop : phase === 'speaking' ? t.speakInterrupt : t.speakTapToTalk;
  const status =
    phase === 'recording' ? `${t.speakListening} ${rec.seconds}s`
    : phase === 'transcribing' ? t.speakTranscribing
    : phase === 'thinking' ? t.speakThinking
    : phase === 'speaking' ? t.speakSpeaking
    : phase === 'confirming' ? t.speakIsRight
    : orbLabel;

  const shownError = error || recError;

  return (
    <div className="w-full max-w-3xl mx-auto flex flex-col min-h-[28rem] h-[calc(100dvh-12rem)] md:h-[calc(100dvh-11rem)] animate-fade-in">
      <div className="flex items-start justify-between gap-3 pb-2">
        <div className="min-w-0">
          <h2 className="text-2xl font-bold text-white font-montserrat">{t.navSpeak}</h2>
          <p className="text-sm text-slate-400">{t.speakSub}</p>
        </div>
        <div className="flex gap-2 shrink-0">
          <button onClick={() => { setAutoPlay((v) => !v); if (autoPlay) stopAudio(); }} aria-pressed={autoPlay} title={t.speakReadAloud} aria-label={t.speakReadAloud}
            className={`p-2.5 rounded-xl border transition ${autoPlay ? 'bg-indigo-600/30 border-indigo-400 text-indigo-100' : 'bg-slate-800/60 border-slate-700 text-slate-400'}`}>
            {autoPlay ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
          </button>
          <button onClick={onSwitchToChat} className="inline-flex items-center gap-1.5 text-xs px-3 py-2 rounded-xl bg-slate-800/60 border border-slate-700 text-slate-300 hover:text-white hover:border-indigo-400">
            <MessageSquare className="w-4 h-4" /> {t.speakSwitchToChat}
          </button>
        </div>
      </div>

      {!aiReady && (
        <div className="mb-2 flex gap-2 items-start rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-100 text-sm px-3 py-2" role="alert">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" /> <span>{t.aiOffline}</span>
        </div>
      )}

      {/* Conversation scrolls; the microphone dock below always stays on screen. */}
      <div className="flex-1 min-h-0 overflow-y-auto pr-1 space-y-5 pb-3" aria-live="polite" aria-label={t.speakConversation}>
        {tutor.messages.length === 0 && (
          <div className="h-full flex flex-col items-center justify-center text-center px-4 py-6">
            <p className="text-slate-400 text-sm">{t.speakEmpty}</p>
            <p className="mt-3 text-[11px] text-slate-500 max-w-sm">{t.speakVoiceNote}</p>
          </div>
        )}
        {tutor.messages.map((m) => (
          <MessageBubble key={m.id} message={m} translations={t} isLastTutor={m.id === lastTutor?.id && phase !== 'thinking'} busy={tutor.busy}
            onReplay={replay} onExplainDifferently={() => { stopSpeaking(); setPhase('thinking'); void tutor.explainDifferently('voice').then((r) => { if (!r) setPhase('idle'); }); }} />
        ))}
        <div ref={endRef} />
      </div>

      <div className="shrink-0 border-t border-white/10 pt-2 max-h-[60%] overflow-y-auto">
        {phase === 'confirming' && (
          <div className="mb-2 rounded-2xl border border-indigo-400/40 bg-indigo-500/10 p-3">
            <p className="text-xs font-bold uppercase tracking-wider text-indigo-300">{t.speakHeard}</p>
            {lowConf && <p className="text-xs text-amber-300 mt-1">{t.speakLowConf}</p>}
            {editing ? (
              <textarea value={heard} onChange={(e) => setHeard(e.target.value)} rows={2} autoFocus aria-label={t.speakEdit}
                className="mt-2 w-full bg-slate-900/70 border border-slate-600 rounded-xl p-3 text-white focus:outline-none focus:border-indigo-400" />
            ) : (
              <p className="mt-1 text-lg text-white leading-snug break-words">“{heard}”</p>
            )}
            <div className="mt-2 flex flex-wrap gap-2">
              <button onClick={() => heard.trim() && submit(heard.trim())} disabled={!heard.trim()} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold disabled:opacity-40">
                <Check className="w-4 h-4" /> {t.speakYes}
              </button>
              <button onClick={() => setEditing((v) => !v)} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-600 text-slate-200 text-sm hover:border-indigo-400">
                <Pencil className="w-4 h-4" /> {t.speakEdit}
              </button>
              <button onClick={() => { setHeard(''); setPhase('idle'); void onOrb(); }} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-600 text-slate-200 text-sm hover:border-indigo-400">
                <RotateCcw className="w-4 h-4" /> {t.speakAgain}
              </button>
              <button onClick={() => { setHeard(''); setPhase('idle'); }} className="px-3 py-2 text-sm text-slate-400 hover:text-white">{t.speakCancel}</button>
            </div>
          </div>
        )}

        {(shownError || tutor.error || notice) && (
          <div className="mb-2 flex gap-2 items-start rounded-xl border border-rose-500/40 bg-rose-500/10 text-rose-100 text-sm px-3 py-2" role="alert">
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
            <span className="flex-1">{shownError || tutor.error?.message || notice}</span>
            {tutor.canRetry && !shownError && (
              <button onClick={async () => { setPhase('thinking'); const r = await tutor.retry(); if (!r) setPhase('idle'); }} className="text-xs font-semibold underline">{t.chatTryAgain}</button>
            )}
            <button onClick={() => { setError(null); setNotice(null); rec.clearError(); tutor.clearError(); }} aria-label={t.profileClose} className="text-xs opacity-70 hover:opacity-100">✕</button>
          </div>
        )}

        {typing && <div className="mb-2"><TypeBox t={t} onSend={(v) => submit(v)} onCancel={() => setTyping(false)} /></div>}

        <div className="flex items-center gap-3">
          <Recorder size="md" state={orbState} level={rec.level} onClick={onOrb} label={orbLabel} />
          <div className="min-w-0 flex-1">
            <p className="text-slate-100 font-medium" role="status" aria-live="polite">{status}</p>
            {phase === 'idle' && !typing && <p className="text-xs text-slate-500">{t.speakHint}</p>}
            {deviceVoice && phase === 'speaking' && <p className="text-xs text-amber-300">{t.speakDeviceVoice}</p>}
            <div className="mt-1 flex flex-wrap items-center gap-3">
              {phase === 'speaking' && (
                <button onClick={stopAudio} className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full border border-slate-600 text-slate-300 hover:text-white">
                  <Square className="w-3.5 h-3.5 fill-current" /> {t.speakStop}
                </button>
              )}
              {!typing && (
                <button onClick={() => { stopSpeaking(); setTyping(true); if (phase === 'speaking') setPhase('idle'); }} className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-white">
                  <Keyboard className="w-4 h-4" /> {t.speakTypeInstead}
                </button>
              )}
            </div>
          </div>
        </div>
        {tutor.messages.length > 0 && <p className="mt-1 text-[11px] text-slate-500">{t.speakVoiceNote}</p>}
      </div>
    </div>
  );
};

const TypeBox: React.FC<{ t: any; onSend: (v: string) => void; onCancel: () => void }> = ({ t, onSend, onCancel }) => {
  const [v, setV] = useState('');
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (v.trim()) onSend(v.trim()); }} className="flex gap-2">
      <input autoFocus value={v} onChange={(e) => setV(e.target.value)} placeholder={t.chatPlaceholder} aria-label={t.chatPlaceholder}
        className="flex-1 bg-slate-800/70 border border-slate-700 rounded-xl px-4 py-2.5 text-white focus:outline-none focus:border-indigo-400" />
      <button type="submit" disabled={!v.trim()} className="px-4 rounded-xl bg-indigo-600 text-white text-sm font-semibold disabled:opacity-40">{t.chatSend}</button>
      <button type="button" onClick={onCancel} className="px-3 text-sm text-slate-400 hover:text-white">{t.speakCancel}</button>
    </form>
  );
};

export default EchoSpeak;
