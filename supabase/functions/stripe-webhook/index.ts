/**
 * STRIPE WEBHOOK EDGE FUNCTION
 *
 * Handles Stripe webhook events for subscription lifecycle:
 * - checkout.session.completed: New subscription created
 * - invoice.paid: Subscription renewed
 * - invoice.payment_failed: Payment failed
 * - customer.subscription.updated: Plan changed or cancellation scheduled
 * - customer.subscription.deleted: Subscription cancelled/expired
 *
 * Required Environment Variables:
 * - STRIPE_SECRET_KEY
 * - STRIPE_WEBHOOK_SECRET
 * - RESEND_API_KEY (optional, for emails)
 *
 * Webhook URL to configure in Stripe Dashboard:
 * https://[your-project].supabase.co/functions/v1/stripe-webhook
 */

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import Stripe from 'https://esm.sh/stripe@16.12.0?target=deno'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.0'

// Initialize Stripe
const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY') || '', {
  apiVersion: '2024-06-20',
  httpClient: Stripe.createFetchHttpClient(),
})

// Initialize Supabase Admin Client
const supabaseAdmin = createClient(
  Deno.env.get('SUPABASE_URL') || '',
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
)

// Webhook secret for signature verification
const webhookSecret = Deno.env.get('STRIPE_WEBHOOK_SECRET') || ''

// Optional: Resend for emails
const resendApiKey = Deno.env.get('RESEND_API_KEY')

// Price ID to Tier mapping - LiveSync Pro Production
const PRICE_TO_TIER: Record<string, { tier: string; name: string; role: string }> = {
  // Production Price IDs
  'price_1SwwXORZDFOe5umEGH70HM6C': { tier: 'standard', name: 'Core Annual ($97/año)', role: 'member' },
  'price_1SwwYRRZDFOe5umEeBJmAoBQ': { tier: 'standard', name: 'Partner Estándar ($199/año)', role: 'member' },
  'price_1SwwZkRZDFOe5umEc0eM3ln6': { tier: 'corporate', name: 'Corporativo PRO ($499/año)', role: 'owner' },
}

/**
 * Get tier info from price ID
 */
function getTierFromPrice(priceId: string): { tier: string; name: string; role: string } {
  return PRICE_TO_TIER[priceId] || { tier: 'standard', name: 'Unknown Plan', role: 'member' }
}

/**
 * Get subscription period end — compatible with Stripe API 2023 and 2024+
 * In API 2024-09-30+, current_period_end moved from Subscription root to SubscriptionItem
 */
function getPeriodEnd(subscription: Stripe.Subscription): number {
  return (subscription as any).current_period_end
    ?? subscription.items.data[0]?.current_period_end
    ?? Math.floor(Date.now() / 1000) + 365 * 24 * 3600 // fallback: 1 year
}

/**
 * Send email via Resend (optional)
 */
async function sendEmail(to: string, subject: string, html: string): Promise<void> {
  if (!resendApiKey) {
    console.log('[stripe-webhook] Resend not configured, skipping email')
    return
  }

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: 'LiveSync Pro <noreply@livesyncpro.com>',
        to,
        subject,
        html,
      }),
    })

    if (!response.ok) {
      const error = await response.text()
      console.error('[stripe-webhook] Email send failed:', error)
    } else {
      console.log(`[stripe-webhook] Email sent to ${to}`)
    }
  } catch (error) {
    console.error('[stripe-webhook] Email error:', error)
  }
}

/**
 * Log subscription event for audit trail
 */
async function logEvent(data: {
  userId: string
  eventType: string
  stripeEventId?: string
  oldTier?: string
  newTier?: string
  oldStatus?: string
  newStatus?: string
  amountCents?: number
  metadata?: Record<string, any>
}): Promise<void> {
  try {
    await supabaseAdmin.from('subscription_events').insert({
      user_id: data.userId,
      event_type: data.eventType,
      stripe_event_id: data.stripeEventId,
      old_tier: data.oldTier,
      new_tier: data.newTier,
      old_status: data.oldStatus,
      new_status: data.newStatus,
      amount_cents: data.amountCents,
      metadata: data.metadata || {},
    })
  } catch (error) {
    console.error('[stripe-webhook] Failed to log event:', error)
  }
}

/**
 * Handle checkout.session.completed
 * New subscription created successfully
 */
async function handleCheckoutCompleted(session: Stripe.Checkout.Session): Promise<void> {
  console.log(`[stripe-webhook] Processing checkout session: ${session.id}`)

  // First, retrieve the full subscription object to get metadata
  const subscriptionId = session.subscription as string
  if (!subscriptionId) {
    console.error('[stripe-webhook] No subscription ID in session')
    return
  }

  const subscription = await stripe.subscriptions.retrieve(subscriptionId)

  // Get userId from subscription metadata (where we stored it during checkout)
  const userId = subscription.metadata?.supabase_user_id || session.metadata?.supabase_user_id

  if (!userId) {
    // Fallback: try to find user by customer ID
    console.log('[stripe-webhook] No user ID in metadata, trying customer lookup...')
    const { data: profile } = await supabaseAdmin
      .from('profiles')
      .select('id')
      .eq('stripe_customer_id', session.customer as string)
      .single()

    if (!profile) {
      console.error('[stripe-webhook] Could not find user for session:', session.id)
      return
    }

    console.log(`[stripe-webhook] Found user by customer ID: ${profile.id}`)

    // Continue with this user ID
    await activateSubscription(profile.id, session, subscription)
    return
  }

  console.log(`[stripe-webhook] Checkout completed for user: ${userId}`)
  await activateSubscription(userId, session, subscription)
}

/**
 * Activate subscription for a user
 */
async function activateSubscription(
  userId: string,
  session: Stripe.Checkout.Session,
  subscription: Stripe.Subscription
): Promise<void> {
  const priceId = subscription.items.data[0]?.price.id
  const tierInfo = getTierFromPrice(priceId)

  // Get current profile for comparison
  const { data: currentProfile } = await supabaseAdmin
    .from('profiles')
    .select('subscription_status, subscription_tier, email')
    .eq('id', userId)
    .single()

  // Update profile with tier and role
  // Corporate PRO users get 'owner' role (can create teams)
  // Standard users get 'member' role
  const { error: updateError } = await supabaseAdmin
    .from('profiles')
    .update({
      subscription_status: 'active',
      subscription_tier: tierInfo.tier,
      role: tierInfo.role, // 'owner' for corporate, 'member' for standard
      subscription_end_date: new Date(getPeriodEnd(subscription) * 1000).toISOString(),
      stripe_customer_id: session.customer as string,
      stripe_subscription_id: subscription.id,
      stripe_price_id: priceId,
      payment_method: 'stripe',
      cancel_at_period_end: false,
      updated_at: new Date().toISOString(),
    })
    .eq('id', userId)

  if (updateError) {
    console.error('[stripe-webhook] Failed to update profile:', updateError)
    return
  }

  // Log event
  await logEvent({
    userId,
    eventType: 'created',
    stripeEventId: session.id,
    oldStatus: currentProfile?.subscription_status,
    newStatus: 'active',
    oldTier: currentProfile?.subscription_tier,
    newTier: tierInfo.tier,
    amountCents: session.amount_total || 0,
    metadata: { price_id: priceId, plan_name: tierInfo.name },
  })

  // Send welcome email
  if (currentProfile?.email) {
    await sendEmail(
      currentProfile.email,
      '¡Bienvenido a LiveSync Pro! Tu licencia está activa',
      `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
          <div style="text-align: center; margin-bottom: 30px;">
            <h1 style="color: #06b6d4; margin: 0;">¡Bienvenido a LiveSync Pro!</h1>
          </div>
          <p style="color: #334155; font-size: 16px; line-height: 1.6;">
            Tu licencia <strong>${tierInfo.name}</strong> está activa.
          </p>
          <p style="color: #334155; font-size: 16px; line-height: 1.6;">
            Tu cuenta está asociada a: <strong>${currentProfile.email}</strong>
          </p>
          <div style="text-align: center; margin: 30px 0;">
            <a href="https://livesyncpro.com" style="display: inline-block; padding: 14px 28px; background: linear-gradient(135deg, #06b6d4, #8b5cf6); color: white; text-decoration: none; border-radius: 10px; font-weight: bold;">
              Ir a LiveSync Pro
            </a>
          </div>
          <p style="color: #64748b; font-size: 12px; text-align: center; margin-top: 40px;">
            Gestiona tu suscripción en cualquier momento desde tu perfil.
          </p>
        </div>
      `
    )
  }

  console.log(`[stripe-webhook] User ${userId} activated with ${tierInfo.name}`)
}

/**
 * Handle invoice.paid
 * Subscription renewed or initial payment confirmed
 */
async function handleInvoicePaid(invoice: Stripe.Invoice): Promise<void> {
  // Skip if this is the first invoice (handled by checkout.session.completed)
  if (invoice.billing_reason === 'subscription_create') {
    console.log('[stripe-webhook] Skipping initial invoice (handled by checkout)')
    return
  }

  const customerId = invoice.customer as string

  // Find user by Stripe customer ID
  const { data: profile, error: profileError } = await supabaseAdmin
    .from('profiles')
    .select('id, email, subscription_status')
    .eq('stripe_customer_id', customerId)
    .single()

  if (profileError || !profile) {
    console.error('[stripe-webhook] User not found for customer:', customerId)
    return
  }

  console.log(`[stripe-webhook] Invoice paid for user: ${profile.id}`)

  // Get updated subscription period
  const subscription = await stripe.subscriptions.retrieve(invoice.subscription as string)

  // Update profile with new end date
  await supabaseAdmin
    .from('profiles')
    .update({
      subscription_status: 'active',
      subscription_end_date: new Date(getPeriodEnd(subscription) * 1000).toISOString(),
      cancel_at_period_end: false,
      updated_at: new Date().toISOString(),
    })
    .eq('id', profile.id)

  // Log renewal event
  await logEvent({
    userId: profile.id,
    eventType: 'renewed',
    stripeEventId: invoice.id,
    oldStatus: profile.subscription_status,
    newStatus: 'active',
    amountCents: invoice.amount_paid,
  })

  // Send renewal confirmation email
  if (profile.email) {
    const endDate = new Date(subscription.current_period_end * 1000).toLocaleDateString('es-ES', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    })

    await sendEmail(
      profile.email,
      'Tu suscripción de LiveSync Pro ha sido renovada',
      `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
          <h1 style="color: #10b981;">Renovación Exitosa</h1>
          <p style="color: #334155; font-size: 16px;">
            Tu suscripción de LiveSync Pro ha sido renovada automáticamente.
          </p>
          <p style="color: #334155; font-size: 16px;">
            <strong>Próxima renovación:</strong> ${endDate}
          </p>
          <p style="color: #64748b; font-size: 12px; margin-top: 30px;">
            Gracias por continuar usando LiveSync Pro.
          </p>
        </div>
      `
    )
  }
}

/**
 * Handle invoice.payment_failed
 * Payment attempt failed
 */
async function handleInvoicePaymentFailed(invoice: Stripe.Invoice): Promise<void> {
  const customerId = invoice.customer as string

  const { data: profile } = await supabaseAdmin
    .from('profiles')
    .select('id, email')
    .eq('stripe_customer_id', customerId)
    .single()

  if (!profile) return

  console.log(`[stripe-webhook] Payment failed for user: ${profile.id}`)

  // Log event
  await logEvent({
    userId: profile.id,
    eventType: 'payment_failed',
    stripeEventId: invoice.id,
    amountCents: invoice.amount_due,
    metadata: { attempt_count: invoice.attempt_count },
  })

  // Send payment failed email
  if (profile.email) {
    await sendEmail(
      profile.email,
      'Problema con tu pago de LiveSync Pro',
      `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
          <h1 style="color: #ef4444;">Problema con tu Pago</h1>
          <p style="color: #334155; font-size: 16px;">
            No pudimos procesar tu pago para LiveSync Pro.
          </p>
          <p style="color: #334155; font-size: 16px;">
            Por favor, actualiza tu método de pago para mantener tu acceso.
          </p>
          <div style="text-align: center; margin: 30px 0;">
            <a href="https://livesyncpro.com" style="display: inline-block; padding: 14px 28px; background: #06b6d4; color: white; text-decoration: none; border-radius: 10px; font-weight: bold;">
              Actualizar Método de Pago
            </a>
          </div>
        </div>
      `
    )
  }
}

/**
 * Handle customer.subscription.updated
 * Plan changed, cancellation scheduled, or other updates
 */
async function handleSubscriptionUpdated(subscription: Stripe.Subscription): Promise<void> {
  // Resolve user ID — prefer metadata, fall back to customer lookup (single query)
  let targetUserId: string | undefined = subscription.metadata?.supabase_user_id

  if (!targetUserId) {
    const { data: profile } = await supabaseAdmin
      .from('profiles')
      .select('id')
      .eq('stripe_customer_id', subscription.customer as string)
      .single()

    if (!profile) {
      console.error('[stripe-webhook] User not found for subscription update:', subscription.customer)
      return
    }
    targetUserId = profile.id
  }

  console.log(`[stripe-webhook] Subscription updated for user: ${targetUserId}`)

  const priceId = subscription.items.data[0]?.price.id
  const tierInfo = getTierFromPrice(priceId)

  // Get current profile
  const { data: currentProfile } = await supabaseAdmin
    .from('profiles')
    .select('subscription_tier')
    .eq('id', targetUserId)
    .single()

  // Update profile (including role for upgrades/downgrades)
  // Always set payment_method to 'stripe' to ensure portal access works
  await supabaseAdmin
    .from('profiles')
    .update({
      subscription_tier: tierInfo.tier,
      role: tierInfo.role, // Update role on plan change
      stripe_price_id: priceId,
      payment_method: 'stripe',
      cancel_at_period_end: subscription.cancel_at_period_end,
      subscription_end_date: new Date(getPeriodEnd(subscription) * 1000).toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('id', targetUserId)

  // Determine event type
  let eventType = 'updated'
  if (subscription.cancel_at_period_end) {
    eventType = 'cancellation_scheduled'
  } else if (currentProfile?.subscription_tier !== tierInfo.tier) {
    eventType = tierInfo.tier === 'corporate' ? 'upgraded' : 'downgraded'
  }

  // Log event
  await logEvent({
    userId: targetUserId,
    eventType,
    stripeEventId: subscription.id,
    oldTier: currentProfile?.subscription_tier,
    newTier: tierInfo.tier,
    metadata: { cancel_at_period_end: subscription.cancel_at_period_end },
  })
}

/**
 * Handle customer.subscription.deleted
 * Subscription cancelled or expired
 */
async function handleSubscriptionDeleted(subscription: Stripe.Subscription): Promise<void> {
  const userId = subscription.metadata.supabase_user_id

  let targetUserId = userId

  if (!targetUserId) {
    const { data: profile } = await supabaseAdmin
      .from('profiles')
      .select('id')
      .eq('stripe_customer_id', subscription.customer as string)
      .single()

    targetUserId = profile?.id
  }

  if (!targetUserId) {
    console.error('[stripe-webhook] User not found for subscription deletion')
    return
  }

  console.log(`[stripe-webhook] Subscription deleted for user: ${targetUserId}`)

  // Get current profile
  const { data: currentProfile } = await supabaseAdmin
    .from('profiles')
    .select('email, subscription_status, subscription_tier')
    .eq('id', targetUserId)
    .single()

  // Update profile - mark as expired
  await supabaseAdmin
    .from('profiles')
    .update({
      subscription_status: 'expired',
      cancel_at_period_end: false,
      updated_at: new Date().toISOString(),
    })
    .eq('id', targetUserId)

  // Log event
  await logEvent({
    userId: targetUserId,
    eventType: 'cancelled',
    stripeEventId: subscription.id,
    oldStatus: currentProfile?.subscription_status,
    newStatus: 'expired',
    oldTier: currentProfile?.subscription_tier,
  })

  // Send cancellation confirmation email
  if (currentProfile?.email) {
    await sendEmail(
      currentProfile.email,
      'Tu suscripción de LiveSync Pro ha finalizado',
      `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
          <h1 style="color: #64748b;">Suscripción Finalizada</h1>
          <p style="color: #334155; font-size: 16px;">
            Tu suscripción de LiveSync Pro ha terminado.
          </p>
          <p style="color: #334155; font-size: 16px;">
            Puedes reactivar tu cuenta en cualquier momento para recuperar el acceso completo.
          </p>
          <div style="text-align: center; margin: 30px 0;">
            <a href="https://livesyncpro.com" style="display: inline-block; padding: 14px 28px; background: linear-gradient(135deg, #06b6d4, #8b5cf6); color: white; text-decoration: none; border-radius: 10px; font-weight: bold;">
              Reactivar Suscripción
            </a>
          </div>
          <p style="color: #64748b; font-size: 12px; margin-top: 30px;">
            Gracias por haber sido parte de LiveSync Pro.
          </p>
        </div>
      `
    )
  }
}

// ============================================
// MAIN WEBHOOK HANDLER
// ============================================

serve(async (req: Request) => {
  // Only accept POST requests
  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 })
  }

  try {
    // Get the raw body and signature
    const body = await req.text()
    const signature = req.headers.get('stripe-signature')

    if (!signature) {
      console.error('[stripe-webhook] No signature header')
      return new Response('No signature', { status: 400 })
    }

    // Verify webhook signature
    let event: Stripe.Event

    try {
      event = await stripe.webhooks.constructEventAsync(
        body,
        signature,
        webhookSecret
      )
    } catch (err: any) {
      console.error('[stripe-webhook] Signature verification failed:', err.message)
      return new Response(`Webhook Error: ${err.message}`, { status: 400 })
    }

    console.log(`[stripe-webhook] Received event: ${event.type} (${event.id})`)

    // Handle the event
    switch (event.type) {
      case 'checkout.session.completed':
        await handleCheckoutCompleted(event.data.object as Stripe.Checkout.Session)
        break

      case 'invoice.paid':
        await handleInvoicePaid(event.data.object as Stripe.Invoice)
        break

      case 'invoice.payment_failed':
        await handleInvoicePaymentFailed(event.data.object as Stripe.Invoice)
        break

      case 'customer.subscription.updated':
        await handleSubscriptionUpdated(event.data.object as Stripe.Subscription)
        break

      case 'customer.subscription.deleted':
        await handleSubscriptionDeleted(event.data.object as Stripe.Subscription)
        break

      default:
        console.log(`[stripe-webhook] Unhandled event type: ${event.type}`)
    }

    return new Response(JSON.stringify({ received: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })

  } catch (error: any) {
    console.error('[stripe-webhook] Error:', error)
    return new Response(
      JSON.stringify({ error: error.message || 'Internal server error' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    )
  }
})
