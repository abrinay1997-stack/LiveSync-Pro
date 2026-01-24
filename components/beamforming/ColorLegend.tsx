import React from 'react';

interface ColorLegendProps {
  targetSPL: number;
}

export const ColorLegend: React.FC<ColorLegendProps> = ({ targetSPL }) => {
  return (
    <div className="flex items-center gap-6 bg-black/30 rounded-xl p-4 border border-white/5">
      <div className="text-[10px] uppercase tracking-widest text-slate-500 font-bold">
        Leyenda SPL:
      </div>

      <div className="flex items-center gap-2">
        <div className="w-4 h-4 rounded bg-emerald-500 border border-white/20"></div>
        <span className="text-xs text-slate-300">
          ≥ {targetSPL}dB <span className="text-slate-500">(Target)</span>
        </span>
      </div>

      <div className="flex items-center gap-2">
        <div className="w-4 h-4 rounded bg-yellow-500 border border-white/20"></div>
        <span className="text-xs text-slate-300">
          {targetSPL - 6}dB - {targetSPL}dB <span className="text-slate-500">(-6dB)</span>
        </span>
      </div>

      <div className="flex items-center gap-2">
        <div className="w-4 h-4 rounded bg-red-500 border border-white/20"></div>
        <span className="text-xs text-slate-300">
          &lt; {targetSPL - 6}dB <span className="text-slate-500">(Bajo)</span>
        </span>
      </div>

      <div className="flex items-center gap-2 ml-4">
        <div className="w-4 h-4 rounded-full bg-orange-500 border-2 border-white"></div>
        <span className="text-xs text-slate-300">
          Grating Lobe
        </span>
      </div>
    </div>
  );
};
