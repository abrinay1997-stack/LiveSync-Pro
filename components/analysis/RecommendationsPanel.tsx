/**
 * RECOMMENDATIONS PANEL COMPONENT
 *
 * Displays prioritized recommendations for system optimization
 * with actionable adjustment parameters.
 */

import React, { useState } from 'react';
import {
  Zap,
  Clock,
  Volume2,
  RotateCcw,
  Move,
  PlusCircle,
  Compass,
  Radio,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  ArrowRight,
  Clipboard,
  Check
} from 'lucide-react';
import type {
  UnifiedRecommendation,
  RecommendationPriority,
  RecommendationAction
} from '../../utils/physics/unifiedAnalysis/types';

interface RecommendationsPanelProps {
  /** Recommendations to display */
  recommendations: UnifiedRecommendation[];
  /** Max recommendations to show before "show more" */
  maxVisible?: number;
  /** Filter by priority */
  filterPriority?: RecommendationPriority[];
  /** Callback when copy values */
  onCopyValues?: (recommendation: UnifiedRecommendation) => void;
}

/**
 * Gets colors for priority
 */
function getPriorityColors(priority: RecommendationPriority): {
  bg: string;
  border: string;
  text: string;
  badge: string;
} {
  switch (priority) {
    case 'critical':
      return {
        bg: 'bg-red-500/10',
        border: 'border-red-500/20',
        text: 'text-red-400',
        badge: 'bg-red-500/20 text-red-400 border-red-500/30'
      };
    case 'high':
      return {
        bg: 'bg-orange-500/10',
        border: 'border-orange-500/20',
        text: 'text-orange-400',
        badge: 'bg-orange-500/20 text-orange-400 border-orange-500/30'
      };
    case 'medium':
      return {
        bg: 'bg-yellow-500/10',
        border: 'border-yellow-500/20',
        text: 'text-yellow-400',
        badge: 'bg-yellow-500/20 text-yellow-400 border-yellow-500/30'
      };
    case 'low':
      return {
        bg: 'bg-cyan-500/10',
        border: 'border-cyan-500/20',
        text: 'text-cyan-400',
        badge: 'bg-cyan-500/20 text-cyan-400 border-cyan-500/30'
      };
  }
}

/**
 * Gets priority label in Spanish
 */
function getPriorityLabel(priority: RecommendationPriority): string {
  switch (priority) {
    case 'critical': return 'Crítica';
    case 'high': return 'Alta';
    case 'medium': return 'Media';
    case 'low': return 'Baja';
  }
}

/**
 * Gets icon for action type
 */
function getActionIcon(action: RecommendationAction, size: number = 16) {
  switch (action) {
    case 'adjust-delay':
      return <Clock size={size} />;
    case 'adjust-gain':
      return <Volume2 size={size} />;
    case 'invert-polarity':
      return <RotateCcw size={size} />;
    case 'reposition':
      return <Move size={size} />;
    case 'add-source':
      return <PlusCircle size={size} />;
    case 'adjust-angle':
      return <Compass size={size} />;
    case 'change-crossover':
      return <Radio size={size} />;
    case 'verify-measurement':
      return <CheckSquare size={size} />;
    default:
      return <Zap size={size} />;
  }
}

/**
 * Gets action label in Spanish
 */
function getActionLabel(action: RecommendationAction): string {
  switch (action) {
    case 'adjust-delay': return 'Ajustar Delay';
    case 'adjust-gain': return 'Ajustar Ganancia';
    case 'invert-polarity': return 'Invertir Polaridad';
    case 'reposition': return 'Reposicionar';
    case 'add-source': return 'Agregar Fuente';
    case 'adjust-angle': return 'Ajustar Ángulo';
    case 'change-crossover': return 'Cambiar Crossover';
    case 'verify-measurement': return 'Verificar con Medición';
    default: return 'Acción';
  }
}

/**
 * Individual recommendation card
 */
const RecommendationCard: React.FC<{
  recommendation: UnifiedRecommendation;
  index: number;
  expanded?: boolean;
  onToggle?: () => void;
  onCopy?: () => void;
}> = ({ recommendation, index, expanded = false, onToggle, onCopy }) => {
  const colors = getPriorityColors(recommendation.priority);
  const [copied, setCopied] = useState(false);
  const hasDetails = recommendation.adjustmentParams ||
    recommendation.estimatedImprovement ||
    recommendation.improvesCategories.length > 0;

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (recommendation.adjustmentParams && onCopy) {
      onCopy();
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className={`
      rounded-xl border overflow-hidden
      ${colors.bg} ${colors.border}
      transition-all duration-200
    `}>
      {/* Header */}
      <div
        className={`flex items-start gap-3 p-4 ${hasDetails ? 'cursor-pointer' : ''}`}
        onClick={hasDetails ? onToggle : undefined}
      >
        {/* Number badge */}
        <div className={`
          shrink-0 w-7 h-7 rounded-lg
          flex items-center justify-center
          ${colors.badge} border
          font-bold font-mono text-sm
        `}>
          {index + 1}
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0">
          {/* Action badge */}
          <div className="flex items-center gap-2 mb-1.5">
            <span className={`
              inline-flex items-center gap-1.5 px-2 py-0.5
              text-[9px] uppercase tracking-wider font-bold
              rounded-full bg-white/5 ${colors.text}
            `}>
              {getActionIcon(recommendation.action, 12)}
              {getActionLabel(recommendation.action)}
            </span>
            <span className={`
              text-[9px] px-2 py-0.5 rounded-full border
              ${colors.badge}
            `}>
              {getPriorityLabel(recommendation.priority)}
            </span>
          </div>

          {/* Title */}
          <h4 className="font-semibold text-white mb-1">
            {recommendation.title}
          </h4>

          {/* Description */}
          <p className="text-sm text-slate-400">
            {recommendation.description}
          </p>

          {/* Target */}
          {(recommendation.targetSource || recommendation.targetZone) && (
            <div className="flex items-center gap-2 mt-2 text-xs text-slate-500">
              {recommendation.targetSource && (
                <span className="bg-white/5 px-2 py-0.5 rounded">
                  Fuente: {recommendation.targetSource}
                </span>
              )}
              {recommendation.targetZone && (
                <span className="bg-white/5 px-2 py-0.5 rounded">
                  Zona: {recommendation.targetZone}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Expand indicator */}
        {hasDetails && (
          <div className="shrink-0 text-slate-600">
            {expanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
          </div>
        )}
      </div>

      {/* Expanded details */}
      {expanded && hasDetails && (
        <div className="px-4 pb-4 pt-0 space-y-3">
          <div className="border-t border-white/5 pt-3" />

          {/* Adjustment parameters */}
          {recommendation.adjustmentParams && (
            <div className={`
              rounded-lg p-3 bg-black/20 border border-white/5
            `}>
              <div className="flex items-center justify-between mb-2">
                <span className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">
                  Ajuste Sugerido
                </span>
                <button
                  onClick={handleCopy}
                  className={`
                    flex items-center gap-1 px-2 py-1 rounded
                    text-[10px] transition-colors
                    ${copied
                      ? 'bg-emerald-500/20 text-emerald-400'
                      : 'bg-white/5 text-slate-500 hover:text-white hover:bg-white/10'
                    }
                  `}
                >
                  {copied ? <Check size={12} /> : <Clipboard size={12} />}
                  {copied ? 'Copiado' : 'Copiar'}
                </button>
              </div>

              <div className="flex items-center gap-3 font-mono">
                <span className="text-slate-400">
                  {recommendation.adjustmentParams.parameter}:
                </span>
                <span className="text-red-400 line-through opacity-60">
                  {recommendation.adjustmentParams.currentValue.toFixed(2)} {recommendation.adjustmentParams.unit}
                </span>
                <ArrowRight size={14} className="text-slate-600" />
                <span className={`font-bold ${colors.text}`}>
                  {recommendation.adjustmentParams.suggestedValue.toFixed(2)} {recommendation.adjustmentParams.unit}
                </span>
              </div>
            </div>
          )}

          {/* Estimated improvement */}
          {recommendation.estimatedImprovement && (
            <div className="flex items-center gap-2 text-sm">
              <Zap size={14} className="text-emerald-400" />
              <span className="text-slate-400">Mejora estimada:</span>
              <span className="text-emerald-400 font-bold">
                +{recommendation.estimatedImprovement.improvement.toFixed(1)} {recommendation.estimatedImprovement.unit}
              </span>
              <span className="text-slate-500">
                en {recommendation.estimatedImprovement.metric}
              </span>
            </div>
          )}

          {/* Categories improved */}
          {recommendation.improvesCategories.length > 0 && (
            <div className="flex flex-wrap gap-1">
              <span className="text-[10px] text-slate-500 mr-1">Mejora:</span>
              {recommendation.improvesCategories.map(cat => (
                <span
                  key={cat}
                  className="px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 text-[10px] uppercase"
                >
                  {cat}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const RecommendationsPanel: React.FC<RecommendationsPanelProps> = ({
  recommendations,
  maxVisible = 5,
  filterPriority,
  onCopyValues
}) => {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);

  // Filter recommendations
  let filteredRecommendations = recommendations;
  if (filterPriority && filterPriority.length > 0) {
    filteredRecommendations = filteredRecommendations.filter(r =>
      filterPriority.includes(r.priority)
    );
  }

  // Sort by priority
  const sortedRecommendations = [...filteredRecommendations].sort((a, b) => {
    const priorityOrder: Record<RecommendationPriority, number> = {
      critical: 0,
      high: 1,
      medium: 2,
      low: 3
    };
    return priorityOrder[a.priority] - priorityOrder[b.priority];
  });

  // Limit visible
  const visibleRecommendations = showAll
    ? sortedRecommendations
    : sortedRecommendations.slice(0, maxVisible);
  const hiddenCount = sortedRecommendations.length - visibleRecommendations.length;

  if (sortedRecommendations.length === 0) {
    return (
      <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/20 p-6 text-center">
        <div className="flex items-center justify-center gap-2 text-emerald-400">
          <Check size={20} />
          <span className="font-semibold">Sistema Optimizado</span>
        </div>
        <p className="text-sm text-slate-400 mt-2">
          No se detectaron oportunidades de mejora significativas.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {visibleRecommendations.map((rec, index) => (
        <RecommendationCard
          key={rec.id}
          recommendation={rec}
          index={index}
          expanded={expandedId === rec.id}
          onToggle={() => setExpandedId(expandedId === rec.id ? null : rec.id)}
          onCopy={onCopyValues ? () => onCopyValues(rec) : undefined}
        />
      ))}

      {/* Show more button */}
      {hiddenCount > 0 && (
        <button
          onClick={() => setShowAll(true)}
          className="
            w-full py-2 text-sm text-slate-500
            hover:text-white hover:bg-white/5
            rounded-lg transition-colors
          "
        >
          Ver {hiddenCount} recomendaciones más...
        </button>
      )}

      {showAll && sortedRecommendations.length > maxVisible && (
        <button
          onClick={() => setShowAll(false)}
          className="
            w-full py-2 text-sm text-slate-500
            hover:text-white hover:bg-white/5
            rounded-lg transition-colors
          "
        >
          Mostrar menos
        </button>
      )}
    </div>
  );
};

export default RecommendationsPanel;
