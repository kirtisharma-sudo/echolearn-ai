import React, { useState } from 'react';
import { StudyFeature, StudyMode, Badge } from '../types';
import { useLearning, setTodos, newId } from '../store/learningStore';
import { computeStats, computeBadges, weeklyActivity } from '../learning/engine';
import { fmt } from '../i18n';
import { MessageSquare, Brain, BookOpen, BrainCircuit, FileText, Calculator, Flame, Clock, Mic2, Layers, HelpCircle, TrendingUp, ListTodo, Award, Zap, Star, Crown, Plus, Trash2, CheckCircle2, Circle, Smile } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { Logo } from './Logo';

interface DashboardProps {
  onSelectFeature: (feature: StudyFeature) => void;
  currentMode: StudyMode;
  onSelectMode: (mode: StudyMode) => void;
  translations: any;
  onOpen: (view: 'CHAT' | 'SPEAK' | 'MIND') => void;
  aiReady: boolean;
}

const Dashboard: React.FC<DashboardProps> = ({ onSelectFeature, currentMode, onSelectMode, translations, onOpen, aiReady }) => {
  const t = translations;
  const { profile, mastery, activity, todos } = useLearning();
  const stats = computeStats(activity, mastery);
  const earned = computeBadges(activity, mastery);
  const week = weeklyActivity(activity);
  const hasWeek = week.some((d) => d.activities > 0);
  const [newTodo, setNewTodo] = useState('');

  const addTodo = () => {
    if (newTodo.trim()) {
      setTodos([...todos, { id: newId(), text: newTodo.trim().slice(0, 120), completed: false }]);
      setNewTodo('');
    }
  };
  const toggleTodo = (id: string) => setTodos(todos.map((x) => (x.id === id ? { ...x, completed: !x.completed } : x)));
  const deleteTodo = (id: string) => setTodos(todos.filter((x) => x.id !== id));

  const badges: Badge[] = [
    { id: 'first', name: t.badgeFirst, desc: t.badgeFirstDesc, icon: 'Star', unlocked: earned.first },
    { id: 'voice', name: t.badgeVoice, desc: t.badgeVoiceDesc, icon: 'Mic', unlocked: earned.voice },
    { id: 'cracker', name: t.badgeCracker, desc: t.badgeCrackerDesc, icon: 'Crown', unlocked: earned.cracker },
    { id: 'streak', name: t.badgeStreak || 'Streak Master', desc: t.badgeStreakDesc, icon: 'Zap', unlocked: earned.streak },
    { id: 'quiz', name: t.badgeQuiz || 'Quiz Wizard', desc: t.badgeQuizDesc, icon: 'Star', unlocked: earned.quiz },
    { id: 'early', name: t.badgeEarly || 'Early Bird', desc: t.badgeEarlyDesc, icon: 'Award', unlocked: earned.early },
  ];

  const features = [
    {
      id: StudyFeature.EXPLAIN,
      title: t.featureExplainTitle || 'Concept Explanations',
      desc: t.featureExplainDesc || 'Smart summaries & examples.',
      icon: <BookOpen className="w-8 h-8 text-blue-400" />,
      color: 'hover:border-blue-500/50 hover:bg-blue-500/10'
    },
    {
      id: StudyFeature.NOTES,
      title: t.featureNotesTitle || 'Notes Mode',
      desc: t.featureNotesDesc || 'Bullet points & formula sheets.',
      icon: <FileText className="w-8 h-8 text-emerald-400" />,
      color: 'hover:border-emerald-500/50 hover:bg-emerald-500/10'
    },
    {
      id: StudyFeature.FLASHCARDS,
      title: t.featureFlashcardsTitle || 'Flashcard Generator',
      desc: t.featureFlashcardsDesc || 'Generate cards for quick revision.',
      icon: <Layers className="w-8 h-8 text-cyan-400" />,
      color: 'hover:border-cyan-500/50 hover:bg-cyan-500/10'
    },
    {
      id: StudyFeature.QUIZ,
      title: t.featureQuizTitle || 'Quiz Generator',
      desc: t.featureQuizDesc || 'MCQs to test mastery.',
      icon: <BrainCircuit className="w-8 h-8 text-purple-400" />,
      color: 'hover:border-purple-500/50 hover:bg-purple-500/10'
    },
    {
      id: StudyFeature.DOUBT_SOLVER,
      title: t.featureDoubtTitle || 'Doubt Solver',
      desc: t.featureDoubtDesc || 'Clear specific questions instantly.',
      icon: <HelpCircle className="w-8 h-8 text-rose-400" />,
      color: 'hover:border-rose-500/50 hover:bg-rose-500/10'
    },
    {
      id: StudyFeature.ECHOSPEAK,
      title: t.featureOralTitle || 'Oral Answer Evaluator',
      desc: t.featureEchoSpeakDesc || 'Oral answer feedback & scoring.',
      icon: <Mic2 className="w-8 h-8 text-pink-400" />,
      color: 'hover:border-pink-500/50 hover:bg-pink-500/10'
    },
    {
      id: StudyFeature.SOLVER,
      title: t.featureSolverTitle || 'Numerical Solver',
      desc: t.featureSolverDesc || 'Step-by-step math help.',
      icon: <Calculator className="w-8 h-8 text-orange-400" />,
      color: 'hover:border-orange-500/50 hover:bg-orange-500/10'
    },
    {
      id: StudyFeature.MOOD_BOOSTER,
      title: t.featureMoodTitle || 'Mood Booster AI',
      desc: t.featureMoodDesc || 'Bored? Get jokes, facts & break tips.',
      icon: <Smile className="w-8 h-8 text-yellow-400" />,
      color: 'hover:border-yellow-500/50 hover:bg-yellow-500/10'
    }
  ];

  const modes = [
    { id: StudyMode.TUTOR, label: t.modeTutor || '👨‍🏫 Tutor', desc: 'Detailed' },
    { id: StudyMode.FRIEND, label: t.modeFriend || '🤜🤛 Friend', desc: 'Casual' },
    { id: StudyMode.EXAM, label: t.modeExam || '📝 Exam', desc: 'Strict' },
    { id: StudyMode.FUN, label: t.modeFun || '🎉 Fun', desc: 'Jokes' },
  ];

  const getBadgeIcon = (name: string) => {
    switch (name) {
      case 'Zap': return <Zap className="w-6 h-6" />;
      case 'Star': return <Star className="w-6 h-6" />;
      case 'Award': return <Award className="w-6 h-6" />;
      case 'Crown': return <Crown className="w-6 h-6" />;
      case 'Mic': return <Mic2 className="w-6 h-6" />;
      default: return <Award className="w-6 h-6" />;
    }
  };

  return (
    <div className="w-full max-w-6xl mx-auto space-y-8 animate-fade-in pb-12">
      
      {/* Welcome & Stats */}
      <div className="flex flex-col lg:flex-row justify-between lg:items-end gap-6">
        <div className="flex items-center gap-4">
          <div className="bg-slate-800/50 p-4 rounded-3xl border border-white/10 shadow-2xl backdrop-blur-sm"><Logo className="w-16 h-16" /></div>
          <div>
            <h2 className="text-3xl font-bold text-white mb-1 font-montserrat">{profile?.name ? fmt(t.homeHello, { name: profile.name }) : t.homeHelloAnon}</h2>
            <p className="text-slate-400 text-sm max-w-md">{t.homeTagline}</p>
            <div className="flex items-center gap-3 mt-2">
              <span className="bg-indigo-600/30 text-indigo-300 border border-indigo-500/30 text-xs px-2 py-1 rounded-md font-bold uppercase tracking-wide">{t.level || 'Level'} {stats.level}</span>
              <div className="w-32 h-2 bg-slate-700 rounded-full overflow-hidden">
                <div className="h-full bg-gradient-to-r from-indigo-500 to-purple-500" style={{ width: `${Math.min(100, ((stats.xp - stats.levelStartXp) / (stats.nextLevelXp - stats.levelStartXp)) * 100)}%` }} />
              </div>
              <span className="text-xs text-slate-400 font-mono">{stats.xp}/{stats.nextLevelXp} {t.statXP}</span>
            </div>
          </div>
        </div>
        <div className="flex gap-3 flex-wrap">
          <div className="bg-slate-800/50 px-4 py-3 rounded-2xl border border-slate-700 flex items-center gap-3">
            <Flame className="w-6 h-6 text-orange-500" />
            <div><p className="text-[10px] text-slate-500 uppercase font-bold tracking-wider">{t.statStreak}</p><p className="text-white font-bold text-lg">{stats.streak}</p></div>
          </div>
          <div className="bg-slate-800/50 px-4 py-3 rounded-2xl border border-slate-700 flex items-center gap-3">
            <Brain className="w-6 h-6 text-purple-400" />
            <div><p className="text-[10px] text-slate-500 uppercase font-bold tracking-wider">{t.statConcepts}</p><p className="text-white font-bold text-lg">{stats.conceptsSeen}</p></div>
          </div>
          <div className="bg-slate-800/50 px-4 py-3 rounded-2xl border border-slate-700 flex items-center gap-3">
            <TrendingUp className="w-6 h-6 text-emerald-400" />
            <div><p className="text-[10px] text-slate-500 uppercase font-bold tracking-wider">{t.statAccuracy}</p><p className="text-white font-bold text-lg">{stats.accuracy === null ? '—' : `${stats.accuracy}%`}</p></div>
          </div>
        </div>
      </div>
      {stats.tutorTurns === 0 && stats.xp === 0 && <p className="text-xs text-slate-500 -mt-4">{t.homeEmptyStats}</p>}
      {!aiReady && <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-100 text-sm px-3 py-2" role="alert">{t.aiOffline}</div>}

      {/* The three experiences */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {([
          { id: 'CHAT', title: t.navChat, desc: t.homeChatDesc, icon: <MessageSquare className="w-8 h-8 text-indigo-400" />, cls: 'hover:border-indigo-500/60' },
          { id: 'SPEAK', title: t.navSpeak, desc: t.homeSpeakDesc, icon: <Mic2 className="w-8 h-8 text-pink-400" />, cls: 'hover:border-pink-500/60' },
          { id: 'MIND', title: t.navMind, desc: t.homeMindDesc, icon: <Brain className="w-8 h-8 text-purple-400" />, cls: 'hover:border-purple-500/60' },
        ] as const).map((c) => (
          <button key={c.id} onClick={() => onOpen(c.id)} className={`p-6 text-left bg-gradient-to-br from-slate-800/80 to-slate-900/80 border border-slate-700/60 rounded-3xl transition hover:-translate-y-1 hover:shadow-2xl ${c.cls}`}>
            <div className="p-3 bg-slate-900/80 rounded-2xl w-fit mb-4">{c.icon}</div>
            <h3 className="text-xl font-bold text-white font-montserrat">{c.title}</h3>
            <p className="text-slate-400 text-sm mt-1 leading-relaxed">{c.desc}</p>
            <span className="mt-3 inline-block text-xs font-semibold text-indigo-300">{t.homeOpen} →</span>
          </button>
        ))}
      </div>
      {stats.lastTopic ? (
        <button onClick={() => onOpen('CHAT')} className="w-full text-left rounded-2xl border border-indigo-500/30 bg-indigo-500/10 px-4 py-3 text-indigo-100 hover:bg-indigo-500/20 transition"><Clock className="w-4 h-4 inline mr-2" />{fmt(t.homeContinue, { topic: stats.lastTopic })}</button>
      ) : (
        <button onClick={() => onOpen('CHAT')} className="w-full text-left rounded-2xl border border-indigo-500/30 bg-indigo-500/10 px-4 py-3 text-indigo-100 hover:bg-indigo-500/20 transition">{t.homeStart} →</button>
      )}

      <h3 id="tools" className="text-xl font-bold text-white font-montserrat scroll-mt-24">{t.homeTools}</h3>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-slate-800/40 backdrop-blur-lg border border-slate-700/50 rounded-3xl p-6">
            <h3 className="text-lg font-bold text-white flex items-center gap-2 font-montserrat mb-4"><TrendingUp className="w-5 h-5 text-emerald-400" />{t.weekTitle}</h3>
            {hasWeek ? (
              <div className="h-52 w-full">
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
          </div>

          {/* Mode Selector */}
          <div className="bg-slate-800/40 backdrop-blur-md p-2 rounded-2xl flex overflow-x-auto border border-slate-700/50 gap-2">
            {modes.map((m) => (
              <button
                key={m.id}
                onClick={() => onSelectMode(m.id)}
                className={`flex-1 min-w-[100px] py-3 px-4 rounded-xl text-sm font-medium transition-all duration-300 flex flex-col items-center justify-center gap-1 ${
                  currentMode === m.id 
                  ? 'bg-gradient-to-br from-indigo-600 to-purple-600 text-white shadow-lg shadow-indigo-500/25 scale-[1.02]' 
                  : 'bg-slate-800/50 text-slate-400 hover:text-white hover:bg-slate-700/50'
                }`}
              >
                <span className="text-base font-bold">{m.label}</span>
                <span className="text-[10px] opacity-80 font-normal uppercase tracking-wider">{m.desc}</span>
              </button>
            ))}
          </div>

          {/* Feature Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {features.map((f) => (
              <button
                key={f.id}
                onClick={() => onSelectFeature(f.id)}
                className={`p-6 bg-slate-800/60 backdrop-blur-lg border border-slate-700/50 rounded-3xl text-left transition-all duration-300 group hover:shadow-2xl hover:shadow-indigo-500/10 hover:-translate-y-1 ${f.color}`}
              >
                <div className="flex items-start justify-between mb-4">
                  <div className="p-3 bg-slate-900/80 rounded-2xl group-hover:scale-110 transition-transform duration-300 shadow-inner">
                    {f.icon}
                  </div>
                </div>
                <h3 className="text-lg font-bold text-white mb-1 group-hover:text-indigo-400 transition-colors font-montserrat">{f.title}</h3>
                <p className="text-slate-400 text-sm leading-relaxed">{f.desc}</p>
              </button>
            ))}
          </div>
        </div>

        {/* Right Column: Gamification Sidebar */}
        <div className="space-y-6">
          
          {/* To-Do List Tracker (Replaces Leaderboard) */}
          <div className="bg-slate-800/60 backdrop-blur-md border border-slate-700/50 rounded-3xl p-6 flex flex-col h-fit min-h-[300px]">
             <div className="flex items-center gap-2 mb-4">
                <ListTodo className="w-5 h-5 text-emerald-400" />
                <h3 className="text-lg font-bold text-white font-montserrat">{t.todoTitle || "Study Plan"}</h3>
             </div>
             
             {/* List */}
             <div className="space-y-2 mb-4 flex-1">
               {todos.map((todo) => (
                 <div key={todo.id} className="group flex items-center justify-between p-3 rounded-xl bg-slate-900/40 border border-slate-700/50 hover:border-indigo-500/30 transition-all">
                    <div className="flex items-center gap-3 overflow-hidden">
                       <button onClick={() => toggleTodo(todo.id)} className="shrink-0 transition-transform active:scale-90">
                          {todo.completed ? (
                            <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                          ) : (
                            <Circle className="w-5 h-5 text-slate-500 hover:text-indigo-400" />
                          )}
                       </button>
                       <span className={`text-sm font-medium truncate ${todo.completed ? 'text-slate-500 line-through' : 'text-slate-200'}`}>
                         {todo.text}
                       </span>
                    </div>
                    <button 
                      onClick={() => deleteTodo(todo.id)} 
                      className="opacity-0 group-hover:opacity-100 text-slate-500 hover:text-red-400 transition-all"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                 </div>
               ))}
               {todos.length === 0 && (
                 <p className="text-center text-slate-500 text-sm py-4 italic">{t.noTasks}</p>
               )}
             </div>

             {/* Input */}
             <div className="flex items-center gap-2 mt-auto">
               <input 
                 type="text" 
                 value={newTodo}
                 onChange={(e) => setNewTodo(e.target.value)}
                 onKeyDown={(e) => e.key === 'Enter' && addTodo()}
                 placeholder={t.addTodoPlaceholder || "Add a task..."}
                 className="flex-1 min-w-0 bg-slate-900/60 border border-slate-700 rounded-xl px-4 py-2 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:ring-1 focus:ring-indigo-500"
               />
               <button 
                 onClick={addTodo}
                 className="shrink-0 p-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl transition-colors shadow-lg shadow-indigo-500/20" aria-label="Add task"
               >
                 <Plus className="w-5 h-5" />
               </button>
             </div>
          </div>

          {/* Badges Card */}
          <div className="bg-slate-800/60 backdrop-blur-md border border-slate-700/50 rounded-3xl p-6">
            <div className="flex items-center gap-2 mb-4">
               <Award className="w-5 h-5 text-purple-400" />
               <h3 className="text-lg font-bold text-white font-montserrat">{t.badgesTitle || "Achievements"}</h3>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {badges.map((badge) => (
                <div key={badge.id} className={`p-3 rounded-xl border flex flex-col items-center text-center gap-2 transition-all ${badge.unlocked ? 'bg-gradient-to-b from-slate-800 to-slate-900 border-indigo-500/30' : 'bg-slate-900/50 border-slate-800 opacity-50 grayscale'}`}>
                   <div className={`p-2 rounded-full ${badge.unlocked ? 'bg-indigo-500/20 text-indigo-400' : 'bg-slate-800 text-slate-600'}`}>
                      {getBadgeIcon(badge.icon)}
                   </div>
                   <div>
                     <p className="text-xs font-bold text-white leading-tight">{badge.name}</p>
                     <p className="text-[10px] text-slate-500 mt-1">{badge.desc}</p>
                   </div>
                </div>
              ))}
            </div>
          </div>

        </div>
      </div>
    </div>
  );
};

export default Dashboard;