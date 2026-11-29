import React from 'react';
import { Brain, Lightbulb, Target } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useLearning } from '../store/learningStore';
import { STRATEGY_LABEL, masteryLevel, weeklyActivity } from '../learning/engine';
import { fmt } from '../i18n';
import { ConceptMastery } from '../types';

interface EchoMindProps {
  translations: any;
  onPractise: (topic: string) => void;
}

const LEVEL_KEY = { new: 'mindLevelNew', learning: 'mindLevelLearning', practising: 'mindLevelPractising', strong: 'mindLevelStrong' } as const;
const LEVEL_CLS = { new: 'bg-slate-500', learning: 'bg-amber-500', practising: 'bg-sky-500', strong: 'bg-emerald-500' } as const;
const KIND_KEY = { chat: 'mindActKindChat', speak: 'mindActKindSpeak', check: 'mindActKindCheck', quiz: 'mindActKindQuiz', tool: 'mindActKindTool' } as const;

const EchoMind: React.FC<EchoMindProps> = ({ translations: t, onPractise }) => {
  const { mastery, activity } = useLearning();
  const concepts = (Object.values(mastery) as ConceptMastery[]).sort((a, b) => b.lastSeen - a.lastSeen);
  const needs = concepts.filter((c) => c.attempts > 0 && c.score < 0.5 && (c.lastVerdict === 'incorrect' || c.lastVerdict === 'partially_correct' || c.score < 0.4));
  const misc = concepts.filter((c) => c.misconceptions.length);
  const week = weeklyActivity(activity);
  const hasWeek = week.some((d) => d.activities > 0);
  const recent = [...activity].reverse().slice(0, 8);

  return (
    <div className="w-full max-w-4xl mx-auto space-y-6 animate-fade-in pb-12">
      <div>
        <h2 className="text-2xl font-bold text-white font-montserrat flex items-center gap-2"><Brain className="w-6 h-6 text-purple-400" />{t.navMind}</h2>
        <p className="text-sm text-slate-400">{t.mindSub}</p>
      </div>

      {concepts.length === 0 ? (
        <div className="rounded-2xl border border-slate-700 bg-slate-800/40 p-6 text-slate-300">{t.mindEmpty}</div>
      ) : (
        <>
          <section className="rounded-3xl border border-slate-700/50 bg-slate-800/50 p-5">
            <h3 className="font-bold text-white mb-3 font-montserrat">{t.mindMastery}</h3>
            <ul className="space-y-3">
              {concepts.map((c) => {
                const lvl = masteryLevel(c);
                return (
                  <li key={c.topic + c.subject}>
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="text-slate-100 font-medium truncate">{c.topic}</span>
                      <span className="text-xs text-slate-400 shrink-0">{t[LEVEL_KEY[lvl]]} · {c.attempts ? fmt(t.mindChecks, { c: c.correct, a: c.attempts }) : t.mindNotChecked}</span>
                    </div>
                    <div className="mt-1 h-2 rounded-full bg-slate-700 overflow-hidden" role="progressbar" aria-valuenow={Math.round(c.score * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={c.topic}>
                      <div className={`h-full ${LEVEL_CLS[lvl]} transition-all`} style={{ width: `${Math.round(c.score * 100)}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="rounded-3xl border border-slate-700/50 bg-slate-800/50 p-5">
            <h3 className="font-bold text-white mb-3 font-montserrat flex items-center gap-2"><Target className="w-4 h-4 text-rose-400" />{t.mindNeedsWork}</h3>
            {needs.length === 0 ? <p className="text-sm text-slate-400">{t.mindAllGood}</p> : (
              <ul className="space-y-2">
                {needs.map((c) => (
                  <li key={c.topic} className="flex items-center justify-between gap-3 rounded-xl bg-slate-900/50 border border-slate-700 px-3 py-2">
                    <span className="text-sm text-slate-100 truncate">{c.topic}</span>
                    <button onClick={() => onPractise(c.topic)} className="text-xs px-3 py-1.5 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white shrink-0">{t.mindPractise}</button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {misc.length > 0 && (
            <section className="rounded-3xl border border-slate-700/50 bg-slate-800/50 p-5">
              <h3 className="font-bold text-white mb-3 font-montserrat flex items-center gap-2"><Lightbulb className="w-4 h-4 text-amber-400" />{t.mindMisconceptions}</h3>
              <ul className="space-y-3 text-sm">
                {misc.map((c) => (
                  <li key={c.topic}>
                    <p className="text-slate-100 font-medium">{c.topic}</p>
                    <ul className="list-disc ml-5 text-slate-300">{c.misconceptions.slice(0, 3).map((m, i) => <li key={i}>{m}</li>)}</ul>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {concepts.some((c) => Object.keys(c.strategyOutcomes).length > 0) && (
            <section className="rounded-3xl border border-slate-700/50 bg-slate-800/50 p-5">
              <h3 className="font-bold text-white mb-3 font-montserrat">{t.mindStrategies}</h3>
              <ul className="space-y-2 text-sm">
                {concepts.filter((c) => Object.keys(c.strategyOutcomes).length > 0).map((c) => (
                  <li key={c.topic}>
                    <span className="text-slate-100 font-medium">{c.topic}: </span>
                    <span className="text-slate-300">
                      {Object.entries(c.strategyOutcomes).map(([s, o]) => `${STRATEGY_LABEL[s as keyof typeof STRATEGY_LABEL]} (${fmt(t.mindApproachWorked, { w: o!.worked, t: o!.tried })})`).join(' · ')}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      <section className="rounded-3xl border border-slate-700/50 bg-slate-800/50 p-5">
        <h3 className="font-bold text-white mb-3 font-montserrat">{t.weekTitle}</h3>
        {hasWeek ? (
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={week}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" vertical={false} />
                <XAxis dataKey="day" stroke="#94a3b8" axisLine={false} tickLine={false} interval={0} tick={{ fontSize: 11 }} />
                <YAxis stroke="#94a3b8" axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip contentStyle={{ backgroundColor: '#1e293b', borderColor: '#334155', borderRadius: 12, color: '#fff' }} />
                <Bar dataKey="activities" fill="#6366f1" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : <p className="text-sm text-slate-400">{t.weekEmpty}</p>}
      </section>

      {recent.length > 0 && (
        <section className="rounded-3xl border border-slate-700/50 bg-slate-800/50 p-5">
          <h3 className="font-bold text-white mb-3 font-montserrat">{t.mindActivity}</h3>
          <ul className="space-y-1.5 text-sm text-slate-300">
            {recent.map((a) => (
              <li key={a.id} className="flex justify-between gap-3">
                <span className="truncate"><span className="text-indigo-300">{t[KIND_KEY[a.kind]]}</span>{a.topic ? ` · ${a.topic}` : ''}</span>
                <span className="text-xs text-slate-500 shrink-0">{new Date(a.ts).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="rounded-2xl border border-slate-700/50 bg-slate-900/40 p-4">
        <h3 className="text-sm font-bold text-slate-200">{t.mindHow}</h3>
        <p className="text-xs text-slate-400 mt-1 leading-relaxed">{t.mindHowText}</p>
      </section>
    </div>
  );
};

export default EchoMind;
