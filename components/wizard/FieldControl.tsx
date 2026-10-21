import React, { useEffect, useId, useState } from 'react';
import { Sparkles } from 'lucide-react';
import type { AppInventory, ParamSpec } from '../../shared/schema/types';
import { validateValue, type ValueCheck } from '../../shared/schema/validate';
import { Field, Segmented, inputCls, cx } from './ui';

interface FieldControlProps {
  spec: ParamSpec;
  value: unknown;
  onChange: (value: unknown) => void;
  inventory: Pick<AppInventory, 'catalogs'>;
  /** Texto sobre el control (si falta, el control va sin etiqueta: la pregunta ya la hace la pantalla). */
  label?: string;
  /** Etiquetas cortas de las opciones (valor → texto). */
  short?: Record<string, string>;
  /** El valor viene de una sugerencia de la IA aceptada. */
  fromAi?: boolean;
  /** Campo opcional: vacío = sin dato (se elimina del proyecto). */
  optional?: boolean;
  autoFocus?: boolean;
}

const fmtTypical = (s: ParamSpec) => {
  if (s.typicalMin === undefined && s.typicalMax === undefined) return '';
  const u = s.unit ? ` ${s.unit}` : '';
  return `Habitual: ${s.typicalMin ?? '…'}–${s.typicalMax ?? '…'}${u}`;
};

/**
 * Control de UN parámetro generado a partir de su especificación del registro (tipo, unidad, rango, opciones), en el
 * estilo mínimo del asistente: píldoras para pocas opciones y sí/no, campo con borde fino para números y listas.
 */
export const FieldControl: React.FC<FieldControlProps> = ({ spec, value, onChange, inventory, label, short, fromAi, optional, autoFocus }) => {
  const id = useId();
  const check: ValueCheck | null = value === undefined && optional ? null : validateValue(spec, value, inventory);
  const error = check && check.ok === false ? check.message : null;
  const warning = check && check.ok ? check.warnings[0] : undefined;

  // Texto escrito en campos numéricos: permite estados intermedios ("12.") sin perder lo tecleado.
  const [text, setText] = useState<string>(value === undefined || value === null ? '' : String(value));
  useEffect(() => {
    const incoming = value === undefined || value === null ? '' : String(value);
    setText((prev) => (Number(prev) === Number(incoming) && prev !== '' && incoming !== '' ? prev : incoming));
  }, [value]);

  const title = label ?? spec.label;
  let hint = '';
  let control: React.ReactNode;

  switch (spec.kind) {
    case 'number':
    case 'integer':
      hint = fmtTypical(spec);
      control = (
        <div className="relative">
          <input
            id={id}
            type="number"
            aria-label={title}
            inputMode={spec.kind === 'integer' ? 'numeric' : 'decimal'}
            step={spec.step ?? (spec.kind === 'integer' ? 1 : 'any')}
            min={spec.min}
            max={spec.max}
            value={text}
            autoFocus={autoFocus}
            aria-invalid={!!error}
            onChange={(e) => {
              setText(e.target.value);
              if (e.target.value.trim() === '') onChange(optional ? undefined : '');
              else onChange(Number.isFinite(Number(e.target.value)) ? Number(e.target.value) : e.target.value);
            }}
            className={cx(inputCls, 'font-mono', spec.unit && 'pr-16', error && 'border-red-500/60')}
          />
          {spec.unit && <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-sm text-neutral-500">{spec.unit}</span>}
        </div>
      );
      break;
    case 'boolean':
      control = (
        <Segmented
          label={title}
          value={value === true ? 'yes' : value === false ? 'no' : undefined}
          options={[{ value: 'yes', label: 'Sí' }, { value: 'no', label: 'No' }]}
          onChange={(v) => onChange(v === 'yes')}
        />
      );
      break;
    case 'enum': {
      const opts = spec.options ?? [];
      const selected = opts.find((o) => String(o.value) === String(value));
      if (opts.length <= 4) {
        hint = selected?.explanation ?? '';
        control = (
          <Segmented
            label={title}
            value={selected ? String(selected.value) : undefined}
            options={opts.map((o) => ({ value: String(o.value), label: short?.[String(o.value)] ?? o.label }))}
            onChange={(v) => onChange(opts.find((o) => String(o.value) === v)?.value)}
          />
        );
      } else {
        hint = selected?.explanation ?? '';
        control = (
          <select id={id} aria-label={title} value={String(value ?? '')} autoFocus={autoFocus} onChange={(e) => onChange(opts.find((o) => String(o.value) === e.target.value)?.value)} className={cx(inputCls, 'bg-[#0a0a0a]')}>
            {!selected && <option value="">Selecciona…</option>}
            {opts.map((o) => <option key={String(o.value)} value={String(o.value)}>{short?.[String(o.value)] ?? o.label}</option>)}
          </select>
        );
      }
      break;
    }
    case 'catalog': {
      const cat = inventory.catalogs.find((c) => c.id === spec.catalog);
      const entries = cat?.entries ?? [];
      const known = entries.some((e) => e.id === value);
      control = (
        <select id={id} aria-label={title} value={String(value ?? '')} autoFocus={autoFocus} onChange={(e) => onChange(e.target.value)} className={cx(inputCls, 'bg-[#0a0a0a]')}>
          {!known && <option value={String(value ?? '')}>{value ? `${String(value)} (no está en el catálogo)` : 'Selecciona…'}</option>}
          {entries.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
        </select>
      );
      break;
    }
    default:
      control = (
        <input
          id={id}
          type="text"
          aria-label={title}
          value={Array.isArray(value) ? value.join(', ') : String(value ?? '')}
          maxLength={500}
          autoFocus={autoFocus}
          aria-invalid={!!error}
          onChange={(e) => onChange(e.target.value)}
          className={cx(inputCls, spec.kind === 'numberList' && 'font-mono', error && 'border-red-500/60')}
        />
      );
  }

  return (
    <Field label={label ? `${label}${optional ? ' (opcional)' : ''}` : undefined} hint={warning ?? hint} error={error}>
      {control}
      {fromAi && (
        <p className="flex items-center gap-1 text-xs text-neutral-500"><Sparkles size={11} /> Sugerido por la IA</p>
      )}
    </Field>
  );
};
