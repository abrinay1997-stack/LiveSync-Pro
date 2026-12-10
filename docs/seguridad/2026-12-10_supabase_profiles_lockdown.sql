-- Mitigación aplicada a la base LEGADA de Supabase (proyecto ggxghpvfdbvhikvszuuk) el 2026-12-10 como migración
-- «security_profiles_lockdown_2026_12_10». Cierra S1 (autoasignarse licencia), S6 (perfiles legibles por todos) y S7 (funciones
-- ejecutables por anon) de docs/SEGURIDAD.md SIN romper la app actual: «salir del equipo» (UPDATE de team_id/role/subscription_status
-- desde el cliente) sigue funcionando porque el disparador solo admite cambios que QUITAN privilegios; las RPC SECURITY DEFINER y el rol
-- de servicio (webhook de Stripe) no se limitan (current_user ≠ authenticated/anon). Probado antes en una transacción que se deshizo sola
-- (12 comprobaciones). Ver docs/SEGURIDAD.md.

-- ============ APLICAR ============
create or replace function public.my_team_id() returns text language sql stable security definer set search_path = public, pg_temp
  as $f$ select team_id from public.profiles where id = auth.uid() $f$;
revoke all on function public.my_team_id() from public, anon;
grant execute on function public.my_team_id() to authenticated, service_role;

create or replace function public.guard_profile_client_update() returns trigger language plpgsql set search_path = public, pg_temp as $f$
begin
  if current_user in ('authenticated','anon') then
    if new.id is distinct from old.id or new.email is distinct from old.email
       or new.subscription_tier is distinct from old.subscription_tier
       or new.subscription_end_date is distinct from old.subscription_end_date
       or new.stripe_customer_id is distinct from old.stripe_customer_id
       or new.stripe_subscription_id is distinct from old.stripe_subscription_id
       or new.stripe_price_id is distinct from old.stripe_price_id
       or new.payment_method is distinct from old.payment_method
       or new.cancel_at_period_end is distinct from old.cancel_at_period_end
       or new.created_at is distinct from old.created_at then
      raise exception 'campo de licencia o facturacion de solo lectura' using errcode = '42501';
    end if;
    if new.subscription_status is distinct from old.subscription_status and new.subscription_status is distinct from 'expired' then
      raise exception 'el estado de la suscripcion lo decide el servidor' using errcode = '42501';
    end if;
    if new.role is distinct from old.role and new.role is distinct from 'member' then
      raise exception 'el rol lo decide el servidor' using errcode = '42501';
    end if;
    if new.team_id is distinct from old.team_id and new.team_id is not null then
      raise exception 'unirse a un equipo solo por el canal seguro' using errcode = '42501';
    end if;
  end if;
  return new;
end $f$;
drop trigger if exists guard_profile_client_update on public.profiles;
create trigger guard_profile_client_update before update on public.profiles for each row execute function public.guard_profile_client_update();

drop policy if exists "System can insert profiles" on public.profiles;
drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Users can insert own trial profile" on public.profiles for insert to authenticated
  with check (auth.uid() = id and coalesce(subscription_status,'trial') = 'trial' and coalesce(role,'member') = 'member'
    and team_id is null and subscription_end_date is null and stripe_customer_id is null and stripe_subscription_id is null
    and stripe_price_id is null and coalesce(subscription_tier,'standard') = 'standard' and coalesce(cancel_at_period_end,false) = false);
drop policy if exists "users_can_read_profiles" on public.profiles;
create policy "read_self_or_team" on public.profiles for select to authenticated
  using (id = auth.uid() or (team_id is not null and team_id = public.my_team_id()));
revoke select on public.profiles from anon;
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;

-- ============ MARCHA ATRÁS (restaura el estado anterior EXACTO; solo si algo de la app actual se rompe) ============
-- drop trigger if exists guard_profile_client_update on public.profiles;
-- drop function if exists public.guard_profile_client_update();
-- drop policy if exists "Users can insert own trial profile" on public.profiles;
-- drop policy if exists "read_self_or_team" on public.profiles;
-- drop function if exists public.my_team_id();
-- create policy "System can insert profiles" on public.profiles for insert to public with check (true);
-- create policy "Users can insert own profile" on public.profiles for insert to public with check (auth.uid() = id);
-- create policy "users_can_read_profiles" on public.profiles for select to authenticated using (true);
-- grant select on public.profiles to anon;
-- grant execute on all functions in schema public to public, anon;
