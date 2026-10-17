import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { activePromo } from '../lib/plan';
import type { LaunchPromo } from '../types';

/** Una sola petición por carga de página: la comparten la landing, el paywall y la vista de planes. */
let cached: Promise<LaunchPromo | null> | null = null;

function loadPromo(): Promise<LaunchPromo | null> {
  if (!cached) {
    // Sin oferta o sin servidor (p. ej. antes del despliegue): no se muestra ningún banner.
    cached = api.publicPromo().then((p) => activePromo(p)).catch(() => null);
  }
  return cached;
}

/** Oferta de lanzamiento activa (GET /api/public/promo), o null. Solo se anuncia si el servidor la tiene. */
export function usePromo(): LaunchPromo | null {
  const [promo, setPromo] = useState<LaunchPromo | null>(null);
  useEffect(() => {
    let alive = true;
    loadPromo().then((p) => {
      if (alive) setPromo(p);
    });
    return () => {
      alive = false;
    };
  }, []);
  return promo;
}
