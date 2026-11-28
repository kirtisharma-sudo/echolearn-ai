import React, { useState } from 'react';
import { Shield, Trash2, X } from 'lucide-react';
import { StudentProfile, TutorLanguage } from '../types';
import { fmt } from '../i18n';

interface ProfileModalProps {
  profile: StudentProfile | null;   // null = first-time onboarding
  translations: any;
  onSave: (p: { name: string; classLevel: number; subject: string; language: TutorLanguage }) => void;
  onClose?: () => void;
  onReset?: () => void;
}

const SUBJECTS: [string, string][] = [
  ['Maths', 'subjMaths'], ['Science', 'subjScience'], ['English', 'subjEnglish'], ['Hindi', 'subjHindi'],
  ['Social Science', 'subjSocial'], ['Computer', 'subjComputer'], ['General', 'subjGeneral'],
];
const LANGS: [TutorLanguage, string][] = [['en', 'langEnglish'], ['hi', 'langHindi'], ['hinglish', 'langHinglish']];

const chip = (on: boolean) =>
  `px-3 py-2 rounded-xl text-sm font-medium border transition ${on ? 'bg-indigo-600 border-indigo-400 text-white' : 'bg-slate-800/70 border-slate-700 text-slate-300 hover:border-indigo-400'}`;

const ProfileModal: React.FC<ProfileModalProps> = ({ profile, translations: t, onSave, onClose, onReset }) => {
  const [name, setName] = useState(profile?.name ?? '');
  const [classLevel, setClassLevel] = useState(profile?.classLevel ?? 6);
  const [subject, setSubject] = useState(profile?.subject ?? 'General');
  const [language, setLanguage] = useState<TutorLanguage>(profile?.language ?? 'en');
  const first = !profile;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label={t.profileTitle}>
      <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto bg-slate-900 border border-slate-700 rounded-3xl p-6 shadow-2xl animate-slide-up">
        <div className="flex items-start justify-between gap-3 mb-1">
          <h2 className="text-2xl font-bold text-white font-montserrat">{first ? t.profileTitle : t.profileEditTitle}</h2>
          {onClose && !first && (
            <button onClick={onClose} aria-label={t.profileClose} className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"><X className="w-5 h-5" /></button>
          )}
        </div>
        <p className="text-sm text-slate-400 mb-5">{t.profileSubtitle}</p>

        <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1" htmlFor="pf-name">{t.profileName}</label>
        <input id="pf-name" value={name} maxLength={30} onChange={(e) => setName(e.target.value)} placeholder={t.profileNamePh}
          className="w-full mb-4 bg-slate-800/70 border border-slate-700 rounded-xl px-4 py-2.5 text-white placeholder:text-slate-600 focus:outline-none focus:border-indigo-400" />

        <p className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">{t.profileClass}</p>
        <div className="grid grid-cols-6 gap-2 mb-4">
          {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
            <button key={n} type="button" aria-pressed={classLevel === n} aria-label={fmt(t.classLabel, { n })} onClick={() => setClassLevel(n)} className={chip(classLevel === n)}>{n}</button>
          ))}
        </div>

        <p className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">{t.profileSubject}</p>
        <div className="flex flex-wrap gap-2 mb-4">
          {SUBJECTS.map(([val, key]) => (
            <button key={val} type="button" aria-pressed={subject === val} onClick={() => setSubject(val)} className={chip(subject === val)}>{t[key]}</button>
          ))}
        </div>

        <p className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">{t.profileLanguage}</p>
        <div className="flex flex-wrap gap-2 mb-5">
          {LANGS.map(([val, key]) => (
            <button key={val} type="button" aria-pressed={language === val} onClick={() => setLanguage(val)} className={chip(language === val)}>{t[key]}</button>
          ))}
        </div>

        <p className="flex gap-2 items-start text-xs text-slate-400 mb-5"><Shield className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />{t.profilePrivacy}</p>

        <button onClick={() => onSave({ name: name.trim(), classLevel, subject, language })}
          className="w-full py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 text-white font-bold hover:opacity-90 transition">
          {first ? t.profileStart : t.profileSave}
        </button>

        {!first && onReset && (
          <button onClick={() => { if (window.confirm(t.profileResetConfirm)) onReset(); }}
            className="mt-4 w-full inline-flex items-center justify-center gap-2 text-sm text-rose-300 hover:text-rose-200">
            <Trash2 className="w-4 h-4" /> {t.profileReset}
          </button>
        )}
      </div>
    </div>
  );
};

export default ProfileModal;
