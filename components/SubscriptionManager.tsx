/**
 * SUBSCRIPTION MANAGER COMPONENT
 *
 * Allows users to view and manage their subscription status.
 * Integrates with Stripe Customer Portal for self-service.
 */

import React from 'react';
import {
  CreditCard,
  Calendar,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  ExternalLink,
  Crown,
  Users,
  Loader2
} from 'lucide-react';
import { useStripe } from '../hooks/useStripe';
import type { UserProfile } from '../types';

interface SubscriptionManagerProps {
  user: UserProfile;
  compact?: boolean;
}

/**
 * Get human-readable plan name
 */
const getPlanName = (tier?: string, priceId?: string): string => {
  if (tier === 'corporate') return 'Corporativo PRO';
  if (priceId?.includes('partner')) return 'Partner Estándar';
  return 'Core Annual';
};

/**
 * Get status badge styling
 */
const getStatusBadge = (status: string, cancelAtPeriodEnd?: boolean) => {
  if (cancelAtPeriodEnd) {
    return {
      text: 'Cancelación Programada',
      className: 'bg-amber-500/20 text-amber-400 border-amber-500/30'
    };
  }

  switch (status) {
    case 'active':
      return {
        text: 'Activo',
        className: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
      };
    case 'partner':
      return {
        text: 'Partner',
        className: 'bg-purple-500/20 text-purple-400 border-purple-500/30'
      };
    case 'trial':
      return {
        text: 'Prueba',
        className: 'bg-cyan-500/20 text-cyan-400 border-cyan-500/30'
      };
    case 'expired':
    default:
      return {
        text: 'Expirado',
        className: 'bg-red-500/20 text-red-400 border-red-500/30'
      };
  }
};

/**
 * Format date in Spanish
 */
const formatDate = (dateStr?: string): string => {
  if (!dateStr) return 'N/A';
  try {
    return new Date(dateStr).toLocaleDateString('es-ES', {
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    });
  } catch {
    return 'N/A';
  }
};

export const SubscriptionManager: React.FC<SubscriptionManagerProps> = ({
  user,
  compact = false
}) => {
  const { openCustomerPortal, loading, error } = useStripe();
  const statusBadge = getStatusBadge(user.subscription_status, user.cancel_at_period_end);

  // PayPal Legacy users - show different UI
  if (user.payment_method === 'paypal_legacy') {
    return (
      <div className={`bg-slate-900/50 border border-white/10 rounded-xl ${compact ? 'p-4' : 'p-6'}`}>
        <div className="flex items-center gap-3 mb-4">
          <div className="p-2 bg-amber-500/20 rounded-lg">
            <AlertTriangle size={20} className="text-amber-400" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Suscripción PayPal</h3>
            <p className="text-[10px] text-slate-500">Gestión mediante PayPal</p>
          </div>
        </div>

        <div className="bg-amber-500/10 border border-amber-500/20 rounded-lg p-3 mb-4">
          <p className="text-xs text-amber-200/80">
            Tu suscripción fue creada con PayPal. Para gestionar tu suscripción,
            cancelar o cambiar de plan, accede a tu cuenta de PayPal o contacta a soporte.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3 text-xs">
          <div>
            <span className="text-slate-500">Estado:</span>
            <span className={`ml-2 px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusBadge.className}`}>
              {statusBadge.text}
            </span>
          </div>
          <div>
            <span className="text-slate-500">Vence:</span>
            <span className="ml-2 text-white">{formatDate(user.subscription_end_date)}</span>
          </div>
        </div>

        <a
          href="https://www.paypal.com/myaccount/autopay"
          target="_blank"
          rel="noopener noreferrer"
          className="mt-4 w-full flex items-center justify-center gap-2 py-2.5
                     bg-[#0070ba]/20 hover:bg-[#0070ba]/30 border border-[#0070ba]/30
                     rounded-lg text-[#0070ba] text-sm font-medium transition-all"
        >
          Gestionar en PayPal
          <ExternalLink size={14} />
        </a>
      </div>
    );
  }

  // Manual or Partner accounts
  if (user.payment_method === 'manual' || user.subscription_status === 'partner') {
    return (
      <div className={`bg-slate-900/50 border border-purple-500/20 rounded-xl ${compact ? 'p-4' : 'p-6'}`}>
        <div className="flex items-center gap-3 mb-4">
          <div className="p-2 bg-purple-500/20 rounded-lg">
            <Crown size={20} className="text-purple-400" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Cuenta Partner</h3>
            <p className="text-[10px] text-purple-400">Acceso Especial</p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 text-xs">
          <div>
            <span className="text-slate-500">Estado:</span>
            <span className={`ml-2 px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusBadge.className}`}>
              {statusBadge.text}
            </span>
          </div>
          <div>
            <span className="text-slate-500">Tipo:</span>
            <span className="ml-2 text-purple-400 font-medium">
              {user.subscription_tier === 'corporate' ? 'Corporativo' : 'Estándar'}
            </span>
          </div>
        </div>

        {user.subscription_end_date && (
          <p className="text-[10px] text-slate-500 mt-3">
            Válido hasta: {formatDate(user.subscription_end_date)}
          </p>
        )}
      </div>
    );
  }

  // Corporate team members — inherit subscription from owner, no Stripe portal needed
  if (user.team_id && user.role === 'member' && user.subscription_status === 'active') {
    return (
      <div className={`bg-slate-900/50 border border-cyan-500/20 rounded-xl ${compact ? 'p-4' : 'p-6'}`}>
        <div className="flex items-center gap-3 mb-4">
          <div className="p-2 bg-cyan-500/20 rounded-lg">
            <Users size={20} className="text-cyan-400" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Licencia Corporativa</h3>
            <p className="text-[10px] text-cyan-400">Miembro del Equipo</p>
          </div>
        </div>

        <div className="bg-cyan-500/10 border border-cyan-500/20 rounded-lg p-3 mb-4">
          <p className="text-xs text-cyan-200/80">
            Tu acceso está incluido en la licencia Corporativa PRO del equipo.
            Para gestionar o cancelar la suscripción, contacta al administrador de tu cuenta.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3 text-xs">
          <div>
            <span className="text-slate-500">Estado:</span>
            <span className={`ml-2 px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusBadge.className}`}>
              {statusBadge.text}
            </span>
          </div>
          <div>
            <span className="text-slate-500">Plan:</span>
            <span className="ml-2 text-cyan-400 font-medium">Corporativo PRO</span>
          </div>
        </div>

        {user.subscription_end_date && (
          <p className="text-[10px] text-slate-500 mt-3">
            Válido hasta: {formatDate(user.subscription_end_date)}
          </p>
        )}
      </div>
    );
  }

  // Stripe users - full management UI
  // A user has Stripe access if they have a stripe_customer_id,
  // regardless of payment_method field (defensive: webhook may have failed to set it)
  const hasStripe = !!user.stripe_customer_id;

  return (
    <div className={`bg-slate-900/50 border border-white/10 rounded-xl ${compact ? 'p-4' : 'p-6'} space-y-4`}>
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className={`p-2 rounded-lg ${
            user.subscription_status === 'active' ? 'bg-emerald-500/20' : 'bg-slate-700'
          }`}>
            {user.subscription_status === 'active' ? (
              <CheckCircle2 size={20} className="text-emerald-400" />
            ) : (
              <XCircle size={20} className="text-slate-400" />
            )}
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Tu Suscripción</h3>
            <p className="text-[10px] text-slate-500">
              {getPlanName(user.subscription_tier, user.stripe_price_id)}
            </p>
          </div>
        </div>
        <span className={`px-2 py-1 rounded-full text-[10px] font-bold border ${statusBadge.className}`}>
          {statusBadge.text}
        </span>
      </div>

      {/* Details Grid */}
      <div className={`grid ${compact ? 'grid-cols-2' : 'grid-cols-2 md:grid-cols-4'} gap-3`}>
        <div className="bg-slate-800/50 rounded-lg p-3">
          <div className="flex items-center gap-1.5 text-slate-500 text-[10px] mb-1">
            <Crown size={12} />
            Plan
          </div>
          <p className="text-white text-sm font-medium">
            {user.subscription_tier === 'corporate' ? 'Corporativo PRO' : 'Estándar'}
          </p>
        </div>

        <div className="bg-slate-800/50 rounded-lg p-3">
          <div className="flex items-center gap-1.5 text-slate-500 text-[10px] mb-1">
            <Calendar size={12} />
            {user.cancel_at_period_end ? 'Vence' : 'Renovación'}
          </div>
          <p className="text-white text-sm font-medium">
            {formatDate(user.subscription_end_date)}
          </p>
        </div>

        {!compact && (
          <>
            <div className="bg-slate-800/50 rounded-lg p-3">
              <div className="flex items-center gap-1.5 text-slate-500 text-[10px] mb-1">
                <CreditCard size={12} />
                Pago
              </div>
              <p className="text-white text-sm font-medium capitalize">
                {user.payment_method === 'stripe' ? 'Tarjeta' : user.payment_method || 'No definido'}
              </p>
            </div>

            {user.team_id && (
              <div className="bg-slate-800/50 rounded-lg p-3">
                <div className="flex items-center gap-1.5 text-slate-500 text-[10px] mb-1">
                  <Users size={12} />
                  Equipo
                </div>
                <p className="text-white text-sm font-medium">
                  {user.role === 'owner' ? 'Propietario' : 'Miembro'}
                </p>
              </div>
            )}
          </>
        )}
      </div>

      {/* Cancellation Warning */}
      {user.cancel_at_period_end && (
        <div className="bg-amber-500/10 border border-amber-500/20 rounded-lg p-3">
          <div className="flex items-center gap-2 text-amber-400 text-xs font-bold mb-1">
            <AlertTriangle size={14} />
            Cancelación Programada
          </div>
          <p className="text-amber-200/70 text-xs">
            Tu suscripción se cancelará el {formatDate(user.subscription_end_date)}.
            Puedes reactivarla antes de esa fecha desde el portal de gestión.
          </p>
        </div>
      )}

      {/* Error Message */}
      {error && (
        <div className="bg-red-500/10 border border-red-500/20 rounded-lg p-3">
          <p className="text-red-400 text-xs">{error.message}</p>
        </div>
      )}

      {/* Action Buttons */}
      {hasStripe ? (
        <button
          onClick={() => openCustomerPortal(user.id)}
          disabled={loading}
          className="w-full flex items-center justify-center gap-2 py-3
                     bg-white/5 hover:bg-white/10 border border-white/10
                     rounded-xl text-white text-sm font-medium transition-all
                     disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {loading ? (
            <Loader2 size={16} className="animate-spin" />
          ) : (
            <CreditCard size={16} />
          )}
          {loading ? 'Cargando...' : 'Gestionar Suscripción'}
        </button>
      ) : (
        // No Stripe customer yet - trial or new user
        <div className="text-center">
          <p className="text-slate-500 text-xs mb-2">
            {user.subscription_status === 'trial'
              ? 'Estás en período de prueba'
              : 'No tienes una suscripción activa'}
          </p>
          <p className="text-slate-400 text-[10px]">
            Actualiza a Pro para acceder a todas las funciones
          </p>
        </div>
      )}

      {/* Footer Info */}
      {hasStripe && !compact && (
        <p className="text-[10px] text-slate-600 text-center">
          Cambiar plan • Actualizar método de pago • Ver facturas • Cancelar
        </p>
      )}
    </div>
  );
};

export default SubscriptionManager;
