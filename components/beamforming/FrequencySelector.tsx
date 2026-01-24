import React from 'react';
import { GitMerge } from 'lucide-react';

interface FrequencySelectorProps {
  frequencies: number[];
  selectedFrequency: number;
  onSelect: (freq: number) => void;
  comparisonMode?: boolean;
  onComparisonToggle?: () => void;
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
  onComparisonToggle
}) => {
  return (
    <div className="flex items-center gap-3 flex-wrap">
      <div className="flex items-center gap-2">
        {frequencies.map(freq => (
          <button
            key={freq}
            onClick={() => onSelect(freq)}
            className={`
              px-4 py-2 rounded-lg font-bold text-sm uppercase tracking-wider
              transition-all duration-200 border
              ${selectedFrequency === freq
                ? 'bg-cyan-500/30 border-cyan-500/60 text-cyan-300 shadow-[0_0_15px_rgba(6,182,212,0.3)]'
                : 'bg-slate-800/40 border-white/10 text-slate-400 hover:bg-slate-700/40 hover:border-white/20 hover:text-white'
              }
            `}
          >
            {formatFrequency(freq)}
          </button>
        ))}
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
          <GitMerge size={16} />
          Comparar
        </button>
      )}
    </div>
  );
};
