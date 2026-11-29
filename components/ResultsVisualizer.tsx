
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { CalculationResult, AppState } from '../types';
import { toMeters } from '../utils/physics/units';
import { RIGGING_CRITICAL_PCT } from '../shared/schema/limits';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, AreaChart, Area, ReferenceLine } from 'recharts';
import { FileText, Zap, Anchor, AlignLeft, Waves, Moon, ArrowRight, Speaker, Scale, ShieldAlert, GitMerge, Network, Home, Layers, List, Activity, Clock, Microscope, Flame, Target } from 'lucide-react';
import { HelpTrigger, HelpTopicKey } from './HelpSystem';
import { SubPolarPlot } from './SubPolarPlot';
import { BeamformingVisualizer } from './beamforming';
import { SystemAnalysisDashboard } from './analysis';
import type { UnifiedAnalysisResult } from '../utils/physics/unifiedAnalysis';
import { runUnifiedAnalysis } from '../utils/physicsClient';

interface Props {
  result: CalculationResult | null;
  state: AppState;
  onOpenHelp: (topic: HelpTopicKey) => void;
  /** Notifica el análisis unificado (y si sigue en curso) para el panel de hallazgos de la vista de resultados. */
  onUnified?: (result: UnifiedAnalysisResult | null, analyzing: boolean) => void;
}

const MetricCard = ({ label, value, unit, subtext, colorClass = "text-white", helpTopic, onOpenHelp }: any) => (
  <div className="bg-slate-900/40 p-4 rounded-xl border border-white/5 hover:border-white/10 transition-all group relative">
    <div className="flex justify-between items-start">
        <div className="text-[10px] uppercase tracking-widest text-slate-500 font-bold mb-1">{label}</div>
        {helpTopic && onOpenHelp && (
            <div className="opacity-0 group-hover:opacity-100 transition-opacity">
                <HelpTrigger topic={helpTopic} onOpen={onOpenHelp} />
            </div>
        )}
    </div>
    <div className={`text-2xl font-bold ${colorClass} font-mono`}>{value} <span className="text-sm text-slate-500 font-sans font-normal">{unit}</span></div>
    {subtext && <div className="text-[10px] text-slate-600 mt-1">{subtext}</div>}
  </div>
);

export const ResultsVisualizer: React.FC<Props> = ({ result, state, onOpenHelp, onUnified }) => {
  const [activeAnalysisTab, setActiveAnalysisTab] = useState<'eq' | 'impulse'>('eq');
  const [unifiedAnalysisResult, setUnifiedAnalysisResult] = useState<UnifiedAnalysisResult | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);

  // Análisis unificado (~0.4 s) en el Web Worker del motor: la vista se pinta y sigue respondiendo.
  // `runId` descarta resultados de un cálculo anterior si result/state cambian entretanto.
  const runIdRef = useRef(0);
  const runAnalysis = useCallback(async () => {
    if (!result) return;
    const runId = ++runIdRef.current;
    setIsAnalyzing(true);
    try {
      const enrichedResult = await runUnifiedAnalysis(state, result);
      if (runId === runIdRef.current) setUnifiedAnalysisResult(enrichedResult);
    } catch (error) {
      console.error('Unified analysis failed:', error);
      if (runId === runIdRef.current) setUnifiedAnalysisResult(null);
    }
    if (runId === runIdRef.current) setIsAnalyzing(false);
  }, [result, state]);

  useEffect(() => {
    runAnalysis();
  }, [runAnalysis]);

  const handleReanalyze = runAnalysis;

  useEffect(() => {
    onUnified?.(unifiedAnalysisResult, isAnalyzing);
  }, [unifiedAnalysisResult, isAnalyzing, onUnified]);

  if (!result) return null;

  const { acousticAnalysis, logistics, driftAnalysis } = result;
  // Fixed: removed electricalAnalysis from destructuring as it is not part of AcousticAnalysis
  const { arrayCoupling, impulseResponse, groundEffect, wstAnalysis, roomModes } = acousticAnalysis;

  // Prepare Data for EQ Chart (Per Tower)
  const frequencies = [1000, 2000, 4000, 8000, 12000, 16000];
  const eqData = frequencies.map(freq => {
      const point: any = { freq };
      result.towers.forEach(t => {
          point[t.id] = t.atmosphericLoss[freq] || 0;
      });
      return point;
  });

  const lineColors = ['#06b6d4', '#ec4899', '#8b5cf6', '#f59e0b', '#10b981', '#ef4444'];

  return (
    <div className="space-y-8">
      
      {/* THERMAL DRIFT ANALYSIS (Pro Feature) */}
      {driftAnalysis && (
        <div className={`bg-slate-950/40 backdrop-blur-xl rounded-3xl border ${driftAnalysis.critical ? 'border-indigo-500/40 shadow-[0_0_30px_rgba(99,102,241,0.15)]' : 'border-white/10'} overflow-hidden`}>
           <div className={`px-8 py-6 border-b ${driftAnalysis.critical ? 'border-indigo-500/20 bg-indigo-500/5' : 'border-white/5 bg-black/20'} flex justify-between items-center`}>
              <h3 className="flex items-center gap-3 text-lg font-bold text-white">
                <div className="bg-indigo-500/20 p-2 rounded-lg text-indigo-400"><Moon size={18}/></div>
                Análisis de Drift Térmico
              </h3>
              <div className="flex items-center gap-4">
                 <HelpTrigger topic="ENV_DRIFT" onOpen={onOpenHelp} />
                 <div className="flex items-center gap-4 text-xs font-bold">
                    <div className="flex flex-col items-end">
                      <span className="text-slate-500 uppercase tracking-wider">Check</span>
                      <span className="text-white">{state.temperature}°C ({driftAnalysis.soundSpeedCheck.toFixed(1)} m/s)</span>
                    </div>
                    <ArrowRight size={14} className="text-slate-600"/>
                    <div className="flex flex-col items-start">
                      <span className="text-indigo-400 uppercase tracking-wider">Show</span>
                      <span className="text-indigo-300">{state.showtimeTemperature}°C ({driftAnalysis.soundSpeedShow.toFixed(1)} m/s)</span>
                    </div>
                 </div>
              </div>
           </div>
           <div className="p-8">
              {driftAnalysis.critical && (
                <div className="mb-6 text-indigo-300 text-sm bg-indigo-500/10 p-4 rounded-xl border border-indigo-500/20 flex gap-3">
                    <ShieldAlert size={18} className="shrink-0 mt-0.5"/>
                    <p><strong>Desplazamiento Crítico Detectado:</strong> El cambio de temperatura provocará un error de alineación superior a 0.5ms. Se recomienda reajustar los tiempos de delay antes del show.</p>
                </div>
              )}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {/* Tonal Drift Card */}
                  <div className="bg-black/20 rounded-xl p-4 border border-white/5 flex flex-col justify-between">
                     <div className="flex items-center gap-2 text-[10px] uppercase text-pink-400 font-bold mb-2">
                        <Speaker size={12}/> Sugerencia EQ (12kHz)
                     </div>
                     <div className="text-right">
                        <div className={`text-2xl font-mono font-bold ${Math.abs(driftAnalysis.tonalDrift) > 2 ? 'text-pink-400' : 'text-slate-300'}`}>
                           {driftAnalysis.tonalDrift > 0 ? '+' : ''}{driftAnalysis.tonalDrift.toFixed(1)} dB
                        </div>
                        <div className="text-[10px] text-slate-500 leading-tight mt-1">
                           {driftAnalysis.tonalDrift > 0 ? 'Aire más seco/denso. Aumentar HF.' : 'Aire más húmedo. Reducir HF.'}
                        </div>
                     </div>
                  </div>

                  {driftAnalysis.towers.map(t => (
                     <div key={t.id} className="bg-black/20 rounded-xl p-4 border border-white/5">
                        <div className="text-[10px] uppercase text-slate-500 font-bold mb-2">{t.id}</div>
                        <div className="flex justify-between items-end">
                           <div>
                              <div className="text-xs text-slate-400">Drift</div>
                              <div className={`text-xl font-mono font-bold ${Math.abs(t.driftMs) > 0.5 ? 'text-indigo-400' : 'text-slate-300'}`}>
                                {t.driftMs > 0 ? '+' : ''}{t.driftMs.toFixed(2)} ms
                              </div>
                           </div>
                           <div className="text-right">
                               <div className="text-xs text-slate-400">Nuevo Delay</div>
                               <div className="text-sm font-mono text-white font-bold">{t.newDelayRequired.toFixed(2)} ms</div>
                           </div>
                        </div>
                     </div>
                  ))}
              </div>
           </div>
        </div>
      )}
      {/* 2.5 ROOM ACOUSTICS DASHBOARD (New) - Only show if data present */}
      {acousticAnalysis.rt60 > 0 && (
         <div className="bg-slate-950/40 backdrop-blur-xl rounded-3xl border border-white/10 overflow-hidden shadow-2xl p-8">
             <div className="flex items-center gap-3 mb-6 border-b border-white/5 pb-4">
                 <div className="bg-purple-500/20 p-2 rounded-lg text-purple-400"><Home size={18}/></div>
                 <h3 className="text-lg font-bold text-white">Acústica de Sala</h3>
             </div>
             <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                 <MetricCard
                    label="RT60 (Reverb Time)"
                    value={acousticAnalysis.rt60.toFixed(2)}
                    unit="s"
                    colorClass="text-purple-400"
                    subtext={state.roomDimensions?.useFieldMeasuredRT60 ? "Field Measured @ 1kHz" : "Using Eyring Formula"}
                />
                 <MetricCard label="Distancia Crítica (Dc)" value={acousticAnalysis.criticalDistance.toFixed(1)} unit="m" colorClass="text-cyan-400" subtext="50% Direct / 50% Reverb" />
                 <MetricCard label="STI (Inteligibilidad)" value={acousticAnalysis.sti.toFixed(2)} unit="" colorClass={acousticAnalysis.sti > 0.6 ? "text-emerald-400" : "text-orange-400"} subtext={acousticAnalysis.stiDetails
                    ? `Estimación IEC 60268-16:2011 (ed. 4) · voz ${acousticAnalysis.stiDetails.speechLevelDbA.toFixed(0)} dB(A) · ruido ${acousticAnalysis.stiDetails.backgroundNoiseDbA.toFixed(0)} dB(A)${acousticAnalysis.stiDetails.noiseIsDefault ? ' (supuesto, editable en Recinto)' : ''}`
                    : "Speech Transmission Index"} />
                 <div className="col-span-1 bg-white/5 rounded-xl p-4 border border-white/5">
                     <div className="text-[10px] uppercase text-slate-500 font-bold mb-2">Interpretación</div>
                     <p className="text-sm text-slate-300">
                         {state.targetDistance > acousticAnalysis.criticalDistance 
                          ? "El oyente está en el campo reverberante (Más allá de Dc). La inteligibilidad será pobre sin torres de delay." 
                          : "El oyente está en campo directo. Buena inteligibilidad."}
                     </p>
                 </div>
             </div>
         </div>
      )}

      {/* UNIFIED SYSTEM ANALYSIS DASHBOARD */}
      <SystemAnalysisDashboard
        result={unifiedAnalysisResult}
        isLoading={isAnalyzing}
        onReanalyze={handleReanalyze}
        onOpenHelp={(topic: string) => onOpenHelp(topic as HelpTopicKey)}
        initialOpen={true}
      />

      {/* 2. ADVANCED PHYSICS MODULES (NEW) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          
          {/* WST & ACOUSTIC PHYSICS */}
          <div className="bg-slate-950/40 backdrop-blur-xl rounded-3xl border border-white/10 overflow-hidden shadow-2xl p-8">
              <div className="flex items-center justify-between mb-6 border-b border-white/5 pb-4">
                  <div className="flex items-center gap-3">
                      <div className="bg-purple-500/20 p-2 rounded-lg text-purple-400"><Microscope size={18}/></div>
                      <div>
                          <h3 className="text-lg font-bold text-white">Física Avanzada (WST & Olson)</h3>
                          <p className="text-xs text-slate-500 uppercase font-bold">Análisis de Fuente Lineal y Refracción</p>
                      </div>
                  </div>
                  <HelpTrigger topic="RES_WST" onOpen={onOpenHelp} />
              </div>
              
              <div className="space-y-6">
                  <div className="grid grid-cols-2 gap-4">
                      <MetricCard 
                          label="Criterio Heil (WST)" 
                          value={wstAnalysis.maxCouplingFreq.toFixed(0)} 
                          unit="Hz" 
                          colorClass={wstAnalysis.isWSTCompliant ? "text-emerald-400" : "text-red-400"} 
                          subtext="Frecuencia Max de Acoplamiento"
                          helpTopic="RES_WST" onOpenHelp={onOpenHelp}
                      />
                      <MetricCard 
                          label="Grating Lobes" 
                          value={wstAnalysis.gratingLobeFreq.toFixed(0)} 
                          unit="Hz" 
                          colorClass="text-orange-400" 
                          subtext="Inicio de Lóbulos Espurios"
                      />
                  </div>

                  {/* Olson Penalty */}
                  <div className="bg-black/30 p-4 rounded-xl border border-white/5 group relative">
                      <div className="flex justify-between items-center mb-2">
                          <div className="flex items-center gap-2">
                              <span className="text-[10px] uppercase text-slate-500 font-bold">Cobertura Vertical HF (arreglo curvo)</span>
                              <div className="opacity-0 group-hover:opacity-100 transition-opacity">
                                  <HelpTrigger topic="RES_OLSON" onOpen={onOpenHelp} className="w-4 h-4"/>
                              </div>
                          </div>
                          <span className={`text-xs font-bold ${acousticAnalysis.offAxisColoration ? 'text-red-400' : 'text-emerald-400'}`}>
                              {acousticAnalysis.verticalCoveragePenalty.toFixed(1)} dB Loss @ 8kHz
                          </span>
                      </div>
                      <div className="w-full bg-slate-800 h-1.5 rounded-full overflow-hidden">
                          <div className={`h-full ${acousticAnalysis.offAxisColoration ? 'bg-red-500' : 'bg-emerald-500'}`} style={{ width: `${Math.min(100, (acousticAnalysis.verticalCoveragePenalty / 12) * 100)}%` }}></div>
                      </div>
                      <p className="text-[10px] text-slate-500 mt-2 italic">
                          Estimación: pérdida a 8 kHz de la caja mejor apuntada al punto objetivo (directividad de una caja, Olson; geometría del arreglo curvo). Cota superior: las cajas vecinas suman. Si es &gt;6dB ninguna caja apunta al objetivo: revise los splays.
                      </p>
                  </div>

                  {/* Refraction */}
                  {acousticAnalysis.refraction.gradientType !== 'Neutral' && (
                      <div className={`p-4 rounded-xl border flex gap-3 ${acousticAnalysis.refraction.gradientType === 'Normal' ? 'bg-orange-500/10 border-orange-500/20' : 'bg-blue-500/10 border-blue-500/20'}`}>
                          <Waves size={18} className={acousticAnalysis.refraction.gradientType === 'Normal' ? 'text-orange-400' : 'text-blue-400'}/>
                          <div>
                              <h4 className="text-xs font-bold text-white uppercase tracking-wider mb-1">Refracción Atmosférica ({acousticAnalysis.refraction.gradientType})</h4>
                              <p className="text-[11px] text-slate-300 leading-tight">{acousticAnalysis.refraction.effectDescription}</p>
                              <div className="mt-2 text-[10px] font-mono text-slate-500">Radio Curvatura: {acousticAnalysis.refraction.curvatureRadiusKm.toFixed(1)} km</div>
                          </div>
                      </div>
                  )}
              </div>
          </div>

          {/* ROOM MODES (Indoor Only) */}
          {state.venueType === 'indoor' && (
              <div className="bg-slate-950/40 backdrop-blur-xl rounded-3xl border border-white/10 overflow-hidden shadow-2xl p-8">
                  <div className="flex items-center justify-between mb-6 border-b border-white/5 pb-4">
                      <div className="flex items-center gap-3">
                          <div className="bg-cyan-500/20 p-2 rounded-lg text-cyan-400"><Home size={18}/></div>
                          <div>
                              <h3 className="text-lg font-bold text-white">Modos Propios (Room Modes)</h3>
                              <p className="text-xs text-slate-500 uppercase font-bold">
                                  {acousticAnalysis.roomModeAnalysis
                                      ? `Régimen modal < f_Schroeder ${acousticAnalysis.roomModeAnalysis.schroederFrequencyHz.toFixed(0)}Hz`
                                      : 'Resonancias Estacionarias < 200Hz'}
                              </p>
                          </div>
                      </div>
                      <HelpTrigger topic="RES_ROOM_MODES" onOpen={onOpenHelp} />
                  </div>
                  <div className="overflow-y-auto max-h-60 custom-scrollbar">
                      <table className="w-full text-left text-xs">
                          <thead className="text-slate-500 border-b border-white/10 sticky top-0 bg-[#0c0c14]">
                              <tr>
                                  <th className="pb-2">Freq</th>
                                  <th className="pb-2">Tipo</th>
                                  <th className="pb-2">Eje</th>
                                  <th className="pb-2 text-right">Energía</th>
                              </tr>
                          </thead>
                          <tbody className="divide-y divide-white/5 text-slate-300">
                              {roomModes.slice(0, 8).map((mode, i) => (
                                  <tr key={i} className={mode.type === 'Axial' && acousticAnalysis.roomModeAnalysis && Math.abs(mode.freq - state.crossoverFreq) <= acousticAnalysis.roomModeAnalysis.modalBandwidthHz / 2 ? "bg-red-500/20 text-white font-bold" : ""}>
                                      <td className="py-2 font-mono">{mode.freq.toFixed(1)} Hz</td>
                                      <td className="py-2">{mode.type}</td>
                                      <td className="py-2 text-[10px] text-slate-500">{mode.axis}</td>
                                      <td className="py-2 text-right">
                                          <div className="flex justify-end gap-0.5">
                                              {[...Array(mode.dangerLevel)].map((_, j) => <div key={j} className="w-1 h-3 bg-cyan-500 rounded-sm"></div>)}
                                          </div>
                                      </td>
                                  </tr>
                              ))}
                          </tbody>
                      </table>
                      {roomModes.length === 0 && !acousticAnalysis.roomModeAnalysis && <p className="text-slate-500 text-xs py-4 text-center">Dimensiones de sala no definidas.</p>}
                      {acousticAnalysis.roomModeAnalysis && (
                          <p className="text-[10px] text-slate-500 pt-3 leading-relaxed">
                              f_Schroeder = 2000·√(T125/V) = {acousticAnalysis.roomModeAnalysis.schroederFrequencyHz.toFixed(0)} Hz: por encima los modos se solapan
                              (campo estadístico) y no se listan. {roomModes.length} modo(s) por debajo; {acousticAnalysis.roomModeAnalysis.modeCountTo200Hz} en total hasta 200 Hz
                              (Weyl: {acousticAnalysis.roomModeAnalysis.weylEstimateTo200Hz.toFixed(0)}). Ancho de banda modal ≈ {acousticAnalysis.roomModeAnalysis.modalBandwidthHz.toFixed(2)} Hz.
                          </p>
                      )}
                  </div>
              </div>
          )}
      </div>
      {/* 2.55 ROOM EQ CORRECTION (NEW - Indoor Only) */}
      {acousticAnalysis.roomEQCorrection && (
         <div className="bg-slate-950/40 backdrop-blur-xl rounded-3xl border border-purple-500/20 overflow-hidden shadow-2xl">
             <div className="px-8 py-6 border-b border-purple-500/20 bg-purple-500/5 flex justify-between items-center">
                 <div className="flex items-center gap-3">
                     <div className="bg-purple-500/20 p-2 rounded-lg text-purple-400"><Activity size={18}/></div>
                     <div>
                         <h3 className="text-lg font-bold text-white">Corrección EQ Master (Indoor)</h3>
                         <p className="text-xs text-purple-400 uppercase font-bold">Compensación acústica de sala</p>
                     </div>
                 </div>
                 <div className="flex items-center gap-3">
                     <div className={`px-3 py-1 rounded-full border text-xs font-bold uppercase ${
                         acousticAnalysis.roomEQCorrection.severity === 'Problemas Menores' ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400' :
                         acousticAnalysis.roomEQCorrection.severity === 'Problemas Moderados' ? 'bg-orange-500/10 border-orange-500/20 text-orange-400' :
                         'bg-red-500/10 border-red-500/20 text-red-400'
                     }`}>
                         {acousticAnalysis.roomEQCorrection.severity}
                     </div>
                 </div>
             </div>

             <div className="p-8 space-y-6">
                 {/* EQ Curve Visualization */}
                 <div className="h-80 w-full relative">
                     <div className="absolute top-2 right-2 text-[10px] text-slate-500 bg-black/50 px-2 py-1 rounded z-10 border border-white/5">
                        Solo CORTES (cuts) - Preserva headroom
                     </div>
                     <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={acousticAnalysis.roomEQCorrection.frequencyResponse} margin={{ top: 10, right: 30, left: 20, bottom: 30 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
                            <XAxis
                              dataKey="freq"
                              stroke="#94a3b8"
                              tick={{fontSize: 12}}
                              axisLine={false}
                              tickLine={false}
                              dy={10}
                              label={{ value: 'Frecuencia (Hz)', position: 'insideBottom', offset: -20, style: {fill: '#64748b'} }}
                            />
                            <YAxis
                              stroke="#94a3b8"
                              tick={{fontSize: 12}}
                              axisLine={false}
                              tickLine={false}
                              dx={-10}
                              label={{ value: 'Gain (dB)', angle: -90, position: 'insideLeft', style: {fill: '#64748b'} }}
                              domain={['auto', 0]}
                            />
                            <Tooltip
                                contentStyle={{ backgroundColor: '#0f172a', borderColor: '#1e293b', color: '#f1f5f9', borderRadius: '12px', padding: '12px' }}
                                itemStyle={{ fontSize: '12px', fontWeight: 'bold' }}
                                cursor={{stroke: 'rgba(255,255,255,0.1)', strokeWidth: 1}}
                                labelFormatter={(label) => `${label} Hz`}
                                formatter={(value: number) => [`${Number(value).toFixed(1)} dB`]}
                            />
                            <ReferenceLine y={0} stroke="rgba(255,255,255,0.2)" strokeDasharray="3 3" />
                            <Line
                              type="monotone"
                              dataKey="db"
                              name="EQ Correctiva"
                              stroke="#8b5cf6"
                              strokeWidth={3}
                              dot={{ fill: '#8b5cf6', r: 5 }}
                              activeDot={{ r: 7 }}
                            />
                        </LineChart>
                     </ResponsiveContainer>
                 </div>

                 {/* Strategy */}
                 <div className="bg-white/5 border border-white/5 rounded-xl p-4">
                     <div className="text-xs text-purple-400 font-bold uppercase mb-2">Estrategia de corrección</div>
                     <p className="text-sm text-slate-300 leading-relaxed">{acousticAnalysis.roomEQCorrection.overallStrategy}</p>
                 </div>

                 {/* Filter List */}
                 <div className="bg-black/30 border border-white/5 rounded-xl overflow-hidden">
                     <div className="px-4 py-3 bg-white/5 border-b border-white/5">
                         <h4 className="text-sm font-bold text-white uppercase tracking-wider">Filtros sugeridos ({acousticAnalysis.roomEQCorrection.points.length})</h4>
                     </div>
                     <div className="divide-y divide-white/5 max-h-64 overflow-y-auto custom-scrollbar">
                         {acousticAnalysis.roomEQCorrection.points.map((point, i) => (
                             <div key={i} className={`px-4 py-3 flex items-center justify-between hover:bg-white/5 transition-colors ${
                                 point.priority === 'Critical' ? 'bg-red-500/5' : ''
                             }`}>
                                 <div className="flex items-center gap-3">
                                     <div className={`w-1.5 h-1.5 rounded-full ${
                                         point.priority === 'Critical' ? 'bg-red-500' :
                                         point.priority === 'Important' ? 'bg-orange-500' :
                                         'bg-emerald-500'
                                     }`}></div>
                                     <div>
                                         <div className="font-mono text-white font-bold text-sm">
                                             {point.filterType} @ {point.frequency.toFixed(0)}Hz
                                             {point.Q && ` Q=${point.Q.toFixed(1)}`}
                                             {point.slope && ` (${point.slope}dB/oct)`}
                                             {point.gain !== 0 && <span className="text-purple-400 ml-2">{point.gain.toFixed(1)}dB</span>}
                                         </div>
                                         <div className="text-xs text-slate-500 mt-0.5">{point.reason}</div>
                                     </div>
                                 </div>
                                 <div className={`text-[10px] font-bold uppercase px-2 py-1 rounded ${
                                     point.priority === 'Critical' ? 'bg-red-500/20 text-red-400' :
                                     point.priority === 'Important' ? 'bg-orange-500/20 text-orange-400' :
                                     'bg-emerald-500/20 text-emerald-400'
                                 }`}>
                                     {point.priority}
                                 </div>
                             </div>
                         ))}
                     </div>
                 </div>

                 {/* Recommendations */}
                 {acousticAnalysis.roomEQCorrection.recommendations.length > 0 && (
                     <div className="bg-blue-500/10 border border-blue-500/20 rounded-xl p-4">
                         <div className="text-xs text-blue-400 font-bold uppercase mb-3 flex items-center gap-2">
                             <Clock size={14}/> Recomendaciones
                         </div>
                         <ul className="space-y-2 text-sm text-slate-300">
                             {acousticAnalysis.roomEQCorrection.recommendations.map((rec, i) => (
                                 <li key={i} className="leading-relaxed">{rec}</li>
                             ))}
                         </ul>
                     </div>
                 )}

                 {/* Copy Button */}
                 <button
                     onClick={() => {
                         const filterList = acousticAnalysis.roomEQCorrection!.points.map((p, i) =>
                             `${i+1}. ${p.filterType} @ ${p.frequency.toFixed(0)}Hz${p.Q ? ` Q=${p.Q.toFixed(1)}` : ''}${p.slope ? ` (${p.slope}dB/oct)` : ''}${p.gain !== 0 ? ` ${p.gain.toFixed(1)}dB` : ''} - ${p.reason}`
                         ).join('\n');
                         const text = `🎚️ EQ MASTER SUGERIDA - ${state.roomDimensions?.length}x${state.roomDimensions?.width}x${state.roomDimensions?.height}m\n\n${filterList}\n\nEstrategia: ${acousticAnalysis.roomEQCorrection!.overallStrategy}`;
                         navigator.clipboard.writeText(text);
                     }}
                     className="w-full bg-purple-500/20 hover:bg-purple-500/30 border border-purple-500/40 text-purple-300 px-4 py-3 rounded-xl font-bold text-sm uppercase tracking-wider transition-all flex items-center justify-center gap-2"
                 >
                     <FileText size={16}/> Copiar lista de filtros
                 </button>
             </div>
         </div>
      )}

      {/* 2.6 BEAMFORMING ANALYSIS (NEW - Phase 4) */}
      {acousticAnalysis.beamformingAnalysis && acousticAnalysis.beamformingAnalysis.enabled && (
        <div className="bg-slate-950/40 backdrop-blur-xl rounded-3xl border border-cyan-500/20 overflow-hidden shadow-2xl">
          <div className="px-8 py-6 border-b border-cyan-500/20 bg-cyan-500/5 flex justify-between items-center">
            <div className="flex items-center gap-3">
              <div className="bg-cyan-500/20 p-2 rounded-lg text-cyan-400"><Target size={18}/></div>
              <div>
                <h3 className="text-lg font-bold text-white">Análisis de Beamforming (Motor 2D)</h3>
                <p className="text-xs text-cyan-400 uppercase font-bold">Predicción de Cobertura Espacial · Suma Vectorial Compleja</p>
              </div>
            </div>
            <HelpTrigger topic="RES_PHYSICS" onOpen={onOpenHelp} />
          </div>

          <div className="p-8">
            <BeamformingVisualizer
              analysis={acousticAnalysis.beamformingAnalysis}
              targetSPL={state.targetSPL}
              gratingLobeSeverity={acousticAnalysis.gratingLobeAnalysis?.severity || 'none'}
            />
          </div>
        </div>
      )}

      {/* 1. DELAY ALIGNMENT TABLE - Tabla de Configuración del Procesador */}
      <div className="bg-slate-950/40 backdrop-blur-xl rounded-3xl border border-white/10 overflow-hidden shadow-2xl">
        <div className="px-8 py-6 border-b border-white/5 flex justify-between items-center bg-black/20">
          <h3 className="flex items-center gap-3 text-lg font-bold text-white">
            <div className="bg-emerald-500/20 p-2 rounded-lg text-emerald-400"><AlignLeft size={18}/></div>
            Tabla de Alineación
          </h3>
          <div className="flex items-center gap-4">
             <HelpTrigger topic="RES_ALIGNMENT" onOpen={onOpenHelp} />
             <span className="text-[10px] font-bold text-emerald-400 bg-emerald-500/10 px-3 py-1 rounded-full border border-emerald-500/20 uppercase tracking-wider">Target: {state.targetSPL}dB</span>
             {/* Botones Copiar y Exportar */}
             <button
               onClick={() => {
                 const text = result.towers.map(t =>
                   `${t.id}\t${t.delayTime.toFixed(2)}ms\t${t.gainTrim > 0 ? 'MAX' : t.gainTrim.toFixed(1) + 'dB'}\tNormal\tHPF ${state.crossoverFreq}Hz`
                 ).join('\n');
                 navigator.clipboard.writeText(`Fuente\tDelay\tGanancia\tPolaridad\tFiltros\n${text}`);
               }}
               className="flex items-center gap-1.5 px-3 py-1.5 bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all"
               title="Copiar tabla al portapapeles"
             >
               <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>
               Copiar
             </button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="bg-white/5 text-slate-400 text-[10px] uppercase tracking-widest font-bold">
              <tr>
                <th className="px-6 py-4">Fuente</th>
                <th className="px-4 py-4 text-emerald-400">
                   Delay
                   <span className="block text-[9px] text-emerald-600 normal-case font-medium">Incl. {state.precedenceMs}ms Haas</span>
                </th>
                <th className="px-4 py-4 text-cyan-400">Ganancia</th>
                <th className="px-4 py-4 text-purple-400">Polaridad</th>
                <th className="px-4 py-4 text-orange-400">Filtros</th>
                <th className="px-4 py-4 text-slate-500">Dist. Slant</th>
                <th className="px-4 py-4 text-slate-500">LAeq Predicho</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-sm">
              {result.towers.map((tower) => (
                <tr key={tower.id} className="hover:bg-white/5 transition-colors">
                  <td className="px-6 py-4 font-bold text-white">
                    {tower.id}
                    {!tower.id.includes('Main PA') && state.mainPASetup === 'stereo' ? ' (L/R)' : ''}
                    {tower.id.includes('Main PA') && <span className="ml-2 text-[9px] bg-cyan-500 text-black px-1.5 py-0.5 rounded font-bold">MAIN</span>}
                  </td>
                  <td className="px-4 py-4 font-mono text-emerald-400 font-bold text-base bg-emerald-500/5">
                    {tower.delayTime.toFixed(2)} ms
                  </td>
                  <td className="px-4 py-4 font-mono">
                    {tower.id.includes('Main') ? (
                      <span className="text-slate-500">0.0 dB</span>
                    ) : (
                      <span
                        className={`font-bold ${tower.gainTrim > 0 ? 'text-orange-400' : 'text-cyan-400'}`}
                        title={tower.gainTrimReference
                          ? `Estimación (LAeq por bandas de 1/3 oct, ponderado A, suma compleja caja a caja con directividad nominal del elemento; torre recta sin inclinación): a ${tower.gainTrimReference.depthM.toFixed(1)} m el main da ${tower.gainTrimReference.mainLevelDb.toFixed(1)} dB(A) y la torre sin trim ${tower.gainTrimReference.towerLevelDb.toFixed(1)} dB(A); objetivo torre = main ${tower.gainTrimReference.levelOffsetDb >= 0 ? '+' : ''}${tower.gainTrimReference.levelOffsetDb} dB (precedencia de Haas).`
                          : undefined}
                      >
                        {tower.gainTrim > 0 ? 'MAX' : `${tower.gainTrim.toFixed(1)} dB`}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-4">
                    <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded bg-purple-500/10 text-purple-400 text-xs font-mono">
                      <svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 5v14M5 12h14"/></svg>
                      Normal
                    </span>
                  </td>
                  <td className="px-4 py-4">
                    <span className="inline-flex items-center gap-1 text-xs">
                      <span className="px-1.5 py-0.5 rounded bg-orange-500/10 text-orange-400 font-mono">
                        HPF {state.crossoverFreq}Hz
                      </span>
                    </span>
                  </td>
                  <td className="px-4 py-4 text-slate-400 font-mono text-xs">
                    {tower.slantDistanceMeters > 0 ? tower.slantDistanceMeters.toFixed(1) : '-'} m
                  </td>
                  <td className="px-4 py-4">
                    <span
                      className={`font-mono text-xs ${tower.splAtTarget < 85 ? 'text-orange-400' : 'text-slate-300'}`}
                      title="LAeq predicho de la torre en el punto de referencia del delay (programa, ponderación A, − factor de cresta), en la misma base que el objetivo"
                    >
                      {tower.splAtTarget.toFixed(1)} dB(A)
                    </span>
                    {tower.headroomWarning && <span className="ml-1 text-orange-400 text-xs" title="Low Headroom">⚠️</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {/* Notas al pie */}
        <div className="px-6 py-3 bg-black/20 border-t border-white/5 text-[10px] text-slate-500">
          <span className="text-slate-400 font-bold">Nota:</span> Los valores de delay incluyen el margen de precedencia Haas de {state.precedenceMs}ms.
          Los valores de ganancia son trim relativos al nivel nominal del sistema.
        </div>
      </div>

      
      {/* 2. EQ & IMPULSE VISUALIZATION */}
      <div className="bg-slate-950/40 backdrop-blur-xl rounded-3xl border border-white/10 overflow-hidden shadow-2xl p-8">
          <div className="flex items-center justify-between mb-8 border-b border-white/5 pb-4">
             <div className="flex items-center gap-3">
                <div className="bg-pink-500/20 p-2 rounded-lg text-pink-400"><Waves size={18}/></div>
                <div>
                    <h3 className="text-lg font-bold text-white">Compensación Atmosférica</h3>
                    <p className="text-xs text-slate-500 uppercase tracking-wider mt-0.5">
                         Visualización de Pérdida HF por Distancia (ISO 9613)
                    </p>
                </div>
             </div>
             
             {/* Tabs */}
             <div className="flex bg-black/40 p-1 rounded-lg">
                <button 
                    onClick={() => setActiveAnalysisTab('eq')}
                    className={`px-4 py-1.5 rounded-md text-[10px] font-bold uppercase tracking-wider transition-all ${activeAnalysisTab === 'eq' ? 'bg-pink-500 text-white' : 'text-slate-400 hover:text-white'}`}
                >
                    EQ Correction (Per Tower)
                </button>
                <button 
                    onClick={() => setActiveAnalysisTab('impulse')}
                    className={`px-4 py-1.5 rounded-md text-[10px] font-bold uppercase tracking-wider transition-all ${activeAnalysisTab === 'impulse' ? 'bg-cyan-500 text-white' : 'text-slate-400 hover:text-white'}`}
                >
                    Impulse (Time)
                </button>
             </div>
          </div>

          {activeAnalysisTab === 'eq' && (
              <div className="h-96 w-full relative animate-in fade-in duration-300">
                 <div className="absolute top-2 right-2 text-[10px] text-slate-500 bg-black/50 px-2 py-1 rounded z-10">
                    Boost necesario para respuesta plana
                 </div>
                 <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={eqData} margin={{ top: 10, right: 30, left: 10, bottom: 20 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
                        <XAxis 
                          dataKey="freq" 
                          stroke="#94a3b8" 
                          tick={{fontSize: 12}} 
                          axisLine={false} 
                          tickLine={false} 
                          dy={10} 
                          type="category" // Use categorical for clean labeling of 1k, 2k, etc
                          tickFormatter={(val) => val >= 1000 ? `${val/1000}k` : val} 
                        />
                        <YAxis 
                          stroke="#94a3b8" 
                          tick={{fontSize: 12}} 
                          axisLine={false} 
                          tickLine={false} 
                          dx={-10} 
                          label={{ value: 'HF Boost Needed (dB)', angle: -90, position: 'insideLeft', style: {fill: '#64748b'} }} 
                          tickFormatter={(value) => `${Number(value).toFixed(0)}`}
                        />
                        <Tooltip 
                            contentStyle={{ backgroundColor: '#0f172a', borderColor: '#1e293b', color: '#f1f5f9', borderRadius: '12px', padding: '12px' }}
                            itemStyle={{ fontSize: '12px', fontWeight: 'bold' }}
                            cursor={{stroke: 'rgba(255,255,255,0.1)', strokeWidth: 1}}
                            labelFormatter={(label) => `${label} Hz`}
                            formatter={(value: number) => [`+${Number(value).toFixed(1)} dB`]}
                        />
                        
                        {result.towers.map((tower, i) => (
                          <Line 
                            key={tower.id}
                            type="monotone" 
                            dataKey={tower.id} 
                            name={tower.id} 
                            stroke={lineColors[i % lineColors.length]} 
                            strokeWidth={3} 
                            dot={{ fill: lineColors[i % lineColors.length], r: 4 }}
                            activeDot={{ r: 6 }}
                          />
                        ))}
                        
                        <Legend wrapperStyle={{paddingTop: '20px'}} />
                    </LineChart>
                 </ResponsiveContainer>
              </div>
          )}

          {activeAnalysisTab === 'impulse' && (
              <div className="h-96 w-full relative animate-in fade-in duration-300">
                  <div className="absolute top-2 right-2 text-[10px] text-slate-500 bg-black/50 px-2 py-1 rounded border border-white/5">
                    Visualización de Arribo Temporal (Simulado)
                 </div>
                 <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={impulseResponse} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
                        <XAxis dataKey="timeMs" stroke="#94a3b8" tick={{fontSize: 12}} axisLine={false} tickLine={false} dy={15} label={{ value: 'Time (ms)', position: 'insideBottom', offset: -5, style: {fill: '#64748b'} }} />
                        <YAxis stroke="#94a3b8" tick={{fontSize: 0}} axisLine={false} tickLine={false} width={10} />
                        <Tooltip 
                             contentStyle={{ backgroundColor: '#0f172a', borderColor: '#1e293b', color: '#f1f5f9', borderRadius: '12px', padding: '12px' }}
                             labelFormatter={(label) => `${label} ms`}
                        />
                        
                        {/* Main Arrival */}
                        <Area type="monotone" dataKey="mainEnergy" name="Main PA" stroke="#06b6d4" fill="#06b6d4" fillOpacity={0.6} />
                        
                        {/* Sub Arrival */}
                        <Area type="monotone" dataKey="subEnergy" name="Subwoofers" stroke="#a855f7" fill="#a855f7" fillOpacity={0.6} />

                        {/* Delay Arrival (If exists) */}
                        <Area type="monotone" dataKey="delayEnergy" name="Delay Tower" stroke="#f59e0b" fill="#f59e0b" fillOpacity={0.6} />
                        
                        <Legend />
                    </AreaChart>
                 </ResponsiveContainer>
              </div>
          )}
      </div>


      {/* 2.6 ARRAY FINGERPRINT (NEW) */}
      {arrayCoupling && (
          <div className="bg-slate-950/40 backdrop-blur-xl rounded-3xl border border-white/10 overflow-hidden shadow-2xl p-8">
             <div className="flex items-center justify-between mb-6 border-b border-white/5 pb-4">
                 <div className="flex items-center gap-3">
                     <div className="bg-orange-500/20 p-2 rounded-lg text-orange-400"><Layers size={18}/></div>
                     <div>
                         <h3 className="text-lg font-bold text-white">Salud del Arreglo (Fingerprint)</h3>
                         <p className="text-xs text-slate-500 uppercase font-bold">{state.paBoxCount} Cajas - Análisis de Splay</p>
                     </div>
                 </div>
                 <div className="flex items-center gap-2">
                     <div className={`px-3 py-1 rounded-full border text-xs font-bold uppercase ${arrayCoupling.score > 80 ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400' : 'bg-orange-500/10 border-orange-500/20 text-orange-400'}`}>
                         Score: {arrayCoupling.score}%
                     </div>
                     <HelpTrigger topic="RES_FINGERPRINT" onOpen={onOpenHelp} />
                 </div>
             </div>
             
             <div className="mb-6">
                 <div className="h-2 w-full bg-slate-800 rounded-full overflow-hidden mb-4">
                     <div 
                        className={`h-full transition-all duration-1000 ${arrayCoupling.score > 80 ? 'bg-emerald-500' : arrayCoupling.score > 50 ? 'bg-orange-500' : 'bg-red-500'}`}
                        style={{ width: `${arrayCoupling.score}%` }}
                     ></div>
                 </div>
                 <p className="text-sm text-slate-300 italic border-l-2 border-white/20 pl-3">{arrayCoupling.recommendation}</p>
             </div>

             <div className="bg-black/40 rounded-xl p-4 border border-white/5 overflow-x-auto">
                 <div className="flex gap-2">
                     {arrayCoupling.segmentMap.map((seg) => (
                         <div key={seg.index} className="flex flex-col items-center gap-1 min-w-[40px]">
                             <div className={`w-full h-8 rounded flex items-center justify-center text-[10px] font-bold text-black ${seg.status === 'optimal' ? 'bg-emerald-500' : seg.status === 'gap' ? 'bg-red-500' : 'bg-yellow-500'}`} title={seg.status}>
                                 {seg.angle}°
                             </div>
                             <div className="text-[9px] text-slate-500">#{seg.index+1}</div>
                         </div>
                     ))}
                 </div>
                 <div className="flex gap-4 mt-4 text-[10px] text-slate-500 font-bold uppercase">
                     <span className="flex items-center gap-1"><div className="w-2 h-2 rounded-full bg-emerald-500"></div> Optimal</span>
                     <span className="flex items-center gap-1"><div className="w-2 h-2 rounded-full bg-red-500"></div> Broken Line (Gap)</span>
                     <span className="flex items-center gap-1"><div className="w-2 h-2 rounded-full bg-yellow-500"></div> Abrupt Change</span>
                 </div>
             </div>
          </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        
        {/* 3. ACOUSTIC ANALYSIS & SUBWOOFER DESIGNER */}
        <div className="lg:col-span-2 bg-slate-950/40 backdrop-blur-xl rounded-3xl border border-white/10 overflow-hidden shadow-2xl p-8 flex flex-col">
            <div className="flex items-center justify-between mb-8 border-b border-white/5 pb-4">
               <div className="flex items-center gap-3">
                 <div className="bg-cyan-500/20 p-2 rounded-lg text-cyan-400"><Speaker size={18}/></div>
                 <h3 className="text-lg font-bold text-white">Diseño de Subgraves</h3>
               </div>
               <HelpTrigger topic="RES_SUB_ALIGN" onOpen={onOpenHelp} />
            </div>
            
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
               <MetricCard label="Modo Array" value={state.subArrayMode === 'omni' ? 'OMNI' : state.subArrayMode === 'cardioid' ? 'CSA' : 'End-Fire'} unit="" colorClass="text-white" helpTopic="RES_ARRAY_MODE" onOpenHelp={onOpenHelp} />
               <MetricCard label="Sub SPL (Max)" value={acousticAnalysis.maxSubSPL.toFixed(0)} unit="dB" colorClass="text-purple-400" subtext="Half-Space" helpTopic="RES_SUB_SPL" onOpenHelp={onOpenHelp} />
               <MetricCard label="Power Alley" value={acousticAnalysis.powerAlleySPL.toFixed(0)} unit="dB" colorClass="text-pink-400" subtext={`Pico en el eje central a ${state.targetDistance} m`} helpTopic="RES_POWER_ALLEY" onOpenHelp={onOpenHelp} />
               <MetricCard label="Rechazo Trasero" value={acousticAnalysis.subArrayStats ? acousticAnalysis.subArrayStats.rearRejectionDB : 0} unit="dB" colorClass="text-emerald-400" subtext="Octava 63 Hz · campo lejano" helpTopic="RES_REAR_REJECTION" onOpenHelp={onOpenHelp} />
            </div>
             
             {/* GROUND EFFECT NOTCHES */}
             {acousticAnalysis.groundEffect && (
                 <div className="bg-red-500/5 border border-red-500/20 rounded-xl p-5 mb-6">
                    <div className="flex justify-between items-center mb-4">
                        <div className="flex items-center gap-2 text-red-400 font-bold text-xs uppercase tracking-widest">
                            <Waves size={14}/> Efecto Suelo (Ground Bounce)
                        </div>
                        <HelpTrigger topic="RES_GROUND" onOpen={onOpenHelp} />
                    </div>
                    <div className="grid grid-cols-3 gap-4">
                        {acousticAnalysis.groundEffect.notches.map((notch, i) => (
                            <div key={i} className="text-center">
                                <div className="text-[10px] text-slate-500 uppercase font-bold mb-1">{notch.kind === 'null' ? 'Cancelación' : 'Refuerzo'}</div>
                                <div className="text-lg font-mono font-bold text-white">{notch.freq.toFixed(0)} Hz</div>
                                <div className={`text-xs ${notch.kind === 'null' ? 'text-red-400' : 'text-orange-400'}`}>{notch.depthDb > 0 ? '+' : ''}{notch.depthDb.toFixed(1)} dB</div>
                            </div>
                        ))}
                    </div>
                    <p className="text-[10px] text-slate-500 mt-3 text-center">
                        Peine de interferencia con el suelo en el punto objetivo: fuente imagen con coeficiente de onda esférica
                        (Chien–Soroka, impedancia de Delany–Bazley)
                        {acousticAnalysis.groundEffect.ground && (
                            <> · suelo clase {acousticAnalysis.groundEffect.ground.nord2000Class} de Nord2000
                            {acousticAnalysis.groundEffect.ground.flowResistivityKPa !== null && <> (σ = {acousticAnalysis.groundEffect.ground.flowResistivityKPa.toLocaleString('es-ES')} kPa·s/m²)</>}
                            {acousticAnalysis.groundEffect.ground.estimated && <span className="text-amber-400"> · ESTIMACIÓN: {acousticAnalysis.groundEffect.ground.source}</span>}</>
                        )}
                        . Fuente puntual en el centro acústico del arreglo
                        {typeof acousticAnalysis.groundEffect.sourceHeightM === 'number' && <> (h = {acousticAnalysis.groundEffect.sourceHeightM.toFixed(2)} m)</>}
                        , suelo plano, sin turbulencia (que rellena los nulos lejanos).
                    </p>
                 </div>
             )}

            {/* Sub Array Visualization (Polar Plot + Instructions) */}
             <div className="bg-black/30 border border-cyan-500/20 rounded-xl p-5 mb-6 relative overflow-hidden">
                <div className="absolute top-0 left-0 w-1 h-full bg-cyan-500"></div>
                <h4 className="text-sm font-bold text-cyan-400 uppercase mb-4 tracking-widest flex items-center gap-2"><GitMerge size={14}/> Topología Requerida</h4>
                
                <div className="flex flex-col md:flex-row gap-8">
                    {/* Polar Plot Component */}
                    <div className="flex-shrink-0 flex justify-center md:justify-start">
                        <SubPolarPlot mode={state.subArrayMode} count={state.subBoxCount} />
                    </div>

                    <div className="flex-1">
                        {acousticAnalysis.subArrayStats ? (
                            <>
                                <div className="grid grid-cols-2 gap-6 mb-4">
                                    <div>
                                        <div className="text-[10px] text-slate-500 uppercase font-bold mb-1">Separación Física</div>
                                        <div className="text-2xl font-mono text-white">{acousticAnalysis.subArrayStats.requiredSpacing.toFixed(2)} m</div>
                                        <div className="text-[10px] text-slate-500">Entre centros acústicos (λ/4 @ 63Hz)</div>
                                    </div>
                                    <div>
                                        <div className="text-[10px] text-slate-500 uppercase font-bold mb-1">Delay Electrónico</div>
                                        <div className="text-2xl font-mono text-white">{acousticAnalysis.subArrayStats.requiredDelay.toFixed(2)} ms</div>
                                        <div className="text-[10px] text-slate-500">Aplicar a la fuente trasera</div>
                                    </div>
                                </div>
                                <p className="text-xs text-slate-400 border-t border-white/5 pt-2 italic leading-relaxed">
                                    {acousticAnalysis.subArrayStats.description}
                                </p>
                            </>
                        ) : (
                            <div className="h-full flex flex-col justify-center">
                                <div className="text-sm text-slate-300">Configuración Omnidireccional Estándar.</div>
                                <div className="text-xs text-slate-500 mt-1">Máxima eficiencia frontal. Mínimo rechazo trasero. Ideal para espacios abiertos sin problemas de ruido en escenario.</div>
                            </div>
                        )}
                    </div>
                </div>
             </div>

             {/* ALIGNMENT DETAILS TEXT */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-auto">
                <div className="bg-white/5 p-5 rounded-xl border border-white/5 group relative">
                    <div className="flex justify-between items-start mb-1">
                        <div className="text-xs text-slate-400 font-bold uppercase tracking-wider">DSP Phase Shift</div>
                    </div>
                    <div className="text-white font-bold text-lg">{acousticAnalysis.phaseShiftAtXover}°</div>
                    <div className="text-[10px] text-slate-500 mt-1 leading-tight">Rotación de fase estimada por filtro {state.crossoverFilterType}.</div>
                </div>
                
                <div className={`p-5 rounded-xl border group relative ${result.subAlignmentDelay > 0 ? 'bg-orange-500/10 border-orange-500/20' : 'bg-white/5 border-white/5'}`}>
                        <div className="flex justify-between items-start mb-1">
                            <div className="flex items-center gap-2">
                                <div className={`text-xs font-bold uppercase tracking-wider ${result.subAlignmentDelay > 0 ? 'text-orange-300' : 'text-slate-400'}`}>Sub Time Align</div>
                            </div>
                        </div>
                         {result.subPolarityInvert && (
                                <div className="bg-red-500 text-white text-[9px] px-1.5 py-0.5 rounded font-bold inline-block mb-1">Ø INVERT</div>
                         )}
                        <div className="text-white font-bold text-lg">{result.subAlignmentDelay > 0 ? `${result.subAlignmentDelay.toFixed(2)} ms` : '0.00 ms'}</div>
                        <div className={`text-[10px] mt-1 leading-tight ${result.subAlignmentDelay > 0 ? 'text-orange-400/70' : 'text-slate-500'}`}>
                        {result.subAlignmentDelay > 0
                          ? 'Delay necesario en Subs.'
                          : (result.subMainAlignment && result.subMainAlignment.mainDelayMs > 0
                              ? `El main llega antes: retrasar el main ${result.subMainAlignment.mainDelayMs.toFixed(2)} ms.`
                              : 'Alineado físicamente.')}
                        </div>
                        {result.subMainAlignment && (
                          <div className="text-[10px] mt-1 leading-tight text-slate-500">
                            {`Referencia: ${result.subMainAlignment.referenceSource === 'foh' ? 'FOH' : '2/3 de la profundidad'} a ${result.subMainAlignment.referenceDistanceM.toFixed(1)} m (oído ${result.subMainAlignment.listenerHeightM} m). `}
                            {`Sin delay: ${result.subMainAlignment.uncompensatedPhaseDeg.toFixed(0)}° en ${result.subMainAlignment.crossoverFreq} Hz → suma ${result.subMainAlignment.uncompensatedSummationDb.toFixed(1)} dB. `}
                            {`Con delay: residuo ${result.subMainAlignment.residualPhaseDeg.toFixed(0)}° → ${result.subMainAlignment.residualSummationDb.toFixed(1)} dB (ideal +6.0 dB).`}
                          </div>
                        )}
                </div>
            </div>
        </div>

        {/* 4. LOGISTICS & SAFETY COLUMN */}
        <div className="bg-slate-950/40 backdrop-blur-xl rounded-3xl border border-white/10 overflow-hidden shadow-2xl p-8 flex flex-col">
             <div className="flex items-center justify-between mb-8 border-b border-white/5 pb-4">
               <div className="flex items-center gap-3">
                 <div className="bg-purple-500/20 p-2 rounded-lg text-purple-400"><Zap size={18}/></div>
                 <h3 className="text-lg font-bold text-white">Ingeniería Eléctrica</h3>
               </div>
               <HelpTrigger topic="RES_LOGISTICS" onOpen={onOpenHelp} />
            </div>

            <div className="space-y-6 flex-1">

                {/* MOVED ALERTS SECTION */}
                {(acousticAnalysis.structuralWarnings.length > 0 || logistics.riggingAnalysis.safetyStatus === 'critical' || logistics.powerAnalysis.groundWarning || logistics.electricalAnalysis.status === 'critical' || !logistics.powerAnalysis.phaseBalanced || logistics.networkAnalysis.linkStatus === 'Critical' || (logistics.electricalDistribution?.errors?.length ?? 0) > 0 || (logistics.riggingAnalysis.warnings?.length ?? 0) > 0) && (
                  <div className="bg-red-500/10 backdrop-blur-md border-l-4 border-red-500 rounded-r-xl p-4 shadow-[0_0_30px_rgba(239,68,68,0.1)]">
                      <div className="flex items-center gap-3 text-red-400 font-bold text-xs mb-2 uppercase tracking-widest">
                          <ShieldAlert size={16} /> Alertas Críticas
                      </div>
                      <ul className="list-none text-red-200 space-y-2 text-[10px] font-medium ml-0">
                          {logistics.riggingAnalysis.safetyStatus === 'critical' && (
                              <li>• RIGGING CRÍTICO: uso de {logistics.riggingAnalysis.safetyMargin}% de la capacidad por punto (límite {RIGGING_CRITICAL_PCT}%); array de {logistics.riggingAnalysis.weightPerMainArray}kg.</li>
                          )}
                          {logistics.powerAnalysis.groundWarning && (
                              <li>• PELIGRO ELÉCTRICO: Sin tierra física.</li>
                          )}
                          {!logistics.powerAnalysis.phaseBalanced && (
                              <li>• DESBALANCE FASES: Neutro {logistics.powerAnalysis.phaseLoad.neutral}A.</li>
                          )}
                          {logistics.networkAnalysis.linkStatus === 'Critical' && (
                              <li>• RED SATURADA: {logistics.networkAnalysis.bandwidthMbps} Mbps excede 1Gbps.</li>
                          )}
                          {logistics.electricalAnalysis.status === 'critical' && (
                              <li>• CABLEADO: Damping Factor bajo ({logistics.electricalAnalysis.effectiveDampingFactor}).</li>
                          )}
                          {(logistics.electricalDistribution?.errors ?? []).map((e: string, i: number) => (
                              <li key={`elec-${i}`}>• DIMENSIONAMIENTO ELÉCTRICO: {e}</li>
                          ))}
                          {(logistics.riggingAnalysis.warnings ?? []).map((w: string, i: number) => (
                              <li key={`rig-${i}`}>• RIGGING: {w}</li>
                          ))}
                          {acousticAnalysis.structuralWarnings.map((w, i) => <li key={i}>• {w}</li>)}
                      </ul>
                  </div>
                )}

                {/* ELECTRICAL ANALYSIS DASHBOARD */}
                <div className="bg-black/40 rounded-2xl p-4 border border-white/5 space-y-3">
                    <div className="flex items-center justify-between mb-2">
                        <h4 className="text-[10px] uppercase text-slate-500 font-bold tracking-widest flex items-center gap-2"><Zap size={12}/> Power Distribution</h4>
                        <HelpTrigger topic="RES_POWER_DIST" onOpen={onOpenHelp} className="w-4 h-4"/>
                    </div>
                    
                    {/* Phase Balance Visualization */}
                    <div className="space-y-1.5 pb-3 border-b border-white/5">
                        {['L1', 'L2', 'L3'].map((phase, i) => {
                            const val = phase === 'L1' ? logistics.powerAnalysis.phaseLoad.l1 : phase === 'L2' ? logistics.powerAnalysis.phaseLoad.l2 : logistics.powerAnalysis.phaseLoad.l3;
                            const pct = (val / logistics.powerAnalysis.totalAmps) * 100;
                            return (
                                <div key={phase} className="flex items-center gap-2 text-[10px]">
                                    <span className="w-4 font-bold text-slate-400">{phase}</span>
                                    <div className="flex-1 h-1.5 bg-slate-800 rounded-full overflow-hidden">
                                        <div className="h-full bg-purple-500" style={{ width: `${pct}%` }}></div>
                                    </div>
                                    <span className="w-8 text-right font-mono text-slate-300">{val}A</span>
                                </div>
                            );
                        })}
                        <div className="flex justify-between items-center pt-1">
                             <span className="text-[10px] text-slate-500">Neutral Current</span>
                             <span className={`text-[10px] font-mono font-bold ${logistics.powerAnalysis.phaseBalanced ? 'text-emerald-400' : 'text-red-400'}`}>{logistics.powerAnalysis.phaseLoad.neutral}A</span>
                        </div>
                        {typeof logistics.powerAnalysis.thirdHarmonicPct === 'number' && (
                            <div className="text-[9px] text-slate-500 leading-snug" title="IEC 60364-5-52 Anexo E: los 3.os armónicos de las tres fases se suman en el neutro (I_N = 3·I_3 con carga equilibrada). Sin medida se usa la cota superior h3 ≤ √(1 − PF²).">
                                Desequilibrio {logistics.powerAnalysis.neutralFundamentalA} A + 3.er armónico {logistics.powerAnalysis.neutralTriplenA} A (h3 {logistics.powerAnalysis.thirdHarmonicPct}% {logistics.powerAnalysis.thirdHarmonicSource === 'measured' ? 'medido' : 'estimado por PF, cota superior'})
                            </div>
                        )}
                    </div>

                    {/* Damping Factor */}
                    <div className="pt-2 space-y-2">
                        <div className="flex justify-between items-center">
                             <div className="flex items-center gap-2">
                                <span className="text-[10px] text-slate-400 uppercase font-bold">Damping Factor</span>
                                <HelpTrigger topic="RES_CABLE" onOpen={onOpenHelp} className="w-3 h-3"/>
                             </div>
                             <span className={`text-xs font-bold px-2 py-0.5 rounded ${logistics.electricalAnalysis.status === 'excellent' ? 'bg-emerald-500/20 text-emerald-400' : logistics.electricalAnalysis.status === 'critical' ? 'bg-red-500/20 text-red-400' : 'bg-yellow-500/20 text-yellow-400'}`}>
                                 {logistics.electricalAnalysis.effectiveDampingFactor.toFixed(0)}
                             </span>
                        </div>
                        <div className="flex justify-between items-center">
                             <span className="text-[10px] text-slate-400 uppercase font-bold">Voltage Drop</span>
                             <span className={`text-xs font-mono ${logistics.electricalAnalysis.voltageDropPct > 5 ? 'text-red-400' : 'text-slate-300'}`}>
                                 {logistics.electricalAnalysis.voltageDropPct.toFixed(2)}%
                             </span>
                        </div>
                    </div>
                </div>

                {/* NETWORK DASHBOARD */}
                <div className="bg-black/40 rounded-2xl p-4 border border-cyan-500/10 space-y-2">
                     <div className="flex items-center justify-between mb-2">
                        <h4 className="text-[10px] uppercase text-cyan-500 font-bold tracking-widest flex items-center gap-2"><Network size={12}/> Network Audio</h4>
                        <HelpTrigger topic="RES_NETWORK" onOpen={onOpenHelp} className="w-4 h-4"/>
                     </div>
                     <div className="flex justify-between items-center">
                         <span className="text-[10px] text-slate-400">Bandwidth</span>
                         <span className={`text-xs font-mono font-bold ${logistics.networkAnalysis.linkStatus === 'Critical' ? 'text-red-400' : 'text-white'}`}>{logistics.networkAnalysis.bandwidthMbps} Mbps</span>
                     </div>
                      <div className="flex justify-between items-center">
                         <span className="text-[10px] text-slate-400">Link Req.</span>
                         <span className={`text-[10px] font-bold uppercase ${logistics.networkAnalysis.linkStatus === '100Mbps OK' ? 'text-emerald-400' : 'text-orange-400'}`}>{logistics.networkAnalysis.linkStatus}</span>
                     </div>
                </div>

                {/* MECÁNICA DEL ARRAY (ronda 5B: rigging.ts, calculateArrayMechanics) */}
                {logistics.riggingAnalysis.arrayMechanics && (() => {
                    const am = logistics.riggingAnalysis.arrayMechanics;
                    const linkMax = (l: typeof am.links[number]) => Math.max(Math.abs(l.rearLinkKgPerSide), l.frontPinKgPerSide);
                    const top = am.links[0];
                    const worst = am.links.reduce((a, b) => (linkMax(b) > linkMax(a) ? b : a), top);
                    const linkText = (l: typeof top) =>
                        `trasero ${Math.abs(l.rearLinkKgPerSide).toFixed(0)} kg/lado (${l.rearLinkKg < 0 ? 'compresión' : 'tracción'}) · pasador ${l.frontPinKgPerSide.toFixed(0)} kg/lado${l.frontPinVerticalKg < 0 ? ' (compresión)' : ''}`;
                    return (
                        <div className="bg-black/40 rounded-2xl p-4 border border-white/5 space-y-2">
                            <h4 className="text-[10px] uppercase text-slate-500 font-bold tracking-widest flex items-center gap-2"><Anchor size={12}/> Mecánica del array</h4>
                            <div className="text-[10px] text-amber-400/80">Estimación · sólido rígido 2D · factor dinámico {am.dynamicFactor}</div>
                            <div className="flex justify-between items-center gap-3">
                                <span className="text-[10px] text-slate-400">Centro de gravedad</span>
                                <span className="text-[11px] font-mono text-white text-right">{am.cogBehindFrontHingeM.toFixed(2)} m detrás · {Math.abs(am.cog.z).toFixed(2)} m debajo</span>
                            </div>
                            {am.singlePickPointM !== null && (
                                <div className="flex justify-between items-center gap-3">
                                    <span className="text-[10px] text-slate-400">Pickpoint único</span>
                                    <span className="text-[11px] font-mono text-white text-right">{am.singlePickPointM.toFixed(2)} m detrás</span>
                                </div>
                            )}
                            {am.motors && (
                                <div className="flex justify-between items-center gap-3">
                                    <span className="text-[10px] text-slate-400">Motores (del. / tras.)</span>
                                    <span className={`text-[11px] font-mono text-right ${am.motors.status === 'ok' ? 'text-white' : 'text-red-400 font-bold'}`}>{am.motors.frontKg.toFixed(0)} / {am.motors.rearKg.toFixed(0)} kg</span>
                                </div>
                            )}
                            <div className="text-[10px] text-slate-400">Eslabón {top.label}: <span className="font-mono text-slate-200">{top.loadBelowKg.toFixed(0)} kg debajo · {linkText(top)}</span></div>
                            {worst !== top && (
                                <div className="text-[10px] text-slate-400">Más cargado, {worst.label}: <span className="font-mono text-slate-200">{linkText(worst)}</span></div>
                            )}
                            <details className="text-[10px] text-slate-500">
                                <summary className="cursor-pointer">Supuestos del cálculo</summary>
                                <ul className="mt-1 space-y-1 list-disc ml-4">{am.assumptions.map((a, i) => <li key={i}>{a}</li>)}</ul>
                            </details>
                        </div>
                    );
                })()}

                <div className="grid grid-cols-2 gap-4">
                    <div className="bg-white/5 p-4 rounded-2xl text-center border border-white/5 relative group">
                        <div className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity">
                             <HelpTrigger topic="RES_WEIGHT" onOpen={onOpenHelp} />
                        </div>
                        <div className="text-purple-400 mb-2 flex justify-center"><Anchor size={20}/></div>
                        <div className="text-2xl font-bold text-white">{logistics.totalWeight}</div>
                        <div className="text-[10px] uppercase text-slate-500 font-bold">Kg Total</div>
                    </div>
                    <div className="bg-white/5 p-4 rounded-2xl text-center border border-white/5">
                        <div className="text-cyan-400 mb-2 flex justify-center"><FileText size={20}/></div>
                        <div className="text-2xl font-bold text-white">{logistics.totalBoxes}</div>
                        <div className="text-[10px] uppercase text-slate-500 font-bold">Cajas</div>
                    </div>
                </div>

                {/* GIANT DISCLAIMER */}
                <div className="bg-yellow-500/10 border border-yellow-500/30 p-4 rounded-xl mt-4">
                    <div className="flex items-center gap-2 text-yellow-500 font-bold text-xs uppercase tracking-widest mb-2">
                        <Scale size={14} /> Aviso Legal Crítico
                    </div>
                    <p className="text-[10px] text-slate-300 leading-relaxed font-medium">
                        ESTOS DATOS SON ESTIMACIONES DE REFERENCIA. 
                        <span className="text-yellow-500 font-bold block mt-1">NO USAR PARA INGENIERÍA ESTRUCTURAL.</span>
                        Consulte siempre el software oficial del fabricante (Soundvision / ArrayCalc).
                    </p>
                </div>
            </div>
        </div>
      </div>

      {/* 4.3. DINÁMICA TÉRMICA & ELÉCTRICA (Always Visible) */}
      <div className="bg-slate-950/40 backdrop-blur-xl rounded-3xl border border-white/10 overflow-hidden shadow-2xl p-8">
          <div className="flex items-center justify-between mb-6 border-b border-white/5 pb-4">
              <div className="flex items-center gap-3">
                  <div className="bg-orange-500/20 p-2 rounded-lg text-orange-400"><Flame size={18}/></div>
                  <div>
                      <h3 className="text-lg font-bold text-white">Dinámica Térmica & Eléctrica</h3>
                      <p className="text-xs text-slate-500 uppercase font-bold">Modelo Exponencial de Calentamiento</p>
                  </div>
              </div>
              <HelpTrigger topic="RES_THERMAL" onOpen={onOpenHelp} />
          </div>
          <div className="space-y-6">
              <div className="grid grid-cols-2 gap-4">
                  <MetricCard
                      label="Temp. Bobina Estimada"
                      value={logistics.powerDynamics.voiceCoilTemp.toFixed(0)}
                      unit="°C"
                      colorClass={logistics.powerDynamics.voiceCoilTemp > 100 ? "text-red-400" : "text-orange-400"}
                      subtext="Estimación genérica: 2h @ Max Power (ΔT 130 K)"
                  />
                  <MetricCard
                      label="Compresión Térmica"
                      value={logistics.powerDynamics.powerCompressionDB.toFixed(1)}
                      unit="dB"
                      colorClass="text-yellow-400"
                      subtext="Pérdida de SPL: 20·log(R_hot/R_cold)"
                  />
              </div>
              <div className="bg-white/5 p-4 rounded-xl border border-white/5">
                  <div className="flex justify-between items-center mb-2">
                      <span className="text-[10px] uppercase text-slate-500 font-bold">Corriente de Irrupción (Inrush Current)</span>
                      <span className="text-xs font-mono font-bold text-white">{logistics.powerDynamics.inrushCurrentAmps} A</span>
                  </div>
                  <div className="w-full bg-slate-800 h-1.5 rounded-full overflow-hidden mb-2">
                      <div className="h-full bg-red-500" style={{ width: '80%' }}></div>
                  </div>
                  <p className="text-[10px] text-slate-500 leading-tight">
                      Pico de corriente estimado al encender amplificadores (carga de capacitores).
                      <strong> No encender todo el sistema a la vez. Use secuencias de 2s.</strong>
                  </p>
              </div>
          </div>
      </div>

      {/* 4.5. SIGNAL FLOW & SYSTEM ARCHITECTURE */}
      <div className="bg-gradient-to-br from-slate-950/60 to-slate-900/40 backdrop-blur-xl rounded-3xl border border-cyan-500/20 overflow-hidden shadow-2xl">
          <div className="px-8 py-6 border-b border-cyan-500/20 bg-cyan-500/5">
              <div className="flex items-center gap-3">
                  <div className="bg-cyan-500/20 p-2 rounded-lg text-cyan-400"><GitMerge size={18}/></div>
                  <div>
                      <h3 className="text-lg font-bold text-white">Flujo de Señal & Arquitectura del Sistema</h3>
                      <p className="text-xs text-cyan-400 uppercase font-bold">Power Flow + Signal Flow + Processing Chain</p>
                  </div>
              </div>
          </div>

          <div className="p-8 space-y-8">
              {/* POWER FLOW */}
              <div className="bg-black/40 rounded-2xl p-6 border border-orange-500/20">
                  <div className="flex items-center gap-2 mb-4">
                      <Zap size={16} className="text-orange-400"/>
                      <h4 className="text-sm font-bold text-orange-400 uppercase tracking-wider">1. Power Flow (Suministro Eléctrico)</h4>
                  </div>
                  <div className="font-mono text-xs text-slate-300 space-y-1 leading-relaxed bg-black/60 p-4 rounded-lg border border-white/5">
                      <div className="flex items-center gap-2">
                          <span className="text-orange-500">┌─</span>
                          <span className="text-white font-bold">GENERADOR / ACOMETIDA</span>
                          <span className="text-slate-500">({logistics.powerAnalysis.generatorRecommend})</span>
                      </div>
                      <div className="flex items-center gap-2 ml-2">
                          <span className="text-orange-500">│</span>
                          <span className="text-slate-400">• Voltage: <span className="text-cyan-400">{logistics.powerAnalysis.voltage}V</span></span>
                      </div>
                      <div className="flex items-center gap-2 ml-2">
                          <span className="text-orange-500">│</span>
                          <span className="text-slate-400">• Phase: <span className="text-cyan-400">{logistics.powerAnalysis.phase === 'three' ? '3-Phase' : 'Single Phase'}</span></span>
                      </div>
                      <div className="flex items-center gap-2 ml-2">
                          <span className="text-orange-500">│</span>
                          <span className="text-slate-400">• Total Power: <span className="text-cyan-400">{(logistics.powerAnalysis.totalWatts / 1000).toFixed(1)}kW</span></span>
                      </div>
                      <div className="flex items-center gap-2 ml-2">
                          <span className="text-orange-500">↓</span>
                      </div>
                      <div className="flex items-center gap-2">
                          <span className="text-orange-500">├─</span>
                          <span className="text-white font-bold">DISTRIBUCIÓN DE FASES</span>
                      </div>
                      <div className="flex items-center gap-2 ml-2">
                          <span className="text-orange-500">│</span>
                          <span className="text-slate-400">• L1: <span className="text-purple-400">{logistics.powerAnalysis.phaseLoad.l1}A</span></span>
                      </div>
                      <div className="flex items-center gap-2 ml-2">
                          <span className="text-orange-500">│</span>
                          <span className="text-slate-400">• L2: <span className="text-purple-400">{logistics.powerAnalysis.phaseLoad.l2}A</span></span>
                      </div>
                      <div className="flex items-center gap-2 ml-2">
                          <span className="text-orange-500">│</span>
                          <span className="text-slate-400">• L3: <span className="text-purple-400">{logistics.powerAnalysis.phaseLoad.l3}A</span></span>
                      </div>
                      <div className="flex items-center gap-2 ml-2">
                          <span className="text-orange-500">│</span>
                          <span className="text-slate-400">• Neutral: <span className={logistics.powerAnalysis.phaseBalanced ? 'text-emerald-400' : 'text-red-400'}>{logistics.powerAnalysis.phaseLoad.neutral}A {logistics.powerAnalysis.phaseBalanced ? '✓' : '⚠️'}</span></span>
                      </div>
                      <div className="flex items-center gap-2 ml-2">
                          <span className="text-orange-500">↓</span>
                      </div>
                      <div className="flex items-center gap-2">
                          <span className="text-orange-500">├─</span>
                          <span className="text-white font-bold">AMPLIFICADORES</span>
                          <span className="text-slate-500">({logistics.amplifiers} units)</span>
                      </div>
                      <div className="flex items-center gap-2 ml-2">
                          <span className="text-orange-500">│</span>
                          <span className="text-slate-400">• Main PA: {Math.ceil((state.paBoxCount * (state.mainPASetup === 'stereo' ? 2 : 1)) / 4)} amps</span>
                      </div>
                      <div className="flex items-center gap-2 ml-2">
                          <span className="text-orange-500">│</span>
                          <span className="text-slate-400">• Subs: {Math.ceil(state.subBoxCount / 2)} amps</span>
                      </div>
                      {state.towers.length > 0 && (
                          <div className="flex items-center gap-2 ml-2">
                              <span className="text-orange-500">│</span>
                              <span className="text-slate-400">• Delays: {state.towers.reduce((acc, t) => acc + Math.ceil((t.boxCount * t.count) / 4), 0)} amps</span>
                          </div>
                      )}
                      <div className="flex items-center gap-2 ml-2">
                          <span className="text-orange-500">↓</span>
                      </div>
                      <div className="flex items-center gap-2">
                          <span className="text-orange-500">└─</span>
                          <span className="text-white font-bold">SPEAKER CABLES</span>
                      </div>
                      <div className="flex items-center gap-2 ml-4">
                          <span className="text-slate-400">• Gauge: <span className="text-cyan-400">{state.speakerCableGauge} AWG</span></span>
                      </div>
                      <div className="flex items-center gap-2 ml-4">
                          <span className="text-slate-400">• Damping Factor: <span className={logistics.electricalAnalysis.effectiveDampingFactor > 50 ? 'text-emerald-400' : 'text-red-400'}>{logistics.electricalAnalysis.effectiveDampingFactor.toFixed(0)}</span></span>
                      </div>
                      <div className="flex items-center gap-2 ml-4">
                          <span className="text-slate-400">• Voltage Drop: <span className={logistics.electricalAnalysis.voltageDropPct < 5 ? 'text-emerald-400' : 'text-red-400'}>{logistics.electricalAnalysis.voltageDropPct.toFixed(2)}%</span></span>
                      </div>
                      <div className="flex items-center gap-2 ml-6">
                          <span className="text-orange-500">↓</span>
                      </div>
                      <div className="flex items-center gap-2 ml-4">
                          <Speaker size={12} className="text-cyan-400 inline"/>
                          <span className="text-white font-bold">SPEAKERS</span>
                          <span className="text-slate-500">({logistics.totalBoxes} boxes total)</span>
                      </div>
                  </div>
              </div>

              {/* SIGNAL FLOW */}
              <div className="bg-black/40 rounded-2xl p-6 border border-cyan-500/20">
                  <div className="flex items-center gap-2 mb-4">
                      <Activity size={16} className="text-cyan-400"/>
                      <h4 className="text-sm font-bold text-cyan-400 uppercase tracking-wider">2. Signal Flow (Ruta de Audio)</h4>
                  </div>
                  <div className="font-mono text-xs text-slate-300 space-y-1 leading-relaxed bg-black/60 p-4 rounded-lg border border-white/5">
                      <div className="flex items-center gap-2">
                          <span className="text-cyan-500">┌─</span>
                          <span className="text-white font-bold">CONSOLA FOH</span>
                          <span className="text-slate-500">(DiGiCo, Avid, Yamaha, etc.)</span>
                      </div>
                      <div className="flex items-center gap-2 ml-2">
                          <span className="text-cyan-500">│</span>
                          <span className="text-slate-400">• Channels Mix → Master Bus</span>
                      </div>
                      <div className="flex items-center gap-2 ml-2">
                          <span className="text-cyan-500">↓</span>
                      </div>
                      {state.venueType === 'indoor' && state.roomDimensions && (
                          <>
                              <div className="flex items-center gap-2 bg-purple-500/10 border border-purple-500/20 rounded p-2">
                                  <span className="text-purple-500">├─</span>
                                  <span className="text-purple-400 font-bold">🎚️ ROOM EQ CORRECTION</span>
                                  <span className="text-slate-500">(Master Insert/EQ)</span>
                              </div>
                              <div className="flex items-center gap-2 ml-2 bg-purple-500/5 border-l-2 border-purple-500/20 pl-2">
                                  <span className="text-purple-400">│</span>
                                  <span className="text-slate-400">• Corrige problemas de SALA (modos, RT60)</span>
                              </div>
                              {acousticAnalysis.roomEQCorrection && acousticAnalysis.roomEQCorrection.points.slice(0, 3).map((point, i) => (
                                  <div key={i} className="flex items-center gap-2 ml-2 bg-purple-500/5 border-l-2 border-purple-500/20 pl-2">
                                      <span className="text-purple-400">│</span>
                                      <span className="text-slate-400 text-[10px]">• {point.filterType} @ {point.frequency.toFixed(0)}Hz {point.gain !== 0 ? `${point.gain.toFixed(1)}dB` : ''}</span>
                                  </div>
                              ))}
                              <div className="flex items-center gap-2 ml-2">
                                  <span className="text-cyan-500">↓</span>
                              </div>
                          </>
                      )}
                      <div className="flex items-center gap-2">
                          <span className="text-cyan-500">├─</span>
                          <span className="text-white font-bold">MATRIX OUTPUTS</span>
                          <span className="text-slate-500">(Separados por zona)</span>
                      </div>
                      <div className="flex items-center gap-2 ml-2">
                          <span className="text-cyan-500">│</span>
                          <span className="text-slate-400">• Output 1 → Main PA {state.mainPASetup === 'stereo' ? 'Left' : 'Mono'}</span>
                      </div>
                      {state.mainPASetup === 'stereo' && (
                          <div className="flex items-center gap-2 ml-2">
                              <span className="text-cyan-500">│</span>
                              <span className="text-slate-400">• Output 2 → Main PA Right</span>
                          </div>
                      )}
                      {state.towers.map((tower, i) => (
                          <div key={i} className="flex items-center gap-2 ml-2">
                              <span className="text-cyan-500">│</span>
                              <span className="text-slate-400">• Output {(state.mainPASetup === 'stereo' ? 2 : 1) + i + 1} → Delay Tower "{tower.id}"</span>
                          </div>
                      ))}
                      <div className="flex items-center gap-2 ml-2">
                          <span className="text-cyan-500">│</span>
                          <span className="text-slate-400">• Output {(state.mainPASetup === 'stereo' ? 2 : 1) + state.towers.length + 1} → Subs</span>
                      </div>
                      <div className="flex items-center gap-2 ml-2">
                          <span className="text-cyan-500">↓</span>
                      </div>
                      <div className="flex items-center gap-2">
                          <span className="text-cyan-500">├─</span>
                          <span className="text-white font-bold">DRIVE PROCESSOR / DSP</span>
                          <span className="text-slate-500">({state.fohConfig.driveProcessor || 'Lake LM44'})</span>
                      </div>
                      <div className="flex items-center gap-2 ml-2">
                          <span className="text-cyan-500">│</span>
                      </div>

                      {/* Main PA Processing */}
                      <div className="flex items-center gap-2 bg-emerald-500/10 border border-emerald-500/20 rounded p-2">
                          <span className="text-emerald-500">├─</span>
                          <span className="text-emerald-400 font-bold">Input 1 (Main PA - {state.targetDistance}m)</span>
                      </div>
                      <div className="flex items-center gap-2 ml-2 bg-emerald-500/5 border-l-2 border-emerald-500/20 pl-2">
                          <span className="text-emerald-400">│</span>
                          <span className="text-slate-400 text-[10px]">├─ 📊 ATMOSPHERIC EQ (compensa pérdida de aire)</span>
                      </div>
                      {acousticAnalysis.frequencyResponse.slice(-3).map((point, i) => (
                          <div key={i} className="flex items-center gap-2 ml-2 bg-emerald-500/5 border-l-2 border-emerald-500/20 pl-2">
                              <span className="text-emerald-400">│</span>
                              <span className="text-slate-400 text-[10px]">│  • {point.freq >= 1000 ? `${point.freq/1000}kHz` : `${point.freq}Hz`}: {point.airLoss > 0 ? `+${Math.abs(point.airLoss).toFixed(1)}dB` : `${point.airLoss.toFixed(1)}dB`}</span>
                          </div>
                      ))}
                      <div className="flex items-center gap-2 ml-2 bg-emerald-500/5 border-l-2 border-emerald-500/20 pl-2">
                          <span className="text-emerald-400">│</span>
                          <span className="text-slate-400 text-[10px]">├─ ⏱️ Delay: 0ms (referencia)</span>
                      </div>
                      <div className="flex items-center gap-2 ml-2 bg-emerald-500/5 border-l-2 border-emerald-500/20 pl-2">
                          <span className="text-emerald-400">│</span>
                          <span className="text-slate-400 text-[10px]">├─ 🔊 Gain: 0dB</span>
                      </div>
                      <div className="flex items-center gap-2 ml-2 bg-emerald-500/5 border-l-2 border-emerald-500/20 pl-2">
                          <span className="text-emerald-400">│</span>
                          <span className="text-slate-400 text-[10px]">└─ Output → Amp → Main PA</span>
                      </div>
                      <div className="flex items-center gap-2 ml-2">
                          <span className="text-cyan-500">│</span>
                      </div>

                      {/* Delay Towers Processing */}
                      {state.towers.map((tower, idx) => {
                          const towerDist = toMeters(tower.distance, tower.distanceUnit);
                          const delayMs = ((towerDist - state.targetDistance) / 343) * 1000;
                          return (
                              <React.Fragment key={idx}>
                                  <div className="flex items-center gap-2 bg-blue-500/10 border border-blue-500/20 rounded p-2">
                                      <span className="text-blue-500">├─</span>
                                      <span className="text-blue-400 font-bold">Input {idx + 2} (Delay "{tower.id}" - {towerDist.toFixed(0)}m)</span>
                                  </div>
                                  <div className="flex items-center gap-2 ml-2 bg-blue-500/5 border-l-2 border-blue-500/20 pl-2">
                                      <span className="text-blue-400">│</span>
                                      <span className="text-slate-400 text-[10px]">├─ 📊 ATMOSPHERIC EQ (MÁS boost que Main PA)</span>
                                  </div>
                                  <div className="flex items-center gap-2 ml-2 bg-blue-500/5 border-l-2 border-blue-500/20 pl-2">
                                      <span className="text-blue-400">│</span>
                                      <span className="text-slate-400 text-[10px]">│  • ~{((Math.abs(acousticAnalysis.frequencyResponse[acousticAnalysis.frequencyResponse.length-1].airLoss) * (towerDist/state.targetDistance))).toFixed(1)}dB más @ HF</span>
                                  </div>
                                  <div className="flex items-center gap-2 ml-2 bg-blue-500/5 border-l-2 border-blue-500/20 pl-2">
                                      <span className="text-blue-400">│</span>
                                      <span className="text-slate-400 text-[10px]">├─ ⏱️ Delay: {delayMs > 0 ? `${delayMs.toFixed(1)}ms` : '0ms'}</span>
                                  </div>
                                  <div className="flex items-center gap-2 ml-2 bg-blue-500/5 border-l-2 border-blue-500/20 pl-2">
                                      <span className="text-blue-400">│</span>
                                      <span className="text-slate-400 text-[10px]">├─ 🔊 Gain: {tower.level || 0}dB</span>
                                  </div>
                                  <div className="flex items-center gap-2 ml-2 bg-blue-500/5 border-l-2 border-blue-500/20 pl-2">
                                      <span className="text-blue-400">│</span>
                                      <span className="text-slate-400 text-[10px]">└─ Output → Amp → Delay Tower</span>
                                  </div>
                                  <div className="flex items-center gap-2 ml-2">
                                      <span className="text-cyan-500">│</span>
                                  </div>
                              </React.Fragment>
                          );
                      })}

                      {/* Subs Processing */}
                      <div className="flex items-center gap-2 bg-red-500/10 border border-red-500/20 rounded p-2">
                          <span className="text-red-500">└─</span>
                          <span className="text-red-400 font-bold">Input {state.towers.length + 2} (Subs)</span>
                      </div>
                      <div className="flex items-center gap-2 ml-4 bg-red-500/5 border-l-2 border-red-500/20 pl-2">
                          <span className="text-red-400">│</span>
                          <span className="text-slate-400 text-[10px]">├─ 🎚️ HPF @ {state.crossoverFreq - 10}Hz (protection)</span>
                      </div>
                      <div className="flex items-center gap-2 ml-4 bg-red-500/5 border-l-2 border-red-500/20 pl-2">
                          <span className="text-red-400">│</span>
                          <span className="text-slate-400 text-[10px]">├─ ⏱️ Delay: {acousticAnalysis.phaseAlignment.recommendedSubDelay.toFixed(2)}ms (phase align @ {state.crossoverFreq}Hz)</span>
                      </div>
                      <div className="flex items-center gap-2 ml-4 bg-red-500/5 border-l-2 border-red-500/20 pl-2">
                          <span className="text-red-400">│</span>
                          <span className="text-slate-400 text-[10px]">├─ 🔄 Polarity: {acousticAnalysis.phaseAlignment.recommendedPolarity}</span>
                      </div>
                      <div className="flex items-center gap-2 ml-4 bg-red-500/5 border-l-2 border-red-500/20 pl-2">
                          <span className="text-red-400">│</span>
                          <span className="text-slate-400 text-[10px]">└─ Output → Amp → Subs</span>
                      </div>
                      <div className="flex items-center gap-2 ml-6 mt-2">
                          <span className="text-cyan-500">↓</span>
                      </div>
                      <div className="flex items-center gap-2 ml-4">
                          <Speaker size={12} className="text-cyan-400 inline"/>
                          <span className="text-white font-bold">SPEAKERS</span>
                          <span className="text-slate-500">→ Audiencia</span>
                      </div>
                  </div>
              </div>

              {/* KEY CONCEPTS */}
              <div className="bg-gradient-to-r from-blue-500/10 to-purple-500/10 rounded-xl p-4 border border-blue-500/20">
                  <div className="flex items-center gap-2 mb-3">
                      <Microscope size={14} className="text-blue-400"/>
                      <h4 className="text-xs font-bold text-blue-400 uppercase">Conceptos Clave</h4>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
                      <div className="bg-black/40 rounded-lg p-3 border border-purple-500/10">
                          <div className="text-purple-400 font-bold mb-1">🎚️ Room EQ (Consola - Master)</div>
                          <div className="text-slate-400">Corrige problemas de la SALA (modos, RT60). Aplica a TODO por igual. Solo CUTS.</div>
                      </div>
                      <div className="bg-black/40 rounded-lg p-3 border border-emerald-500/10">
                          <div className="text-emerald-400 font-bold mb-1">📊 Atmospheric EQ (DSP - Per Tower)</div>
                          <div className="text-slate-400">Compensa pérdida por DISTANCIA. Diferente para cada torre. Solo HF boosts.</div>
                      </div>
                      <div className="bg-black/40 rounded-lg p-3 border border-blue-500/10">
                          <div className="text-blue-400 font-bold mb-1">⏱️ Delay Alignment (DSP)</div>
                          <div className="text-slate-400">Alinea tiempo de arribo. Delay Tower debe llegar simultáneo con Main PA.</div>
                      </div>
                      <div className="bg-black/40 rounded-lg p-3 border border-red-500/10">
                          <div className="text-red-400 font-bold mb-1">🔄 Phase Alignment (DSP - Subs)</div>
                          <div className="text-slate-400">Alinea fase en crossover. Evita cancelación entre Main PA y Subs.</div>
                      </div>
                  </div>
              </div>

              <div className="text-center text-[10px] text-slate-500 bg-black/20 rounded-lg p-3 border border-white/5">
                  💡 <span className="font-bold">Regla de oro:</span> SALA = CONSOLA (una vez) | AIRE = DSP (diferente por torre)
              </div>
          </div>
      </div>

      {/* 5. NEW: AUTOMATED PATCH LIST */}
      <div className="bg-slate-900/40 backdrop-blur-xl rounded-3xl border border-white/10 overflow-hidden shadow-2xl p-8">
          <div className="flex items-center justify-between mb-6 border-b border-white/5 pb-4">
              <div className="flex items-center gap-3">
                  <div className="bg-blue-500/20 p-2 rounded-lg text-blue-400"><List size={18}/></div>
                  <div>
                      <h3 className="text-lg font-bold text-white">Patch & Routing</h3>
                      <p className="text-xs text-slate-500 uppercase font-bold">Lista Automática de Amplificación</p>
                  </div>
              </div>
              <HelpTrigger topic="RES_PATCH" onOpen={onOpenHelp} />
          </div>
          <div className="overflow-x-auto max-h-96 custom-scrollbar">
              <table className="w-full text-left">
                  <thead className="bg-black/40 text-slate-400 text-[10px] uppercase tracking-widest font-bold sticky top-0">
                      <tr>
                          <th className="px-6 py-3">Zona</th>
                          <th className="px-6 py-3">Amplificador</th>
                          <th className="px-6 py-3">Canal</th>
                          <th className="px-6 py-3">Carga (Device)</th>
                      </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5 text-sm">
                      {logistics.patchList.map((p) => (
                          <tr key={p.id} className="hover:bg-white/5">
                              <td className="px-6 py-3 text-slate-300 font-medium">{p.zone}</td>
                              <td className="px-6 py-3 text-cyan-400 font-mono font-bold">{p.ampId}</td>
                              <td className="px-6 py-3 text-white font-mono bg-white/5">{p.channel}</td>
                              <td className="px-6 py-3 text-slate-400">{p.device}</td>
                          </tr>
                      ))}
                  </tbody>
              </table>
          </div>
      </div>

    </div>
  );

};
