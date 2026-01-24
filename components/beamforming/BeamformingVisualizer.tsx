import React, { useState } from 'react';
import { BeamformingAnalysis } from '../../types';
import { Heatmap2D } from './Heatmap2D';
import { FrequencySelector } from './FrequencySelector';
import { StatisticsPanel } from './StatisticsPanel';
import { GratingLobeOverlay } from './GratingLobeOverlay';
import { ColorLegend } from './ColorLegend';
import { AlertTriangle, Palette } from 'lucide-react';

interface BeamformingVisualizerProps {
  analysis: BeamformingAnalysis;
  targetSPL: number;
  onFrequencySelect?: (frequency: number) => void;
  gratingLobeSeverity?: 'none' | 'minor' | 'moderate' | 'severe';
}

export const BeamformingVisualizer: React.FC<BeamformingVisualizerProps> = ({
  analysis,
  targetSPL,
  onFrequencySelect,
  gratingLobeSeverity = 'none'
}) => {
  const [selectedFrequency, setSelectedFrequency] = useState<number>(
    analysis.frequencies[0] || 1000
  );
  const [comparisonMode, setComparisonMode] = useState(false);
  const [colorMode, setColorMode] = useState<'smooth' | 'isobars'>('smooth');

  if (!analysis || !analysis.enabled) {
    return null;
  }

  const handleFrequencyChange = (freq: number) => {
    setSelectedFrequency(freq);
    onFrequencySelect?.(freq);
  };

  const currentHeatmap = analysis.heatmaps.find(h => h.frequency === selectedFrequency);

  if (!currentHeatmap) {
    return (
      <div className="text-slate-500 text-sm py-8 text-center">
        No hay datos de beamforming disponibles para esta frecuencia.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Frequency Selector */}
      <FrequencySelector
        frequencies={analysis.frequencies}
        selectedFrequency={selectedFrequency}
        onSelect={handleFrequencyChange}
        comparisonMode={comparisonMode}
        onComparisonToggle={() => setComparisonMode(!comparisonMode)}
      />

      {/* Heatmap Visualization */}
      {!comparisonMode ? (
        <div className="space-y-4">
          <div className="bg-black/30 rounded-xl p-6 border border-white/5">
            <div className="flex justify-between items-center mb-4">
              <h4 className="text-sm font-bold text-white uppercase tracking-wider">
                Mapa de Cobertura SPL @ {selectedFrequency >= 1000 ? `${selectedFrequency/1000}kHz` : `${selectedFrequency}Hz`}
              </h4>
              <div className="flex items-center gap-3">
                {/* Color Mode Toggle */}
                <button
                  onClick={() => setColorMode(colorMode === 'smooth' ? 'isobars' : 'smooth')}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded text-[10px] font-bold uppercase tracking-wider transition-all ${
                    colorMode === 'smooth'
                      ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                      : 'bg-cyan-500/20 text-cyan-400 border border-cyan-500/30'
                  }`}
                  title={colorMode === 'smooth' ? 'Modo: Degradado Suave' : 'Modo: Isobaras (Bandas 3dB)'}
                >
                  <Palette size={12} />
                  <span>{colorMode === 'smooth' ? 'Smooth' : 'Isobars'}</span>
                </button>
                <div className="text-[10px] text-slate-500 bg-black/50 px-3 py-1 rounded border border-white/5">
                  Grid: {currentHeatmap.grid.xResolution}x{currentHeatmap.grid.yResolution} puntos
                </div>
              </div>
            </div>

            <div className="relative flex justify-center">
              <Heatmap2D
                heatmapData={currentHeatmap}
                targetSPL={targetSPL}
                width={800}
                height={500}
                gratingLobes={currentHeatmap.gratingLobeLocations}
                showGrid={false}
                colorMode={colorMode}
              />
              <GratingLobeOverlay
                gratingLobes={currentHeatmap.gratingLobeLocations || []}
                severity={gratingLobeSeverity}
                canvasWidth={800}
                canvasHeight={500}
                grid={currentHeatmap.grid}
              />
            </div>
          </div>

          {/* Color Legend */}
          <ColorLegend targetSPL={targetSPL} />

          {/* Statistics */}
          <StatisticsPanel
            heatmapData={currentHeatmap}
            targetSPL={targetSPL}
            computeTimeMs={analysis.computeTimeMs}
          />
        </div>
      ) : (
        // Comparison Mode (2 heatmaps side by side)
        <div className="grid grid-cols-2 gap-6">
          {analysis.heatmaps.slice(0, 2).map((heatmap) => (
            <div key={heatmap.frequency} className="space-y-4">
              <div className="bg-black/30 rounded-xl p-4 border border-white/5">
                <h4 className="text-sm font-bold text-white uppercase tracking-wider mb-3">
                  {heatmap.frequency >= 1000 ? `${heatmap.frequency/1000}kHz` : `${heatmap.frequency}Hz`}
                </h4>
                <Heatmap2D
                  heatmapData={heatmap}
                  targetSPL={targetSPL}
                  width={400}
                  height={300}
                  showGrid={false}
                  colorMode={colorMode}
                />
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="bg-slate-900/40 p-3 rounded border border-white/5">
                  <div className="text-slate-500 mb-1">Cobertura</div>
                  <div className={`font-mono font-bold ${heatmap.coverage6dB < 70 ? 'text-orange-400' : 'text-emerald-400'}`}>
                    {heatmap.coverage6dB.toFixed(0)}%
                  </div>
                </div>
                <div className="bg-slate-900/40 p-3 rounded border border-white/5">
                  <div className="text-slate-500 mb-1">Variación</div>
                  <div className={`font-mono font-bold ${(heatmap.maxSPL - heatmap.minSPL) > 20 ? 'text-orange-400' : 'text-slate-300'}`}>
                    {(heatmap.maxSPL - heatmap.minSPL).toFixed(1)}dB
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Warnings */}
      {analysis.warnings && analysis.warnings.length > 0 && (
        <div className="bg-orange-500/10 border border-orange-500/30 rounded-xl p-4">
          <div className="flex items-center gap-2 mb-3">
            <AlertTriangle size={18} className="text-orange-400" />
            <h4 className="text-sm font-bold text-orange-400 uppercase tracking-wider">
              Advertencias de Beamforming
            </h4>
          </div>
          <ul className="space-y-2 text-sm text-slate-300">
            {analysis.warnings.map((warning, idx) => (
              <li key={idx} className="leading-relaxed flex items-start gap-2">
                <span className="text-orange-500 mt-1">•</span>
                <span>{warning}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};
