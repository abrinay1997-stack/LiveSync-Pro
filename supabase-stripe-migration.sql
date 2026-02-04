-- ============================================
-- SUPABASE STRIPE MIGRATION
-- Fecha: 2026-02-04
-- Descripción: Cambios necesarios para integrar Stripe
-- ============================================
--
-- INSTRUCCIONES:
-- 1. Ve a tu proyecto en Supabase Dashboard
-- 2. SQL Editor → New Query
-- 3. Copia y pega este script completo
-- 4. Ejecuta (Run)
-- 5. Verifica que no haya errores
--
-- ============================================

-- ============================================
-- SECCIÓN 1: NUEVAS COLUMNAS EN PROFILES
-- ============================================

-- Añadir columnas para Stripe
ALTER TABLE profiles
ADD COLUMN IF NOT EXISTS stripe_customer_id TEXT UNIQUE,
ADD COLUMN IF NOT EXISTS stripe_subscription_id TEXT,
ADD COLUMN IF NOT EXISTS stripe_price_id TEXT,
ADD COLUMN IF NOT EXISTS payment_method TEXT DEFAULT 'none',
ADD COLUMN IF NOT EXISTS cancel_at_period_end BOOLEAN DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW(),
ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

-- Comentarios para documentación
COMMENT ON COLUMN profiles.stripe_customer_id IS 'ID del cliente en Stripe (cus_xxxxx)';
COMMENT ON COLUMN profiles.stripe_subscription_id IS 'ID de la suscripción activa en Stripe (sub_xxxxx)';
COMMENT ON COLUMN profiles.stripe_price_id IS 'ID del precio/plan actual en Stripe (price_xxxxx)';
COMMENT ON COLUMN profiles.payment_method IS 'Método de pago: stripe, paypal_legacy, manual, none';
COMMENT ON COLUMN profiles.cancel_at_period_end IS 'Si es true, la suscripción se cancelará al final del período';

-- Índice para búsquedas rápidas por Stripe Customer ID
CREATE INDEX IF NOT EXISTS idx_profiles_stripe_customer
ON profiles(stripe_customer_id)
WHERE stripe_customer_id IS NOT NULL;

-- Índice para búsquedas por subscription_id
CREATE INDEX IF NOT EXISTS idx_profiles_stripe_subscription
ON profiles(stripe_subscription_id)
WHERE stripe_subscription_id IS NOT NULL;


-- ============================================
-- SECCIÓN 2: TABLA DE EVENTOS DE SUSCRIPCIÓN
-- ============================================

-- Crear tabla para auditoría de eventos
CREATE TABLE IF NOT EXISTS subscription_events (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
    event_type TEXT NOT NULL,
    stripe_event_id TEXT,
    old_tier TEXT,
    new_tier TEXT,
    old_status TEXT,
    new_status TEXT,
    amount_cents INTEGER,
    currency TEXT DEFAULT 'usd',
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Comentarios
COMMENT ON TABLE subscription_events IS 'Registro de todos los eventos de suscripción para auditoría';
COMMENT ON COLUMN subscription_events.event_type IS 'Tipo: created, renewed, upgraded, downgraded, cancelled, expired, payment_failed';
COMMENT ON COLUMN subscription_events.stripe_event_id IS 'ID del evento de Stripe para deduplicación';
COMMENT ON COLUMN subscription_events.amount_cents IS 'Monto en centavos (ej: 9700 = $97.00)';

-- Índices para búsquedas
CREATE INDEX IF NOT EXISTS idx_subscription_events_user
ON subscription_events(user_id);

CREATE INDEX IF NOT EXISTS idx_subscription_events_stripe
ON subscription_events(stripe_event_id)
WHERE stripe_event_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_subscription_events_created
ON subscription_events(created_at DESC);

-- RLS para subscription_events
ALTER TABLE subscription_events ENABLE ROW LEVEL SECURITY;

-- Los usuarios solo pueden ver sus propios eventos
DROP POLICY IF EXISTS "Users can view own subscription events" ON subscription_events;
CREATE POLICY "Users can view own subscription events"
ON subscription_events
FOR SELECT
TO authenticated
USING (user_id = auth.uid());

-- Solo el sistema (service_role) puede insertar eventos
DROP POLICY IF EXISTS "System can insert subscription events" ON subscription_events;
CREATE POLICY "System can insert subscription events"
ON subscription_events
FOR INSERT
TO service_role
WITH CHECK (true);


-- ============================================
-- SECCIÓN 3: MARCAR USUARIOS EXISTENTES
-- ============================================

-- Marcar usuarios activos actuales como paypal_legacy
-- (Solo si no tienen ya un stripe_customer_id)
UPDATE profiles
SET payment_method = 'paypal_legacy'
WHERE subscription_status IN ('active', 'partner')
  AND (payment_method IS NULL OR payment_method = 'none')
  AND stripe_customer_id IS NULL;

-- Marcar usuarios con status 'trial' como 'none'
UPDATE profiles
SET payment_method = 'none'
WHERE subscription_status = 'trial'
  AND (payment_method IS NULL OR payment_method = 'none');


-- ============================================
-- SECCIÓN 4: FUNCIÓN HELPER - UPDATE TIMESTAMP
-- ============================================

-- Función para actualizar updated_at automáticamente
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ language 'plpgsql';

-- Trigger para profiles
DROP TRIGGER IF EXISTS update_profiles_updated_at ON profiles;
CREATE TRIGGER update_profiles_updated_at
    BEFORE UPDATE ON profiles
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();


-- ============================================
-- SECCIÓN 5: FUNCIÓN RPC - GET SUBSCRIPTION INFO
-- ============================================

-- Función para obtener info de suscripción del usuario actual
DROP FUNCTION IF EXISTS get_my_subscription();
CREATE OR REPLACE FUNCTION get_my_subscription()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    v_user_id UUID;
    v_profile RECORD;
BEGIN
    v_user_id := auth.uid();

    IF v_user_id IS NULL THEN
        RETURN jsonb_build_object('error', 'Not authenticated');
    END IF;

    SELECT
        subscription_status,
        subscription_tier,
        subscription_end_date,
        stripe_customer_id,
        stripe_subscription_id,
        stripe_price_id,
        payment_method,
        cancel_at_period_end,
        team_id,
        role
    INTO v_profile
    FROM profiles
    WHERE id = v_user_id;

    IF v_profile IS NULL THEN
        RETURN jsonb_build_object('error', 'Profile not found');
    END IF;

    RETURN jsonb_build_object(
        'status', v_profile.subscription_status,
        'tier', v_profile.subscription_tier,
        'end_date', v_profile.subscription_end_date,
        'has_stripe', v_profile.stripe_customer_id IS NOT NULL,
        'payment_method', v_profile.payment_method,
        'cancel_at_period_end', COALESCE(v_profile.cancel_at_period_end, false),
        'team_id', v_profile.team_id,
        'role', v_profile.role
    );
END;
$$;

COMMENT ON FUNCTION get_my_subscription() IS 'Retorna información de suscripción del usuario autenticado';


-- ============================================
-- SECCIÓN 6: FUNCIÓN RPC - GET SUBSCRIPTION HISTORY
-- ============================================

-- Función para obtener historial de eventos
DROP FUNCTION IF EXISTS get_my_subscription_history(integer);
CREATE OR REPLACE FUNCTION get_my_subscription_history(limit_count integer DEFAULT 10)
RETURNS TABLE (
    event_type TEXT,
    old_tier TEXT,
    new_tier TEXT,
    old_status TEXT,
    new_status TEXT,
    amount_cents INTEGER,
    currency TEXT,
    created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
    RETURN QUERY
    SELECT
        se.event_type,
        se.old_tier,
        se.new_tier,
        se.old_status,
        se.new_status,
        se.amount_cents,
        se.currency,
        se.created_at
    FROM subscription_events se
    WHERE se.user_id = auth.uid()
    ORDER BY se.created_at DESC
    LIMIT limit_count;
END;
$$;

COMMENT ON FUNCTION get_my_subscription_history(integer) IS 'Retorna historial de eventos de suscripción del usuario';


-- ============================================
-- SECCIÓN 7: VERIFICACIÓN
-- ============================================

-- Verificar nuevas columnas
SELECT
    '✓ Columnas añadidas' as status,
    column_name,
    data_type,
    column_default
FROM information_schema.columns
WHERE table_name = 'profiles'
  AND column_name IN (
      'stripe_customer_id',
      'stripe_subscription_id',
      'stripe_price_id',
      'payment_method',
      'cancel_at_period_end',
      'created_at',
      'updated_at'
  )
ORDER BY column_name;

-- Verificar tabla subscription_events
SELECT
    '✓ Tabla subscription_events' as status,
    COUNT(*) as row_count
FROM subscription_events;

-- Verificar funciones
SELECT
    '✓ Funciones RPC' as status,
    routine_name
FROM information_schema.routines
WHERE routine_schema = 'public'
  AND routine_name IN ('get_my_subscription', 'get_my_subscription_history')
ORDER BY routine_name;

-- Verificar políticas RLS
SELECT
    '✓ Políticas RLS' as status,
    tablename,
    policyname
FROM pg_policies
WHERE tablename = 'subscription_events'
ORDER BY policyname;


-- ============================================
-- NOTAS DE MIGRACIÓN
-- ============================================
--
-- 1. USUARIOS EXISTENTES:
--    Los usuarios con suscripción activa vía PayPal fueron marcados
--    con payment_method = 'paypal_legacy'. Esto permite:
--    - Identificarlos para mostrar UI diferente
--    - No afectar su acceso actual
--    - Migrarlos gradualmente a Stripe
--
-- 2. NUEVOS USUARIOS:
--    Todos los nuevos pagos irán por Stripe.
--    El webhook actualizará automáticamente:
--    - stripe_customer_id
--    - stripe_subscription_id
--    - subscription_status
--    - subscription_tier
--    - subscription_end_date
--
-- 3. RENOVACIONES:
--    El webhook 'invoice.paid' actualiza subscription_end_date
--    automáticamente sin intervención manual.
--
-- 4. CANCELACIONES:
--    El webhook 'customer.subscription.deleted' marca
--    subscription_status = 'expired'.
--
-- 5. EQUIPOS CORPORATIVOS:
--    Los miembros siguen heredando la licencia del owner.
--    Si el owner cancela, todos los miembros pierden acceso.
--
-- ============================================
-- FIN DE MIGRACIÓN
-- ============================================
