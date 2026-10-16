import type { Env } from '../env';

const FROM = 'LiveSync Pro <noreply@livesyncpro.com>';

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);
}

function layout(title: string, color: string, bodyHtml: string, cta?: { href: string; label: string }): string {
  const button = cta
    ? `<div style="text-align:center;margin:30px 0"><a href="${cta.href}" style="display:inline-block;padding:14px 28px;background:linear-gradient(135deg,#06b6d4,#8b5cf6);color:#fff;text-decoration:none;border-radius:10px;font-weight:bold">${escapeHtml(cta.label)}</a></div>`
    : '';
  return `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:600px;margin:0 auto;padding:20px">
  <h1 style="color:${color};margin:0 0 20px">${escapeHtml(title)}</h1>
  <div style="color:#334155;font-size:16px;line-height:1.6">${bodyHtml}</div>${button}
  <p style="color:#64748b;font-size:12px;margin-top:40px">LiveSync Pro · livesyncpro.com</p></div>`;
}

/** Envío best-effort vía Resend. Sin RESEND_API_KEY no hace nada. */
export async function sendEmail(env: Env, to: string, subject: string, html: string): Promise<void> {
  if (!env.RESEND_API_KEY) return;
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: FROM, to, subject, html }),
    });
    if (!res.ok) console.error('[email] resend failed', res.status);
  } catch (e) {
    console.error('[email] error', e);
  }
}

export const emails = {
  welcome: (planName: string, email: string, origin: string) =>
    layout(
      '¡Bienvenido a LiveSync Pro!',
      '#06b6d4',
      `<p>Tu licencia <strong>${escapeHtml(planName)}</strong> está activa.</p><p>Cuenta asociada: <strong>${escapeHtml(email)}</strong></p>`,
      { href: origin, label: 'Ir a LiveSync Pro' },
    ),
  renewed: (endDate: string) =>
    layout('Renovación exitosa', '#10b981', `<p>Tu suscripción fue renovada.</p><p><strong>Próxima renovación:</strong> ${escapeHtml(endDate)}</p>`),
  paymentFailed: (origin: string) =>
    layout(
      'Problema con tu pago',
      '#ef4444',
      '<p>No pudimos procesar tu pago. Actualiza tu método de pago para mantener el acceso.</p>',
      { href: origin, label: 'Actualizar método de pago' },
    ),
  cancelled: (origin: string) =>
    layout(
      'Suscripción finalizada',
      '#64748b',
      '<p>Tu suscripción terminó. Puedes reactivarla cuando quieras; tus proyectos se conservan.</p>',
      { href: origin, label: 'Reactivar suscripción' },
    ),
};
