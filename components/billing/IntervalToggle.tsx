import React from 'react';
import type { BillingInterval } from '../../lib/api';
import { annualSavingsPct } from '../../lib/plan';

interface IntervalToggleProps {
  value: BillingInterval;
  onChange: (interval: BillingInterval) => void;
  className?: string;
}

/**
 * Selector Mensual / Anual de los planes de pago. El anual muestra su ahorro (≈ 2 meses gratis),
 * calculado con los precios de lib/plan.ts (el mismo porcentaje en los tres planes).
 */
export const IntervalToggle: React.FC<IntervalToggleProps> = ({ value, onChange, className = '' }) => {
  const option = (interval: BillingInterval, label: React.ReactNode) => (
    <button
      type="button"
      role="radio"
      aria-checked={value === interval}
      onClick={() => onChange(interval)}
      className={`flex-1 px-4 py-2 rounded-full text-xs font-bold transition-all ${
        value === interval ? 'bg-cyan-500 text-black shadow-[0_0_15px_rgba(6,182,212,0.35)]' : 'text-slate-400 hover:text-white'
      }`}
    >
      {label}
    </button>
  );
  return (
    <div role="radiogroup" aria-label="Periodo de facturación" className={`flex items-center gap-1 p-1 rounded-full bg-black/40 border border-white/10 ${className}`}>
      {option('month', 'Mensual')}
      {option('year', (
        <>
          Anual <span className={value === 'year' ? 'text-black/70' : 'text-emerald-400'}>· ahorra {annualSavingsPct('core')} %</span>
        </>
      ))}
    </div>
  );
};
