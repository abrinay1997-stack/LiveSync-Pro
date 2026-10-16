/** Tailwind compilado en el build (antes se cargaba por CDN en runtime: frágil y lento). */
import animate from 'tailwindcss-animate';

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './App.tsx', './index.tsx', './components/**/*.{ts,tsx}', './hooks/**/*.{ts,tsx}', './lib/**/*.{ts,tsx}', './utils/**/*.{ts,tsx}'],
  theme: { extend: {} },
  // Las clases animate-in / fade-in / zoom-in / slide-in-* ya se usaban en la UI pero el CDN no las incluía.
  plugins: [animate],
};
