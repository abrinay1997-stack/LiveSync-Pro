-- Exportación completa de LiveSync Pro desde Supabase (Postgres) en UN documento JSON.
-- Ejecutar en Supabase → SQL Editor (o vía conector) y guardar el resultado de la columna
-- `export` como worker/scripts/out/export.json (carpeta ignorada por git: contiene PII).
-- Luego: node scripts/supabase-to-d1.ts scripts/out/export.json > scripts/out/import.sql
select jsonb_build_object(
  'format', 'livesync-supabase-export/v1',
  'exported_at', now(),
  'users', (
    select coalesce(jsonb_agg(u order by u.created_at), '[]'::jsonb) from (
      select au.id,
             coalesce(au.email, p.email) as email,
             au.created_at,
             au.last_sign_in_at,
             (select i.provider_id from auth.identities i
               where i.user_id = au.id and i.provider = 'google'
               order by i.created_at limit 1) as google_sub,
             (p.id is not null) as has_profile,
             p.full_name, p.avatar_url, p.subscription_status, p.subscription_tier,
             p.subscription_end_date, p.payment_method, p.stripe_customer_id,
             p.stripe_subscription_id, p.stripe_price_id, p.cancel_at_period_end,
             p.team_id, p.role, p.updated_at
        from auth.users au
        left join public.profiles p on p.id = au.id
    ) u
  ),
  'teams', (
    select coalesce(jsonb_agg(t order by t.created_at), '[]'::jsonb) from (
      select team_code, name, owner_id, created_at from public.teams
    ) t
  ),
  'projects', (
    select coalesce(jsonb_agg(pr order by pr.created_at), '[]'::jsonb) from (
      select id, user_id, team_id, name, client, data, created_at, updated_at from public.projects
    ) pr
  ),
  'license_keys', (
    select coalesce(jsonb_agg(l order by l.created_at), '[]'::jsonb) from (
      select code, type, status, duration_days, redeemed_by, redeemed_at, created_at from public.license_keys
    ) l
  ),
  'subscription_events', (
    select coalesce(jsonb_agg(e order by e.created_at), '[]'::jsonb) from (
      select user_id, event_type, stripe_event_id, old_tier, new_tier, old_status, new_status,
             amount_cents, currency, metadata, created_at
        from public.subscription_events
    ) e
  )
) as export;
