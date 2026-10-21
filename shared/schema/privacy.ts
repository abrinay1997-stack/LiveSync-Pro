/**
 * Privacidad del contexto que sale hacia el modelo de IA y hacia el registro de ejecuciones.
 *
 * El proyecto guarda, junto a las entradas del motor, texto libre que NO es físico y puede identificar a una persona o
 * a un cliente: el nombre del cliente (`_meta_client`, metadato del proyecto), las notas del FOH y la descripción libre
 * de la infraestructura. Ninguno de ellos cambia un resultado del motor, así que no hay motivo para enviarlos a un
 * tercero (el proveedor de IA activo puede usar las conversaciones para mejorar sus modelos). Auditoría de seguridad
 * 2026-10-21, hallazgo M1.
 *
 * Código puro (cliente, Worker y scripts).
 */

/** Rutas de texto libre del estado que no se envían a la IA ni se guardan en el registro de ejecuciones. */
export const PRIVATE_PATHS: readonly string[] = ['fohConfig.notes', 'fohConfig.fohInfrastructure'];

/** Claves de la raíz del proyecto que son metadatos (`_meta_client`…), no entradas del motor. */
const isMetaRootKey = (k: string) => k.startsWith('_');
/** Metadato de la aplicación que nunca se envía: historial de cambios para deshacer. */
const APP_ROOT_KEYS = new Set(['configHistory']);

/**
 * Copia del estado del proyecto sin lo que no debe salir: historial, metadatos de raíz (`_…`) y las rutas de
 * texto libre de `PRIVATE_PATHS`. No modifica la entrada.
 */
export function stripPrivate<T extends Record<string, unknown>>(state: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(state)) {
    if (APP_ROOT_KEYS.has(k) || isMetaRootKey(k)) continue;
    out[k] = v;
  }
  for (const path of PRIVATE_PATHS) {
    const [head, ...rest] = path.split('.');
    const node = out[head];
    if (rest.length === 1 && node && typeof node === 'object' && !Array.isArray(node)) {
      const { [rest[0]]: _drop, ...keep } = node as Record<string, unknown>;
      out[head] = keep;
    }
  }
  return out;
}
