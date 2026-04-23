/**
 * STRIPE CUSTOMER PORTAL EDGE FUNCTION
 *
 * Creates a Stripe Customer Portal session for subscription management.
 * Allows users to:
 * - Update payment method
 * - Change subscription plan
 * - Cancel subscription
 * - View invoices and payment history
 *
 * Required Environment Variables:
 * - STRIPE_SECRET_KEY
 *
 * Request Body:
 * {
 *   userId: string,     // Supabase User ID
 *   returnUrl: string   // URL to return to after portal session
 * }
 *
 * Response:
 * { url: string } // Stripe Customer Portal URL
 */

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import Stripe from 'https://esm.sh/stripe@16.12.0?target=deno'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.0'
import { corsHeaders, handleCors } from '../_shared/cors.ts'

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

serve(async (req: Request) => {
  // Handle CORS preflight
  const corsResponse = handleCors(req)
  if (corsResponse) return corsResponse

  try {
    // Parse request body
    const { userId, returnUrl } = await req.json()

    // Validate required fields
    if (!userId) {
      return new Response(
        JSON.stringify({ error: 'Missing required field: userId' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    console.log(`[stripe-portal] Creating portal session for user: ${userId}`)

    // 1. Get Stripe Customer ID from profile
    const { data: profile, error: profileError } = await supabaseAdmin
      .from('profiles')
      .select('stripe_customer_id, email')
      .eq('id', userId)
      .single()

    if (profileError) {
      console.error('[stripe-portal] Profile fetch error:', profileError)
      return new Response(
        JSON.stringify({ error: 'User profile not found' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    if (!profile?.stripe_customer_id) {
      console.log('[stripe-portal] No Stripe customer ID found for user')
      return new Response(
        JSON.stringify({
          error: 'No Stripe customer found. User may have subscribed via PayPal or has no subscription.',
          code: 'NO_STRIPE_CUSTOMER'
        }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // 2. Create Customer Portal Session
    const session = await stripe.billingPortal.sessions.create({
      customer: profile.stripe_customer_id,
      return_url: returnUrl || req.headers.get('origin') || 'https://livesyncpro.com',
    })

    console.log(`[stripe-portal] Portal session created: ${session.id}`)

    return new Response(
      JSON.stringify({ url: session.url }),
      {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    )

  } catch (error: any) {
    console.error('[stripe-portal] Error:', error)

    return new Response(
      JSON.stringify({
        error: error.message || 'Internal server error',
        code: error.code || 'UNKNOWN_ERROR',
      }),
      {
        status: error.statusCode || 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    )
  }
})
