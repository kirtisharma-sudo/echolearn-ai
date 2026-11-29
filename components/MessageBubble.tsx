import React from 'react';
import { Image as ImageIcon, Loader2, Mic, RefreshCcw, Volume2 } from 'lucide-react';
import { ChatMessage, TeachingStrategy } from '../types';
import { Logo } from './Logo';
import Markdown from './Markdown';
import AnalysisView from './AnalysisView';

interface MessageBubbleProps {
  message: ChatMessage;
  previousTutorStrategy?: TeachingStrategy;
  translations: any;
  isLastTutor?: boolean;
  busy?: boolean;
  onExplainDifferently?: () => void;
  onSuggestion?: (text: string) => void;
  onDiagram?: () => void;
  diagramLoading?: boolean;
  /** Voice view: replay this answer aloud. */
  onReplay?: () => void;
  /** Chat view: answer the quick-check question by voice. */
  onAnswerByVoice?: () => void;
}

const MessageBubble: React.FC<MessageBubbleProps> = ({
  message, previousTutorStrategy, translations: t, isLastTutor, busy,
  onExplainDifferently, onSuggestion, onDiagram, diagramLoading, onReplay, onAnswerByVoice,
}) => {
  if (message.role === 'user') {
    return (
      <div className="flex justify-end animate-fade-in">
        <div className="max-w-[85%] md:max-w-[70%] bg-gradient-to-br from-indigo-600 to-purple-600 text-white rounded-2xl rounded-br-md px-4 py-3 shadow-lg shadow-indigo-500/20">
          <p className="whitespace-pre-wrap leading-relaxed break-words">{message.text}</p>
          {message.via === 'voice' && (
            <span className="mt-1 flex items-center gap-1 text-[10px] uppercase tracking-wider text-indigo-100/80"><Mic className="w-3 h-3" /> voice</span>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex gap-3 animate-fade-in">
      <div className="shrink-0 mt-1 bg-slate-800/80 border border-white/10 rounded-xl p-1.5 h-9 w-9 flex items-center justify-center">
        <Logo className="w-6 h-6" />
      </div>
      <div className="max-w-[88%] md:max-w-[75%] min-w-0">
        <div className="bg-slate-800/80 backdrop-blur border border-slate-700/60 rounded-2xl rounded-tl-md px-4 py-3 shadow-lg text-slate-200">
          {message.evaluation && (
            <AnalysisView evaluation={message.evaluation} strategy={message.strategy} previousStrategy={previousTutorStrategy} translations={t} />
          )}
          <Markdown text={message.text} compact className="text-[15px]" />

          {message.imageUri && (
            <img src={message.imageUri} alt="" className="mt-3 w-full max-h-72 object-contain rounded-xl bg-black/40 border border-slate-700" />
          )}
          {message.imagePrompt && !message.imageUri && onDiagram && (
            <button
              onClick={onDiagram}
              disabled={diagramLoading}
              className="mt-3 inline-flex items-center gap-2 text-xs px-3 py-1.5 rounded-full border border-slate-600 text-slate-300 hover:border-indigo-400 hover:text-white transition disabled:opacity-60"
            >
              {diagramLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ImageIcon className="w-3.5 h-3.5" />}
              {diagramLoading ? t.chatDiagramLoading : t.chatDiagram}
            </button>
          )}

          {message.followUp && (
            <div className="mt-3 rounded-xl border border-indigo-400/40 bg-indigo-500/10 px-3 py-2.5">
              <p className="text-[10px] font-bold uppercase tracking-widest text-indigo-300 mb-1">{t.chatQuickCheck}</p>
              <p className="text-white font-medium leading-snug">{message.followUp}</p>
              {isLastTutor && onAnswerByVoice && (
                <button onClick={onAnswerByVoice} className="mt-2 inline-flex items-center gap-1.5 text-xs text-indigo-200 hover:text-white">
                  <Mic className="w-3.5 h-3.5" /> {t.chatAnswerByVoice}
                </button>
              )}
            </div>
          )}
        </div>

        {isLastTutor && (
          <div className="mt-2 flex flex-wrap gap-2">
            {onReplay && (
              <button onClick={onReplay} className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full border border-slate-600 text-slate-300 hover:border-indigo-400 hover:text-white transition">
                <Volume2 className="w-3.5 h-3.5" /> {t.speakReplay}
              </button>
            )}
            {onExplainDifferently && (
              <button onClick={onExplainDifferently} disabled={busy} className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full border border-slate-600 text-slate-300 hover:border-indigo-400 hover:text-white transition disabled:opacity-50">
                <RefreshCcw className="w-3.5 h-3.5" /> {t.chatExplainDiff}
              </button>
            )}
            {onSuggestion && message.suggestions?.map((s) => (
              <button key={s} onClick={() => onSuggestion(s)} disabled={busy} className="text-xs px-3 py-1.5 rounded-full bg-slate-800/70 border border-slate-700 text-slate-300 hover:border-indigo-400 hover:text-white transition disabled:opacity-50">
                {s}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default MessageBubble;
