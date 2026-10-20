import React, { useState } from 'react';
import { Gift, Copy, Check } from 'lucide-react';
import type { LaunchPromo } from '../../types';
import { discountedPrice, formatUsd, planPrice, promoEndLabel } from '../../lib/plan';

interface PromoBannerProps {
  promo: LaunchPromo;
  /** compact: una línea (cabeceras); por defecto, bloque con precio y condiciones. */
  compact?: boolean;
  className?: string;
}

/**
 * Oferta de lanzamiento "Fundadores" (docs/ESTRATEGIA_CRECIMIENTO.md §6). Solo se muestra si el
 * servidor la tiene configurada. El código se introduce en Stripe Checkout (allow_promotion_codes).
 * El descuento dura mientras la suscripción siga activa: no se anuncia como "de por vida".
 */
export const PromoBanner: React.FC<PromoBannerProps> = ({ promo, compact = false, className = '' }) => {
  const [copied, setCopied] = useState(false);
  const end = promoEndLabel(promo);
  const monthly = planPrice('core', 'month');
  const yearly = planPrice('core', 'year');

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(promo.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* portapapeles no disponible: el código sigue visible */
    }
  };

  const codeChip = (
    <button
      type="button"
      onClick={copy}
      className="inline-flex items-center gap-1 font-mono font-bold text-amber-200 bg-black/40 border border-amber-400/30 rounded px-1.5 py-0.5 hover:border-amber-300/60"
      title="Copiar código"
      aria-label={`Copiar código ${promo.code}`}
    >
      {promo.code} {copied ? <Check size={11} /> : <Copy size={11} />}
    </button>
  );

  if (compact) {
    return (
      <div className={`flex flex-wrap items-center justify-center gap-2 text-xs text-amber-100 ${className}`}>
        <Gift size={14} className="text-amber-300 shrink-0" />
        <span>
          <strong className="text-amber-300">Oferta Fundadores:</strong> {promo.percent} % de descuento en Pro con el código
        </span>
        {codeChip}
        {end && <span className="text-amber-200/70">· hasta el {end}</span>}
      </div>
    );
  }

  return (
    <div className={`rounded-xl border border-amber-400/30 bg-gradient-to-r from-amber-500/10 to-orange-500/10 p-3 text-left ${className}`}>
      <div className="flex items-start gap-2">
        <Gift size={16} className="text-amber-300 shrink-0 mt-0.5" />
        <div className="text-xs text-amber-100 leading-relaxed">
          <p>
            <strong className="text-amber-300">Oferta Fundadores:</strong> {promo.percent} % de descuento con el código {codeChip}{' '}
            al pagar: Pro a <strong className="text-white">{formatUsd(discountedPrice(monthly, promo.percent))} USD/mes</strong> en lugar de {monthly}, o{' '}
            <strong className="text-white">{formatUsd(discountedPrice(yearly, promo.percent))} USD/año</strong> en lugar de {yearly}.
          </p>
          <p className="text-amber-200/70 mt-1">
            El precio con descuento se mantiene mientras tu suscripción siga activa.{end ? ` Disponible hasta el ${end}.` : ''}
          </p>
        </div>
      </div>
    </div>
  );
};
