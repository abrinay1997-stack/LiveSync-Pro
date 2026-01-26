/**
 * WARNINGS PANEL COMPONENT
 *
 * Displays analysis warnings with severity indicators
 * and categorization.
 */

import React, { useState } from 'react';
import {
  AlertTriangle,
  AlertCircle,
  Info,
  ChevronDown,
  ChevronRight,
  Volume2,
  Radio,
  Clock,
  Layers,
  Target,
  Settings
} from 'lucide-react';
import type {
  UnifiedWarning,
  WarningSeverity,
  WarningCategory
} from '../../utils/physics/unifiedAnalysis/types';

interface WarningsPanelProps {
  /** Warnings to display */
  warnings: UnifiedWarning[];
  /** Collapsed by default */
  collapsedByDefault?: boolean;
  /** Max warnings to show before "show more" */
  maxVisible?: number;
  /** Filter by severity */
  filterSeverity?: WarningSeverity[];
  /** Filter by category */
  filterCategory?: WarningCategory[];
  /** Enable grouped view by category */
  groupByCategory?: boolean;
  /** Compact mode for dense display */
  compact?: boolean;
}

/**
 * Gets icon for warning severity
 */
function getSeverityIcon(severity: WarningSeverity, size: number = 16) {
  switch (severity) {
    case 'critical':
      return <AlertTriangle size={size} className="text-red-400" />;
    case 'warning':
      return <AlertCircle size={size} className="text-yellow-400" />;
    case 'info':
      return <Info size={size} className="text-cyan-400" />;
  }
}

/**
 * Gets colors for severity
 */
function getSeverityColors(severity: WarningSeverity): {
  bg: string;
  border: string;
  text: string;
} {
  switch (severity) {
    case 'critical':
      return {
        bg: 'bg-red-500/10',
        border: 'border-red-500/20',
        text: 'text-red-400'
      };
    case 'warning':
      return {
        bg: 'bg-yellow-500/10',
        border: 'border-yellow-500/20',
        text: 'text-yellow-400'
      };
    case 'info':
      return {
        bg: 'bg-cyan-500/10',
        border: 'border-cyan-500/20',
        text: 'text-cyan-400'
      };
  }
}

/**
 * Gets icon for warning category
 */
function getCategoryIcon(category: WarningCategory, size: number = 14) {
  switch (category) {
    case 'spl':
      return <Volume2 size={size} />;
    case 'coverage':
      return <Target size={size} />;
    case 'coherence':
      return <Radio size={size} />;
    case 'timing':
      return <Clock size={size} />;
    case 'subwoofer':
      return <Layers size={size} />;
    case 'zone':
      return <Target size={size} />;
    case 'system':
      return <Settings size={size} />;
  }
}

/**
 * Gets category label in Spanish
 */
function getCategoryLabel(category: WarningCategory): string {
  switch (category) {
    case 'spl': return 'SPL';
    case 'coverage': return 'Cobertura';
    case 'coherence': return 'Coherencia';
    case 'timing': return 'Timing';
    case 'subwoofer': return 'Subwoofer';
    case 'zone': return 'Zona';
    case 'system': return 'Sistema';
  }
}

/**
 * Individual warning item
 */
const WarningItem: React.FC<{
  warning: UnifiedWarning;
  expanded?: boolean;
  onToggle?: () => void;
}> = ({ warning, expanded = false, onToggle }) => {
  const colors = getSeverityColors(warning.severity);
  const hasDetails = warning.affectedSources?.length ||
    warning.affectedZones?.length ||
    warning.currentValue !== undefined;

  return (
    <div className={`
      rounded-xl border p-3
      ${colors.bg} ${colors.border}
      transition-all duration-200
    `}>
      <div
        className={`flex items-start gap-3 ${hasDetails ? 'cursor-pointer' : ''}`}
        onClick={hasDetails ? onToggle : undefined}
      >
        {/* Severity icon */}
        <div className="mt-0.5 shrink-0">
          {getSeverityIcon(warning.severity, 18)}
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0">
          {/* Category badge */}
          <div className="flex items-center gap-2 mb-1">
            <span className={`
              inline-flex items-center gap-1 px-2 py-0.5
              text-[9px] uppercase tracking-wider font-bold
              rounded-full bg-white/5 text-slate-400
            `}>
              {getCategoryIcon(warning.category, 10)}
              {getCategoryLabel(warning.category)}
            </span>
            <span className="text-[9px] text-slate-600 font-mono">
              {warning.code}
            </span>
          </div>

          {/* Message */}
          <p className="text-sm text-slate-300">{warning.message}</p>

          {/* Expanded details */}
          {expanded && hasDetails && (
            <div className="mt-3 pt-3 border-t border-white/5 space-y-2">
              {warning.affectedSources && warning.affectedSources.length > 0 && (
                <div className="text-xs text-slate-500">
                  <span className="font-bold">Fuentes afectadas: </span>
                  {warning.affectedSources.join(', ')}
                </div>
              )}
              {warning.affectedZones && warning.affectedZones.length > 0 && (
                <div className="text-xs text-slate-500">
                  <span className="font-bold">Zonas afectadas: </span>
                  {warning.affectedZones.join(', ')}
                </div>
              )}
              {warning.currentValue !== undefined && warning.targetValue !== undefined && (
                <div className="text-xs text-slate-500">
                  <span className="font-bold">Valor actual: </span>
                  <span className={colors.text}>{warning.currentValue.toFixed(1)}</span>
                  <span className="mx-2">→</span>
                  <span className="font-bold">Objetivo: </span>
                  <span className="text-emerald-400">{warning.targetValue.toFixed(1)}</span>
                </div>
              )}
              {warning.frequency && (
                <div className="text-xs text-slate-500">
                  <span className="font-bold">Frecuencia: </span>
                  {warning.frequency} Hz
                </div>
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
    </div>
  );
};

/**
 * Summary counter badge
 */
const SummaryBadge: React.FC<{
  count: number;
  severity: WarningSeverity;
  label: string;
}> = ({ count, severity, label }) => {
  if (count === 0) return null;

  const colors = getSeverityColors(severity);

  return (
    <div className={`
      inline-flex items-center gap-1.5 px-3 py-1.5
      rounded-full ${colors.bg} ${colors.border} border
    `}>
      {getSeverityIcon(severity, 14)}
      <span className={`text-sm font-bold font-mono ${colors.text}`}>{count}</span>
      <span className="text-[10px] text-slate-500 uppercase">{label}</span>
    </div>
  );
};

/**
 * Category group component for grouped view
 */
const CategoryGroup: React.FC<{
  category: WarningCategory;
  warnings: UnifiedWarning[];
  expandedId: string | null;
  setExpandedId: (id: string | null) => void;
  defaultExpanded?: boolean;
}> = ({ category, warnings, expandedId, setExpandedId, defaultExpanded = false }) => {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);

  const criticalCount = warnings.filter(w => w.severity === 'critical').length;
  const warningCount = warnings.filter(w => w.severity === 'warning').length;

  const maxSeverity: WarningSeverity = criticalCount > 0
    ? 'critical'
    : warningCount > 0
      ? 'warning'
      : 'info';

  const colors = getSeverityColors(maxSeverity);

  return (
    <div className={`rounded-xl border ${colors.border} overflow-hidden`}>
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className={`
          w-full px-3 py-2 flex items-center justify-between
          ${colors.bg} hover:bg-white/5 transition-colors
        `}
      >
        <div className="flex items-center gap-2">
          {getCategoryIcon(category, 16)}
          <span className="font-semibold text-white text-sm">
            {getCategoryLabel(category)}
          </span>
          <span className="text-xs text-slate-500">
            ({warnings.length})
          </span>
        </div>
        <div className="flex items-center gap-2">
          {criticalCount > 0 && (
            <span className="text-xs px-1.5 py-0.5 rounded bg-red-500/20 text-red-400 font-mono">
              {criticalCount}
            </span>
          )}
          {warningCount > 0 && (
            <span className="text-xs px-1.5 py-0.5 rounded bg-yellow-500/20 text-yellow-400 font-mono">
              {warningCount}
            </span>
          )}
          <ChevronDown
            size={14}
            className={`text-slate-500 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
          />
        </div>
      </button>
      {isExpanded && (
        <div className="p-2 space-y-2 bg-black/20">
          {warnings.map(warning => (
            <WarningItem
              key={warning.id}
              warning={warning}
              expanded={expandedId === warning.id}
              onToggle={() => setExpandedId(
                expandedId === warning.id ? null : warning.id
              )}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export const WarningsPanel: React.FC<WarningsPanelProps> = ({
  warnings,
  collapsedByDefault = false,
  maxVisible = 5,
  filterSeverity,
  filterCategory,
  groupByCategory = false,
  compact = false
}) => {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [viewMode, setViewMode] = useState<'list' | 'grouped'>(groupByCategory ? 'grouped' : 'list');

  // Filter warnings
  let filteredWarnings = warnings;
  if (filterSeverity && filterSeverity.length > 0) {
    filteredWarnings = filteredWarnings.filter(w =>
      filterSeverity.includes(w.severity)
    );
  }
  if (filterCategory && filterCategory.length > 0) {
    filteredWarnings = filteredWarnings.filter(w =>
      filterCategory.includes(w.category)
    );
  }

  // Sort by severity
  const sortedWarnings = [...filteredWarnings].sort((a, b) => {
    const severityOrder: Record<WarningSeverity, number> = {
      critical: 0,
      warning: 1,
      info: 2
    };
    return severityOrder[a.severity] - severityOrder[b.severity];
  });

  // Group by category
  const groupedWarnings = sortedWarnings.reduce((acc, warning) => {
    if (!acc[warning.category]) {
      acc[warning.category] = [];
    }
    acc[warning.category].push(warning);
    return acc;
  }, {} as Record<WarningCategory, UnifiedWarning[]>);

  // Count by severity
  const criticalCount = sortedWarnings.filter(w => w.severity === 'critical').length;
  const warningCount = sortedWarnings.filter(w => w.severity === 'warning').length;
  const infoCount = sortedWarnings.filter(w => w.severity === 'info').length;

  // Limit visible warnings
  const visibleWarnings = showAll
    ? sortedWarnings
    : sortedWarnings.slice(0, maxVisible);
  const hiddenCount = sortedWarnings.length - visibleWarnings.length;

  if (sortedWarnings.length === 0) {
    return (
      <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/20 p-6 text-center">
        <div className="flex items-center justify-center gap-2 text-emerald-400">
          <Info size={20} />
          <span className="font-semibold">Sin advertencias</span>
        </div>
        <p className="text-sm text-slate-400 mt-2">
          El sistema no presenta problemas detectados.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header with summary badges and view toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <SummaryBadge count={criticalCount} severity="critical" label="críticas" />
          <SummaryBadge count={warningCount} severity="warning" label="alertas" />
          <SummaryBadge count={infoCount} severity="info" label="info" />
        </div>

        {/* View mode toggle (only show if more than 3 warnings) */}
        {sortedWarnings.length > 3 && (
          <div className="flex items-center gap-1 bg-white/5 rounded-lg p-0.5">
            <button
              onClick={() => setViewMode('list')}
              className={`
                px-2 py-1 text-[10px] rounded uppercase tracking-wider transition-colors
                ${viewMode === 'list'
                  ? 'bg-cyan-500/20 text-cyan-400'
                  : 'text-slate-500 hover:text-slate-300'
                }
              `}
            >
              Lista
            </button>
            <button
              onClick={() => setViewMode('grouped')}
              className={`
                px-2 py-1 text-[10px] rounded uppercase tracking-wider transition-colors
                ${viewMode === 'grouped'
                  ? 'bg-cyan-500/20 text-cyan-400'
                  : 'text-slate-500 hover:text-slate-300'
                }
              `}
            >
              Agrupado
            </button>
          </div>
        )}
      </div>

      {/* Grouped view */}
      {viewMode === 'grouped' ? (
        <div className="space-y-2">
          {(Object.entries(groupedWarnings) as [WarningCategory, UnifiedWarning[]][])
            .sort((a, b) => {
              // Sort categories by max severity in each
              const getSeverityScore = (warns: UnifiedWarning[]) => {
                if (warns.some(w => w.severity === 'critical')) return 0;
                if (warns.some(w => w.severity === 'warning')) return 1;
                return 2;
              };
              return getSeverityScore(a[1]) - getSeverityScore(b[1]);
            })
            .map(([category, categoryWarnings]) => (
              <CategoryGroup
                key={category}
                category={category}
                warnings={categoryWarnings}
                expandedId={expandedId}
                setExpandedId={setExpandedId}
                defaultExpanded={categoryWarnings.some(w => w.severity === 'critical')}
              />
            ))
          }
        </div>
      ) : (
        /* List view */
        <>
          <div className={`space-y-2 ${compact ? 'max-h-[300px] overflow-y-auto pr-2' : ''}`}>
            {visibleWarnings.map(warning => (
              <WarningItem
                key={warning.id}
                warning={warning}
                expanded={expandedId === warning.id}
                onToggle={() => setExpandedId(
                  expandedId === warning.id ? null : warning.id
                )}
              />
            ))}
          </div>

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
              Mostrar {hiddenCount} más...
            </button>
          )}

          {showAll && sortedWarnings.length > maxVisible && (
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
        </>
      )}
    </div>
  );
};

export default WarningsPanel;
