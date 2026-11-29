import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Loader2, Mic, Plus, RotateCcw, Send } from 'lucide-react';
import { StudentProfile, TutorLanguage } from '../types';
import { TutorApi } from '../hooks/useTutor';
import MessageBubble from './MessageBubble';
import { Logo } from './Logo';

interface EchoChatProps {
  tutor: TutorApi;
  profile: StudentProfile;
  translations: any;
  aiReady: boolean;
  onSwitchToVoice: () => void;
}

const STARTERS: Record<TutorLanguage, string[]> = {
  en: ['Explain photosynthesis in simple words', 'What is a fraction?', 'Why do we have seasons?'],
  hi: ['प्रकाश संश्लेषण आसान शब्दों में समझाइए', 'भिन्न क्या होती है?', 'ऋतुएँ क्यों बदलती हैं?'],
  hinglish: ['Photosynthesis simple language mein samjhao', 'Fraction kya hota hai?', 'Seasons kyun change hote hain?'],
};

const EchoChat: React.FC<EchoChatProps> = ({ tutor, profile, translations: t, aiReady, onSwitchToVoice }) => {
  const [text, setText] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const { messages, busy, error, pendingCheck } = tutor;

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, busy, error]);

  const submit = async () => {
    const value = text.trim();
    if (!value || busy) return;
    setText('');
    if (inputRef.current) inputRef.current.style.height = 'auto';
    await tutor.send(value, { via: 'text' });
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void submit();
    }
  };

  const lastTutorIndex = (() => {
    for (let i = messages.length - 1; i >= 0; i--) if (messages[i].role === 'tutor') return i;
    return -1;
  })();

  // previous tutor strategy for each tutor message (to show "new approach")
  const prevStrategy: Record<string, any> = {};
  let lastStrategy: any;
  for (const m of messages) {
    if (m.role === 'tutor') {
      prevStrategy[m.id] = lastStrategy;
      if (m.strategy) lastStrategy = m.strategy;
    }
  }

  const newChat = () => {
    if (messages.length && !window.confirm(t.chatNewConfirm)) return;
    tutor.newConversation();
  };

  return (
    <div className="w-full max-w-3xl mx-auto flex flex-col min-h-[26rem] h-[calc(100dvh-12rem)] md:h-[calc(100dvh-11rem)] animate-fade-in">
      <div className="flex items-center justify-between pb-3">
        <div className="min-w-0">
          <h2 className="text-2xl font-bold text-white font-montserrat">{t.navChat}</h2>
          <p className="text-sm text-slate-400">{t.chatSub}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {tutor.currentTopic && (
            <span className="hidden sm:inline-block max-w-[10rem] truncate text-xs px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/30 text-indigo-200">{tutor.currentTopic}</span>
          )}
          <button onClick={newChat} className="inline-flex items-center gap-1.5 text-xs px-3 py-2 rounded-xl bg-slate-800/60 border border-slate-700 text-slate-300 hover:text-white hover:border-indigo-400 transition">
            <Plus className="w-4 h-4" /> {t.chatNew}
          </button>
        </div>
      </div>

      {!aiReady && (
        <div className="mb-3 flex gap-2 items-start rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-100 text-sm px-3 py-2" role="alert">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" /> <span>{t.aiOffline}</span>
        </div>
      )}

      <div className="flex-1 overflow-y-auto pr-1 space-y-5 pb-4" aria-live="polite">
        {messages.length === 0 && (
          <div className="h-full flex flex-col items-center justify-center text-center px-4 py-8">
            <div className="bg-slate-800/50 p-4 rounded-3xl border border-white/10 mb-5"><Logo className="w-14 h-14" /></div>
            <h3 className="text-xl font-bold text-white font-montserrat">{t.chatEmptyTitle}</h3>
            <p className="text-slate-400 text-sm mt-1 mb-5">{t.chatEmptyHint}</p>
            <div className="flex flex-wrap justify-center gap-2">
              {STARTERS[profile.language].map((s) => (
                <button key={s} onClick={() => tutor.send(s, { via: 'text' })} disabled={busy} className="text-sm px-4 py-2 rounded-full bg-slate-800/70 border border-slate-700 text-slate-200 hover:border-indigo-400 hover:text-white transition disabled:opacity-50">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m, i) => (
          <MessageBubble
            key={m.id}
            message={m}
            previousTutorStrategy={prevStrategy[m.id]}
            translations={t}
            isLastTutor={i === lastTutorIndex && !busy}
            busy={busy}
            onExplainDifferently={i === lastTutorIndex ? () => tutor.explainDifferently('text') : undefined}
            onSuggestion={(s) => tutor.send(s, { via: 'text' })}
            onDiagram={() => tutor.makeDiagram(m.id)}
            diagramLoading={tutor.diagramLoading === m.id}
            onAnswerByVoice={onSwitchToVoice}
          />
        ))}

        {busy && (
          <div className="flex gap-3 items-center text-slate-400 text-sm animate-fade-in">
            <div className="h-9 w-9 shrink-0" />
            <span className="inline-flex items-center gap-2 bg-slate-800/60 border border-slate-700 rounded-2xl px-4 py-2">
              <Loader2 className="w-4 h-4 animate-spin" /> {t.chatThinking}
            </span>
          </div>
        )}

        {error && (
          <div className="flex gap-2 items-start rounded-xl border border-rose-500/40 bg-rose-500/10 text-rose-100 text-sm px-3 py-2" role="alert">
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
            <span className="flex-1">{error.message}</span>
            {tutor.canRetry && (
              <button onClick={() => tutor.retry()} className="inline-flex items-center gap-1 text-xs font-semibold underline underline-offset-2 hover:text-white">
                <RotateCcw className="w-3.5 h-3.5" /> {t.chatTryAgain}
              </button>
            )}
          </div>
        )}
        <div ref={endRef} />
      </div>

      <div className="pt-3 border-t border-white/10">
        {pendingCheck && !busy && (
          <p className="mb-2 px-1 text-xs text-indigo-200 truncate" title={pendingCheck.question}>
            <span className="font-bold uppercase tracking-wider text-indigo-300">{t.chatQuickCheck}:</span> {pendingCheck.question}
          </p>
        )}
        <div className="flex items-end gap-2 bg-slate-800/70 border border-slate-700 rounded-2xl p-2 focus-within:border-indigo-400 transition">
          <textarea
            ref={inputRef}
            value={text}
            rows={1}
            onChange={(e) => {
              setText(e.target.value);
              e.target.style.height = 'auto';
              e.target.style.height = `${Math.min(e.target.scrollHeight, 140)}px`;
            }}
            onKeyDown={onKeyDown}
            placeholder={t.chatPlaceholder}
            aria-label={t.chatPlaceholder}
            className="flex-1 bg-transparent resize-none outline-none text-white placeholder:text-slate-500 px-2 py-2 max-h-36"
          />
          <button onClick={onSwitchToVoice} aria-label={t.chatSwitchToVoice} title={t.chatSwitchToVoice} className="p-3 rounded-xl text-slate-300 hover:text-white hover:bg-slate-700/70 transition">
            <Mic className="w-5 h-5" />
          </button>
          <button onClick={submit} disabled={!text.trim() || busy} aria-label={t.chatSend} className="p-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white transition disabled:opacity-40 disabled:cursor-not-allowed">
            {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
          </button>
        </div>
      </div>
    </div>
  );
};

export default EchoChat;
