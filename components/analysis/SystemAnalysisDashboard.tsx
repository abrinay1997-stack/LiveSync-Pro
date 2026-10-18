/**
 * SYSTEM ANALYSIS DASHBOARD COMPONENT
 *
 * Main dashboard that displays the unified PA system analysis results.
 * Integrates all analysis modules (Subwoofer, Time Alignment, Crossover, Zones)
 * into a cohesive visual presentation.
 */

import React, { useState } from 'react';
import {
  Activity,
  Volume2,
  Target,
  Radio,
  Clock,
  Layers,
  Zap,
  AlertTriangle,
  BarChart3,
  RefreshCw,
  Waves,
  ExternalLink
} from 'lucide-react';
import { AccordionSection } from '../UILib';
import { ScoreCard } from './ScoreCard';
import { WarningsPanel } from './WarningsPanel';
import { RecommendationsPanel } from './RecommendationsPanel';
import type { UnifiedAnalysisResult } from '../../utils/physics/unifiedAnalysis/types';

interface SystemAnalysisDashboardProps {
  /** Analysis result data */
  result: UnifiedAnalysisResult | null;
  /** Whether analysis is currently running */
  isLoading?: boolean;
  /** Callback to re-run analysis */
  onReanalyze?: () => void;
  /** Help system callback */
  onOpenHelp?: (topic: string) => void;
  /** Initial accordion state */
  initialOpen?: boolean;
}

/**
 * Metric card for individual metrics
 */
const MetricCard: React.FC<{
  label: string;
  value: string | number;
  unit?: string;
  icon?: React.ReactNode;
  colorClass?: string;
  subtext?: string;
}> = ({ label, value, unit, icon, colorClass = 'text-white', subtext }) => (
  <div className="bg-slate-900/40 p-4 rounded-xl border border-white/5 hover:border-white/10 transition-all">
    <div className="flex items-center justify-between mb-2">
      <span className="text-[10px] uppercase tracking-widest text-slate-500 font-bold">
        {label}
      </span>
      {icon && <span className="text-slate-600">{icon}</span>}
    </div>
    <div className={`text-2xl font-bold ${colorClass} font-mono`}>
      {typeof value === 'number' ? value.toFixed(1) : value}
      {unit && <span className="text-sm text-slate-500 ml-1">{unit}</span>}
    </div>
    {subtext && <p className="text-[10px] text-slate-500 mt-1">{subtext}</p>}
  </div>
);

/**
 * Loading skeleton
 */
const LoadingSkeleton: React.FC = () => (
  <div className="animate-pulse space-y-4">
    <div className="h-32 bg-slate-800/50 rounded-2xl" />
    <div className="grid grid-cols-5 gap-3">
      {[...Array(5)].map((_, i) => (
        <div key={i} className="h-20 bg-slate-800/50 rounded-xl" />
      ))}
    </div>
    <div className="h-48 bg-slate-800/50 rounded-2xl" />
  </div>
);

export const SystemAnalysisDashboard: React.FC<SystemAnalysisDashboardProps> = ({
  result,
  isLoading = false,
  onReanalyze,
  onOpenHelp,
  initialOpen = false
}) => {
  const [isOpen, setIsOpen] = useState(initialOpen);

  // If no result and not loading, show placeholder
  if (!result && !isLoading) {
    return (
      <AccordionSection
        id="system-analysis"
        title="Análisis del Sistema PA"
        subTitle="Análisis unificado de coherencia y timing"
        isOpen={isOpen}
        onToggle={() => setIsOpen(!isOpen)}
        icon={<Activity size={22} />}
        onOpenHelp={onOpenHelp ? () => onOpenHelp('RES_SYSTEM_ANALYSIS') : undefined}
      >
        <div className="text-center py-12">
          <Activity size={48} className="mx-auto text-slate-700 mb-4" />
          <h3 className="text-lg font-semibold text-slate-400 mb-2">
            Análisis No Disponible
          </h3>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Configure las fuentes de sonido y ejecute el análisis para ver
            los resultados de coherencia, timing y optimización del sistema.
          </p>
          {onReanalyze && (
            <button
              onClick={onReanalyze}
              className="
                mt-4 px-4 py-2 rounded-xl
                bg-cyan-500/20 text-cyan-400
                hover:bg-cyan-500/30 transition-colors
                flex items-center gap-2 mx-auto
              "
            >
              <RefreshCw size={16} />
              Ejecutar Análisis
            </button>
          )}
        </div>
      </AccordionSection>
    );
  }

  return (
    <AccordionSection
      id="system-analysis"
      title="Análisis del Sistema PA"
      subTitle="Análisis unificado de coherencia y timing"
      isOpen={isOpen}
      onToggle={() => setIsOpen(!isOpen)}
      icon={<Activity size={22} />}
      onOpenHelp={onOpenHelp ? () => onOpenHelp('RES_SYSTEM_ANALYSIS') : undefined}
    >
      {isLoading ? (
        <LoadingSkeleton />
      ) : result ? (
        <div className="space-y-6">
          {/* Header with re-analyze button */}
          <div className="flex items-center justify-between">
            <div className="text-[10px] text-slate-500">
              Análisis completado en {result.computeTimeMs.toFixed(0)}ms •{' '}
              {new Date(result.timestamp).toLocaleString('es-ES')}
            </div>
            {onReanalyze && (
              <button
                onClick={onReanalyze}
                className="
                  flex items-center gap-1.5 px-3 py-1.5 rounded-lg
                  text-sm bg-white/5 text-slate-400
                  hover:text-white hover:bg-white/10 transition-colors
                "
              >
                <RefreshCw size={14} />
                Re-analizar
              </button>
            )}
          </div>

          {/* Overall Score Card */}
          <ScoreCard
            score={result.summary.overallScore}
            title="Score Global del Sistema"
            subtitle={result.summary.oneLiner}
            status={result.summary.status}
            large
          />

          {/* Metrics Grid - SPL del Sistema Completo */}
          <div>
            <h3 className="text-[10px] uppercase tracking-widest text-slate-500 font-bold mb-3">
              Métricas SPL del Sistema Integrado
            </h3>
            <p className="text-[10px] text-slate-600 mb-3" title={result.metrics.levelBasis?.description}>
              {result.metrics.levelBasis
                ? <>Estimación · LAeq (ponderación A, −{result.metrics.levelBasis.crestFactorDb} dB de cresta) de PA + Subwoofers + Torres + Fills,
                    suma por bandas de 1/3 oct sobre el área del mapa ({result.metrics.levelBasis.area.depthMinM}–{result.metrics.levelBasis.area.depthMaxM.toFixed(0)} m
                    × {result.metrics.levelBasis.area.widthM.toFixed(0)} m, {result.metrics.levelBasis.sampleCount} puntos a 1.7 m).
                    Mismo dominio que el objetivo ({result.metrics.levelBasis.targetLeqDbA} dB(A) LEQ).
                    {result.metrics.levelBasis.operation && (result.metrics.levelBasis.operation.offsetDb < 0
                      ? <> En operación: sistema atenuado {(-result.metrics.levelBasis.operation.offsetDb).toFixed(1)} dB para dar el objetivo en el punto objetivo ({result.metrics.levelBasis.operation.targetPoint.y.toFixed(0)} m); la capacidad se indica en Headroom.</>
                      : <> El sistema no alcanza el objetivo en el punto objetivo: valores a plena potencia.</>)}</>
                : <>Valores calculados considerando PA Principal + Subwoofers + Fills</>}
            </p>
            <div className="grid grid-cols-2 md:grid-cols-6 gap-3 mb-6">
              <MetricCard
                label={result.metrics.levelBasis ? 'LAeq Mínimo' : 'SPL Mínimo'}
                value={result.metrics.minSPL}
                unit={result.metrics.levelBasis ? 'dB(A)' : 'dB'}
                icon={<Volume2 size={14} />}
                colorClass="text-blue-400"
              />
              <MetricCard
                label={result.metrics.levelBasis ? 'LAeq Máximo' : 'SPL Máximo'}
                value={result.metrics.maxSPL}
                unit={result.metrics.levelBasis ? 'dB(A)' : 'dB'}
                icon={<Volume2 size={14} />}
                colorClass="text-red-400"
              />
              <MetricCard
                label={result.metrics.levelBasis ? 'LAeq Promedio' : 'SPL Promedio'}
                value={result.metrics.avgSPL}
                unit={result.metrics.levelBasis ? 'dB(A)' : 'dB'}
                icon={<Volume2 size={14} />}
                colorClass="text-cyan-400"
                subtext={result.metrics.levelBasis ? 'Promedio energético' : undefined}
              />
              <MetricCard
                label="Cobertura -6dB"
                value={result.metrics.coverage6dB}
                unit="%"
                icon={<Target size={14} />}
                colorClass={result.metrics.coverage6dB >= 85 ? 'text-emerald-400' : result.metrics.coverage6dB >= 70 ? 'text-yellow-400' : 'text-orange-400'}
                subtext={result.metrics.levelBasis ? `LAeq ≥ ${(result.metrics.levelBasis.targetLeqDbA - 6).toFixed(0)} dB(A) en operación` : undefined}
              />
              <MetricCard
                label="Variación"
                value={result.metrics.maxSPL - result.metrics.minSPL}
                unit="dB"
                icon={<BarChart3 size={14} />}
                colorClass={(result.metrics.maxSPL - result.metrics.minSPL) <= 6 ? 'text-emerald-400' : (result.metrics.maxSPL - result.metrics.minSPL) <= 10 ? 'text-yellow-400' : 'text-orange-400'}
                subtext={(result.metrics.maxSPL - result.metrics.minSPL) <= 6 ? 'Excelente' : (result.metrics.maxSPL - result.metrics.minSPL) <= 10 ? 'Aceptable' : 'Revisar'}
              />
              {result.metrics.levelBasis?.operation && (
                <MetricCard
                  label="Headroom"
                  value={result.metrics.levelBasis.operation.headroomDb}
                  unit="dB"
                  icon={<Zap size={14} />}
                  colorClass={result.metrics.levelBasis.operation.headroomDb >= 6 ? 'text-emerald-400' : result.metrics.levelBasis.operation.headroomDb >= 0 ? 'text-yellow-400' : 'text-red-400'}
                  subtext={`Capacidad ${result.metrics.levelBasis.operation.capacityAtTargetDbA.toFixed(1)} dB(A) LAeq en el punto objetivo`}
                />
              )}
            </div>

            <h3 className="text-[10px] uppercase tracking-widest text-slate-500 font-bold mb-3">
              Métricas de Coherencia, Timing y Subwoofer
            </h3>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <MetricCard
                label="Uniformidad SPL"
                value={result.metrics.splUniformity}
                unit="%"
                icon={<BarChart3 size={14} />}
                colorClass={result.metrics.splUniformity >= 80 ? 'text-emerald-400' : 'text-yellow-400'}
              />
              <MetricCard
                label="Coherencia Promedio"
                value={result.metrics.avgCoherence}
                unit=""
                icon={<Radio size={14} />}
                colorClass={result.metrics.avgCoherence >= 0.8 ? 'text-emerald-400' : 'text-yellow-400'}
                subtext={`${result.metrics.goodCoherencePercent.toFixed(0)}% del área con buena coherencia`}
              />
              <MetricCard
                label="Spread Temporal"
                value={result.metrics.avgTemporalSpread}
                unit="ms"
                icon={<Clock size={14} />}
                colorClass={result.metrics.avgTemporalSpread <= 10 ? 'text-emerald-400' : 'text-orange-400'}
              />
              <MetricCard
                label="Timing Correcto"
                value={result.metrics.correctTimingPercent}
                unit="%"
                icon={<Clock size={14} />}
                colorClass={result.metrics.correctTimingPercent >= 85 ? 'text-emerald-400' : 'text-yellow-400'}
              />
              <MetricCard
                label="Rechazo Trasero Subs"
                value={result.metrics.avgSubRearRejection}
                unit="dB"
                icon={<Layers size={14} />}
                colorClass={result.metrics.avgSubRearRejection >= 10 ? 'text-emerald-400' : 'text-yellow-400'}
              />
              <MetricCard
                label="Uniformidad Subs"
                value={result.metrics.subUniformity}
                unit="%"
                icon={<Layers size={14} />}
                colorClass={result.metrics.subUniformity >= 75 ? 'text-emerald-400' : 'text-yellow-400'}
              />
              <MetricCard
                label="Cómputo"
                value={result.computeTimeMs}
                unit="ms"
                icon={<Clock size={14} />}
                colorClass="text-slate-400"
                subtext="Tiempo de análisis"
              />
            </div>
          </div>

          {/* Warnings Panel */}
          {result.warnings.length > 0 && (
            <div>
              <h3 className="text-[10px] uppercase tracking-widest text-slate-500 font-bold mb-3 flex items-center gap-2">
                <AlertTriangle size={14} />
                Advertencias ({result.warnings.length})
              </h3>
              <WarningsPanel
                warnings={result.warnings}
                maxVisible={5}
              />
            </div>
          )}

          {/* Recommendations Panel - Filtrar recomendaciones de delay (ya están en Tabla de Alineación) */}
          {result.recommendations.filter(r => r.action !== 'adjust-delay').length > 0 && (
            <div>
              <h3 className="text-[10px] uppercase tracking-widest text-slate-500 font-bold mb-3 flex items-center gap-2">
                <Zap size={14} />
                Recomendaciones ({result.recommendations.filter(r => r.action !== 'adjust-delay').length})
              </h3>
              <RecommendationsPanel
                recommendations={result.recommendations.filter(r => r.action !== 'adjust-delay')}
                maxVisible={5}
              />
            </div>
          )}

          {/* LiveSync Axiom - Verificar predicción con medición real */}
          <div className="pt-2">
            <a
              href="https://axiom.livesyncpro.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="w-full bg-gradient-to-r from-cyan-600/20 to-blue-600/20 hover:from-cyan-600/30 hover:to-blue-600/30 border border-cyan-500/30 hover:border-cyan-400/50 rounded-xl p-4 flex items-center justify-between group transition-all duration-300"
            >
              <div className="flex items-center gap-4">
                <div className="p-3 bg-cyan-500/20 rounded-xl text-cyan-300 group-hover:bg-cyan-500/30 group-hover:scale-110 transition-all">
                  <Waves size={22} />
                </div>
                <div className="text-left">
                  <span className="text-sm font-bold text-white block group-hover:text-cyan-100 transition-colors">Verificar con LiveSync Axiom</span>
                  <span className="text-[10px] text-cyan-300/70 font-medium uppercase tracking-wider">Medir respuesta real del sistema y corregir sala</span>
                </div>
              </div>
              <div className="flex items-center gap-2 text-cyan-300 group-hover:text-cyan-100 group-hover:translate-x-1 transition-all">
                <span className="text-[10px] font-bold uppercase tracking-wider opacity-0 group-hover:opacity-100 transition-opacity">Abrir</span>
                <ExternalLink size={18} />
              </div>
            </a>
          </div>
        </div>
      ) : null}
    </AccordionSection>
  );
};

export default SystemAnalysisDashboard;
