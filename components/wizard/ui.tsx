/**
 * Piezas visuales MÍNIMAS del asistente guiado: fondo casi negro, bordes finos, control centrado y una sola acción
 * principal por pantalla. Estilo de referencia: campo con borde fino y esquinas redondeadas, y "píldoras" con la opción
 * elegida en claro y el resto atenuado.
 */
import React from 'react';

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');

/** Opciones tipo píldora (una elegida). Con muchas opciones se reparte en filas. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  className,
}: {
  value: T | undefined;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
  className?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cx('inline-flex flex-wrap justify-center gap-1 rounded-2xl bg-white/[0.06] p-1', className)}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={cx(
              'rounded-xl px-4 py-2 text-sm font-semibold transition-colors outline-none focus-visible:ring-2 focus-visible:ring-white/40',
              on ? 'bg-neutral-100 text-neutral-900' : 'text-neutral-400 hover:text-white',
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export const inputCls =
  'w-full rounded-xl border border-white/10 bg-transparent px-4 py-3 text-base text-white placeholder:text-neutral-500 outline-none transition-colors focus:border-white/40';

export function Field({ label, children, hint, error }: { label?: string; children: React.ReactNode; hint?: string; error?: string | null }) {
  return (
    <div className="w-full space-y-1.5 text-left">
      {label && <p className="text-xs font-semibold text-neutral-400">{label}</p>}
      {children}
      {error ? (
        <p role="alert" className="text-xs text-red-400">{error}</p>
      ) : hint ? (
        <p className="text-xs text-neutral-500">{hint}</p>
      ) : null}
    </div>
  );
}

export const PrimaryButton: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement>> = ({ className, children, ...rest }) => (
  <button
    type="button"
    {...rest}
    className={cx(
      'inline-flex items-center justify-center gap-2 rounded-xl bg-neutral-100 px-6 py-3 text-sm font-semibold text-neutral-900 transition-colors hover:bg-white disabled:cursor-not-allowed disabled:opacity-40 outline-none focus-visible:ring-2 focus-visible:ring-white/50',
      className,
    )}
  >
    {children}
  </button>
);

export const GhostButton: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement>> = ({ className, children, ...rest }) => (
  <button
    type="button"
    {...rest}
    className={cx('rounded-lg px-3 py-2 text-sm text-neutral-500 transition-colors hover:text-white disabled:opacity-40 outline-none focus-visible:ring-2 focus-visible:ring-white/30', className)}
  >
    {children}
  </button>
);
