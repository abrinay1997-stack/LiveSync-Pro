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
  ChevronDown,
  Volume2,
  Target,
  Radio,
  Clock,
  Layers,
  Zap,
  AlertTriangle,
  Settings,
  BarChart3,
  RefreshCw,
  FileText
} from 'lucide-react';
import { AccordionSection } from '../UILib';
import { ScoreCard } from './ScoreCard';
import { WarningsPanel } from './WarningsPanel';
import { RecommendationsPanel } from './RecommendationsPanel';
import { ProcessorPresetPanel } from './ProcessorPresetPanel';
import type {
  UnifiedAnalysisResult,
  UnifiedAnalysisSummary,
  UnifiedMetrics,
  WarningCategory
} from '../../utils/physics/unifiedAnalysis/types';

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
 * Category score button for filtering
 */
const CategoryScoreButton: React.FC<{
  category: WarningCategory;
  score: number;
  label: string;
  icon: React.ReactNode;
  active: boolean;
  onClick: () => void;
}> = ({ category, score, label, icon, active, onClick }) => {
  const getScoreColor = (s: number) => {
    if (s >= 90) return 'text-emerald-400';
    if (s >= 75) return 'text-cyan-400';
    if (s >= 60) return 'text-yellow-400';
    if (s >= 40) return 'text-orange-400';
    return 'text-red-400';
  };

  return (
    <button
      onClick={onClick}
      className={`
        flex items-center gap-3 p-3 rounded-xl
        transition-all duration-200
        ${active
          ? 'bg-cyan-500/20 border-cyan-500/30 border shadow-[0_0_15px_rgba(6,182,212,0.1)]'
          : 'bg-slate-900/40 border-white/5 border hover:border-white/10'
        }
      `}
    >
      <div className={`p-2 rounded-lg ${active ? 'bg-cyan-500/20 text-cyan-400' : 'bg-white/5 text-slate-500'}`}>
        {icon}
      </div>
      <div className="text-left">
        <div className="text-[10px] uppercase tracking-wider text-slate-500">{label}</div>
        <div className={`text-xl font-bold font-mono ${getScoreColor(score)}`}>
          {Math.round(score)}
        </div>
      </div>
    </button>
  );
};

/**
 * Summary text card
 */
const SummaryCard: React.FC<{
  summary: UnifiedAnalysisSummary;
}> = ({ summary }) => (
  <div className="rounded-2xl bg-gradient-to-br from-slate-900/60 to-slate-900/40 border border-white/5 p-5">
    <div className="flex items-start gap-3 mb-4">
      <div className="p-2 rounded-xl bg-cyan-500/20">
        <FileText size={18} className="text-cyan-400" />
      </div>
      <div>
        <h4 className="font-bold text-white">Resumen Ejecutivo</h4>
        <p className="text-sm text-slate-400 mt-1">{summary.oneLiner}</p>
      </div>
    </div>

    <p className="text-sm text-slate-300 leading-relaxed mb-4">
      {summary.paragraph}
    </p>

    {summary.topIssues.length > 0 && (
      <div className="mb-4">
        <h5 className="text-[10px] uppercase tracking-wider text-slate-500 font-bold mb-2">
          Problemas Principales
        </h5>
        <ul className="space-y-1">
          {summary.topIssues.map((issue, idx) => (
            <li key={idx} className="flex items-start gap-2 text-sm text-slate-400">
              <AlertTriangle size={12} className="text-yellow-400 mt-1 shrink-0" />
              {issue}
            </li>
          ))}
        </ul>
      </div>
    )}

    {summary.topRecommendations.length > 0 && (
      <div>
        <h5 className="text-[10px] uppercase tracking-wider text-slate-500 font-bold mb-2">
          Recomendaciones Clave
        </h5>
        <ul className="space-y-1">
          {summary.topRecommendations.map((rec, idx) => (
            <li key={idx} className="flex items-start gap-2 text-sm text-slate-400">
              <Zap size={12} className="text-cyan-400 mt-1 shrink-0" />
              {rec}
            </li>
          ))}
        </ul>
      </div>
    )}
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
  const [activeCategory, setActiveCategory] = useState<WarningCategory | null>(null);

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
        onOpenHelp={onOpenHelp ? () => onOpenHelp('system-analysis') : undefined}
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
      onOpenHelp={onOpenHelp ? () => onOpenHelp('system-analysis') : undefined}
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

          {/* Category Scores Grid */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <CategoryScoreButton
              category="spl"
              score={result.summary.categoryScores.spl}
              label="SPL"
              icon={<Volume2 size={18} />}
              active={activeCategory === 'spl'}
              onClick={() => setActiveCategory(activeCategory === 'spl' ? null : 'spl')}
            />
            <CategoryScoreButton
              category="coverage"
              score={result.summary.categoryScores.coverage}
              label="Cobertura"
              icon={<Target size={18} />}
              active={activeCategory === 'coverage'}
              onClick={() => setActiveCategory(activeCategory === 'coverage' ? null : 'coverage')}
            />
            <CategoryScoreButton
              category="coherence"
              score={result.summary.categoryScores.coherence}
              label="Coherencia"
              icon={<Radio size={18} />}
              active={activeCategory === 'coherence'}
              onClick={() => setActiveCategory(activeCategory === 'coherence' ? null : 'coherence')}
            />
            <CategoryScoreButton
              category="timing"
              score={result.summary.categoryScores.timing}
              label="Timing"
              icon={<Clock size={18} />}
              active={activeCategory === 'timing'}
              onClick={() => setActiveCategory(activeCategory === 'timing' ? null : 'timing')}
            />
            <CategoryScoreButton
              category="subwoofer"
              score={result.summary.categoryScores.subwoofer}
              label="Subwoofer"
              icon={<Layers size={18} />}
              active={activeCategory === 'subwoofer'}
              onClick={() => setActiveCategory(activeCategory === 'subwoofer' ? null : 'subwoofer')}
            />
          </div>

          {/* Metrics Grid - SPL del Sistema Completo */}
          <div>
            <h3 className="text-[10px] uppercase tracking-widest text-slate-500 font-bold mb-3">
              Métricas SPL del Sistema Integrado
            </h3>
            <p className="text-[10px] text-slate-600 mb-3">
              Valores calculados considerando PA Principal + Subwoofers + Fills
            </p>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-6">
              <MetricCard
                label="SPL Mínimo"
                value={result.metrics.minSPL}
                unit="dB"
                icon={<Volume2 size={14} />}
                colorClass="text-blue-400"
              />
              <MetricCard
                label="SPL Máximo"
                value={result.metrics.maxSPL}
                unit="dB"
                icon={<Volume2 size={14} />}
                colorClass="text-red-400"
              />
              <MetricCard
                label="SPL Promedio"
                value={result.metrics.avgSPL}
                unit="dB"
                icon={<Volume2 size={14} />}
                colorClass="text-cyan-400"
              />
              <MetricCard
                label="Cobertura -6dB"
                value={result.metrics.coverage6dB}
                unit="%"
                icon={<Target size={14} />}
                colorClass={result.metrics.coverage6dB >= 85 ? 'text-emerald-400' : result.metrics.coverage6dB >= 70 ? 'text-yellow-400' : 'text-orange-400'}
              />
              <MetricCard
                label="Variación"
                value={result.metrics.maxSPL - result.metrics.minSPL}
                unit="dB"
                icon={<BarChart3 size={14} />}
                colorClass={(result.metrics.maxSPL - result.metrics.minSPL) <= 6 ? 'text-emerald-400' : (result.metrics.maxSPL - result.metrics.minSPL) <= 10 ? 'text-yellow-400' : 'text-orange-400'}
                subtext={(result.metrics.maxSPL - result.metrics.minSPL) <= 6 ? 'Excelente' : (result.metrics.maxSPL - result.metrics.minSPL) <= 10 ? 'Aceptable' : 'Revisar'}
              />
            </div>

            <h3 className="text-[10px] uppercase tracking-widest text-slate-500 font-bold mb-3">
              Métricas de Coherencia y Timing
            </h3>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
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
            </div>

            <h3 className="text-[10px] uppercase tracking-widest text-slate-500 font-bold mb-3">
              Métricas de Subwoofer
            </h3>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              <MetricCard
                label="Rechazo Trasero"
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

          {/* Summary Card */}
          <SummaryCard summary={result.summary} />

          {/* Warnings Panel */}
          <div>
            <h3 className="text-[10px] uppercase tracking-widest text-slate-500 font-bold mb-3 flex items-center gap-2">
              <AlertTriangle size={14} />
              Advertencias ({result.warnings.length})
            </h3>
            <WarningsPanel
              warnings={result.warnings}
              filterCategory={activeCategory ? [activeCategory] : undefined}
              maxVisible={5}
            />
          </div>

          {/* Recommendations Panel */}
          <div>
            <h3 className="text-[10px] uppercase tracking-widest text-slate-500 font-bold mb-3 flex items-center gap-2">
              <Zap size={14} />
              Recomendaciones ({result.recommendations.length})
            </h3>
            <RecommendationsPanel
              recommendations={result.recommendations}
              maxVisible={5}
            />
          </div>

          {/* Processor Preset */}
          <div>
            <h3 className="text-[10px] uppercase tracking-widest text-slate-500 font-bold mb-3 flex items-center gap-2">
              <Settings size={14} />
              Configuración de Procesador Recomendada
            </h3>
            <ProcessorPresetPanel
              preset={result.processorPreset}
              onExport={(format) => {
                console.log('Export preset as', format);
              }}
            />
          </div>
        </div>
      ) : null}
    </AccordionSection>
  );
};

export default SystemAnalysisDashboard;
