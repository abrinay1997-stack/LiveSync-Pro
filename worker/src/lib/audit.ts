/** Registra una acción sensible en la bitácora de seguridad (best-effort). */
export async function audit(
  db: D1Database,
  userId: string | null,
  action: string,
  target?: string | null,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  try {
    await db
      .prepare('INSERT INTO audit_log (user_id, action, target, metadata) VALUES (?, ?, ?, ?)')
      .bind(userId, action, target ?? null, JSON.stringify(metadata))
      .run();
  } catch (e) {
    console.error('[audit] failed', action, e);
  }
}
