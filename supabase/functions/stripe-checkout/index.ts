/**
 * STRIPE CHECKOUT EDGE FUNCTION
 *
 * Creates a Stripe Checkout session for subscription purchases.
 * Returns the checkout URL for redirect.
 *
 * Required Environment Variables (set in Supabase Dashboard → Edge Functions → Secrets):
 * - STRIPE_SECRET_KEY
 *
 * Request Body:
 * {
 *   priceId: string,      // Stripe Price ID (price_xxxxx)
 *   userId: string,       // Supabase User ID
 *   email: string,        // User email
 *   successUrl: string,   // Redirect URL on success
 *   cancelUrl: string     // Redirect URL on cancel
 * }
 *
 * Response:
 * { url: string } // Stripe Checkout URL
 */

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import Stripe from 'https://esm.sh/stripe@13.10.0?target=deno'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.0'
import { corsHeaders, handleCors } from '../_shared/cors.ts'

// Initialize Stripe
const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY') || '', {
  apiVersion: '2023-10-16',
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
    const { priceId, userId, email, successUrl, cancelUrl } = await req.json()

    // Validate required fields
    if (!priceId || !userId || !email) {
      return new Response(
        JSON.stringify({ error: 'Missing required fields: priceId, userId, email' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    console.log(`[stripe-checkout] Creating session for user: ${userId}, price: ${priceId}`)

    // 1. Check if user already has a Stripe Customer ID
    let customerId: string | undefined

    const { data: profile, error: profileError } = await supabaseAdmin
      .from('profiles')
      .select('stripe_customer_id')
      .eq('id', userId)
      .single()

    if (profileError && profileError.code !== 'PGRST116') {
      console.error('[stripe-checkout] Profile fetch error:', profileError)
    }

    if (profile?.stripe_customer_id) {
      // Existing customer
      customerId = profile.stripe_customer_id
      console.log(`[stripe-checkout] Using existing customer: ${customerId}`)
    } else {
      // Create new Stripe Customer
      const customer = await stripe.customers.create({
        email,
        metadata: {
          supabase_user_id: userId,
        },
      })
      customerId = customer.id
      console.log(`[stripe-checkout] Created new customer: ${customerId}`)

      // Save customer ID to profile
      const { error: updateError } = await supabaseAdmin
        .from('profiles')
        .update({
          stripe_customer_id: customerId,
          updated_at: new Date().toISOString(),
        })
        .eq('id', userId)

      if (updateError) {
        console.error('[stripe-checkout] Failed to save customer ID:', updateError)
        // Continue anyway - we can still create the session
      }
    }

    // 2. Create Checkout Session
    const session = await stripe.checkout.sessions.create({
      customer: customerId,
      mode: 'subscription',
      payment_method_types: ['card'],
      line_items: [
        {
          price: priceId,
          quantity: 1,
        },
      ],
      success_url: successUrl || `${req.headers.get('origin')}/?checkout=success`,
      cancel_url: cancelUrl || `${req.headers.get('origin')}/?checkout=cancelled`,
      subscription_data: {
        metadata: {
          supabase_user_id: userId,
        },
      },
      // Enable promotion codes (discount codes)
      allow_promotion_codes: true,
      // Collect billing address
      billing_address_collection: 'auto',
      // Customer can update their email
      customer_update: {
        address: 'auto',
        name: 'auto',
      },
    })

    console.log(`[stripe-checkout] Session created: ${session.id}`)

    return new Response(
      JSON.stringify({ url: session.url }),
      {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    )

  } catch (error: any) {
    console.error('[stripe-checkout] Error:', error)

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
