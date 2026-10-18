import React from 'react';
import { GitMerge, Lock } from 'lucide-react';

interface FrequencySelectorProps {
  frequencies: number[];
  selectedFrequency: number;
  onSelect: (freq: number) => void;
  comparisonMode?: boolean;
  onComparisonToggle?: () => void;
  /** Bandas no incluidas en el plan (se muestran con candado; al pulsarlas el padre abre el paywall). */
  isLocked?: (freq: number) => boolean;
  comparisonLocked?: boolean;
}

const formatFrequency = (freq: number): string => {
  if (freq >= 1000) {
    return `${freq / 1000}kHz`;
  }
  return `${freq}Hz`;
};

export const FrequencySelector: React.FC<FrequencySelectorProps> = ({
  frequencies,
  selectedFrequency,
  onSelect,
  comparisonMode = false,
  onComparisonToggle,
  isLocked,
  comparisonLocked = false
}) => {
  const anyLocked = !!isLocked && frequencies.some(isLocked);
  return (
    <div className="flex items-center gap-3 flex-wrap">
      <div className="flex items-center gap-2 flex-wrap">
        {frequencies.map(freq => {
          const locked = !!isLocked?.(freq);
          return (
            <button
              key={freq}
              onClick={() => onSelect(freq)}
              aria-label={locked ? `${formatFrequency(freq)} (incluida en Pro)` : formatFrequency(freq)}
              title={locked ? 'Banda incluida en Pro' : undefined}
              className={`
                px-4 py-2 rounded-lg font-bold text-sm uppercase tracking-wider
                transition-all duration-200 border flex items-center gap-1.5
                ${selectedFrequency === freq
                  ? 'bg-cyan-500/30 border-cyan-500/60 text-cyan-300 shadow-[0_0_15px_rgba(6,182,212,0.3)]'
                  : locked
                    ? 'bg-slate-900/40 border-white/5 text-slate-600 hover:border-cyan-500/30 hover:text-slate-400'
                    : 'bg-slate-800/40 border-white/10 text-slate-400 hover:bg-slate-700/40 hover:border-white/20 hover:text-white'
                }
              `}
            >
              {locked && <Lock size={12} aria-hidden="true" />}
              {formatFrequency(freq)}
            </button>
          );
        })}
      </div>

      {onComparisonToggle && (
        <button
          onClick={onComparisonToggle}
          className={`
            px-4 py-2 rounded-lg font-bold text-sm uppercase tracking-wider
            transition-all duration-200 border flex items-center gap-2
            ${comparisonMode
              ? 'bg-purple-500/30 border-purple-500/60 text-purple-300 shadow-[0_0_15px_rgba(168,85,247,0.3)]'
              : 'bg-slate-800/40 border-white/10 text-slate-400 hover:bg-slate-700/40 hover:border-white/20 hover:text-white'
            }
          `}
        >
          {comparisonLocked ? <Lock size={14} aria-hidden="true" /> : <GitMerge size={16} />}
          Comparar
        </button>
      )}

      {anyLocked && (
        <span className="text-[10px] text-slate-500">Plan Gratis: banda de 1 kHz · el resto, con Pro</span>
      )}
    </div>
  );
};
