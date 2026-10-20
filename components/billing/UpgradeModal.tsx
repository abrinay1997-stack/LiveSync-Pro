import React, { useEffect, useState } from 'react';
import {
  X, Check, Minus, Loader2, CreditCard, Zap, FolderPlus, PenTool, FileText, Layers, Sparkles, Crown,
} from 'lucide-react';
import { useStripe } from '../../hooks/useStripe';
import { usePromo } from '../../hooks/usePromo';
import { PromoBanner } from './PromoBanner';
import { IntervalToggle } from './IntervalToggle';
import {
  FREE_AI_TRIAL, FREE_PROJECT_LIMIT, annualPerMonth, annualSavingsPct, formatUsd, planPrice, type UpgradeReason,
} from '../../lib/plan';
import type { BillingInterval } from '../../lib/api';

interface UpgradeModalProps {
  reason: UpgradeReason;
  onClose: () => void;
  /** Canje de clave de licencia (mismo flujo que la antigua vista de licencia inactiva). Devuelve true si se activó. */
  onRedeemLicense?: (code: string) => Promise<boolean>;
  /** Abre la vista de planes (Partner, Corporativo, código de equipo, soporte). */
  onShowPlans?: () => void;
  /** Periodo elegido en la landing (por defecto, mensual). */
  initialInterval?: BillingInterval;
}

type RowKey = 'engine' | 'projects' | 'bands' | 'pdf' | 'cad' | 'ai' | 'docs';

const COPY: Record<UpgradeReason, { icon: React.ReactNode; title: string; body: string; row?: RowKey }> = {
  projects: {
    icon: <FolderPlus size={28} />,
    title: `Ya tienes ${FREE_PROJECT_LIMIT} proyectos en la nube`,
    body: 'El plan Gratis guarda hasta 3 proyectos propios. Los que ya tienes siguen abiertos y editables; con Pro creas todos los que necesites.',
    row: 'projects',
  },
  export_cad: {
    icon: <PenTool size={28} />,
    title: 'Exporta tu diseño a CAD (DXF)',
    body: 'La exportación DXF para AutoCAD, Vectorworks o SketchUp está incluida en Pro.',
    row: 'cad',
  },
  export_pdf: {
    icon: <FileText size={28} />,
    title: 'Informe PDF profesional, sin marca',
    body: 'En Gratis cada página del PDF lleva el pie «Calculado con LiveSync Pro». Con Pro entregas el informe limpio a promotores, recintos y riggers.',
    row: 'pdf',
  },
  bands: {
    icon: <Layers size={28} />,
    title: 'Mapa de cobertura en todas las bandas',
    body: 'En Gratis ves el mapa a 1 kHz. Pro desbloquea el resto de bandas calculadas y la comparación entre bandas.',
    row: 'bands',
  },
  ai: {
    icon: <Sparkles size={28} />,
    title: 'Sigue trabajando con el Ingeniero IA',
    body: `Las ${FREE_AI_TRIAL} preguntas de bienvenida se han agotado o el cupo gratuito de hoy está lleno. Pro incluye el Ingeniero IA completo, con el contexto de tu proyecto y fuentes citadas, dentro de un presupuesto diario.`,
    row: 'ai',
  },
  generic: {
    icon: <Zap size={28} />,
    title: 'Pasa a LiveSync Pro',
    body: 'La física es gratis. Pro es para trabajar en serio: exportación profesional, nube ilimitada, todas las bandas e Ingeniero IA completo.',
  },
};

const ROWS: { key: RowKey; label: string; detail?: string; free: React.ReactNode; pro: React.ReactNode }[] = [
  {
    key: 'engine',
    label: 'Motor físico completo',
    detail: 'alineación, delays, subs, torres, acústica, atmósfera, eléctrica, rigging, 3D',
    free: true,
    pro: true,
  },
  { key: 'projects', label: 'Proyectos en la nube', free: `${FREE_PROJECT_LIMIT}`, pro: 'Ilimitados' },
  { key: 'bands', label: 'Mapa de cobertura por bandas', free: 'Banda de 1 kHz', pro: 'Todas las bandas' },
  { key: 'pdf', label: 'Informe PDF', free: 'Con pie «Calculado con LiveSync Pro»', pro: 'Profesional, sin marca' },
  { key: 'cad', label: 'Exportación CAD (DXF)', free: false, pro: true },
  { key: 'ai', label: 'Ingeniero IA', detail: 'contexto del proyecto y fuentes citadas', free: `${FREE_AI_TRIAL} preguntas de bienvenida`, pro: 'Completo, con presupuesto diario' },
  { key: 'docs', label: 'Manual y base científica', free: true, pro: true },
];

const GRID = 'grid grid-cols-[minmax(0,1fr)_5.25rem_6.25rem] sm:grid-cols-[minmax(0,1fr)_8rem_9rem]';

function Cell({ value, pro }: { value: React.ReactNode; pro?: boolean }) {
  if (value === true) return <Check size={16} className={pro ? 'text-cyan-400 mx-auto' : 'text-slate-400 mx-auto'} aria-label="Incluido" />;
  if (value === false) return <Minus size={16} className="text-slate-600 mx-auto" aria-label="No incluido" />;
  return <span className={pro ? 'text-cyan-200 font-semibold' : 'text-slate-400'}>{value}</span>;
}

/**
 * Paywall en el momento de la intención (docs/ESTRATEGIA_CRECIMIENTO.md §4): dice qué desbloquea,
 * muestra el precio y lleva directo a Stripe Checkout. Nunca bloquea lo que ya funciona en Gratis.
 */
export const UpgradeModal: React.FC<UpgradeModalProps> = ({ reason, onClose, onRedeemLicense, onShowPlans, initialInterval }) => {
  const { createCheckout, loading, error, clearError } = useStripe();
  const promo = usePromo();
  const [licenseKey, setLicenseKey] = useState('');
  const [redeeming, setRedeeming] = useState(false);
  const [interval, setInterval] = useState<BillingInterval>(initialInterval ?? 'month');
  const copy = COPY[reason];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const unlock = async () => {
    clearError();
    await createCheckout('core', interval);
  };

  const redeem = async () => {
    if (!licenseKey.trim() || !onRedeemLicense) return;
    setRedeeming(true);
    const ok = await onRedeemLicense(licenseKey);
    setRedeeming(false);
    if (ok) {
      setLicenseKey('');
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-[150] bg-black/85 backdrop-blur-md overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upgrade-title"
      onClick={onClose}
    >
      <div className="flex min-h-full items-center justify-center p-4">
        <div
          className="relative w-full max-w-2xl bg-[#0b0f17] border border-cyan-500/25 rounded-3xl shadow-[0_0_60px_rgba(6,182,212,0.12)] animate-in zoom-in-95 duration-200"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            onClick={onClose}
            className="absolute top-4 right-4 p-2 rounded-full text-slate-500 hover:text-white hover:bg-white/10"
            aria-label="Cerrar"
          >
            <X size={20} />
          </button>

          <div className="p-6 md:p-8">
            <div className="flex items-start gap-4 mb-6 pr-8">
              <div className="shrink-0 w-14 h-14 rounded-2xl bg-cyan-500/10 border border-cyan-500/20 text-cyan-400 flex items-center justify-center">
                {copy.icon}
              </div>
              <div>
                <h2 id="upgrade-title" className="text-xl md:text-2xl font-bold text-white tracking-tight">{copy.title}</h2>
                <p className="text-sm text-slate-400 mt-1 leading-relaxed">{copy.body}</p>
              </div>
            </div>

            {/* Gratis frente a Pro (§3) */}
            <div className="rounded-2xl border border-white/10 overflow-hidden text-[11px] sm:text-xs mb-6">
              <div className={`${GRID} bg-white/5 font-bold uppercase tracking-wider text-[10px]`}>
                <div className="px-3 py-2 text-slate-500">Función</div>
                <div className="px-2 py-2 text-center text-slate-400">Gratis</div>
                <div className="px-2 py-2 text-center text-cyan-400 bg-cyan-500/10">Pro</div>
              </div>
              {ROWS.map((r) => {
                const highlight = r.key === copy.row;
                return (
                  <div
                    key={r.key}
                    className={`${GRID} items-center border-t border-white/5 ${highlight ? 'bg-cyan-500/10' : ''}`}
                  >
                    <div className={`px-3 py-2 leading-snug ${highlight ? 'text-white font-semibold' : 'text-slate-300'}`}>
                      {r.label}
                      {r.detail && <span className="hidden sm:block text-[10px] font-normal text-slate-500">{r.detail}</span>}
                    </div>
                    <div className="px-2 py-2 text-center leading-snug"><Cell value={r.free} /></div>
                    <div className="px-2 py-2 text-center leading-snug bg-cyan-500/5"><Cell value={r.pro} pro /></div>
                  </div>
                );
              })}
            </div>

            {promo && <PromoBanner promo={promo} className="mb-4" />}

            <IntervalToggle value={interval} onChange={setInterval} className="mb-3 sm:max-w-xs" />
            <div className="flex flex-col sm:flex-row sm:items-center gap-4 mb-2">
              <div className="flex-1">
                <div className="text-2xl font-bold text-white">
                  {formatUsd(planPrice('core', interval))} USD<span className="text-sm font-normal text-slate-400">/{interval === 'month' ? 'mes' : 'año'}</span>
                  {interval === 'year' && (
                    <span className="ml-2 text-sm font-normal text-slate-400">(≈ {formatUsd(annualPerMonth('core'))} USD/mes)</span>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {interval === 'month'
                    ? `Plan Pro · renovación mensual · cancelas cuando quieras · en anual ahorras ${annualSavingsPct('core')} %`
                    : `Plan Pro · renovación anual (≈ 2 meses gratis) · cancelas cuando quieras`}
                </p>
              </div>
              <button
                onClick={unlock}
                disabled={loading}
                className="sm:w-56 py-3.5 px-5 rounded-xl bg-gradient-to-r from-cyan-500 to-purple-600 hover:from-cyan-400 hover:to-purple-500 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(6,182,212,0.25)] disabled:opacity-60"
              >
                {loading ? <Loader2 size={18} className="animate-spin" /> : <CreditCard size={18} />}
                Desbloquear Pro
              </button>
            </div>
            <p className="text-[10px] text-slate-500 mb-4">Pago seguro con tarjeta vía Stripe. Garantía de devolución de 7 días.</p>
            {error && (
              <div className="bg-red-500/10 border border-red-500/20 rounded-lg p-2 mb-4" role="alert">
                <p className="text-xs text-red-400">{error.message}</p>
              </div>
            )}

            {onRedeemLicense && (
              <div className="bg-slate-800/40 p-4 rounded-xl border border-white/10 mb-4">
                <label htmlFor="upgrade-license" className="text-[10px] text-emerald-400 uppercase font-bold mb-2 flex items-center gap-1">
                  <Zap size={12} /> Tengo una clave de licencia
                </label>
                <div className="flex gap-2">
                  <input
                    id="upgrade-license"
                    type="text"
                    value={licenseKey}
                    onChange={(e) => setLicenseKey(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') redeem();
                    }}
                    placeholder="XXXX-YYYY-ZZZZ"
                    className="bg-black/40 border border-white/10 rounded-lg px-3 py-2 text-xs text-white w-full outline-none focus:border-emerald-500 font-mono uppercase"
                  />
                  <button
                    onClick={redeem}
                    disabled={redeeming || !licenseKey.trim()}
                    className="bg-emerald-500 hover:bg-emerald-400 text-black px-3 py-2 rounded-lg font-bold text-xs disabled:opacity-50 min-w-[76px]"
                  >
                    {redeeming ? '...' : 'Canjear'}
                  </button>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              {onShowPlans ? (
                <button onClick={onShowPlans} className="text-xs text-slate-400 hover:text-purple-300 flex items-center gap-1.5">
                  <Crown size={13} /> Equipos y Directorio: planes Partner y Corporativo
                </button>
              ) : (
                <span />
              )}
              <button onClick={onClose} className="text-xs font-bold uppercase tracking-widest text-slate-500 hover:text-white py-2">
                Seguir en Gratis
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
