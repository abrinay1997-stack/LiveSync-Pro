import React from 'react';
import { HeatmapData } from '../../types';
import { TrendingDown, TrendingUp, Target, Activity, Clock } from 'lucide-react';

interface StatisticsPanelProps {
  heatmapData: HeatmapData;
  targetSPL: number;
  computeTimeMs?: number;
}

export const StatisticsPanel: React.FC<StatisticsPanelProps> = ({
  heatmapData,
  targetSPL,
  computeTimeMs
}) => {
  const { minSPL, maxSPL, avgSPL, coverage6dB } = heatmapData;
  const variation = maxSPL - minSPL;

  const StatItem = ({
    icon: Icon,
    label,
    value,
    unit,
    colorClass,
    warning = false
  }: any) => (
    <div className={`
      bg-slate-900/40 rounded-xl p-4 border transition-all
      ${warning
        ? 'border-orange-500/40 shadow-[0_0_15px_rgba(249,115,22,0.15)]'
        : 'border-white/5 hover:border-white/10'
      }
    `}>
      <div className="flex items-center gap-2 mb-2">
        <Icon size={14} className="text-slate-500" />
        <div className="text-[10px] uppercase tracking-widest text-slate-500 font-bold">
          {label}
        </div>
      </div>
      <div className={`text-2xl font-bold font-mono ${colorClass}`}>
        {value}
        <span className="text-sm text-slate-500 font-sans font-normal ml-1">{unit}</span>
      </div>
    </div>
  );

  return (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
      <StatItem
        icon={TrendingDown}
        label="SPL Mínimo"
        value={minSPL.toFixed(1)}
        unit="dB"
        colorClass={minSPL < targetSPL - 6 ? 'text-orange-400' : 'text-slate-300'}
        warning={minSPL < targetSPL - 6}
      />

      <StatItem
        icon={TrendingUp}
        label="SPL Máximo"
        value={maxSPL.toFixed(1)}
        unit="dB"
        colorClass="text-emerald-400"
      />

      <StatItem
        icon={Activity}
        label="SPL Promedio"
        value={avgSPL.toFixed(1)}
        unit="dB"
        colorClass="text-cyan-400"
      />

      <StatItem
        icon={Target}
        label="Cobertura -6dB"
        value={coverage6dB.toFixed(0)}
        unit="%"
        colorClass={coverage6dB < 70 ? 'text-orange-400' : 'text-emerald-400'}
        warning={coverage6dB < 70}
      />

      <StatItem
        icon={Activity}
        label="Variación"
        value={variation.toFixed(1)}
        unit="dB"
        colorClass={variation > 20 ? 'text-orange-400' : 'text-slate-300'}
        warning={variation > 20}
      />

      {computeTimeMs !== undefined && (
        <StatItem
          icon={Clock}
          label="Cómputo"
          value={computeTimeMs.toFixed(0)}
          unit="ms"
          colorClass="text-slate-400"
        />
      )}
    </div>
  );
};
