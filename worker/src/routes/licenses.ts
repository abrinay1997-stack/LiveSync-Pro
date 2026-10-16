import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { requireAdmin, requireUser } from '../lib/session';
import { badRequest, conflict, forbidden, isRecord, notFound, readJson } from '../lib/http';
import { randomCode } from '../lib/crypto';
import { enforceRateLimit, clientIp } from '../lib/rateLimit';
import { audit } from '../lib/audit';
import { isPastEndDate, ownStatus, statusGrantsAccess } from '../lib/entitlements';

interface LicenseRow {
  code: string;
  tier: 'standard' | 'corporate';
  status_granted: 'active' | 'partner';
  duration_days: number | null;
  max_redemptions: number;
  redemptions: number;
  expires_at: string | null;
}

/** Nueva fecha de fin: extiende desde la fecha vigente si aún no venció (no se pierden días pagados). */
export function extendEndDate(currentEnd: string | null, days: number, now = Date.now()): string {
  const base = currentEnd && !isPastEndDate(currentEnd, now) ? Date.parse(currentEnd) : now;
  return new Date(base + days * 86400_000).toISOString();
}

export const licenseRoutes = new Hono<AppEnv>()
  .post('/redeem', async (c) => {
    const user = requireUser(c);
    await enforceRateLimit(c.env.DB, `redeem:${user.id}`, 10, 3600);
    await enforceRateLimit(c.env.DB, `redeem-ip:${clientIp(c.req.raw)}`, 30, 3600);
    const body = await readJson(c, 2_000);
    const code = isRecord(body) && typeof body.code === 'string' ? body.code.trim().toUpperCase() : '';
    if (!code || code.length > 64) throw badRequest('VALIDATION', 'Código requerido');

    const lic = await c.env.DB.prepare('SELECT * FROM license_keys WHERE code = ?').bind(code).first<LicenseRow>();
    if (!lic) {
      await audit(c.env.DB, user.id, 'license.redeem_failed', null, { reason: 'not_found' });
      throw notFound('Código inválido o no existe');
    }
    if (lic.max_redemptions <= 0) throw forbidden('LICENSE_DISABLED', 'Este código ha sido inhabilitado');
    if (lic.expires_at && isPastEndDate(lic.expires_at)) throw forbidden('LICENSE_EXPIRED', 'Este código ya expiró');
    const already = await c.env.DB.prepare('SELECT 1 FROM license_redemptions WHERE code = ? AND user_id = ?')
      .bind(code, user.id)
      .first();
    if (already) throw conflict('ALREADY_REDEEMED', 'Ya canjeaste este código');
    if (lic.tier === 'corporate' && user.team_id && user.role !== 'owner') {
      throw conflict('ALREADY_IN_TEAM', 'Sal de tu equipo actual antes de activar una licencia corporativa');
    }

    if (lic.tier === 'standard' && user.subscription_tier === 'corporate' && statusGrantsAccess(ownStatus(user))) {
      throw conflict('CORPORATE_ACTIVE', 'Ya tienes un plan Corporativo vigente; este código es de plan Estándar');
    }

    // Reserva atómica de un cupo (evita doble canje concurrente).
    const reserve = await c.env.DB.prepare(
      'UPDATE license_keys SET redemptions = redemptions + 1 WHERE code = ? AND redemptions < max_redemptions',
    )
      .bind(code)
      .run();
    if (!reserve.meta.changes) throw conflict('LICENSE_USED', 'Este código ya fue utilizado');

    const status = lic.status_granted;
    const baseEnd = lic.tier === user.subscription_tier ? user.subscription_end_date : null;
    const endDate = status === 'partner' || lic.duration_days == null ? null : extendEndDate(baseEnd, lic.duration_days);
    const stmts = [
      c.env.DB.prepare('INSERT INTO license_redemptions (code, user_id) VALUES (?, ?)').bind(code, user.id),
    ];
    let teamCode: string | undefined;

    if (lic.tier === 'corporate') {
      stmts.push(
        c.env.DB.prepare(
          `UPDATE users SET subscription_status = ?, subscription_tier = 'corporate', subscription_end_date = ?,
                  role = 'owner', payment_method = CASE WHEN payment_method = 'stripe' THEN payment_method ELSE 'license' END,
                  updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
            WHERE id = ?`,
        ).bind(status, endDate, user.id),
      );
      if (!user.team_id) {
        const teamId = crypto.randomUUID();
        teamCode = randomCode(2, 4, 'TEAM');
        stmts.push(
          c.env.DB.prepare('INSERT INTO teams (id, join_code, owner_id, name) VALUES (?, ?, ?, ?)').bind(
            teamId,
            teamCode,
            user.id,
            `Equipo de ${user.name || user.email}`.slice(0, 120),
          ),
          c.env.DB.prepare('UPDATE users SET team_id = ? WHERE id = ?').bind(teamId, user.id),
        );
      }
    } else {
      // Un código estándar activa el plan estándar; nunca extiende ni sostiene un plan corporativo
      // (auditoría de seguridad 2026-10-16, ALTO 2). El caso corporativo vigente se rechaza antes.
      stmts.push(
        c.env.DB.prepare(
          `UPDATE users SET subscription_status = ?, subscription_tier = 'standard', subscription_end_date = ?,
                  payment_method = CASE WHEN payment_method = 'stripe' THEN payment_method ELSE 'license' END,
                  updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
            WHERE id = ?`,
        ).bind(status, endDate, user.id),
      );
    }

    try {
      await c.env.DB.batch(stmts);
    } catch (e) {
      await c.env.DB.prepare('UPDATE license_keys SET redemptions = redemptions - 1 WHERE code = ?').bind(code).run();
      throw e;
    }
    await audit(c.env.DB, user.id, 'license.redeem', code, { tier: lic.tier, status });
    return c.json({
      ok: true,
      message:
        lic.tier === 'corporate'
          ? `Licencia Corporativa activada.${teamCode ? ` Código de tu equipo: ${teamCode}` : ''}`
          : 'Licencia activada exitosamente.',
      team_code: teamCode,
    });
  })

  // --- Administración (solo is_admin) ---
  .post('/admin/generate', async (c) => {
    const admin = requireAdmin(c);
    const body = await readJson(c, 5_000);
    if (!isRecord(body)) throw badRequest('VALIDATION', 'Cuerpo inválido');
    const count = Math.min(Math.max(Number(body.count ?? 1), 1), 200);
    const tier = body.tier === 'corporate' ? 'corporate' : 'standard';
    const statusGranted = body.status === 'partner' ? 'partner' : 'active';
    const duration = body.duration_days == null ? 365 : Math.min(Math.max(Number(body.duration_days), 1), 3650);
    const maxRed = Math.min(Math.max(Number(body.max_redemptions ?? 1), 1), 10_000);
    const note = typeof body.note === 'string' ? body.note.slice(0, 200) : null;
    const codes: string[] = [];
    const stmts = [];
    for (let i = 0; i < count; i++) {
      const code = randomCode(3, 4, 'LSP');
      codes.push(code);
      stmts.push(
        c.env.DB.prepare(
          `INSERT INTO license_keys (code, tier, status_granted, duration_days, max_redemptions, note)
           VALUES (?, ?, ?, ?, ?, ?)`,
        ).bind(code, tier, statusGranted, statusGranted === 'partner' ? null : duration, maxRed, note),
      );
    }
    await c.env.DB.batch(stmts);
    await audit(c.env.DB, admin.id, 'license.generate', null, { count, tier, statusGranted, duration, maxRed });
    return c.json({ codes });
  });

