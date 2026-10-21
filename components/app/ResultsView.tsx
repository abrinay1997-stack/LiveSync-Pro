import React, { lazy, Suspense, useState } from 'react';
import { Activity, Cuboid, ClipboardCopy, CheckCircle2, FileDown, PenTool, ArrowLeft, Lock } from 'lucide-react';
import { CalculationResult, AppState } from '../../types';
import type { UpgradeReason } from '../../lib/plan';
import { ResultsVisualizer } from '../ResultsVisualizer';
import { HelpTopicKey } from '../HelpSystem';
import type { UnifiedAnalysisResult } from '../../utils/physics/unifiedAnalysis/types';
import type { Issue, RuleSpec } from '../../shared/schema/types';
import { ResultsFindings } from '../audit/ResultsFindings';

// Three.js solo se descarga al abrir la vista 3D.
const Visualizer3D = lazy(() => import('../Visualizer3D').then((m) => ({ default: m.Visualizer3D })));

interface ResultsViewProps {
  result: CalculationResult | null;
  state: AppState;
  show3D: boolean;
  copied: boolean;
  generatingPdf: boolean;
  onToggle3D: () => void;
  onCopyReport: () => void;
  onDownloadPDF: () => void;
  onDownloadDXF: () => void;
  onBackToInput: () => void;
  onOpenHelp: (topic: HelpTopicKey) => void;
  /** Plan con PDF sin marca (Pro). En Gratis el PDF lleva pie y se muestra un aviso. */
  cleanPdf?: boolean;
  /** Plan con exportación DXF (Pro). En Gratis el botón CAD abre el paywall. */
  canExportCad?: boolean;
  onRequireUpgrade?: (reason: UpgradeReason) => void;
  /** Incidencias de las reglas deterministas (inventario) y su catálogo, para el panel de hallazgos. */
  issues?: Issue[];
  rules?: Pick<RuleSpec, 'id' | 'kind'>[];
  /** Aplica un estado al proyecto (deshacer los cambios del asistente desde el panel). */
  onUpdateState?: (next: Partial<AppState>) => void;
}

export const ResultsView: React.FC<ResultsViewProps> = ({
  result,
  state,
  show3D,
  copied,
  generatingPdf,
  onToggle3D,
  onCopyReport,
  onDownloadPDF,
  onDownloadDXF,
  onBackToInput,
  onOpenHelp,
  cleanPdf = true,
  canExportCad = true,
  onRequireUpgrade,
  issues,
  rules,
  onUpdateState,
}) => {
  const [unified, setUnified] = useState<UnifiedAnalysisResult | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const onUnified = React.useCallback((r: UnifiedAnalysisResult | null, busy: boolean) => {
    setUnified(r);
    setAnalyzing(busy);
  }, []);
  return (
    <div className="animate-in slide-in-from-right duration-700 px-4 md:px-0">
      <div className="flex flex-col md:flex-row items-center justify-between mb-6 bg-slate-950/40 px-4 md:px-6 py-4 rounded-2xl border border-white/10 backdrop-blur-xl shadow-2xl gap-4">
        <div className="flex items-center gap-4 w-full md:w-auto">
          <div className="w-10 h-10 bg-gradient-to-br from-cyan-500 to-blue-600 rounded-lg flex items-center justify-center shadow-[0_0_20px_rgba(6,182,212,0.3)] shrink-0">
            <Activity className="text-white" size={18} />
          </div>
          <div>
            <h2 className="text-lg font-bold text-white leading-tight">Reporte Técnico</h2>
            <p className="text-slate-400 text-[10px] font-medium tracking-wide uppercase">Análisis de alineación y logística</p>
          </div>
        </div>
        <div className="flex gap-2 md:gap-3 w-full md:w-auto">
          <button
            onClick={onToggle3D}
            className={`flex-1 md:flex-none justify-center px-4 py-2 rounded-lg flex items-center gap-2 transition-all font-bold tracking-wide text-[10px] uppercase border ${
              show3D
                ? 'bg-cyan-500 text-black border-cyan-500'
                : 'bg-black/30 text-cyan-400 border-cyan-500/30 hover:border-cyan-500/50'
            }`}
          >
            <Cuboid size={14} /> {show3D ? 'Ocultar 3D' : '3D'}
          </button>
          <button
            onClick={onCopyReport}
            className="flex-1 md:flex-none justify-center flex items-center gap-2 bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/30 text-cyan-400 px-4 py-2 rounded-lg text-[10px] font-bold uppercase tracking-widest transition-all shadow-[0_0_15px_rgba(6,182,212,0.1)] hover:shadow-[0_0_25px_rgba(6,182,212,0.2)]"
          >
            {copied ? <CheckCircle2 size={14} className="text-emerald-400"/> : <ClipboardCopy size={14}/>}{' '}
            {copied ? 'Copiado' : 'Copy'}
          </button>
          <button
            onClick={onDownloadPDF}
            disabled={generatingPdf}
            className="flex-1 md:flex-none justify-center flex items-center gap-2 bg-purple-500/10 hover:bg-purple-500/20 border border-purple-500/30 text-purple-300 px-4 py-2 rounded-lg text-[10px] font-bold uppercase tracking-widest transition-all shadow-[0_0_15px_rgba(168,85,247,0.1)] hover:shadow-[0_0_25px_rgba(168,85,247,0.2)]"
          >
            <FileDown size={14}/> {generatingPdf ? '...' : 'PDF'}
          </button>
          <button
            onClick={onDownloadDXF}
            title={canExportCad ? 'Exportar DXF' : 'Exportación DXF incluida en Pro'}
            className="flex-1 md:flex-none justify-center flex items-center gap-2 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 text-emerald-400 px-4 py-2 rounded-lg text-[10px] font-bold uppercase tracking-widest transition-all shadow-[0_0_15px_rgba(16,185,129,0.1)] hover:shadow-[0_0_25px_rgba(16,185,129,0.2)]"
          >
            {canExportCad ? <PenTool size={14}/> : <Lock size={14}/>} CAD
          </button>
        </div>
      </div>
      {!cleanPdf && (
        <p className="-mt-3 mb-6 px-2 text-right text-[10px] text-slate-500">
          El PDF del plan Gratis lleva el pie «Calculado con LiveSync Pro».{' '}
          <button onClick={() => onRequireUpgrade?.('export_pdf')} className="text-cyan-400 hover:text-cyan-300 hover:underline font-bold">
            PDF sin marca con Pro
          </button>
        </p>
      )}
      {show3D && (
        <div className="mb-8 animate-in fade-in zoom-in duration-500">
          <div className="bg-slate-950/40 backdrop-blur-xl rounded-3xl border border-cyan-500/30 p-1 shadow-[0_0_40px_rgba(6,182,212,0.05)]">
            <Suspense fallback={<div className="h-full min-h-[300px] flex items-center justify-center text-xs text-slate-500">Cargando vista 3D…</div>}>
              <Visualizer3D state={state} />
            </Suspense>
          </div>
          <div className="text-center mt-2 text-[9px] md:text-[10px] text-slate-500 uppercase font-bold tracking-widest">
            Visualización Geométrica (Click + Arrastrar para rotar)
          </div>
        </div>
      )}
      <ResultsFindings state={state} result={result} unified={unified} analyzing={analyzing} issues={issues} rules={rules} onUpdateState={onUpdateState} />
      <ResultsVisualizer result={result} state={state} onOpenHelp={onOpenHelp} onUnified={onUnified} />
      <div className="mt-20 flex justify-center pb-12">
        <button
          onClick={onBackToInput}
          className="group text-slate-400 hover:text-white flex items-center gap-3 px-10 py-4 rounded-full bg-slate-950/30 hover:bg-slate-900 border border-white/5 hover:border-white/20 transition-all font-bold tracking-wide text-sm backdrop-blur-sm"
        >
          <ArrowLeft size={18} className="group-hover:-translate-x-1 transition-transform" /> VOLVER A CONFIGURACIÓN
        </button>
      </div>
    </div>
  );
};