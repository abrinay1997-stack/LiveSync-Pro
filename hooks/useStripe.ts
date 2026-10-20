/**
 * STRIPE INTEGRATION HOOK
 *
 * Checkout y portal de facturación vía la API del Worker. El usuario se determina
 * por la sesión en el servidor; el cliente nunca envía userId ni email.
 */

import { useState, useCallback } from 'react';
import { api, ApiError, type BillingInterval, type PlanKey } from '../lib/api';

export type StripePriceKey = PlanKey;

interface StripeError {
  message: string;
  code?: string;
}

interface UseStripeReturn {
  /** Crea una sesión de Stripe Checkout y redirige al pago */
  createCheckout: (priceKey: StripePriceKey, interval: BillingInterval) => Promise<void>;
  /** Abre el portal de cliente de Stripe */
  openCustomerPortal: () => Promise<void>;
  loading: boolean;
  error: StripeError | null;
  clearError: () => void;
  /** Los precios viven en el servidor; el cliente siempre puede intentar el checkout. */
  isConfigured: boolean;
}

function toStripeError(err: unknown, fallback: string, code: string): StripeError {
  if (err instanceof ApiError) return { message: err.message, code: err.code };
  return { message: fallback, code };
}

export function useStripe(): UseStripeReturn {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<StripeError | null>(null);

  const clearError = useCallback(() => setError(null), []);

  const createCheckout = useCallback(async (priceKey: StripePriceKey, interval: BillingInterval) => {
    setLoading(true);
    setError(null);
    try {
      const { url } = await api.checkout(priceKey, interval);
      if (!url) throw new Error('No checkout URL returned');
      window.location.href = url;
    } catch (err) {
      console.error('[Stripe] Checkout error:', err);
      setError(toStripeError(err, 'Error al procesar el pago', 'CHECKOUT_ERROR'));
    } finally {
      setLoading(false);
    }
  }, []);

  const openCustomerPortal = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { url } = await api.portal();
      if (!url) throw new Error('No portal URL returned');
      window.location.href = url;
    } catch (err) {
      console.error('[Stripe] Portal error:', err);
      setError(toStripeError(err, 'Error al abrir la gestión de la suscripción', 'PORTAL_ERROR'));
    } finally {
      setLoading(false);
    }
  }, []);

  return { createCheckout, openCustomerPortal, loading, error, clearError, isConfigured: true };
}

export default useStripe;
