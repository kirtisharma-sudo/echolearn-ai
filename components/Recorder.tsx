import React from 'react';
import { Hand, Loader2, Mic, Square } from 'lucide-react';

export type OrbState = 'idle' | 'recording' | 'busy' | 'speaking' | 'disabled';

interface RecorderProps {
  state: OrbState;
  /** 0–1 live input level while recording. */
  level?: number;
  onClick: () => void;
  label: string;
  /** 'md' is the compact dock version used under a scrolling conversation. */
  size?: 'lg' | 'md';
}

/** The big push-to-talk button of EchoSpeak. Tap to start, tap to send; while the tutor speaks it becomes "interrupt". */
const Recorder: React.FC<RecorderProps> = ({ state, level = 0, onClick, label, size = 'lg' }) => {
  const recording = state === 'recording';
  const busy = state === 'busy';
  const speaking = state === 'speaking';
  const disabled = state === 'disabled' || busy;

  const bg = recording
    ? 'from-rose-500 to-red-600 shadow-rose-500/40'
    : speaking
      ? 'from-amber-400 to-orange-500 shadow-amber-500/40'
      : 'from-indigo-500 to-purple-600 shadow-indigo-500/40';

  return (
    <div className={`relative flex items-center justify-center select-none shrink-0 ${size === 'md' ? 'w-28 h-28' : 'w-44 h-44'}`}>
      {recording && (
        <>
          <span className="absolute inset-0 rounded-full bg-rose-500/20 transition-transform duration-100" style={{ transform: `scale(${1 + level * 0.55})` }} aria-hidden />
          <span className="absolute inset-3 rounded-full bg-rose-500/20 animate-ping" aria-hidden />
        </>
      )}
      {speaking && <span className="absolute inset-2 rounded-full bg-amber-400/20 animate-ping" aria-hidden />}
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-label={label}
        aria-pressed={recording}
        data-testid="orb"
        className={`relative ${size === 'md' ? 'w-20 h-20' : 'w-32 h-32'} rounded-full bg-gradient-to-br ${bg} text-white shadow-2xl flex items-center justify-center transition-all duration-200 focus:outline-none focus-visible:ring-4 focus-visible:ring-white/40 ${disabled ? 'opacity-60 cursor-not-allowed' : 'hover:scale-105 active:scale-95'} ${state === 'idle' ? 'animate-orb' : ''}`}
      >
        {busy ? <Loader2 className={`${size === 'md' ? 'w-8 h-8' : 'w-12 h-12'} animate-spin`} /> : recording ? <Square className={`${size === 'md' ? 'w-7 h-7' : 'w-11 h-11'} fill-current`} /> : speaking ? <Hand className={size === 'md' ? 'w-8 h-8' : 'w-12 h-12'} /> : <Mic className={size === 'md' ? 'w-8 h-8' : 'w-12 h-12'} />}
      </button>
    </div>
  );
};

export default Recorder;
