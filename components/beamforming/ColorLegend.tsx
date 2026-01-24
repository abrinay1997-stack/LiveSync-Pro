import React from 'react';

interface ColorLegendProps {
  targetSPL: number;
}

export const ColorLegend: React.FC<ColorLegendProps> = ({ targetSPL }) => {
  // Rango dinámico de 30dB centrado en targetSPL
  const minSPL = targetSPL - 15;
  const maxSPL = targetSPL + 15;

  return (
    <div className="bg-black/30 rounded-xl p-4 border border-white/5">
      <div className="flex items-center gap-4 mb-3">
        <div className="text-[10px] uppercase tracking-widest text-slate-500 font-bold">
          Leyenda SPL (Rango Dinámico 30dB):
        </div>
        <div className="flex items-center gap-2">
          <div className="w-4 h-4 rounded-full bg-orange-500 border-2 border-white"></div>
          <span className="text-xs text-slate-400">
            Grating Lobe
          </span>
        </div>
      </div>

      {/* Gradient Bar */}
      <div className="relative">
        <div
          className="h-6 rounded-lg border border-white/10"
          style={{
            background: 'linear-gradient(to right, rgba(0,0,0,0.3), rgb(0,0,128), rgb(0,0,255), rgb(0,255,255), rgb(0,170,0), rgb(0,255,0), rgb(255,255,0), rgb(255,127,0), rgb(255,0,0), rgb(255,255,255))'
          }}
        />

        {/* SPL Labels */}
        <div className="flex justify-between items-center mt-2 text-[10px] text-slate-400 font-mono">
          <span>{minSPL}dB</span>
          <span className="text-emerald-400 font-bold">{targetSPL}dB (Target)</span>
          <span>{maxSPL}dB</span>
        </div>

        {/* Descriptive labels */}
        <div className="grid grid-cols-5 gap-2 mt-3 text-[9px] text-slate-500">
          <div className="text-center">
            <div className="font-bold text-blue-400">Azul</div>
            <div>Sin cobertura</div>
          </div>
          <div className="text-center">
            <div className="font-bold text-cyan-400">Cian</div>
            <div>Caída -6dB</div>
          </div>
          <div className="text-center">
            <div className="font-bold text-emerald-400">Verde</div>
            <div>Sweet Spot</div>
          </div>
          <div className="text-center">
            <div className="font-bold text-yellow-400">Amarillo</div>
            <div>Target High</div>
          </div>
          <div className="text-center">
            <div className="font-bold text-red-400">Rojo/Blanco</div>
            <div>Peak/Clipping</div>
          </div>
        </div>
      </div>
    </div>
  );
};
