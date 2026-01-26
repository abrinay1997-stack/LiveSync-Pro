/**
 * PROCESSOR PRESET PANEL COMPONENT
 *
 * Displays the recommended processor configuration
 * with source-by-source settings table.
 */

import React, { useState } from 'react';
import {
  Settings,
  Clipboard,
  Check,
  Download,
  ChevronDown,
  Volume2,
  Clock,
  RotateCcw,
  FileText
} from 'lucide-react';
import type { UnifiedProcessorPreset } from '../../utils/physics/unifiedAnalysis/types';

interface ProcessorPresetPanelProps {
  /** Processor preset data */
  preset: UnifiedProcessorPreset;
  /** Callback when copying preset */
  onCopy?: () => void;
  /** Callback for export */
  onExport?: (format: 'json' | 'csv' | 'txt') => void;
}

/**
 * Individual setting row
 */
const SettingRow: React.FC<{
  setting: UnifiedProcessorPreset['sourceSettings'][0];
}> = ({ setting }) => {
  return (
    <tr className="border-b border-white/5 hover:bg-white/5 transition-colors">
      <td className="py-3 px-4">
        <div className="font-semibold text-white text-sm">{setting.sourceName}</div>
        <div className="text-[10px] text-slate-500 font-mono">{setting.sourceId}</div>
      </td>
      <td className="py-3 px-4 text-right">
        <div className="flex items-center justify-end gap-1.5">
          <Clock size={12} className="text-slate-500" />
          <span className="font-mono font-bold text-cyan-400">
            {setting.delay.toFixed(2)}
          </span>
          <span className="text-[10px] text-slate-500">ms</span>
        </div>
      </td>
      <td className="py-3 px-4 text-right">
        <div className="flex items-center justify-end gap-1.5">
          <Volume2 size={12} className="text-slate-500" />
          <span className={`font-mono font-bold ${
            setting.gain >= 0 ? 'text-emerald-400' : 'text-red-400'
          }`}>
            {setting.gain >= 0 ? '+' : ''}{setting.gain.toFixed(1)}
          </span>
          <span className="text-[10px] text-slate-500">dB</span>
        </div>
      </td>
      <td className="py-3 px-4 text-right">
        <div className={`
          inline-flex items-center gap-1 px-2 py-0.5 rounded
          text-[10px] font-bold uppercase
          ${setting.polarity === 'normal'
            ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
            : 'bg-orange-500/10 text-orange-400 border border-orange-500/20'
          }
        `}>
          <RotateCcw size={10} />
          {setting.polarity === 'normal' ? '+' : '−'}
        </div>
      </td>
      <td className="py-3 px-4 text-right">
        {setting.hpf && (
          <span className="font-mono text-sm text-slate-400">
            HPF: {setting.hpf} Hz
          </span>
        )}
        {setting.lpf && (
          <span className="font-mono text-sm text-slate-400 ml-2">
            LPF: {setting.lpf} Hz
          </span>
        )}
        {!setting.hpf && !setting.lpf && (
          <span className="text-slate-600">—</span>
        )}
      </td>
    </tr>
  );
};

export const ProcessorPresetPanel: React.FC<ProcessorPresetPanelProps> = ({
  preset,
  onCopy,
  onExport
}) => {
  const [copied, setCopied] = useState(false);
  const [showNotes, setShowNotes] = useState(false);
  const [showVerification, setShowVerification] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);

  const handleCopy = () => {
    const text = preset.sourceSettings.map(s =>
      `${s.sourceName}: Delay=${s.delay.toFixed(2)}ms, Gain=${s.gain >= 0 ? '+' : ''}${s.gain.toFixed(1)}dB, Polarity=${s.polarity}`
    ).join('\n');

    navigator.clipboard.writeText(text);
    setCopied(true);
    onCopy?.();
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="rounded-2xl bg-slate-900/40 border border-white/5 overflow-hidden">
      {/* Header */}
      <div className="p-4 border-b border-white/5 bg-gradient-to-r from-cyan-500/10 to-transparent">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-cyan-500/20">
              <Settings size={20} className="text-cyan-400" />
            </div>
            <div>
              <h3 className="font-bold text-white">{preset.name}</h3>
              <p className="text-[10px] text-slate-500 uppercase tracking-wider">
                Configuración de Procesador
              </p>
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex items-center gap-2">
            <button
              onClick={handleCopy}
              className={`
                flex items-center gap-1.5 px-3 py-1.5 rounded-lg
                text-sm transition-colors
                ${copied
                  ? 'bg-emerald-500/20 text-emerald-400'
                  : 'bg-white/5 text-slate-400 hover:text-white hover:bg-white/10'
                }
              `}
            >
              {copied ? <Check size={14} /> : <Clipboard size={14} />}
              {copied ? 'Copiado' : 'Copiar'}
            </button>
            {onExport && (
              <div className="relative">
                <button
                  onClick={() => setShowExportMenu(!showExportMenu)}
                  className="
                    flex items-center gap-1.5 px-3 py-1.5 rounded-lg
                    text-sm bg-white/5 text-slate-400
                    hover:text-white hover:bg-white/10 transition-colors
                  "
                >
                  <Download size={14} />
                  Exportar
                  <ChevronDown size={12} className={`transform transition-transform ${showExportMenu ? 'rotate-180' : ''}`} />
                </button>
                {showExportMenu && (
                  <div className="
                    absolute right-0 top-full mt-1 py-1
                    bg-slate-900 border border-white/10 rounded-lg
                    z-10 min-w-[120px] shadow-xl
                  ">
                    <button
                      onClick={() => { onExport('json'); setShowExportMenu(false); }}
                      className="w-full px-3 py-1.5 text-left text-sm text-slate-400 hover:text-white hover:bg-white/5"
                    >
                      JSON
                    </button>
                    <button
                      onClick={() => { onExport('csv'); setShowExportMenu(false); }}
                      className="w-full px-3 py-1.5 text-left text-sm text-slate-400 hover:text-white hover:bg-white/5"
                    >
                      CSV
                    </button>
                    <button
                      onClick={() => { onExport('txt'); setShowExportMenu(false); }}
                      className="w-full px-3 py-1.5 text-left text-sm text-slate-400 hover:text-white hover:bg-white/5"
                    >
                      Texto
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {preset.description && (
          <p className="text-sm text-slate-400 mt-2">{preset.description}</p>
        )}
      </div>

      {/* Settings table */}
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="border-b border-white/10 bg-black/20">
              <th className="py-2 px-4 text-left text-[10px] uppercase tracking-wider text-slate-500 font-bold">
                Fuente
              </th>
              <th className="py-2 px-4 text-right text-[10px] uppercase tracking-wider text-slate-500 font-bold">
                Delay
              </th>
              <th className="py-2 px-4 text-right text-[10px] uppercase tracking-wider text-slate-500 font-bold">
                Ganancia
              </th>
              <th className="py-2 px-4 text-right text-[10px] uppercase tracking-wider text-slate-500 font-bold">
                Polaridad
              </th>
              <th className="py-2 px-4 text-right text-[10px] uppercase tracking-wider text-slate-500 font-bold">
                Filtros
              </th>
            </tr>
          </thead>
          <tbody>
            {preset.sourceSettings.map((setting, idx) => (
              <SettingRow key={setting.sourceId || idx} setting={setting} />
            ))}
          </tbody>
        </table>
      </div>

      {/* Notes section */}
      {preset.notes.length > 0 && (
        <div className="border-t border-white/5">
          <button
            onClick={() => setShowNotes(!showNotes)}
            className="
              w-full p-3 flex items-center justify-between
              text-sm text-slate-400 hover:text-white
              hover:bg-white/5 transition-colors
            "
          >
            <div className="flex items-center gap-2">
              <FileText size={14} />
              Notas importantes ({preset.notes.length})
            </div>
            <ChevronDown
              size={14}
              className={`transform transition-transform ${showNotes ? 'rotate-180' : ''}`}
            />
          </button>
          {showNotes && (
            <div className="px-4 pb-4">
              <ul className="space-y-1">
                {preset.notes.map((note, idx) => (
                  <li key={idx} className="flex items-start gap-2 text-sm text-slate-400">
                    <span className="text-cyan-400 mt-1">•</span>
                    {note}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Verification steps */}
      {preset.verificationSteps.length > 0 && (
        <div className="border-t border-white/5">
          <button
            onClick={() => setShowVerification(!showVerification)}
            className="
              w-full p-3 flex items-center justify-between
              text-sm text-slate-400 hover:text-white
              hover:bg-white/5 transition-colors
            "
          >
            <div className="flex items-center gap-2">
              <Check size={14} />
              Pasos de verificación ({preset.verificationSteps.length})
            </div>
            <ChevronDown
              size={14}
              className={`transform transition-transform ${showVerification ? 'rotate-180' : ''}`}
            />
          </button>
          {showVerification && (
            <div className="px-4 pb-4">
              <ol className="space-y-2">
                {preset.verificationSteps.map((step, idx) => (
                  <li key={idx} className="flex items-start gap-3 text-sm">
                    <span className="
                      shrink-0 w-5 h-5 rounded-full
                      bg-white/5 text-slate-500
                      flex items-center justify-center
                      text-[10px] font-bold
                    ">
                      {idx + 1}
                    </span>
                    <span className="text-slate-400">{step}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default ProcessorPresetPanel;
