import React from 'react';
import { CheckCircle2, CircleDashed, HelpCircle, Lightbulb, RefreshCcw, XCircle } from 'lucide-react';
import { Evaluation, TeachingStrategy } from '../types';
import { STRATEGY_LABEL } from '../learning/engine';
import { fmt } from '../i18n';

interface AnalysisViewProps {
  evaluation: Evaluation;
  /** Strategy used for this reply, and the one used before (to show "new approach"). */
  strategy?: TeachingStrategy;
  previousStrategy?: TeachingStrategy;
  translations: any;
}

/**
 * EchoMind's feedback on the student's last answer: the verdict, a possible misunderstanding (worded
 * as a possibility, never as an accusation) and – when it happened – the switch to a new teaching approach.
 */
const AnalysisView: React.FC<AnalysisViewProps> = ({ evaluation, strategy, previousStrategy, translations: t }) => {
  const { verdict, misconception, whatTheyGotRight } = evaluation;
  if (verdict === 'none') return null;

  const style = {
    correct: { cls: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200', icon: <CheckCircle2 className="w-4 h-4" />, label: t.evalCorrect },
    partially_correct: { cls: 'border-amber-500/40 bg-amber-500/10 text-amber-200', icon: <CircleDashed className="w-4 h-4" />, label: t.evalPartial },
    incorrect: { cls: 'border-rose-500/40 bg-rose-500/10 text-rose-200', icon: <XCircle className="w-4 h-4" />, label: t.evalIncorrect },
    unclear: { cls: 'border-slate-500/40 bg-slate-500/10 text-slate-200', icon: <HelpCircle className="w-4 h-4" />, label: t.evalUnclear },
  }[verdict];
  if (!style) return null;

  const switched = !!strategy && !!previousStrategy && strategy !== previousStrategy && (verdict === 'incorrect' || verdict === 'partially_correct');

  return (
    <div className={`mb-3 rounded-xl border px-3 py-2 text-sm ${style.cls}`} role="status">
      <div className="flex items-center gap-2 font-semibold">
        {style.icon}
        <span>{style.label}</span>
      </div>
      {whatTheyGotRight && verdict !== 'unclear' && <p className="mt-1 text-xs opacity-90">✔ {whatTheyGotRight}</p>}
      {misconception && (
        <p className="mt-1 text-xs flex gap-1.5 items-start opacity-95">
          <Lightbulb className="w-3.5 h-3.5 mt-0.5 shrink-0" />
          <span><span className="font-semibold">{t.evalMisconception}:</span> {misconception}</span>
        </p>
      )}
      {switched && strategy && (
        <p className="mt-1 text-xs flex gap-1.5 items-center opacity-95">
          <RefreshCcw className="w-3.5 h-3.5 shrink-0" />
          {fmt(t.evalNewApproach, { strategy: STRATEGY_LABEL[strategy] })}
        </p>
      )}
    </div>
  );
};

export default AnalysisView;
