# Seguridad — hallazgos del sistema legado (Supabase) y su corrección

Auditoría: 2026-10-16. Estado de cada hallazgo en la columna "Corrección".
Severidad: CRÍTICO = explotable hoy con impacto económico o de datos; ALTO; MEDIO; BAJO.

| # | Sev | Hallazgo | Evidencia | Impacto | Corrección |
|---|---|---|---|---|---|
| S1 | CRÍTICO | Cualquier usuario autenticado puede **autoasignarse licencia activa**: la política RLS `Users can update own profile` permite actualizar *todas* las columnas de su fila (incl. `subscription_status`, `subscription_tier`, `subscription_end_date`, `role`). Además `System can insert profiles WITH CHECK (true)` permite insertar perfiles arbitrarios. | `supabase-restore-point-STABLE.sql` §1.1 | Uso gratis de planes de pago (corporativo incluido) | Worker: el cliente nunca escribe esos campos; solo webhook Stripe / canje / equipos en servidor |
| S2 | CRÍTICO | **IDOR en `stripe-portal`**: recibe `userId` del body y abre el portal de facturación de ese usuario. Cualquier usuario autenticado que conozca un UUID puede ver facturas, cambiar tarjeta o cancelar la suscripción de otro. | `supabase/functions/stripe-portal/index.ts` | Fraude/sabotaje de clientes | Worker: el usuario sale de la sesión, no del body |
| S3 | ALTO | `stripe-checkout` también confía en `userId`/`email` del body: se puede crear un cliente Stripe y una suscripción ligada a otra cuenta. | `supabase/functions/stripe-checkout/index.ts` | Confusión de cuentas, soporte | Worker: idem S2 |
| S4 | ALTO | **Bypass del paywall por `localStorage`**: si existe la clave `livesync_auth_token` (cualquier valor) la app entra en modo `app` sin sesión. | `hooks/useProjectManager.ts:243-249` | Acceso a la app sin pagar | Eliminado en el nuevo cliente |
| S5 | ALTO | **Códigos de equipo adivinables**: `TEAM-` + 4 dígitos (9 000 combinaciones), sin rate limit. Unirse a un equipo otorga licencia activa. | RPC `join_team_secure`, `create_corporate_team_action`, `redeem_license_key` | Licencias gratis por fuerza bruta | `join_code` de 8 caracteres base-32 (~40 bits) + rate limit 10/h por usuario |
| S6 | ALTO | **`profiles` legible por todos** (`users_can_read_profiles USING (true)`): emails, IDs de Stripe y estado de pago de todos los usuarios. | restore point §1.1 | Fuga de PII | Worker: solo el dueño ve miembros de su equipo (email, rol) |
| S7 | MEDIO | 9 funciones `SECURITY DEFINER` ejecutables por `anon` y sin `search_path` fijo (Supabase advisor). | Advisor 0011/0028 | Superficie de ataque | Desaparece con la migración |
| S8 | MEDIO | CORS `*` en Edge Functions; errores internos (`error.message`) devueltos al cliente. | `_shared/cors.ts` | Filtración de detalles | Worker: mismo origen, errores genéricos |
| S9 | MEDIO | `vite.config.ts` inyecta `GEMINI_API_KEY` en el bundle si existe en el entorno de build. | `vite.config.ts:14-15` | Fuga de API key | Eliminado; IA solo vía Worker |
| S10 | BAJO | `leaveTeam` hace `UPDATE` directo del perfil desde el cliente. | `useProjectManager.ts:568` | Depende de S1 | Endpoint `/api/teams/leave` |
| S11 | BAJO | Logs de depuración con datos de perfil en consola del navegador. | `useProjectManager.ts` | Ruido / PII en consola | Eliminados |

## Mitigación inmediata mientras Supabase siga en producción

Si el corte a Cloudflare se demora, aplicar en Supabase (SQL Editor):

```sql
-- S1: impedir que el cliente modifique campos de licencia
REVOKE UPDATE ON public.profiles FROM authenticated, anon;
GRANT UPDATE (full_name, avatar_url) ON public.profiles TO authenticated;
DROP POLICY IF EXISTS "System can insert profiles" ON public.profiles;
-- S6: lectura solo propia o del mismo equipo
DROP POLICY IF EXISTS "users_can_read_profiles" ON public.profiles;
CREATE POLICY "read_self_or_team" ON public.profiles FOR SELECT TO authenticated
  USING (id = auth.uid() OR (team_id IS NOT NULL AND team_id = (SELECT p.team_id FROM public.profiles p WHERE p.id = auth.uid())));
-- S7: funciones fuera del alcance de anon
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM anon;
```

(Nota: la política de S6 usa una subconsulta sobre la misma tabla; validar que no provoque
recursión en el entorno real antes de aplicarla. La solución definitiva es la migración.)

## Modelo de seguridad del backend Cloudflare

- Sesión: token aleatorio de 256 bits en cookie `__Host-lsp_session` (HttpOnly, Secure,
  SameSite=Lax); en D1 solo se guarda `sha256(token)`. Expira a 30 días; revocable.
- CSRF: cookie SameSite=Lax + verificación de `Origin` en toda mutación.
- OAuth Google: Authorization Code + PKCE (S256) + `state` + `nonce` en cookie firmada (HMAC);
  `id_token` validado (`iss`, `aud`, `exp`, `nonce`, `email_verified`).
- Autorización en cada handler (propiedad del proyecto, rol de equipo); nada se delega al cliente.
- Rate limit en D1 para login, canje de licencias, unirse a equipos e IA.
- `audit_log` para acciones sensibles (login, canje, equipos, cambios de suscripción).
- Errores al cliente con código estable y mensaje genérico; detalle solo en logs del Worker.
- Cabeceras de seguridad en todas las respuestas de la API (`X-Content-Type-Options`,
  `Referrer-Policy`, `X-Frame-Options`, `Cache-Control: no-store`).

## Dependencias (2026-10-16)

- `worker/`: `npm audit` → 0 vulnerabilidades (vitest actualizado a 4.x).
- Frontend (producción): solo queda `dompurify` (moderada) dentro de `jspdf@2`. Únicamente es
  alcanzable vía `jsPDF.html()`, que la app no usa (los PDF se generan con texto/autotable).
  Pendiente: migrar a `jspdf@3` + `jspdf-autotable@5` verificando `utils/pdfGenerator.ts`.
