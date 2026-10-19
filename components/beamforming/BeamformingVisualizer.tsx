import React, { useState, useRef } from 'react';
import { BeamformingAnalysis } from '../../types';
import { Heatmap2D } from './Heatmap2D';
import { FrequencySelector } from './FrequencySelector';
// StatisticsPanel ya no se usa aquí - las métricas SPL integradas
// ahora se muestran en "Análisis del Sistema PA" -> "Métricas Detalladas"
import { GratingLobeOverlay } from './GratingLobeOverlay';
import { ColorLegend } from './ColorLegend';
import { ExportButton } from './ExportButton';
import { VerticalSliceView } from './VerticalSliceView';
import { PhaseCoherenceMap } from './PhaseCoherenceMap';
import { AlertTriangle, Palette, Layers, Activity, SplitSquareVertical, ChevronDown, ChevronUp, Map } from 'lucide-react';
import { usePlan } from '../billing/PlanContext';
import { isBandAllowed, visibleBand } from '../../lib/plan';

// Tipo de vista disponible
type ViewMode = 'spl' | 'phase' | 'slice';

interface BeamformingVisualizerProps {
  analysis: BeamformingAnalysis;
  targetSPL: number;
  onFrequencySelect?: (frequency: number) => void;
  gratingLobeSeverity?: 'none' | 'minor' | 'moderate' | 'severe';
}

/**
 * BeamformingVisualizer v2.0
 *
 * MEJORAS:
 * - B1: Vista de corte vertical (VerticalSliceView)
 * - B2: Mapa de coherencia de fase (PhaseCoherenceMap)
 * - B3: Modo comparación A/B mejorado
 * - B4: Exportar a PNG/PDF (ExportButton)
 */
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
  const [viewMode, setViewMode] = useState<ViewMode>('spl');
  const [slicePosition, setSlicePosition] = useState(0.5); // Centro por defecto
  const [showCoverageMap, setShowCoverageMap] = useState(false); // Mapa oculto por defecto
  const [warningsExpanded, setWarningsExpanded] = useState(false); // Warnings colapsadas por defecto

  // Ref para el canvas principal (para exportar)
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Plan Gratis: solo la banda de 1 kHz (docs/ESTRATEGIA_CRECIMIENTO.md §3); el resto abre el paywall.
  const { features, requireUpgrade } = usePlan();

  if (!analysis || !analysis.enabled) {
    return null;
  }

  const bandLocked = (freq: number) => !isBandAllowed(features, analysis.frequencies, freq);
  // Nunca se muestra una banda bloqueada, aunque fuera la elegida antes (o la primera del análisis).
  const shownFrequency = visibleBand(features, analysis.frequencies, selectedFrequency);
  // La comparación enseña dos bandas a la vez: requiere todas las bandas.
  const showComparison = comparisonMode && features.full_band_maps;

  const handleFrequencyChange = (freq: number) => {
    if (bandLocked(freq)) {
      requireUpgrade('bands');
      return;
    }
    setSelectedFrequency(freq);
    onFrequencySelect?.(freq);
  };

  const handleComparisonToggle = () => {
    if (!features.full_band_maps) {
      requireUpgrade('bands');
      return;
    }
    setComparisonMode(!comparisonMode);
  };

  const currentHeatmap = analysis.heatmaps.find(h => h.frequency === shownFrequency);

  if (!currentHeatmap) {
    return (
      <div className="text-slate-500 text-sm py-8 text-center">
        No hay datos de beamforming disponibles para esta frecuencia.
      </div>
    );
  }

  // Mapas por banda de 1/3 de octava (bandHeatmap.ts): el nivel es LEQ POR BANDA,
  // así que se compara con el objetivo por banda = objetivo LEQ − 10·log10(N_b).
  const mapTargetOf = (h: typeof currentHeatmap) => h.bandTargetSPL ?? targetSPL;
  const mapTarget = mapTargetOf(currentHeatmap);

  return (
    <div className="space-y-6">
      {/* Frequency Selector */}
      <FrequencySelector
        frequencies={analysis.frequencies}
        selectedFrequency={shownFrequency}
        onSelect={handleFrequencyChange}
        comparisonMode={showComparison}
        onComparisonToggle={handleComparisonToggle}
        isLocked={bandLocked}
        comparisonLocked={!features.full_band_maps}
      />

      {/*
        NOTA: StatisticsPanel removido de aquí porque:
        - Solo mostraba métricas del PA principal (no del sistema completo)
        - Las métricas SPL integradas (PA + Subs + Fills) ahora se muestran
          en "Análisis del Sistema PA" -> "Métricas Detalladas"
        - Evita confusión al usuario con dos conjuntos de métricas diferentes
      */}

      {/* Toggle Button for Coverage Map */}
      <button
        onClick={() => setShowCoverageMap(!showCoverageMap)}
        className={`
          w-full flex items-center justify-center gap-3 py-4 px-6 rounded-xl
          border transition-all duration-300 font-bold uppercase tracking-wider text-sm
          ${showCoverageMap
            ? 'bg-blue-500/20 border-blue-500/40 text-blue-400 hover:bg-blue-500/30'
            : 'bg-slate-800/50 border-white/10 text-slate-300 hover:bg-slate-800/70 hover:border-white/20'
          }
        `}
      >
        <Map size={20} />
        <span>{showCoverageMap ? 'Ocultar Mapa de Cobertura SPL' : 'Ver Mapa de Cobertura SPL'}</span>
        {showCoverageMap ? <ChevronUp size={20} /> : <ChevronDown size={20} />}
      </button>

      {/* Heatmap Visualization - Toggleable */}
      {showCoverageMap && !showComparison && (
        <div className="space-y-4 animate-in slide-in-from-top-4 duration-300">
          <div className="bg-black/30 rounded-xl p-6 border border-white/5">
            <div className="flex justify-between items-center mb-4">
              <h4 className="text-sm font-bold text-white uppercase tracking-wider">
                {viewMode === 'spl' && `Mapa de Cobertura SPL @ ${shownFrequency >= 1000 ? `${shownFrequency/1000}kHz` : `${shownFrequency}Hz`}`}
                {viewMode === 'phase' && `Coherencia de Fase @ ${shownFrequency >= 1000 ? `${shownFrequency/1000}kHz` : `${shownFrequency}Hz`}`}
                {viewMode === 'slice' && `Corte Vertical @ ${shownFrequency >= 1000 ? `${shownFrequency/1000}kHz` : `${shownFrequency}Hz`}`}
                {currentHeatmap.levelType === 'band_leq' && (
                  <span
                    className="block text-[10px] font-normal normal-case tracking-normal text-slate-400 mt-1"
                    title={`Suma compleja en ${currentHeatmap.subFrequencies?.length ?? 5} subfrecuencias de la banda de 1/3 de octava, promediada en potencia. Nivel = SPL de pico de catálogo − factor de cresta ${currentHeatmap.crestFactorDb ?? 12} dB − 10·log10(${currentHeatmap.spectrumBands ?? 25} bandas) (ruido rosa). Estimación: sin respuesta en frecuencia propia de cada caja ni reflexión de suelo.`}
                  >
                    Estimación · LEQ por banda de 1/3 oct · objetivo por banda {mapTarget.toFixed(1)} dB {currentHeatmap.bandTargetWeighting === 'Z'
                      ? <>({targetSPL} dB LEQ − 10·log10 {currentHeatmap.spectrumBands ?? 25})</>
                      : <>(nivel de banda de un programa rosa con {targetSPL} dB(A) LEQ: {targetSPL} − 10·log10 Σ 10^(A_b/10))</>}
                  </span>
                )}
              </h4>
              <div className="flex items-center gap-2">
                {/* View Mode Toggles (B1, B2) */}
                <div className="flex bg-black/50 rounded border border-white/5 p-0.5">
                  <button
                    onClick={() => setViewMode('spl')}
                    className={`flex items-center gap-1 px-2 py-1 rounded text-[9px] font-bold uppercase transition-all ${
                      viewMode === 'spl' ? 'bg-blue-500/30 text-blue-400' : 'text-slate-500 hover:text-slate-300'
                    }`}
                    title="Mapa SPL"
                  >
                    <Layers size={10} />
                    <span>SPL</span>
                  </button>
                  <button
                    onClick={() => setViewMode('phase')}
                    className={`flex items-center gap-1 px-2 py-1 rounded text-[9px] font-bold uppercase transition-all ${
                      viewMode === 'phase' ? 'bg-purple-500/30 text-purple-400' : 'text-slate-500 hover:text-slate-300'
                    }`}
                    title="Coherencia de Fase"
                  >
                    <Activity size={10} />
                    <span>Fase</span>
                  </button>
                  <button
                    onClick={() => setViewMode('slice')}
                    className={`flex items-center gap-1 px-2 py-1 rounded text-[9px] font-bold uppercase transition-all ${
                      viewMode === 'slice' ? 'bg-orange-500/30 text-orange-400' : 'text-slate-500 hover:text-slate-300'
                    }`}
                    title="Corte Vertical"
                  >
                    <SplitSquareVertical size={10} />
                    <span>Corte</span>
                  </button>
                </div>

                {/* Color Mode Toggle (solo para SPL) */}
                {viewMode === 'spl' && (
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
                )}

                {/* B4: Export Button */}
                <ExportButton
                  heatmapData={currentHeatmap}
                  targetSPL={mapTarget}
                  canvasRef={canvasRef}
                />

                <div className="text-[10px] text-slate-500 bg-black/50 px-3 py-1 rounded border border-white/5">
                  Grid: {currentHeatmap.grid.xResolution}x{currentHeatmap.grid.yResolution}
                </div>
              </div>
            </div>

            {/* Slider para posición del corte (solo en modo slice) */}
            {viewMode === 'slice' && (
              <div className="mb-4 flex items-center gap-4">
                <span className="text-xs text-slate-400">Posición X:</span>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.01"
                  value={slicePosition}
                  onChange={(e) => setSlicePosition(parseFloat(e.target.value))}
                  className="flex-1 h-2 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-orange-500"
                />
                <span className="text-xs text-orange-400 font-mono w-16 text-right">
                  {(currentHeatmap.grid.xMin + slicePosition * (currentHeatmap.grid.xMax - currentHeatmap.grid.xMin)).toFixed(1)}m
                </span>
              </div>
            )}

            <div className="relative flex justify-center">
              {/* Vista SPL (default) */}
              {viewMode === 'spl' && (
                <>
                  <Heatmap2D
                    ref={canvasRef}
                    heatmapData={currentHeatmap}
                    targetSPL={mapTarget}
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
                </>
              )}

              {/* B2: Vista de Coherencia de Fase */}
              {viewMode === 'phase' && (
                <PhaseCoherenceMap
                  heatmapData={currentHeatmap}
                  width={800}
                  height={500}
                />
              )}

              {/* B1: Vista de Corte Vertical */}
              {viewMode === 'slice' && (
                <VerticalSliceView
                  heatmapData={currentHeatmap}
                  targetSPL={mapTarget}
                  slicePosition={slicePosition}
                  width={800}
                  height={400}
                />
              )}
            </div>
          </div>

          {/* Color Legend */}
          <ColorLegend targetSPL={mapTarget} />
        </div>
      )}

      {/* Comparison Mode (2 heatmaps side by side) */}
      {showCoverageMap && showComparison && (
        <div className="grid grid-cols-2 gap-6">
          {analysis.heatmaps.slice(0, 2).map((heatmap) => (
            <div key={heatmap.frequency} className="space-y-4">
              <div className="bg-black/30 rounded-xl p-4 border border-white/5">
                <h4 className="text-sm font-bold text-white uppercase tracking-wider mb-3">
                  {heatmap.frequency >= 1000 ? `${heatmap.frequency/1000}kHz` : `${heatmap.frequency}Hz`}
                </h4>
                <Heatmap2D
                  heatmapData={heatmap}
                  targetSPL={mapTargetOf(heatmap)}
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

      {/* Warnings - Collapsible */}
      {analysis.warnings && analysis.warnings.length > 0 && (
        <div className="bg-orange-500/10 border border-orange-500/30 rounded-xl overflow-hidden">
          <button
            onClick={() => setWarningsExpanded(!warningsExpanded)}
            className="w-full flex items-center justify-between p-4 hover:bg-orange-500/5 transition-colors"
          >
            <div className="flex items-center gap-2">
              <AlertTriangle size={18} className="text-orange-400" />
              <h4 className="text-sm font-bold text-orange-400 uppercase tracking-wider">
                Advertencias de Beamforming ({analysis.warnings.length})
              </h4>
            </div>
            {warningsExpanded ? (
              <ChevronUp size={20} className="text-orange-400" />
            ) : (
              <ChevronDown size={20} className="text-orange-400" />
            )}
          </button>
          {warningsExpanded && (
            <div className="px-4 pb-4 animate-in slide-in-from-top-2 duration-200">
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
      )}
    </div>
  );
};
