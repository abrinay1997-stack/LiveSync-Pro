/**
 * STRIPE INTEGRATION HOOK
 *
 * Handles Stripe checkout sessions and customer portal access.
 * Works with Supabase Edge Functions for secure payment processing.
 */

import { useState, useCallback } from 'react';
import { supabase } from '../lib/supabaseClient';

// Price IDs from environment variables
const STRIPE_PRICES = {
  core: import.meta.env.VITE_STRIPE_PRICE_CORE || '',
  partner: import.meta.env.VITE_STRIPE_PRICE_PARTNER || '',
  corporate: import.meta.env.VITE_STRIPE_PRICE_CORPORATE || '',
} as const;

export type StripePriceKey = keyof typeof STRIPE_PRICES;

interface StripeError {
  message: string;
  code?: string;
}

interface UseStripeReturn {
  /** Create a Stripe Checkout session and redirect to payment */
  createCheckout: (priceKey: StripePriceKey, userId: string, email: string) => Promise<void>;
  /** Open Stripe Customer Portal for subscription management */
  openCustomerPortal: (userId: string) => Promise<void>;
  /** Loading state */
  loading: boolean;
  /** Error state */
  error: StripeError | null;
  /** Clear error */
  clearError: () => void;
  /** Check if Stripe is properly configured */
  isConfigured: boolean;
}

/**
 * Hook for Stripe payment integration
 *
 * @example
 * ```tsx
 * const { createCheckout, openCustomerPortal, loading } = useStripe();
 *
 * // Start checkout
 * await createCheckout('core', user.id, user.email);
 *
 * // Open portal for existing customer
 * await openCustomerPortal(user.id);
 * ```
 */
export function useStripe(): UseStripeReturn {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<StripeError | null>(null);

  // Check if at least one price is configured
  const isConfigured = Object.values(STRIPE_PRICES).some(price => price.length > 0);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  /**
   * Create a Stripe Checkout session and redirect to Stripe
   */
  const createCheckout = useCallback(async (
    priceKey: StripePriceKey,
    userId: string,
    email: string
  ) => {
    const priceId = STRIPE_PRICES[priceKey];

    if (!priceId) {
      setError({
        message: `Price ID not configured for plan: ${priceKey}`,
        code: 'PRICE_NOT_CONFIGURED'
      });
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const { data, error: fnError } = await supabase.functions.invoke('stripe-checkout', {
        body: {
          priceId,
          userId,
          email,
          successUrl: `${window.location.origin}/?checkout=success`,
          cancelUrl: `${window.location.origin}/?checkout=cancelled`,
        },
      });

      if (fnError) {
        throw new Error(fnError.message || 'Error creating checkout session');
      }

      if (data?.url) {
        // Redirect to Stripe Checkout
        window.location.href = data.url;
      } else if (data?.error) {
        throw new Error(data.error);
      } else {
        throw new Error('No checkout URL returned');
      }
    } catch (err: any) {
      console.error('[Stripe] Checkout error:', err);
      setError({
        message: err.message || 'Error processing payment',
        code: 'CHECKOUT_ERROR'
      });
    } finally {
      setLoading(false);
    }
  }, []);

  /**
   * Open Stripe Customer Portal for subscription management
   */
  const openCustomerPortal = useCallback(async (userId: string) => {
    setLoading(true);
    setError(null);

    try {
      const { data, error: fnError } = await supabase.functions.invoke('stripe-portal', {
        body: {
          userId,
          returnUrl: window.location.href,
        },
      });

      if (fnError) {
        throw new Error(fnError.message || 'Error opening customer portal');
      }

      if (data?.url) {
        // Redirect to Stripe Customer Portal
        window.location.href = data.url;
      } else if (data?.error) {
        throw new Error(data.error);
      } else {
        throw new Error('No portal URL returned');
      }
    } catch (err: any) {
      console.error('[Stripe] Portal error:', err);
      setError({
        message: err.message || 'Error opening subscription management',
        code: 'PORTAL_ERROR'
      });
    } finally {
      setLoading(false);
    }
  }, []);

  return {
    createCheckout,
    openCustomerPortal,
    loading,
    error,
    clearError,
    isConfigured,
  };
}

export default useStripe;
