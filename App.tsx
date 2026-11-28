import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Sparkles, Globe, Timer, Home, MessageSquare, Mic2, Brain, LayoutGrid, UserRound, AlertTriangle } from 'lucide-react';
import Dashboard from './components/Dashboard';
import UniversalInput from './components/UniversalInput';
import ResultView from './components/ResultView';
import EchoChat from './components/EchoChat';
import EchoSpeak from './components/EchoSpeak';
import EchoMind from './components/EchoMind';
import ProfileModal from './components/ProfileModal';
import { Logo } from './components/Logo';
import { generateStudyHelp } from './services/geminiService';
import { getHealth, describeError } from './services/api';
import { stopSpeaking } from './services/speech';
import { getTranslations } from './i18n';
import { useTutor } from './hooks/useTutor';
import { useLearning, saveProfile, recordToolUse, resetAllData } from './store/learningStore';
import { AppState, StudyFeature, StudyMode, StudyResponse, AppLanguage } from './types';

type Health = 'checking' | 'ready' | 'no-ai' | 'down';

const App: React.FC = () => {
  const [appState, setAppState] = useState<AppState>(AppState.DASHBOARD);
  const [mode, setMode] = useState<StudyMode>(StudyMode.TUTOR);
  const [feature, setFeature] = useState<StudyFeature | null>(null);
  const [resultData, setResultData] = useState<StudyResponse | null>(null);
  const [language, setLanguage] = useState<AppLanguage>(AppLanguage.ENGLISH);
  const [langOpen, setLangOpen] = useState(false);
  const [focusSeconds, setFocusSeconds] = useState(0);
  const [health, setHealth] = useState<Health>('checking');
  const [editingProfile, setEditingProfile] = useState(false);
  const [toolError, setToolError] = useState<string | null>(null);

  const { profile } = useLearning();
  const tutor = useTutor();
  const t = useMemo(() => getTranslations(language), [language]);
  const aiReady = health === 'ready' || health === 'checking';

  useEffect(() => {
    const ctrl = new AbortController();
    getHealth(ctrl.signal)
      .then((h) => setHealth(h.aiConfigured ? 'ready' : 'no-ai'))
      .catch((e) => { if (!ctrl.signal.aborted) setHealth('down'); void e; });
    return () => ctrl.abort();
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setFocusSeconds((p) => p + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  const formatTime = (total: number) => {
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const mm = m.toString().padStart(2, '0');
    const ss = s.toString().padStart(2, '0');
    return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
  };

  const go = useCallback((state: AppState) => {
    stopSpeaking();
    setToolError(null);
    setAppState(state);
    if (state !== AppState.INPUT && state !== AppState.PROCESSING && state !== AppState.RESULT) {
      setFeature(null);
      setResultData(null);
    }
  }, []);

  const handleFeatureSelect = (f: StudyFeature) => {
    setFeature(f);
    go(AppState.INPUT);
    setFeature(f);
  };

  const handleSubmit = async (text: string, blob?: Blob) => {
    if (!feature) return;
    setToolError(null);
    setAppState(AppState.PROCESSING);
    try {
      const minutes = Math.floor(focusSeconds / 60);
      const response = await generateStudyHelp(feature, mode, language, text, blob, minutes, profile);
      recordToolUse(feature, text.slice(0, 60));
      setResultData(response);
      setAppState(AppState.RESULT);
    } catch (error) {
      console.error(error);
      setToolError(describeError(error));
      setAppState(AppState.INPUT);
    }
  };

  const toolTitles: Record<string, string> = {
    [StudyFeature.EXPLAIN]: t.featureExplainTitle,
    [StudyFeature.NOTES]: t.featureNotesTitle,
    [StudyFeature.QUIZ]: t.featureQuizTitle,
    [StudyFeature.SOLVER]: t.featureSolverTitle,
    [StudyFeature.ECHOSPEAK]: t.featureOralTitle,
    [StudyFeature.FLASHCARDS]: t.featureFlashcardsTitle,
    [StudyFeature.DOUBT_SOLVER]: t.featureDoubtTitle,
    [StudyFeature.MOOD_BOOSTER]: t.featureMoodTitle,
  };
  const featureTitle = feature ? toolTitles[feature] ?? '' : '';
  const placeholder = feature === StudyFeature.MOOD_BOOSTER ? t.inputMoodPlaceholder || 'How are you feeling?' : t.inputPlaceholder;

  const openExperience = (v: 'CHAT' | 'SPEAK' | 'MIND') => go(AppState[v]);

  const renderContent = () => {
    switch (appState) {
      case AppState.DASHBOARD:
        return <Dashboard onSelectFeature={handleFeatureSelect} currentMode={mode} onSelectMode={setMode} translations={t} onOpen={openExperience} aiReady={aiReady} />;
      case AppState.CHAT:
        return profile ? <EchoChat tutor={tutor} profile={profile} translations={t} aiReady={aiReady} onSwitchToVoice={() => go(AppState.SPEAK)} /> : null;
      case AppState.SPEAK:
        return profile ? <EchoSpeak tutor={tutor} profile={profile} translations={t} aiReady={aiReady} onSwitchToChat={() => go(AppState.CHAT)} /> : null;
      case AppState.MIND:
        return <EchoMind translations={t} onPractise={(topic) => { go(AppState.CHAT); void tutor.startTopic(topic, 'text'); }} />;
      case AppState.INPUT:
      case AppState.PROCESSING:
        return (
          <>
            {toolError && (
              <div className="max-w-3xl mx-auto w-full mb-4 flex gap-2 items-start rounded-xl border border-rose-500/40 bg-rose-500/10 text-rose-100 text-sm px-3 py-2" role="alert">
                <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" /> <span>{toolError}</span>
              </div>
            )}
            <UniversalInput
              featureTitle={featureTitle}
              isProcessing={appState === AppState.PROCESSING}
              onSubmit={handleSubmit}
              onCancel={() => go(AppState.DASHBOARD)}
              translations={t}
              customPlaceholder={placeholder}
            />
          </>
        );
      case AppState.RESULT:
        return resultData ? <ResultView data={resultData} onBack={() => go(AppState.DASHBOARD)} translations={t} /> : null;
      default:
        return null;
    }
  };

  const nav: { state: AppState; label: string; icon: React.ReactNode; active: boolean }[] = [
    { state: AppState.DASHBOARD, label: t.navHome, icon: <Home className="w-5 h-5" />, active: appState === AppState.DASHBOARD },
    { state: AppState.CHAT, label: t.navChat, icon: <MessageSquare className="w-5 h-5" />, active: appState === AppState.CHAT },
    { state: AppState.SPEAK, label: t.navSpeak, icon: <Mic2 className="w-5 h-5" />, active: appState === AppState.SPEAK },
    { state: AppState.MIND, label: t.navMind, icon: <Brain className="w-5 h-5" />, active: appState === AppState.MIND },
    { state: AppState.INPUT, label: t.navTools, icon: <LayoutGrid className="w-5 h-5" />, active: [AppState.INPUT, AppState.PROCESSING, AppState.RESULT].includes(appState) },
  ];
  const navClick = (s: AppState) => {
    if (s === AppState.INPUT) { go(AppState.DASHBOARD); setTimeout(() => document.getElementById('tools')?.scrollIntoView({ behavior: 'smooth' }), 50); }
    else go(s);
  };

  return (
    <div className="min-h-screen text-slate-100 selection:bg-indigo-500 selection:text-white font-poppins relative">
      <div className="aurora-bg">
        <div className="aurora-blob blob-1"></div>
        <div className="aurora-blob blob-2"></div>
        <div className="aurora-blob blob-3"></div>
      </div>

      <div className="relative z-10 flex flex-col min-h-screen">
        <header className="w-full border-b border-white/10 bg-slate-900/40 backdrop-blur-xl sticky top-0 z-40">
          <div className="max-w-6xl mx-auto px-4 h-16 md:h-20 flex items-center justify-between gap-3">
            <div className="flex items-center gap-6 min-w-0">
              <button className="flex items-center gap-3 group" onClick={() => go(AppState.DASHBOARD)} aria-label="EchoLearn home">
                <div className="bg-gradient-to-br from-indigo-500/20 to-purple-600/20 p-2 rounded-xl border border-white/5 transition-transform group-hover:scale-105">
                  <Logo className="w-8 h-8" />
                </div>
                <div className="text-left">
                  <h1 className="text-xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-white to-slate-300 font-montserrat tracking-tight">EchoLearn</h1>
                  <p className="hidden sm:block text-[10px] text-slate-400 uppercase tracking-widest font-semibold">AI Study Companion</p>
                </div>
              </button>

              <nav className="hidden md:flex items-center gap-1" aria-label="Main">
                {nav.map((n) => (
                  <button key={n.label} onClick={() => navClick(n.state)} aria-current={n.active ? 'page' : undefined}
                    className={`px-3 py-2 rounded-xl text-sm font-medium transition ${n.active ? 'bg-indigo-600/30 text-white border border-indigo-500/40' : 'text-slate-400 hover:text-white hover:bg-white/5 border border-transparent'}`}>
                    {n.label}
                  </button>
                ))}
              </nav>
            </div>

            <div className="flex items-center gap-2 sm:gap-3">
              <div className="hidden lg:flex items-center gap-2 bg-slate-800/40 border border-slate-700/50 px-3 py-1.5 rounded-lg">
                <Timer className="w-4 h-4 text-emerald-400" />
                <div className="flex flex-col">
                  <span className="text-[9px] text-slate-400 uppercase font-bold leading-none">{t.focusTime || 'Focus Time'}</span>
                  <span className="text-sm font-mono text-white font-medium leading-none mt-0.5">{formatTime(focusSeconds)}</span>
                </div>
              </div>
              <span className="hidden xl:inline-flex items-center gap-2 px-3 py-1 bg-purple-500/10 border border-purple-500/20 rounded-full text-purple-200 text-xs font-medium">
                <Sparkles className="w-3 h-3" /> {mode}
              </span>

              <div className="relative">
                <button onClick={() => setLangOpen((v) => !v)} aria-haspopup="listbox" aria-expanded={langOpen}
                  className="flex items-center gap-2 px-3 py-1.5 bg-slate-800/50 hover:bg-slate-700/50 border border-white/10 rounded-full text-slate-300 text-xs font-medium transition">
                  <Globe className="w-3 h-3" /> {language}
                </button>
                {langOpen && (
                  <div className="absolute right-0 top-full mt-2 w-36 bg-slate-800/95 backdrop-blur-xl border border-slate-700 rounded-xl shadow-xl overflow-hidden z-50" role="listbox">
                    {[AppLanguage.ENGLISH, AppLanguage.HINDI, ...Object.values(AppLanguage).filter((l) => l !== AppLanguage.ENGLISH && l !== AppLanguage.HINDI)].map((lang) => (
                      <button key={lang} role="option" aria-selected={language === lang} onClick={() => { setLanguage(lang); setLangOpen(false); }}
                        className={`w-full text-left px-4 py-2 text-xs hover:bg-white/10 ${language === lang ? 'text-indigo-400 font-bold' : 'text-slate-400'}`}>
                        {lang}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <button onClick={() => setEditingProfile(true)} aria-label={t.navProfile} title={t.navProfile}
                className="p-2 rounded-full bg-slate-800/50 hover:bg-slate-700/50 border border-white/10 text-slate-300">
                <UserRound className="w-4 h-4" />
              </button>
            </div>
          </div>
        </header>

        {health === 'down' && (
          <div className="bg-rose-500/15 border-b border-rose-500/30 text-rose-100 text-sm px-4 py-2 text-center" role="alert">{t.serverDown}</div>
        )}

        <main className="flex-1 flex flex-col p-4 md:p-8 pb-24 md:pb-8">{renderContent()}</main>

        <footer className="hidden md:block w-full border-t border-white/10 py-6 text-center text-slate-500 text-sm font-light backdrop-blur-sm bg-slate-900/30">
          <p>© {new Date().getFullYear()} EchoLearn. AI answers can be wrong — check important facts.</p>
        </footer>

        <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-slate-900/95 backdrop-blur-xl border-t border-white/10 flex" aria-label="Main">
          {nav.map((n) => (
            <button key={n.label} onClick={() => navClick(n.state)} aria-current={n.active ? 'page' : undefined}
              className={`flex-1 flex flex-col items-center gap-0.5 py-2 text-[10px] ${n.active ? 'text-indigo-300' : 'text-slate-500'}`}>
              {n.icon}<span className="truncate max-w-full px-1">{n.label}</span>
            </button>
          ))}
        </nav>
      </div>

      {(!profile || editingProfile) && (
        <ProfileModal
          profile={profile}
          translations={t}
          onClose={() => setEditingProfile(false)}
          onSave={(p) => { saveProfile(p); setEditingProfile(false); }}
          onReset={() => { resetAllData(); setEditingProfile(false); go(AppState.DASHBOARD); }}
        />
      )}
    </div>
  );
};

export default App;
