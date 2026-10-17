import type { SyntheticEvent } from 'react';

/**
 * Logo de la marca. Sigue en el CDN de aweber hasta que el PNG original se aloje en public/;
 * si el CDN no responde se muestra el icono local (public/favicon.svg).
 */
export const LOGO_URL = 'https://hostedimages-cdn.aweber-static.com/MjM0MTQ0NQ==/optimized/20657f92efa544489526caee3beef9d2.png';
const LOGO_FALLBACK = '/favicon.svg';

export function onLogoError(e: SyntheticEvent<HTMLImageElement>): void {
  if (!e.currentTarget.src.endsWith(LOGO_FALLBACK)) e.currentTarget.src = LOGO_FALLBACK;
}

/** Secciones de la plataforma unificada servidas por el mismo Worker (scripts/build-platform.mjs). */
export const MANUAL_URL = '/manual/';
export const SCIENCE_URL = '/ciencia/';
