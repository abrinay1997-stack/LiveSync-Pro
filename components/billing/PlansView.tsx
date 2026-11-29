import React, { useState } from 'react';
import {
  X, ClipboardCopy, Zap, Users, RefreshCw, Mail, LogOut, ShoppingCart, CreditCard, Crown, Loader2, Check,
} from 'lucide-react';
import type { UserProfile } from '../../types';
import { useStripe } from '../../hooks/useStripe';
import { usePromo } from '../../hooks/usePromo';
import { PromoBanner } from './PromoBanner';
import { IntervalToggle } from './IntervalToggle';
import { CORPORATE_SEATS, FREE_AI_TRIAL, FREE_PROJECT_LIMIT, PLAN_PRICES, annualPerMonth, formatUsd, planFor, priceLabel } from '../../lib/plan';
import type { BillingInterval, PlanKey } from '../../lib/api';

interface PlansViewProps {
  currentUser: UserProfile | null;
  /** Plan elegido en la landing antes de iniciar sesión (se resalta). */
  pendingPlan?: PlanKey | null;
  /** Periodo elegido en la landing (por defecto, mensual). */
  initialInterval?: BillingInterval;
  onClose: () => void;
  onLogout: () => void;
  /** Abre el diálogo para eliminar la cuenta (derecho de supresión). */
  onDeleteAccount?: () => void;
  onRedeemLicense: (code: string) => Promise<boolean>;
  onJoinTeam: (code: string) => void;
}

const PLAN_LABEL: Record<string, string> = {
  free: 'Gratis',
  core: 'Pro (Core)',
  partner: 'Partner Estándar',
  corporate: 'Corporativo PRO',
};

/**
 * Planes y licencias. Sustituye a la antigua pantalla "Suscripción inactiva": ya no bloquea la app
 * (el plan Gratis entra siempre); conserva el canje de licencias, el código de equipo, el pago con
 * Stripe de los tres planes, la verificación del pago y el contacto con soporte.
 */
export const PlansView: React.FC<PlansViewProps> = ({ currentUser, pendingPlan, initialInterval, onClose, onLogout, onDeleteAccount, onRedeemLicense, onJoinTeam }) => {
  const { createCheckout, loading, error, clearError } = useStripe();
  const promo = usePromo();
  const [licenseKey, setLicenseKey] = useState('');
  const [teamCode, setTeamCode] = useState('');
  const [redeeming, setRedeeming] = useState(false);
  const [interval, setInterval] = useState<BillingInterval>(initialInterval ?? 'month');
  const plan = planFor(currentUser);

  const checkout = async (key: PlanKey) => {
    clearError();
    await createCheckout(key, interval);
  };
  /** "Pro · 20 USD/mes" o "Pro · 199 USD/año (≈ 16,58 USD/mes)". */
  const buttonLabel = (key: PlanKey) =>
    `${PLAN_PRICES[key].label} · ${priceLabel(key, interval)}${interval === 'year' ? ` (≈ ${formatUsd(annualPerMonth(key))} USD/mes)` : ''}`;
  const perSeat = formatUsd(Math.round((PLAN_PRICES.corporate[interval] / (interval === 'year' ? 12 : 1) / CORPORATE_SEATS) * 100) / 100);

  const redeem = async () => {
    if (!licenseKey.trim()) return;
    setRedeeming(true);
    const ok = await onRedeemLicense(licenseKey);
    setRedeeming(false);
    if (ok) setLicenseKey('');
  };

  const planButton = (key: PlanKey, label: string, icon: React.ReactNode) => (
    <button
      onClick={() => checkout(key)}
      disabled={loading}
      className={`py-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-all ${
        pendingPlan === key
          ? 'bg-gradient-to-r from-cyan-500 to-purple-500 text-white shadow-[0_0_15px_rgba(6,182,212,0.3)]'
          : 'bg-white/10 hover:bg-white/20 text-white border border-white/10'
      }`}
    >
      {loading ? <Loader2 size={14} className="animate-spin" /> : icon}
      {label}
    </button>
  );

  return (
    <div className="fixed inset-0 z-[140] bg-black/85 backdrop-blur-md overflow-y-auto" role="dialog" aria-modal="true" aria-labelledby="plans-title">
      <div className="flex min-h-full items-center justify-center p-4">
        <div className="relative w-full max-w-md bg-slate-900 border border-white/10 rounded-2xl p-6 md:p-8 shadow-2xl animate-in zoom-in-95 duration-200">
          <button onClick={onClose} className="absolute top-4 right-4 p-2 rounded-full text-slate-500 hover:text-white hover:bg-white/10" aria-label="Cerrar">
            <X size={20} />
          </button>

          <h2 id="plans-title" className="text-2xl font-bold text-white mb-1">Planes y licencia</h2>
          <p className="text-slate-400 text-sm mb-5">
            Plan actual: <strong className={plan === 'free' ? 'text-slate-200' : 'text-cyan-300'}>{PLAN_LABEL[plan] ?? plan}</strong>
            {plan === 'free' && (
              <span className="block text-xs text-slate-500 mt-1">
                Motor físico completo, {FREE_PROJECT_LIMIT} proyectos en la nube, mapa a 1 kHz, PDF con pie y {FREE_AI_TRIAL} preguntas al Ingeniero IA.
              </span>
            )}
          </p>

          {promo && <PromoBanner promo={promo} className="mb-4" />}

          {/* PAGO CON STRIPE */}
          <div className="bg-gradient-to-br from-purple-900/20 to-cyan-900/20 p-4 rounded-xl border border-purple-500/20 mb-4">
            <p className="text-[10px] text-purple-400 uppercase font-bold mb-3 flex items-center gap-1">
              <CreditCard size={12} /> Obtener una licencia
            </p>
            {error && (
              <div className="bg-red-500/10 border border-red-500/20 rounded-lg p-2 mb-3" role="alert">
                <p className="text-xs text-red-400">{error.message}</p>
              </div>
            )}
            <IntervalToggle value={interval} onChange={setInterval} className="mb-3" />
            <div className="grid grid-cols-1 gap-2">
              {planButton('core', buttonLabel('core'), <ShoppingCart size={14} />)}
              {planButton('partner', buttonLabel('partner'), <ShoppingCart size={14} />)}
              {planButton('corporate', buttonLabel('corporate'), <Crown size={14} />)}
            </div>
            <ul className="mt-3 space-y-1 text-[10px] text-slate-400">
              <li className="flex gap-1.5"><Check size={11} className="text-cyan-400 shrink-0 mt-px" /> Pro: exportación DXF y PDF sin marca, nube ilimitada, todas las bandas e Ingeniero IA completo.</li>
              <li className="flex gap-1.5"><Check size={11} className="text-cyan-400 shrink-0 mt-px" /> Partner: todo Pro + ficha en el Directorio.</li>
              <li className="flex gap-1.5"><Check size={11} className="text-cyan-400 shrink-0 mt-px" /> Corporativo: equipo de hasta {CORPORATE_SEATS} personas ({perSeat} USD por persona al mes) y posicionamiento destacado en el Directorio.</li>
              <li className="flex gap-1.5"><Check size={11} className="text-cyan-400 shrink-0 mt-px" /> Mensual: cancelas cuando quieras. Anual: ≈ 2 meses gratis.</li>
            </ul>
            <p className="text-[9px] text-slate-500 text-center mt-3">Pago seguro con tarjeta vía Stripe</p>
          </div>

          {/* CANJE DE LICENCIA */}
          <div className="bg-slate-800/50 p-4 rounded-xl border border-white/10 mb-4">
            <label htmlFor="plans-license" className="text-[10px] text-emerald-400 uppercase font-bold mb-2 flex items-center gap-1">
              <Zap size={12} /> Tengo una licencia
            </label>
            <div className="flex gap-2">
              <input
                id="plans-license"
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
                disabled={redeeming}
                className="bg-emerald-500 hover:bg-emerald-400 text-black px-3 py-2 rounded-lg font-bold text-xs transition-colors disabled:opacity-50 min-w-[70px]"
              >
                {redeeming ? '...' : 'Canjear'}
              </button>
            </div>
          </div>

          {/* CÓDIGO DE EQUIPO */}
          {!currentUser?.team_id && (
            <div className="bg-slate-800/50 p-4 rounded-xl border border-white/10 mb-4">
              <label htmlFor="plans-team" className="text-[10px] text-cyan-400 uppercase font-bold mb-2 flex items-center gap-1">
                <Users size={12} /> Tengo un código de equipo
              </label>
              <div className="flex gap-2">
                <input
                  id="plans-team"
                  type="text"
                  value={teamCode}
                  onChange={(e) => setTeamCode(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && teamCode.trim()) onJoinTeam(teamCode.trim());
                  }}
                  placeholder="Ingresar código"
                  className="bg-black/40 border border-white/10 rounded-lg px-3 py-2 text-xs text-white w-full outline-none focus:border-cyan-500"
                />
                <button
                  onClick={() => teamCode.trim() && onJoinTeam(teamCode.trim())}
                  className="bg-cyan-500 hover:bg-cyan-400 text-black px-3 py-2 rounded-lg font-bold text-xs transition-colors min-w-[70px]"
                >
                  Unirse
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 w-full">
            <button
              onClick={() => window.location.reload()}
              className="py-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-white font-bold text-xs flex items-center justify-center gap-2"
            >
              <RefreshCw size={14} /> Verificar pago
            </button>
            <a
              href="mailto:support@livesync.pro?subject=Activación de Cuenta"
              className="py-3 rounded-xl bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/20 text-cyan-400 font-bold text-xs flex items-center justify-center gap-2"
            >
              <Mail size={14} /> Contactar soporte
            </a>
          </div>

          <div className="bg-black/30 w-full p-3 rounded-xl border border-white/5 mt-4 text-left">
            <p className="text-[10px] text-slate-500 uppercase font-bold mb-1">ID de usuario (para soporte)</p>
            <div className="flex items-center justify-between gap-2">
              <code className="text-xs text-cyan-400 font-mono truncate">{currentUser?.id || 'ID no disponible'}</code>
              <button onClick={() => navigator.clipboard.writeText(currentUser?.id || '')} className="text-slate-500 hover:text-white" aria-label="Copiar ID de usuario">
                <ClipboardCopy size={14} />
              </button>
            </div>
          </div>

          <div className="mt-5 flex items-center justify-between">
            <button onClick={onLogout} className="text-xs text-slate-500 hover:text-red-400 flex items-center gap-2">
              <LogOut size={12} /> Cerrar sesión
            </button>
            <button onClick={onClose} className="text-xs font-bold uppercase tracking-widest text-slate-400 hover:text-white">
              Volver a la app
            </button>
          </div>
          {onDeleteAccount && (
            <div className="mt-3 text-center">
              <button onClick={onDeleteAccount} className="text-[10px] text-slate-600 underline hover:text-red-400">Eliminar mi cuenta</button>
            </div>
          )}

          <div className="mt-4 pt-3 border-t border-white/5 text-[9px] text-slate-600 font-mono text-center">
            Estado: {currentUser?.subscription_status} | Rol: {currentUser?.role ?? '—'}
            {currentUser?.team_name ? ` | Equipo: ${currentUser.team_name}` : ''}
          </div>
        </div>
      </div>
    </div>
  );
};
