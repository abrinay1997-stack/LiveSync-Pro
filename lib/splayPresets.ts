/**
 * Presets de ángulos de separación (splay) del arreglo principal: una sola fuente para la configuración manual y el
 * asistente guiado. Devuelve la lista de ángulos (°) para `n` cajas.
 */
export type SplayPreset = 'J' | 'Arc' | 'Linear';

export function splayPresetAngles(type: SplayPreset, n: number): number[] {
  if (type === 'Linear') return Array(n).fill(0);
  if (type === 'Arc') return Array(n).fill(2.5);
  const third = Math.floor(n / 3);
  const angles: number[] = [];
  for (let i = 0; i < n; i++) angles.push(i < third ? 0 : i < third * 2 ? 3 : 8);
  return angles;
}

export const splayPresetText = (type: SplayPreset, n: number): string => splayPresetAngles(type, n).join(', ');
