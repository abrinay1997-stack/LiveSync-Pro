import React, { useEffect, useId, useState } from 'react';
import { AlertTriangle, Check, Sparkles } from 'lucide-react';
import type { AppInventory, ParamSpec } from '../../shared/schema/types';
import { validateValue, type ValueCheck } from '../../shared/schema/validate';

export interface Recommendation {
  value: unknown;
  /** Justificación técnica breve (norma, regla del motor o criterio del manual). */
  reason: string;
}

interface FieldControlProps {
  spec: ParamSpec;
  value: unknown;
  onChange: (value: unknown) => void;
  inventory: Pick<AppInventory, 'catalogs'>;
  label?: string;
  help?: string;
  recommended?: Recommendation | null;
  /** El valor viene de una sugerencia de la IA aceptada. */
  fromAi?: boolean;
  /** Campo opcional: vacío = sin dato (se elimina del proyecto). */
  optional?: boolean;
}

const fmtRange = (s: ParamSpec) => {
  const u = s.unit ? ` ${s.unit}` : '';
  const parts: string[] = [];
  if (s.min !== undefined || s.max !== undefined) parts.push(`admitido ${s.min ?? '…'}–${s.max ?? '…'}${u}`);
  if (s.typicalMin !== undefined || s.typicalMax !== undefined) parts.push(`habitual ${s.typicalMin ?? '…'}–${s.typicalMax ?? '…'}${u}`);
  return parts.join(' · ');
};

const inputCls =
  'w-full bg-black/30 border rounded-xl px-3.5 py-2.5 text-sm text-white outline-none transition-colors focus:border-cyan-500/60';

/** Control de un parámetro generado a partir de su especificación del registro (tipo, unidad, rango, opciones). */
export const FieldControl: React.FC<FieldControlProps> = ({ spec, value, onChange, inventory, label, help, recommended, fromAi, optional }) => {
  const id = useId();
  const descId = `${id}-d`;
  const check: ValueCheck | null = value === undefined && optional ? null : validateValue(spec, value, inventory);
  const error = check && check.ok === false ? check.message : null;
  const warnings = check && check.ok ? check.warnings : [];
  const title = label ?? spec.label;
  const range = fmtRange(spec);

  // Texto escrito en campos numéricos: permite estados intermedios ("12.") sin perder lo tecleado.
  const [text, setText] = useState<string>(value === undefined || value === null ? '' : String(value));
  useEffect(() => {
    const incoming = value === undefined || value === null ? '' : String(value);
    setText((prev) => (Number(prev) === Number(incoming) && prev !== '' && incoming !== '' ? prev : incoming));
  }, [value]);

  const borderCls = error ? 'border-red-500/50' : 'border-white/10';

  let control: React.ReactNode;
  switch (spec.kind) {
    case 'number':
    case 'integer':
      control = (
        <div className="flex items-center gap-2">
          <input
            id={id}
            type="number"
            inputMode={spec.kind === 'integer' ? 'numeric' : 'decimal'}
            step={spec.step ?? (spec.kind === 'integer' ? 1 : 'any')}
            min={spec.min}
            max={spec.max}
            value={text}
            aria-invalid={!!error}
            aria-describedby={descId}
            onChange={(e) => {
              setText(e.target.value);
              if (e.target.value.trim() === '') onChange(optional ? undefined : '');
              else onChange(Number.isFinite(Number(e.target.value)) ? Number(e.target.value) : e.target.value);
            }}
            className={`${inputCls} ${borderCls} font-mono`}
          />
          {spec.unit && <span className="text-xs text-slate-500 shrink-0 min-w-[2.5rem]">{spec.unit}</span>}
        </div>
      );
      break;
    case 'boolean':
      control = (
        <button
          id={id}
          type="button"
          role="switch"
          aria-checked={value === true}
          aria-describedby={descId}
          onClick={() => onChange(!(value === true))}
          className={`relative w-12 h-7 rounded-full border transition-colors ${value === true ? 'bg-cyan-500 border-cyan-400' : 'bg-slate-800 border-white/10'}`}
        >
          <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white transition-transform ${value === true ? 'translate-x-5' : ''}`} />
          <span className="sr-only">{value === true ? 'Activado' : 'Desactivado'}</span>
        </button>
      );
      break;
    case 'enum': {
      const opts = spec.options ?? [];
      const selected = opts.find((o) => String(o.value) === String(value));
      control =
        opts.length <= 4 ? (
          <div role="radiogroup" aria-labelledby={`${id}-l`} aria-describedby={descId} className="grid gap-2 sm:grid-cols-2">
            {opts.map((o) => {
              const on = String(o.value) === String(value);
              return (
                <button
                  key={String(o.value)}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => onChange(o.value)}
                  className={`text-left rounded-xl border px-3 py-2.5 transition-colors ${on ? 'border-cyan-500/60 bg-cyan-500/10' : 'border-white/10 bg-white/[0.02] hover:bg-white/[0.06]'}`}
                >
                  <span className="flex items-center gap-1.5 text-sm font-bold text-white">{on && <Check size={13} className="text-cyan-300" />} {o.label}</span>
                  <span className="block text-[11px] text-slate-400 leading-snug mt-0.5">{o.explanation}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <div>
            <select id={id} value={String(value ?? '')} onChange={(e) => onChange(opts.find((o) => String(o.value) === e.target.value)?.value)} aria-describedby={descId} className={`${inputCls} ${borderCls}`}>
              {!selected && <option value="">Selecciona…</option>}
              {opts.map((o) => <option key={String(o.value)} value={String(o.value)}>{o.label}</option>)}
            </select>
            {selected?.explanation && <p className="text-[11px] text-slate-500 mt-1">{selected.explanation}</p>}
          </div>
        );
      break;
    }
    case 'catalog': {
      const cat = inventory.catalogs.find((c) => c.id === spec.catalog);
      const entries = cat?.entries ?? [];
      const known = entries.some((e) => e.id === value);
      control = (
        <select id={id} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} aria-describedby={descId} className={`${inputCls} ${borderCls}`}>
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
          value={Array.isArray(value) ? value.join(', ') : String(value ?? '')}
          maxLength={500}
          aria-invalid={!!error}
          aria-describedby={descId}
          onChange={(e) => onChange(e.target.value)}
          className={`${inputCls} ${borderCls} ${spec.kind === 'numberList' ? 'font-mono' : ''}`}
        />
      );
  }

  const showRec = recommended && JSON.stringify(recommended.value) !== JSON.stringify(value);

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label id={`${id}-l`} htmlFor={spec.kind === 'enum' && (spec.options?.length ?? 0) <= 4 ? undefined : id} className="text-xs font-bold text-slate-200">
          {title}
          {optional && <span className="ml-1.5 font-normal text-slate-500">(opcional)</span>}
          {spec.aiAccess === 'confirm' && <span className="ml-1.5 text-[10px] font-bold text-amber-400 uppercase tracking-wider">Verificar</span>}
          {fromAi && <span className="ml-1.5 inline-flex items-center gap-0.5 text-[10px] font-bold text-cyan-300"><Sparkles size={10} /> IA</span>}
        </label>
      </div>
      {control}
      <div id={descId} className="space-y-0.5">
        <p className="text-[11px] text-slate-500 leading-snug">{help ?? spec.description}{range ? <span className="text-slate-600"> · {range}</span> : null}</p>
        {showRec && (
          <p className="text-[11px] text-cyan-300/90 flex flex-wrap items-center gap-1.5">
            Recomendado: <strong>{String(recommended!.value)}{spec.unit ? ` ${spec.unit}` : ''}</strong> — {recommended!.reason}
            <button type="button" onClick={() => onChange(recommended!.value)} className="px-2 py-0.5 rounded-md bg-cyan-500/15 border border-cyan-500/30 text-cyan-200 hover:bg-cyan-500/25">Usar</button>
          </p>
        )}
        {error && <p role="alert" className="text-[11px] text-red-400 flex items-center gap-1"><AlertTriangle size={11} /> {error}</p>}
        {warnings.map((w, i) => <p key={i} className="text-[11px] text-amber-300/90 flex items-center gap-1"><AlertTriangle size={11} /> {w}</p>)}
      </div>
    </div>
  );
};
