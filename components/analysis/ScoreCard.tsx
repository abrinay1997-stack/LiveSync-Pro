/**
 * SCORE CARD COMPONENT
 *
 * Displays a score with visual indicator (0-100 scale).
 * Used for overall system score and category scores.
 */

import React from 'react';
import {
  CheckCircle,
  AlertCircle,
  AlertTriangle,
  XCircle,
  TrendingUp
} from 'lucide-react';
import type { SystemStatus } from '../../utils/physics/unifiedAnalysis/types';

interface ScoreCardProps {
  /** Score value (0-100) */
  score: number;
  /** Card title */
  title: string;
  /** Optional subtitle */
  subtitle?: string;
  /** Show large format */
  large?: boolean;
  /** System status for coloring */
  status?: SystemStatus;
  /** Show trend indicator */
  showTrend?: boolean;
  /** Previous score for trend */
  previousScore?: number;
}

/**
 * Gets status from score if not provided
 */
function getStatusFromScore(score: number): SystemStatus {
  if (score >= 90) return 'excellent';
  if (score >= 75) return 'good';
  if (score >= 60) return 'acceptable';
  if (score >= 40) return 'needs-optimization';
  return 'critical';
}

/**
 * Gets color classes based on status
 */
function getStatusColors(status: SystemStatus): {
  text: string;
  bg: string;
  border: string;
  glow: string;
  ring: string;
} {
  switch (status) {
    case 'excellent':
      return {
        text: 'text-emerald-400',
        bg: 'bg-emerald-500/20',
        border: 'border-emerald-500/30',
        glow: 'shadow-[0_0_30px_rgba(16,185,129,0.2)]',
        ring: 'stroke-emerald-400'
      };
    case 'good':
      return {
        text: 'text-cyan-400',
        bg: 'bg-cyan-500/20',
        border: 'border-cyan-500/30',
        glow: 'shadow-[0_0_30px_rgba(6,182,212,0.2)]',
        ring: 'stroke-cyan-400'
      };
    case 'acceptable':
      return {
        text: 'text-yellow-400',
        bg: 'bg-yellow-500/20',
        border: 'border-yellow-500/30',
        glow: 'shadow-[0_0_30px_rgba(234,179,8,0.2)]',
        ring: 'stroke-yellow-400'
      };
    case 'needs-optimization':
      return {
        text: 'text-orange-400',
        bg: 'bg-orange-500/20',
        border: 'border-orange-500/30',
        glow: 'shadow-[0_0_30px_rgba(249,115,22,0.2)]',
        ring: 'stroke-orange-400'
      };
    case 'critical':
      return {
        text: 'text-red-400',
        bg: 'bg-red-500/20',
        border: 'border-red-500/30',
        glow: 'shadow-[0_0_30px_rgba(239,68,68,0.2)]',
        ring: 'stroke-red-400'
      };
  }
}

/**
 * Gets status icon
 */
function getStatusIcon(status: SystemStatus, size: number) {
  switch (status) {
    case 'excellent':
      return <CheckCircle size={size} className="text-emerald-400" />;
    case 'good':
      return <CheckCircle size={size} className="text-cyan-400" />;
    case 'acceptable':
      return <AlertCircle size={size} className="text-yellow-400" />;
    case 'needs-optimization':
      return <AlertTriangle size={size} className="text-orange-400" />;
    case 'critical':
      return <XCircle size={size} className="text-red-400" />;
  }
}

/**
 * Gets status label in Spanish
 */
function getStatusLabel(status: SystemStatus): string {
  switch (status) {
    case 'excellent': return 'Excelente';
    case 'good': return 'Bueno';
    case 'acceptable': return 'Aceptable';
    case 'needs-optimization': return 'Necesita Optimización';
    case 'critical': return 'Crítico';
  }
}

/**
 * Circular progress ring component
 */
const CircularProgress: React.FC<{
  progress: number;
  size: number;
  strokeWidth: number;
  strokeClass: string;
}> = ({ progress, size, strokeWidth, strokeClass }) => {
  const radius = (size - strokeWidth) / 2;
  const circumference = radius * 2 * Math.PI;
  const offset = circumference - (progress / 100) * circumference;

  return (
    <svg width={size} height={size} className="transform -rotate-90">
      {/* Background ring */}
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        strokeWidth={strokeWidth}
        fill="none"
        className="stroke-white/5"
      />
      {/* Progress ring */}
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        strokeWidth={strokeWidth}
        fill="none"
        strokeLinecap="round"
        className={`${strokeClass} transition-all duration-1000 ease-out`}
        style={{
          strokeDasharray: circumference,
          strokeDashoffset: offset
        }}
      />
    </svg>
  );
};

export const ScoreCard: React.FC<ScoreCardProps> = ({
  score,
  title,
  subtitle,
  large = false,
  status,
  showTrend = false,
  previousScore
}) => {
  const effectiveStatus = status || getStatusFromScore(score);
  const colors = getStatusColors(effectiveStatus);
  const trend = previousScore !== undefined ? score - previousScore : 0;

  if (large) {
    // Large format for overall score
    return (
      <div className={`
        relative overflow-hidden rounded-3xl p-6 md:p-8
        ${colors.bg} ${colors.border} border
        ${colors.glow}
        backdrop-blur-xl
      `}>
        {/* Background gradient */}
        <div className="absolute inset-0 bg-gradient-to-br from-white/5 to-transparent pointer-events-none" />

        <div className="relative flex items-center gap-6 md:gap-8">
          {/* Score ring */}
          <div className="relative">
            <CircularProgress
              progress={score}
              size={120}
              strokeWidth={8}
              strokeClass={colors.ring}
            />
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className={`text-4xl font-bold font-mono ${colors.text}`}>
                {Math.round(score)}
              </span>
              <span className="text-[10px] text-slate-500 uppercase tracking-wider">
                /100
              </span>
            </div>
          </div>

          {/* Labels */}
          <div className="flex-1">
            <h3 className="text-2xl font-bold text-white mb-1">{title}</h3>
            <div className="flex items-center gap-2 mb-2">
              {getStatusIcon(effectiveStatus, 20)}
              <span className={`text-sm font-semibold ${colors.text}`}>
                {getStatusLabel(effectiveStatus)}
              </span>
            </div>
            {subtitle && (
              <p className="text-sm text-slate-400">{subtitle}</p>
            )}
            {showTrend && trend !== 0 && (
              <div className={`flex items-center gap-1 mt-2 text-sm ${
                trend > 0 ? 'text-emerald-400' : 'text-red-400'
              }`}>
                <TrendingUp
                  size={14}
                  className={trend < 0 ? 'rotate-180' : ''}
                />
                <span>{trend > 0 ? '+' : ''}{trend.toFixed(1)}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Small format for category scores
  return (
    <div className={`
      rounded-2xl p-4
      bg-slate-900/40 border border-white/5
      hover:border-white/10 transition-all duration-300
    `}>
      <div className="flex items-center justify-between mb-3">
        <span className="text-[10px] uppercase tracking-widest text-slate-500 font-bold">
          {title}
        </span>
        {getStatusIcon(effectiveStatus, 16)}
      </div>

      <div className="flex items-end gap-2">
        <span className={`text-3xl font-bold font-mono ${colors.text}`}>
          {Math.round(score)}
        </span>
        <span className="text-sm text-slate-600 mb-1">/100</span>
      </div>

      {/* Progress bar */}
      <div className="mt-3 h-1.5 bg-white/5 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-700 ease-out ${colors.bg.replace('/20', '')}`}
          style={{ width: `${score}%` }}
        />
      </div>

      {subtitle && (
        <p className="text-[10px] text-slate-500 mt-2">{subtitle}</p>
      )}
    </div>
  );
};

export default ScoreCard;
