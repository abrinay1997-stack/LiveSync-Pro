import React from 'react';
import { Sparkles, Calculator, Waves, AudioWaveform, Mic2, Sliders, Ruler, Zap, ShieldCheck, Box, Settings, Speaker, CheckCircle2, Plus, Trash2, LayoutTemplate, Home, ScanLine, CheckSquare, Network, Activity, Cpu, Cable, ArrowLeft, Info, ExternalLink } from 'lucide-react';
import { AppState, Tab, DelayTower, MonitorConfig } from '../../types';
// speakerSelectValue: muestra el modelo resuelto aunque el proyecto guarde un nombre
// antiguo ('L-Acoustics K2'); el valor que se guarda sigue siendo `${marca} ${nombre}`.
import { SPEAKER_MODELS, MONITOR_MODELS, AMPLIFIER_MODELS, speakerSelectValue } from '../../constants';
import { EnvironmentalControls } from '../EnvironmentalControls';
import { AccordionSection, InputGroup, StyledInput, StyledSelect } from '../UILib';
import { SplayEditor } from '../SplayEditor';
import { HelpTrigger, HelpTopicKey } from '../HelpSystem';

interface ConfigurationViewProps {
  activeProject: { name: string };
  state: AppState;
  activeTab: Tab;
  openSections: string[];
  splayCount: number;
  splayMismatch: boolean;
  onSetActiveTab: (tab: Tab) => void;
  onToggleSection: (section: string) => void;
  onOpenHelp: (topic: HelpTopicKey) => void;
  onUpdateState: (updates: Partial<AppState>) => void;
  onUpdateRoom: (updates: Partial<AppState['roomDimensions']>) => void;
  onUpdateNetwork: (updates: Partial<AppState['networkConfig']>) => void;
  onUpdateFoh: (updates: Partial<AppState['fohConfig']>) => void;
  onUpdateFrontFill: (updates: Partial<AppState['frontFill']>) => void;
  onUpdateOutFill: (updates: Partial<AppState['outFill']>) => void;
  onUpdateMonitors: (updates: Partial<MonitorConfig>) => void;
  onApplySplayPreset: (type: 'J' | 'Arc' | 'Linear') => void;
  onApplyTargetPreset: (type: 'corp' | 'concert' | 'festival') => void;
  onAddTower: (e: React.MouseEvent) => void;
  onRemoveTower: (index: number) => void;
  onUpdateTower: (index: number, updates: Partial<DelayTower>) => void;
  onCalculate: () => void;
  /** Cálculo en curso (Web Worker del motor): deshabilita el botón. */
  calculating?: boolean;
  /** Abre el asistente de configuración guiada (si no se pasa, no se muestra el acceso). */
  onOpenWizard?: () => void;
}

export const ConfigurationView: React.FC<ConfigurationViewProps> = ({
  activeProject,
  state,
  activeTab,
  openSections,
  splayCount,
  splayMismatch,
  onSetActiveTab,
  onToggleSection,
  onOpenHelp,
  onUpdateState,
  onUpdateRoom,
  onUpdateNetwork,
  onUpdateFoh,
  onUpdateFrontFill,
  onUpdateOutFill,
  onUpdateMonitors,
  onApplySplayPreset,
  onApplyTargetPreset,
  onAddTower,
  onRemoveTower,
  onUpdateTower,
  onCalculate,
  calculating = false,
  onOpenWizard,
}) => {
  // Aliases for convenience
  const actions = { updateProjectData: onUpdateState };
  const setActiveTab = onSetActiveTab;
  const toggleSection = onToggleSection;
  const openHelp = onOpenHelp;
  const updateRoom = onUpdateRoom;
  const updateNetwork = onUpdateNetwork;
  const updateFoh = onUpdateFoh;
  const updateFrontFill = onUpdateFrontFill;
  const updateOutFill = onUpdateOutFill;
  const updateMonitors = onUpdateMonitors;
  const applySplayPreset = onApplySplayPreset;
  const applyTargetPreset = onApplyTargetPreset;
  const addTower = onAddTower;
  const removeTower = onRemoveTower;
  const updateTower = onUpdateTower;
  const calculate = onCalculate;

  return (
    <div className="animate-in fade-in slide-in-from-bottom-4 duration-700 px-4 md:px-0">
      <div className="text-center mb-12 md:mb-16">
        <h2 className="text-3xl md:text-5xl font-bold text-white mb-4 md:mb-6 drop-shadow-2xl tracking-tight">Configuración del Sistema</h2>
        <p className="text-slate-400 max-w-lg mx-auto text-sm md:text-lg font-light leading-relaxed">
           Proyecto: <span className="text-white font-bold">{activeProject.name}</span>. Define los parámetros acústicos y mecánicos.
        </p>
        {onOpenWizard && (
          <button
            onClick={onOpenWizard}
            className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-full border border-cyan-500/30 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-200 text-xs font-bold transition-colors"
          >
            <Sparkles size={14} /> Configurar con asistencia de IA
          </button>
        )}
      </div>

      <AccordionSection id="env" title="Entorno y Atmósfera" subTitle="Condiciones climáticas y físicas" icon={<Waves size={24} />} isOpen={openSections.includes('env')} onToggle={() => toggleSection('env')} onOpenHelp={() => openHelp('ENV_BASIC')}>
        <div>
           <EnvironmentalControls state={state} onChange={actions.updateProjectData} activeTab={activeTab} setActiveTab={setActiveTab} onOpenHelp={openHelp}/>
           {activeTab === Tab.VENUE && (
              <div className="mt-8 border-t border-white/5 pt-6 animate-in fade-in">
                  <div className="flex items-center gap-2 text-cyan-400 font-bold uppercase text-xs tracking-widest mb-4"><LayoutTemplate size={14}/> Layout del Escenario</div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      <InputGroup label="Tipo de Escenario">
                          <StyledSelect value={state.stageLayout} onChange={(e) => actions.updateProjectData({ stageLayout: e.target.value as any })}>
                              <option value="proscenium" className="bg-slate-900 text-slate-200">Proscenium (Estándar Frontal)</option>
                              <option value="arena_360" className="bg-slate-900 text-slate-200">Arena 360° (N/S/E/W)</option>
                              <option value="circular" className="bg-slate-900 text-slate-200">Teatro Circular / In-the-Round</option>
                              <option value="thrust" className="bg-slate-900 text-slate-200">Thrust (Pasarela en T)</option>
                              <option value="traverse" className="bg-slate-900 text-slate-200">Traverse (Pasarela Central)</option>
                          </StyledSelect>
                      </InputGroup>
                      <div className="bg-white/5 p-4 rounded-xl border border-white/5 text-[10px] text-slate-400 leading-relaxed flex items-center">
                          {state.stageLayout === 'proscenium' && "Configuración clásica. PA Izquierda/Derecha o Centro."}
                          {state.stageLayout === 'arena_360' && "Calcula logística para 4 arreglos principales cubriendo 360 grados."}
                          {state.stageLayout === 'circular' && "Escenario central. Arreglos cluster central o 4 caras."}
                          {state.stageLayout === 'thrust' && "Escenario con extensión. Requiere PA Frontal + Side Fills dedicados."}
                          {state.stageLayout === 'traverse' && "Público enfrentado. Arreglos laterales L/R por zona."}
                      </div>
                  </div>
              </div>
           )}
           {state.venueType === 'indoor' && activeTab === Tab.VENUE && (
              <div className="mt-8 border-t border-white/5 pt-6 animate-in fade-in">
                  <div className="flex items-center gap-2 text-purple-400 font-bold uppercase text-xs tracking-widest mb-4"><Home size={14}/> Acústica de Sala (RT60)</div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div className="space-y-2"><label className="text-[10px] text-slate-500 uppercase font-bold">Dimensiones (m)</label><div className="flex gap-2"><StyledInput placeholder="L" type="number" value={state.roomDimensions?.length} onChange={(e) => updateRoom({length: parseFloat(e.target.value)})} /><StyledInput placeholder="W" type="number" value={state.roomDimensions?.width} onChange={(e) => updateRoom({width: parseFloat(e.target.value)})} /><StyledInput placeholder="H" type="number" value={state.roomDimensions?.height} onChange={(e) => updateRoom({height: parseFloat(e.target.value)})} /></div></div>
                      <div className="space-y-2"><label className="text-[10px] text-slate-500 uppercase font-bold">Paredes</label><StyledSelect value={state.roomDimensions?.wallMaterial} onChange={(e) => updateRoom({wallMaterial: e.target.value as any})}><option value="concrete" className="bg-slate-900 text-slate-200">Concreto</option><option value="brick" className="bg-slate-900 text-slate-200">Ladrillo</option><option value="drywall" className="bg-slate-900 text-slate-200">Drywall / Pladur</option><option value="wood" className="bg-slate-900 text-slate-200">Madera</option><option value="curtain" className="bg-slate-900 text-slate-200">Cortinaje Pesado</option></StyledSelect></div>
                      <div className="space-y-2"><label className="text-[10px] text-slate-500 uppercase font-bold">Techo</label><StyledSelect value={state.roomDimensions?.ceilingMaterial} onChange={(e) => updateRoom({ceilingMaterial: e.target.value as any})}><option value="concrete" className="bg-slate-900 text-slate-200">Concreto</option><option value="acoustic_tile" className="bg-slate-900 text-slate-200">Cielo Acústico</option><option value="metal" className="bg-slate-900 text-slate-200">Metal / Estructura</option><option value="wood" className="bg-slate-900 text-slate-200">Madera</option></StyledSelect></div>
                  </div>

                  {/* RT60 Field Measurement Override */}
                  <div className="mt-6 p-4 bg-cyan-500/5 border border-cyan-500/20 rounded-xl">
                      <div className="flex items-start gap-3 mb-4">
                          <input
                              type="checkbox"
                              id="useFieldRT60"
                              checked={state.roomDimensions?.useFieldMeasuredRT60 || false}
                              onChange={(e) => updateRoom({ useFieldMeasuredRT60: e.target.checked })}
                              className="mt-1 w-4 h-4 text-cyan-500 bg-slate-900 border-slate-600 rounded focus:ring-cyan-500 focus:ring-2"
                          />
                          <div className="flex-1">
                              <label htmlFor="useFieldRT60" className="text-xs font-bold text-cyan-300 uppercase tracking-wide cursor-pointer">
                                  Usar RT60 Medido en Campo
                              </label>
                              <p className="text-[10px] text-slate-400 mt-1 leading-relaxed">
                                  Anula el cálculo teórico (Sabine/Eyring) con tu medición real usando SMAART, REW, o método del globo (ISO 3382)
                              </p>
                          </div>
                          <HelpTrigger topic="ENV_BASIC" onOpen={openHelp} />
                      </div>

                      {state.roomDimensions?.useFieldMeasuredRT60 && (
                          <div className="space-y-3 animate-in fade-in slide-in-from-top-2">
                              <div className="space-y-2">
                                  <label className="text-[10px] text-slate-500 uppercase font-bold flex items-center gap-2">
                                      <Mic2 size={12} className="text-cyan-400" />
                                      RT60 @ 1kHz (segundos)
                                  </label>
                                  <StyledInput
                                      type="number"
                                      step="0.01"
                                      min="0"
                                      max="10"
                                      placeholder="ej. 1.35"
                                      value={state.roomDimensions?.fieldRT60 || ''}
                                      onChange={(e) => updateRoom({ fieldRT60: parseFloat(e.target.value) || 0 })}
                                  />
                              </div>

                              <div className="text-[9px] text-slate-500 bg-black/20 p-3 rounded-lg border border-white/5">
                                  <p className="font-bold text-slate-400 mb-1 uppercase tracking-wider">💡 Cómo medir:</p>
                                  <ul className="space-y-1 ml-3">
                                      <li>• <strong>SMAART/REW:</strong> Impulse Response → Leer RT60 @ 1kHz</li>
                                      <li>• <strong>Globo:</strong> Explotar globo de 30cm a 2-3m altura → Analizar decaimiento -60dB</li>
                                      <li>• <strong>Clap/Pistola:</strong> Aplauso fuerte → Medir tiempo de caída de 60dB</li>
                                  </ul>
                                  <p className="mt-2 text-cyan-400/80">📍 Medir desde posición FOH para mejores resultados</p>
                              </div>
                          </div>
                      )}
                  </div>
              </div>
           )}
        </div>
      </AccordionSection>

      <AccordionSection id="main" title="Sistema Principal (PA)" subTitle="Arreglos principales y posicionamiento" icon={<AudioWaveform size={24} />} isOpen={openSections.includes('main')} onToggle={() => toggleSection('main')} onOpenHelp={() => openHelp('SYS_MAIN')}>
         <div className="space-y-8 md:space-y-10">
           <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-10">
             <InputGroup label="Configuración" icon={<Settings size={14}/>}>
               <StyledSelect value={state.mainPASetup} onChange={(e) => actions.updateProjectData({ mainPASetup: e.target.value as any })}>
                 <option value="stereo" className="bg-slate-900 text-slate-200">Stereo (L/R Arrays)</option>
                 <option value="mono" className="bg-slate-900 text-slate-200">Mono / Center Array</option>
               </StyledSelect>
             </InputGroup>
             <InputGroup label="Modelo Main (Top)" icon={<Box size={14}/>}>
                <StyledSelect value={speakerSelectValue(state.paModel)} onChange={(e) => actions.updateProjectData({ paModel: e.target.value })}>
                {Object.keys(SPEAKER_MODELS).map(brand => ( <optgroup label={brand} key={brand} className="bg-slate-900 text-slate-400 font-bold">{SPEAKER_MODELS[brand].filter(m => m.category === 'top').map(m => (<option key={m.name} value={`${brand} ${m.name}`} className="bg-slate-900 text-slate-200 font-normal">{m.name}</option>))}</optgroup>))}
               </StyledSelect>
             </InputGroup>
           </div>
           <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8">
             <InputGroup label="Cajas Main por Lado"><StyledInput type="number" min="1" max="24" step="1" value={state.paBoxCount} onChange={e => actions.updateProjectData({paBoxCount: parseInt(e.target.value) || 0})} /></InputGroup>
             <InputGroup label="Altura Array (m)"><StyledInput type="number" step="0.1" value={state.paHeight} onChange={e => actions.updateProjectData({paHeight: parseFloat(e.target.value)})} /></InputGroup>
             <InputGroup label="Ancho Escenario (m)"><StyledInput type="number" step="0.5" value={state.stageWidth} onChange={e => actions.updateProjectData({stageWidth: parseFloat(e.target.value)})} /></InputGroup>
          </div>

          {/* SUBWOOFERS */}
          <div className="p-4 md:p-6 bg-slate-900/50 border border-purple-500/20 rounded-2xl backdrop-blur-sm">
            <div className="flex items-center gap-3 mb-6 border-b border-white/5 pb-2">
               <div className="p-2 bg-purple-500/20 rounded-lg text-purple-400"><Speaker size={16}/></div>
               <h4 className="text-xs font-bold uppercase text-slate-300 tracking-widest">Subwoofer Array Designer</h4>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8">
               <div className="md:col-span-1">
                 <InputGroup label="Modelo de Subwoofer"><StyledSelect value={speakerSelectValue(state.subModel)} onChange={(e) => actions.updateProjectData({ subModel: e.target.value })}>{Object.keys(SPEAKER_MODELS).map(brand => ( <optgroup label={brand} key={brand} className="bg-slate-900 text-slate-400 font-bold">{SPEAKER_MODELS[brand].filter(m => m.category === 'sub').map(m => (<option key={m.name} value={`${brand} ${m.name}`} className="bg-slate-900 text-slate-200 font-normal">{m.name}</option>))}</optgroup>))}</StyledSelect></InputGroup>
               </div>
               <InputGroup label="Topología / Modo"><StyledSelect value={state.subArrayMode} onChange={(e) => actions.updateProjectData({ subArrayMode: e.target.value as any })}><option value="omni" className="bg-slate-900 text-slate-200">Omnidireccional (Estándar)</option><option value="cardioid" className="bg-slate-900 text-slate-200">Cardioide Invertido (CSA)</option><option value="end-fire" className="bg-slate-900 text-slate-200">End-Fire Line</option></StyledSelect></InputGroup>
               <InputGroup label="Cantidad Total Subs"><StyledInput type="number" min="0" max="64" step="1" value={state.subBoxCount} onChange={e => actions.updateProjectData({subBoxCount: parseInt(e.target.value) || 0})} /></InputGroup>
            </div>
          </div>

          {/* FILLS & COVERAGE */}
          <div className="p-4 md:p-6 bg-slate-900/50 border border-orange-500/20 rounded-2xl backdrop-blur-sm">
            <div className="flex items-center gap-3 mb-6 border-b border-white/5 pb-2">
               <div className="p-2 bg-orange-500/20 rounded-lg text-orange-400"><ScanLine size={16}/></div>
               <h4 className="text-xs font-bold uppercase text-slate-300 tracking-widest">Frontfills & Outfills</h4>
            </div>
            <div className="space-y-6">
               {/* Frontfills */}
               <div className="flex flex-col md:flex-row gap-4 items-start md:items-end">
                   <label className="flex items-center gap-3 cursor-pointer min-w-[150px]">
                     <div className={`w-5 h-5 rounded border flex items-center justify-center transition-all ${state.frontFill?.enabled ? 'bg-orange-500 border-orange-500' : 'bg-transparent border-slate-600'}`}>
                           {state.frontFill?.enabled && <CheckCircle2 size={14} className="text-black"/>}
                       </div>
                       <input type="checkbox" checked={state.frontFill?.enabled} onChange={e => updateFrontFill({ enabled: e.target.checked })} className="hidden" />
                       <span className={`text-sm font-bold uppercase ${state.frontFill?.enabled ? 'text-white' : 'text-slate-500'}`}>Frontfills</span>
                   </label>
                   {state.frontFill?.enabled && (
                       <div className="flex-1 grid grid-cols-3 gap-4 w-full">
                           <div className="col-span-3"><InputGroup label="Modelo"><StyledSelect value={speakerSelectValue(state.frontFill?.model)} onChange={e => updateFrontFill({ model: e.target.value })} className="!py-2 !text-xs">{Object.keys(SPEAKER_MODELS).map(brand => ( <optgroup label={brand} key={brand} className="bg-slate-900 text-slate-400 font-bold">{SPEAKER_MODELS[brand].filter(m => m.category === 'top').map(m => (<option key={m.name} value={`${brand} ${m.name}`} className="bg-slate-900 text-slate-200 font-normal">{m.name}</option>))}</optgroup>))}</StyledSelect></InputGroup></div>
                           <div className="col-span-3"><InputGroup label="Cantidad"><StyledInput type="number" step="1" value={state.frontFill?.count} onChange={e => updateFrontFill({ count: parseInt(e.target.value) })} className="!py-2 !text-xs" /></InputGroup></div>
                           <div className="col-span-3"><InputGroup label="Separación (m)"><StyledInput type="number" step="0.5" value={state.frontFill?.spacing} onChange={e => updateFrontFill({ spacing: parseFloat(e.target.value) })} className="!py-2 !text-xs" /></InputGroup></div>
                       </div>
                   )}
               </div>
               {/* Outfills */}
                <div className="flex flex-col md:flex-row gap-4 items-start md:items-end">
                   <label className="flex items-center gap-3 cursor-pointer min-w-[150px]">
                       <div className={`w-5 h-5 rounded border flex items-center justify-center transition-all ${state.outFill?.enabled ? 'bg-orange-500 border-orange-500' : 'bg-transparent border-slate-600'}`}>
                           {state.outFill?.enabled && <CheckCircle2 size={14} className="text-black"/>}
                       </div>
                       <input type="checkbox" checked={state.outFill?.enabled} onChange={e => updateOutFill({ enabled: e.target.checked })} className="hidden" />
                       <span className={`text-sm font-bold uppercase ${state.outFill?.enabled ? 'text-white' : 'text-slate-500'}`}>Outfills / Side PA</span>
                   </label>
                   {state.outFill?.enabled && (
                       <div className="flex-1 grid grid-cols-2 gap-4 w-full">
                           <div className="col-span-3"><InputGroup label="Modelo"><StyledSelect value={speakerSelectValue(state.outFill?.model)} onChange={e => updateOutFill({ model: e.target.value })} className="!py-2 !text-xs">{Object.keys(SPEAKER_MODELS).map(brand => ( <optgroup label={brand} key={brand} className="bg-slate-900 text-slate-400 font-bold">{SPEAKER_MODELS[brand].filter(m => m.category === 'top').map(m => (<option key={m.name} value={`${brand} ${m.name}`} className="bg-slate-900 text-slate-200 font-normal">{m.name}</option>))}</optgroup>))}</StyledSelect></InputGroup></div>
                           <div className="col-span-3"><InputGroup label="Cajas por Lado"><StyledInput type="number" step="1" value={state.outFill?.count} onChange={e => updateOutFill({ count: parseInt(e.target.value) })} className="!py-2 !text-xs" /></InputGroup></div>
                       </div>
                   )}
               </div>
            </div>
          </div>

          <InputGroup label="Ángulos de Separación (Splay)" error={splayMismatch ? `Cajas: ${state.paBoxCount} vs Ángulos: ${splayCount}` : undefined}>
            <div className="flex justify-between items-center mb-2"><div className="flex items-center gap-2"><span className="hidden md:inline"></span></div><HelpTrigger topic="SYS_SPLAY" onOpen={openHelp} /></div>
            <SplayEditor
               boxCount={state.paBoxCount}
               value={state.splayAngles}
               onChange={(val) => actions.updateProjectData({ splayAngles: val })}
            />
            <div className="flex flex-wrap items-center gap-2 mt-2"><span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">Presets Rápidos:</span><button onClick={() => applySplayPreset('Linear')} className="text-[10px] bg-white/5 hover:bg-white/10 border border-white/10 px-2 py-1 rounded text-slate-400 hover:text-white transition-colors">0° (Tiro Largo)</button><button onClick={() => applySplayPreset('J')} className="text-[10px] bg-white/5 hover:bg-white/10 border border-white/10 px-2 py-1 rounded text-slate-400 hover:text-white transition-colors">J-Shape</button><button onClick={() => applySplayPreset('Arc')} className="text-[10px] bg-white/5 hover:bg-white/10 border border-white/10 px-2 py-1 rounded text-slate-400 hover:text-white transition-colors">Arco Constante</button></div>
          </InputGroup>
         </div>
      </AccordionSection>

      <AccordionSection id="monitors" title="Monitores y Escenario (Stage World)" subTitle="Wedges, Sidefills e IEMs" icon={<Mic2 size={24} />} isOpen={openSections.includes('monitors')} onToggle={() => toggleSection('monitors')} onOpenHelp={() => openHelp('STAGE_MONITORS')}>
          <div className="space-y-6">
              <div className="flex flex-col md:flex-row gap-4 items-start md:items-end">
                   <label className="flex items-center gap-3 cursor-pointer min-w-[150px]">
                      <div className={`w-5 h-5 rounded border flex items-center justify-center transition-all ${state.monitorConfig.wedges.enabled ? 'bg-purple-500 border-purple-500' : 'bg-transparent border-slate-600'}`}>
                          {state.monitorConfig.wedges.enabled && <CheckCircle2 size={14} className="text-black"/>}
                      </div>
                      <input type="checkbox" checked={state.monitorConfig.wedges.enabled} onChange={e => updateMonitors({ wedges: { ...state.monitorConfig.wedges, enabled: e.target.checked } })} className="hidden" />
                      <span className={`text-sm font-bold uppercase ${state.monitorConfig.wedges.enabled ? 'text-white' : 'text-slate-500'}`}>Pisos (Wedges)</span>
                   </label>
                  {state.monitorConfig.wedges.enabled && (
                      <div className="flex-1 grid grid-cols-1 md:grid-cols-3 gap-4 w-full">
                          <div className="md:col-span-1"><InputGroup label="Modelo"><StyledSelect value={speakerSelectValue(state.monitorConfig.wedges.model, 'monitors')} onChange={e => updateMonitors({ wedges: { ...state.monitorConfig.wedges, model: e.target.value } })} className="!py-2 !text-xs">{Object.keys(MONITOR_MODELS).map(brand => ( <optgroup label={brand} key={brand} className="bg-slate-900 text-slate-400 font-bold">{MONITOR_MODELS[brand].map(m => (<option key={m.name} value={`${brand} ${m.name}`} className="bg-slate-900 text-slate-200 font-normal">{m.name}</option>))}</optgroup>))}</StyledSelect></InputGroup></div>
                          <div className="md:col-span-1"><InputGroup label="Cantidad Total"><StyledInput type="number" step="1" value={state.monitorConfig.wedges.count} onChange={e => updateMonitors({ wedges: { ...state.monitorConfig.wedges, count: parseInt(e.target.value) } })} className="!py-2 !text-xs" /></InputGroup></div>
                          <div className="md:col-span-1"><InputGroup label="Mezclas"><StyledInput type="number" step="1" value={state.monitorConfig.wedges.mixes} onChange={e => updateMonitors({ wedges: { ...state.monitorConfig.wedges, mixes: parseInt(e.target.value) } })} className="!py-2 !text-xs" /></InputGroup></div>
                      </div>
                  )}
              </div>
              <div className="flex flex-col md:flex-row gap-4 items-start md:items-end border-t border-white/5 pt-4">
                  <label className="flex items-center gap-3 cursor-pointer min-w-[150px]">
                      <div className={`w-5 h-5 rounded border flex items-center justify-center transition-all ${state.monitorConfig.sidefills.enabled ? 'bg-purple-500 border-purple-500' : 'bg-transparent border-slate-600'}`}>
                          {state.monitorConfig.sidefills.enabled && <CheckCircle2 size={14} className="text-black"/>}
                      </div>
                      <input type="checkbox" checked={state.monitorConfig.sidefills.enabled} onChange={e => updateMonitors({ sidefills: { ...state.monitorConfig.sidefills, enabled: e.target.checked } })} className="hidden" />
                      <span className={`text-sm font-bold uppercase ${state.monitorConfig.sidefills.enabled ? 'text-white' : 'text-slate-500'}`}>Sidefills</span>
                  </label>
                  {state.monitorConfig.sidefills.enabled && (
                      <div className="flex-1 grid grid-cols-1 md:grid-cols-2 gap-4 w-full">
                          <div className="md:col-span-1"><InputGroup label="Modelo"><StyledSelect value={speakerSelectValue(state.monitorConfig.sidefills.model, 'monitors')} onChange={e => updateMonitors({ sidefills: { ...state.monitorConfig.sidefills, model: e.target.value } })} className="!py-2 !text-xs">{Object.keys(MONITOR_MODELS).map(brand => ( <optgroup label={brand} key={brand} className="bg-slate-900 text-slate-400 font-bold">{MONITOR_MODELS[brand].map(m => (<option key={m.name} value={`${brand} ${m.name}`} className="bg-slate-900 text-slate-200 font-normal">{m.name}</option>))}</optgroup>))}</StyledSelect></InputGroup></div>
                          <div className="md:col-span-1"><InputGroup label="Cajas Totales (L+R)"><StyledInput type="number" step="1" value={state.monitorConfig.sidefills.count} onChange={e => updateMonitors({ sidefills: { ...state.monitorConfig.sidefills, count: parseInt(e.target.value) } })} className="!py-2 !text-xs" /></InputGroup></div>
                      </div>
                  )}
              </div>
              <div className="flex flex-col md:flex-row gap-4 items-start md:items-end border-t border-white/5 pt-4">
                  <label className="flex items-center gap-3 cursor-pointer min-w-[150px]">
                      <div className={`w-5 h-5 rounded border flex items-center justify-center transition-all ${state.monitorConfig.iems.enabled ? 'bg-purple-500 border-purple-500' : 'bg-transparent border-slate-600'}`}>
                          {state.monitorConfig.iems.enabled && <CheckCircle2 size={14} className="text-black"/>}
                      </div>
                      <input type="checkbox" checked={state.monitorConfig.iems.enabled} onChange={e => updateMonitors({ iems: { ...state.monitorConfig.iems, enabled: e.target.checked } })} className="hidden" />
                      <span className={`text-sm font-bold uppercase ${state.monitorConfig.iems.enabled ? 'text-white' : 'text-slate-500'}`}>IEMs (In-Ears)</span>
                  </label>
                  {state.monitorConfig.iems.enabled && (
                      <div className="flex-1 grid grid-cols-1 md:grid-cols-2 gap-4 w-full">
                          <div className="md:col-span-1"><InputGroup label="Cantidad de Sistemas"><StyledInput type="number" step="1" value={state.monitorConfig.iems.count} onChange={e => updateMonitors({ iems: { ...state.monitorConfig.iems, count: parseInt(e.target.value) } })} className="!py-2 !text-xs" /></InputGroup></div>
                          <div className="md:col-span-1"><InputGroup label="Tipo"><StyledSelect value={state.monitorConfig.iems.type} onChange={e => updateMonitors({ iems: { ...state.monitorConfig.iems, type: e.target.value as any } })} className="!py-2 !text-xs"><option value="stereo">Stereo</option><option value="mono">Mono</option></StyledSelect></InputGroup></div>
                      </div>
                  )}
              </div>
          </div>
      </AccordionSection>

      <AccordionSection id="control" title="Control FOH & Drive" subTitle="Especificaciones de Consola y Proceso" icon={<Sliders size={24} />} isOpen={openSections.includes('control')} onToggle={() => toggleSection('control')} onOpenHelp={() => openHelp('FOH_DETAILS')}>
          <div className="space-y-8">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <InputGroup label="Consola FOH Preferida" icon={<Sliders size={14} />}>
                      <div className="flex gap-4"><div className="flex-none w-20"><StyledInput type="number" min="1" value={state.fohConfig?.consoleQuantity} onChange={(e) => updateFoh({ consoleQuantity: parseInt(e.target.value) || 1 })} className="text-center !px-2" /></div><div className="flex-1"><StyledSelect value={state.fohConfig?.consoleModel} onChange={(e) => updateFoh({ consoleModel: e.target.value })}><option value="" className="bg-slate-900 text-slate-500">Seleccionar Consola...</option><optgroup label="Prosumer / Small Format" className="bg-slate-900 text-slate-400"><option value="PreSonus StudioLive 64S" className="bg-slate-900 text-slate-200">PreSonus StudioLive 64S</option><option value="Behringer X32" className="bg-slate-900 text-slate-200">Behringer X32</option><option value="Midas M32 LIVE" className="bg-slate-900 text-slate-200">Midas M32 LIVE</option></optgroup><optgroup label="Rental / Professional Standard" className="bg-slate-900 text-slate-400"><option value="Allen & Heath dLive S7000" className="bg-slate-900 text-slate-200">A&H dLive S7000</option><option value="Yamaha CL5" className="bg-slate-900 text-slate-200">Yamaha CL5</option><option value="DiGiCo SD12" className="bg-slate-900 text-slate-200">DiGiCo SD12</option></optgroup><optgroup label="High-End / Touring" className="bg-slate-900 text-slate-400"><option value="DiGiCo Quantum 338" className="bg-slate-900 text-slate-200">DiGiCo Quantum 338</option><option value="Avid S6L-24C" className="bg-slate-900 text-slate-200">Avid S6L-24C</option><option value="Yamaha Rivage PM7" className="bg-slate-900 text-slate-200">Yamaha Rivage PM7</option></optgroup></StyledSelect></div></div>
                  </InputGroup>
                  <InputGroup label="Drive Processor" icon={<Cpu size={14} />}><StyledSelect value={state.fohConfig?.driveProcessor} onChange={(e) => updateFoh({ driveProcessor: e.target.value })}><option value="Lake LM44" className="bg-slate-900 text-slate-200">Lake LM44/26</option><option value="Meyer Galaxy 816" className="bg-slate-900 text-slate-200">Meyer Galaxy 816</option><option value="Outline Newton" className="bg-slate-900 text-slate-200">Outline Newton</option><option value="DirectAudio.MP" className="bg-slate-900 text-slate-200">Prodigy.MP</option><option value="Internal Console Matrix" className="bg-slate-900 text-slate-200">Internal Matrix (Consola)</option></StyledSelect></InputGroup>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <InputGroup label="Modo de Operación" icon={<LayoutTemplate size={14} />}><StyledSelect value={state.fohConfig?.consoleMode} onChange={(e) => updateFoh({ consoleMode: e.target.value as any })}><option value="Main Only" className="bg-slate-900 text-slate-200">Main Only (Solo FOH)</option><option value="Main + Backup" className="bg-slate-900 text-slate-200">Main + Backup (Redundante)</option><option value="FOH + Monitors" className="bg-slate-900 text-slate-200">FOH + Monitores (Separados)</option><option value="Split (A/B)" className="bg-slate-900 text-slate-200">Split A/B (Festivales)</option><option value="Broadcast Feed" className="bg-slate-900 text-slate-200">Broadcast Feed</option></StyledSelect></InputGroup>
                  <InputGroup label="Transporte / Snake" icon={<Cable size={14} />}><StyledSelect value={state.fohConfig?.snakeType} onChange={(e) => updateFoh({ snakeType: e.target.value as any })}><option value="digital_fiber" className="bg-slate-900 text-slate-200">Fibra Óptica (Optocore/Redundante)</option><option value="digital_cat6" className="bg-slate-900 text-slate-200">Digital CAT6 (Dante/AES50)</option><option value="analog_copper" className="bg-slate-900 text-slate-200">Analógico (Cobre Multipin)</option><option value="mixed" className="bg-slate-900 text-slate-200">Híbrido (Digital + Analog Backup)</option></StyledSelect></InputGroup>
              </div>
              <InputGroup label="Infraestructura FOH"><StyledInput type="text" value={state.fohConfig?.fohInfrastructure} onChange={(e) => updateFoh({ fohInfrastructure: e.target.value })} placeholder="Ej: Riser 4x3m, Carpa 4x4, EasyUp..." /></InputGroup>
          </div>
      </AccordionSection>

      <AccordionSection id="targets" title="Objetivos de Calibración" subTitle="Metas de SPL y Distancias" icon={<Ruler size={24} />} isOpen={openSections.includes('targets')} onToggle={() => toggleSection('targets')} onOpenHelp={() => openHelp('SYS_TARGETS')}>
        <div className="space-y-8">
          <div className="bg-cyan-500/10 border border-cyan-500/20 p-4 rounded-xl">
            <div className="flex items-center gap-2 mb-3"><Zap size={14} className="text-cyan-400"/><span className="text-[10px] font-bold uppercase tracking-widest text-cyan-300">Asistente de Objetivos (Presets Rápidos)</span></div>
             <div className="grid grid-cols-3 gap-2"><button onClick={() => applyTargetPreset('corp')} className="bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 text-xs font-bold py-2 px-3 rounded-lg transition-all border border-transparent hover:border-cyan-500/40">Corporativo<span className="block text-[9px] font-normal text-cyan-400 mt-0.5">95 dB · FOH 25 m</span></button><button onClick={() => applyTargetPreset('concert')} className="bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 text-xs font-bold py-2 px-3 rounded-lg transition-all border border-transparent hover:border-cyan-500/40">Concierto<span className="block text-[9px] font-normal text-cyan-400 mt-0.5">102 dB · FOH 35 m</span></button><button onClick={() => applyTargetPreset('festival')} className="bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 text-xs font-bold py-2 px-3 rounded-lg transition-all border border-transparent hover:border-cyan-500/40">Festival<span className="block text-[9px] font-normal text-cyan-400 mt-0.5">105 dB · FOH 50 m</span></button></div>
          </div>   
          {/* SPL METER INTEGRATION */}
          <div className="flex justify-center pt-2">
            <a
              href="https://spl.livesyncpro.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="w-full bg-gradient-to-r from-purple-600/30 to-violet-600/30 hover:from-purple-600/40 hover:to-violet-600/40 border-2 border-purple-500/40 hover:border-purple-400/60 rounded-xl p-4 flex items-center justify-between group transition-all duration-300 shadow-xl shadow-purple-500/10 hover:shadow-purple-500/20 hover:scale-[1.02]"
            >
              <div className="flex items-center gap-4">
                <div className="p-3 bg-purple-500/30 rounded-xl text-purple-300 group-hover:bg-purple-500/40 group-hover:scale-110 transition-all">
                  <Activity size={24} />
                </div>
                <div className="text-left">
                  <span className="text-sm font-bold text-white block group-hover:text-purple-100 transition-colors">Usar Medidor SPL by LiveSync PRO</span>
                  <span className="text-[10px] text-purple-300/80 font-medium uppercase tracking-wider">Herramienta de Medición en Tiempo Real</span>
                </div>
              </div>
              <div className="flex items-center gap-2 text-purple-300 group-hover:text-purple-100 group-hover:translate-x-1 transition-all">
                <span className="text-[10px] font-bold uppercase tracking-wider opacity-0 group-hover:opacity-100 transition-opacity">Abrir</span>
                <ExternalLink size={20} />
              </div>
            </a>
          </div>
          {/* LIVESYNC AXIOM INTEGRATION */}
          <div className="flex justify-center pt-2">
            <a
              href="https://axiom.livesyncpro.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="w-full bg-gradient-to-r from-cyan-600/30 to-blue-600/30 hover:from-cyan-600/40 hover:to-blue-600/40 border-2 border-cyan-500/40 hover:border-cyan-400/60 rounded-xl p-4 flex items-center justify-between group transition-all duration-300 shadow-xl shadow-cyan-500/10 hover:shadow-cyan-500/20 hover:scale-[1.02]"
            >
              <div className="flex items-center gap-4">
                <div className="p-3 bg-cyan-500/30 rounded-xl text-cyan-300 group-hover:bg-cyan-500/40 group-hover:scale-110 transition-all">
                  <Waves size={24} />
                </div>
                <div className="text-left">
                  <span className="text-sm font-bold text-white block group-hover:text-cyan-100 transition-colors">LiveSync Axiom — Analizador Acústico</span>
                  <span className="text-[10px] text-cyan-300/80 font-medium uppercase tracking-wider">Medición de Impulso y Corrección de Sala en Tiempo Real</span>
                </div>
              </div>
              <div className="flex items-center gap-2 text-cyan-300 group-hover:text-cyan-100 group-hover:translate-x-1 transition-all">
                <span className="text-[10px] font-bold uppercase tracking-wider opacity-0 group-hover:opacity-100 transition-opacity">Abrir</span>
                <ExternalLink size={20} />
              </div>
            </a>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">
              <InputGroup label="Offset Físico Subs (m)" icon={<ArrowLeft size={14}/>}><StyledInput type="number" step="0.1" value={state.subDistance} onChange={e => actions.updateProjectData({subDistance: parseFloat(e.target.value)})} /><div className="text-[10px] text-slate-500 mt-1">Distancia física entre Mains y Subs (e.g., Subs delante del escenario).</div></InputGroup>
             <div className="grid grid-cols-2 gap-4">
                 <InputGroup label="Frec. Crossover (Hz)"><StyledInput type="number" step="1" value={state.crossoverFreq} onChange={e => actions.updateProjectData({crossoverFreq: parseFloat(e.target.value)})} /></InputGroup>
                 <InputGroup label="Tipo Filtro DSP"><StyledSelect value={state.crossoverFilterType} onChange={e => actions.updateProjectData({crossoverFilterType: e.target.value as any})}><option value="LR24" className="bg-slate-900 text-slate-200">L-R 24dB/oct (Std)</option><option value="BW24" className="bg-slate-900 text-slate-200">Butterworth 24dB</option><option value="BW12" className="bg-slate-900 text-slate-200">Butterworth 12dB</option></StyledSelect></InputGroup>
             </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">
             <InputGroup label="SPL Objetivo (dB A-Weighted)"><StyledInput type="number" step="0.5" value={state.targetSPL} onChange={e => actions.updateProjectData({targetSPL: parseFloat(e.target.value)})} /><div className="text-[10px] text-slate-500 mt-1">Nivel promedio deseado (LEQ) en el punto objetivo (la distancia de la derecha).</div></InputGroup>
             <InputGroup label="Distancia al punto objetivo (m)"><StyledInput type="number" step="1" value={state.targetDistance} onChange={e => actions.updateProjectData({targetDistance: parseFloat(e.target.value)})} /><div className="text-[10px] text-slate-500 mt-1">Dónde se evalúa el nivel, el margen y la inteligibilidad: el punto más lejano que quieres cubrir.</div></InputGroup>
             <InputGroup label="Distancia FOH (m)"><StyledInput type="number" step="0.5" value={state.fohDistance} onChange={e => actions.updateProjectData({fohDistance: parseFloat(e.target.value)})} /><div className="text-[10px] text-slate-500 mt-1 flex items-center gap-1">Recomendado: 1.5x Ancho Escenario (Aprox 30-40m). Fija el retardo sub↔main, el cableado y el área del mapa.</div></InputGroup>
          </div>
        </div>
      </AccordionSection>

      <AccordionSection id="delays" title="Torres de Delay" subTitle="Zonas de refuerzo sonoro" icon={<Zap size={24} />} isOpen={openSections.includes('delays')} onToggle={() => toggleSection('delays')} onOpenHelp={() => openHelp('DELAY_THEORY')}>
        <div className="space-y-6">
          <div className="flex justify-between items-center mb-6 border-b border-white/5 pb-4"><h4 className="text-xs font-bold uppercase text-slate-500 tracking-widest">Inventario de Torres {state.mainPASetup === 'stereo' ? '(L/R)' : ''}</h4><button onClick={addTower} className="text-[10px] font-bold bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-400 px-4 py-2 rounded-lg border border-cyan-500/20 transition-all flex items-center gap-2 hover:shadow-[0_0_15px_rgba(6,182,212,0.2)]"><Plus size={14} /> AÑADIR FILA</button></div>
          {state.towers.length === 0 && (<div className="p-10 border-2 border-dashed border-white/5 rounded-2xl text-center text-slate-500 text-sm bg-black/20">No hay torres configuradas. Añade una para comenzar el cálculo.</div>)}
          {state.towers.map((tower, index) => (
             <div key={index} className="bg-black/20 border border-white/5 rounded-2xl p-4 md:p-6 relative group hover:border-white/10 transition-all shadow-inner">
               <button onClick={(e) => { e.stopPropagation(); removeTower(index); }} className="absolute top-3 right-3 md:top-4 md:right-4 text-slate-600 hover:text-red-400 transition-colors p-2 hover:bg-red-500/10 rounded-lg z-10"><Trash2 size={16} className="md:w-[18px] md:h-[18px]" /></button>

               {/* MOBILE LAYOUT - Stack vertically with better spacing */}
               <div className="md:hidden space-y-4">
                 {/* Row 1: Nombre (full width) */}
                 <div>
                   <label className="text-[11px] text-slate-400 uppercase font-bold mb-2 block">Nombre</label>
                   <StyledInput value={tower.id} onChange={(e) => updateTower(index, { id: e.target.value })} className="!py-3 !text-sm" />
                 </div>

                 {/* Row 2: Distancia y Altura (2 cols) */}
                 <div className="grid grid-cols-2 gap-3">
                   <div>
                     <label className="text-[11px] text-cyan-400 uppercase font-bold mb-2 block">Dist. (m)</label>
                     <StyledInput type="number" step="0.5" value={tower.distance} onChange={(e) => updateTower(index, { distance: parseFloat(e.target.value) })} className="!py-3 !text-sm font-mono text-cyan-400" />
                   </div>
                   <div>
                     <label className="text-[11px] text-purple-400 uppercase font-bold mb-2 block" title="Altura de la caja superior de la torre sobre el suelo (m). La columna cuelga hacia abajo desde ahí: necesita al menos ≈ cajas × altura de caja.">Alt. caja sup. (m)</label>
                     <StyledInput type="number" step="0.1" value={tower.height} onChange={(e) => updateTower(index, { height: parseFloat(e.target.value) })} className="!py-3 !text-sm font-mono text-purple-400" placeholder="6" />
                   </div>
                 </div>

                 {/* Row 3: Ancho (full width destacado) */}
                 <div>
                   <label className="text-[11px] text-yellow-400 uppercase font-bold mb-2 block flex items-center gap-1">
                     <span>Ancho L/R (m)</span>
                     <span title="Separación L/R en configuración estéreo">
                       <Info size={12} className="text-yellow-500/50" />
                     </span>
                   </label>
                   <StyledInput type="number" step="0.5" value={tower.width || 0} onChange={(e) => updateTower(index, { width: parseFloat(e.target.value) })} className="!py-3 !text-sm font-mono text-yellow-400 !border-yellow-500/20" placeholder="16" />
                 </div>

                 {/* Row 4: Modelo (full width) */}
                 <div>
                   <label className="text-[11px] text-slate-400 uppercase font-bold mb-2 block">Modelo</label>
                   <StyledSelect value={speakerSelectValue(tower.model)} onChange={(e) => updateTower(index, { model: e.target.value })} className="!py-3 !text-sm">
                     {Object.keys(SPEAKER_MODELS).map(brand => (
                       <optgroup label={brand} key={brand} className="bg-slate-900 text-slate-400">
                         {SPEAKER_MODELS[brand].filter(m => m.category === 'top').map(m => (
                           <option key={m.name} value={`${brand} ${m.name}`} className="bg-slate-900 text-slate-200">{m.name}</option>
                         ))}
                       </optgroup>
                     ))}
                   </StyledSelect>
                 </div>

                 {/* Row 5: Cajas y Cantidad (2 cols) */}
                 <div className="grid grid-cols-2 gap-3">
                   <div>
                     <label className="text-[11px] text-slate-400 uppercase font-bold mb-2 block text-center">Cajas</label>
                     <StyledInput type="number" min="1" step="1" value={tower.boxCount} onChange={(e) => updateTower(index, { boxCount: parseInt(e.target.value) })} className="!py-3 !text-sm text-center" />
                   </div>
                   <div>
                     <label className="text-[11px] text-cyan-400 uppercase font-bold mb-2 block text-center">Cantidad</label>
                     <StyledInput type="number" min="1" step="1" value={tower.count} onChange={(e) => updateTower(index, { count: parseInt(e.target.value) })} className="!py-3 !text-sm text-center !border-cyan-500/20" />
                   </div>
                 </div>
               </div>

               {/* DESKTOP LAYOUT - Two row layout for better spacing */}
               <div className="hidden md:block space-y-4">
                  {/* Row 1: Nombre (full width) */}
                  <div>
                    <label className="text-[10px] text-slate-500 uppercase font-bold mb-2 block">Nombre</label>
                    <StyledInput value={tower.id} onChange={(e) => updateTower(index, { id: e.target.value })} className="!py-2.5 !text-xs" />
                  </div>

                  {/* Row 2: Remaining fields in a grid */}
                  <div className="grid grid-cols-12 gap-4 items-end">
                    <div className="col-span-2">
                      <label className="text-[10px] text-cyan-500/70 uppercase font-bold mb-2 block">Dist. (m)</label>
                      <StyledInput type="number" step="0.5" value={tower.distance} onChange={(e) => updateTower(index, { distance: parseFloat(e.target.value) })} className="!py-2.5 !text-xs font-mono text-cyan-400" />
                    </div>

                    <div className="col-span-2">
                      <label className="text-[10px] text-purple-500/70 uppercase font-bold mb-2 block" title="Altura de la caja superior de la torre sobre el suelo (m). La columna cuelga hacia abajo desde ahí: necesita al menos ≈ cajas × altura de caja.">Alt. caja sup. (m)</label>
                      <StyledInput type="number" step="0.1" value={tower.height} onChange={(e) => updateTower(index, { height: parseFloat(e.target.value) })} className="!py-2.5 !text-xs font-mono text-purple-400" placeholder="6" />
                    </div>

                    <div className="col-span-2">
                      <label className="text-[10px] text-yellow-500/70 uppercase font-bold mb-2 block" title="Separación L/R en configuración estéreo">Ancho (m)</label>
                      <StyledInput type="number" step="0.5" value={tower.width || 0} onChange={(e) => updateTower(index, { width: parseFloat(e.target.value) })} className="!py-2.5 !text-xs font-mono text-yellow-400" placeholder="16" />
                    </div>

                    <div className="col-span-3">
                      <label className="text-[10px] text-slate-500 uppercase font-bold mb-2 block">Modelo</label>
                      <StyledSelect value={speakerSelectValue(tower.model)} onChange={(e) => updateTower(index, { model: e.target.value })} className="!py-2.5 !text-xs">
                        {Object.keys(SPEAKER_MODELS).map(brand => (
                          <optgroup label={brand} key={brand} className="bg-slate-900 text-slate-400">
                            {SPEAKER_MODELS[brand].filter(m => m.category === 'top').map(m => (
                              <option key={m.name} value={`${brand} ${m.name}`} className="bg-slate-900 text-slate-200">{m.name}</option>
                            ))}
                          </optgroup>
                        ))}
                      </StyledSelect>
                    </div>

                    <div className="col-span-3 grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-[10px] text-slate-500 uppercase font-bold mb-2 block text-center">Cajas</label>
                        <StyledInput type="number" min="1" step="1" value={tower.boxCount} onChange={(e) => updateTower(index, { boxCount: parseInt(e.target.value) })} className="!py-2.5 !text-xs text-center" />
                      </div>
                      <div>
                        <label className="text-[10px] text-cyan-500/70 uppercase font-bold mb-2 block text-center">Cant.</label>
                        <StyledInput type="number" min="1" step="1" value={tower.count} onChange={(e) => updateTower(index, { count: parseInt(e.target.value) })} className="!py-2.5 !text-xs text-center !border-cyan-500/20" />
                      </div>
                    </div>
                  </div>
               </div>
            </div>
          ))}
        </div>
      </AccordionSection>

      <AccordionSection id="infra" title="Infraestructura, Red y Seguridad" subTitle="Rigging, Electricidad y Dante/AVB" icon={<ShieldCheck size={24} />} isOpen={openSections.includes('infra')} onToggle={() => toggleSection('infra')} onOpenHelp={() => openHelp('RES_WEIGHT')}>
          <div className="space-y-8">
              <div className="bg-slate-900/50 rounded-2xl p-4 md:p-6 border border-yellow-500/20">
                   <div className="flex items-center justify-between mb-6 border-b border-white/5 pb-3"><div className="flex items-center gap-3"><div className="p-2 bg-yellow-500/20 rounded-lg text-yellow-400"><Zap size={18}/></div><div><h4 className="text-sm font-bold uppercase text-white tracking-widest">Energía y Factor de Potencia</h4></div></div><HelpTrigger topic="INFRA_POWER" onOpen={openHelp} /></div>
                   <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">
                      <InputGroup label="Voltaje de Amplificación (V)"><StyledSelect value={state.powerVoltage} onChange={(e) => actions.updateProjectData({ powerVoltage: parseInt(e.target.value) })}><optgroup label="US / Japan" className="bg-slate-900 text-slate-400"><option value="110" className="bg-slate-900 text-slate-200">110V (Residencial)</option><option value="120" className="bg-slate-900 text-slate-200">120V (Std US)</option><option value="208" className="bg-slate-900 text-slate-200">208V (Pro Audio 3P)</option></optgroup><optgroup label="Europa / LatAm" className="bg-slate-900 text-slate-400"><option value="220" className="bg-slate-900 text-slate-200">220V</option><option value="230" className="bg-slate-900 text-slate-200">230V (Std EU)</option><option value="240" className="bg-slate-900 text-slate-200">240V (UK/AU)</option></optgroup></StyledSelect></InputGroup>
                       <InputGroup label="Fases"><StyledSelect value={state.powerPhase} onChange={(e) => actions.updateProjectData({ powerPhase: e.target.value as any })}><option value="single" className="bg-slate-900 text-slate-200">Monofásica (Single Phase)</option><option value="three" className="bg-slate-900 text-slate-200">Trifásica (3-Phase)</option></StyledSelect></InputGroup>
                   </div>
                   <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-6 pt-6 border-t border-white/5">
                       <InputGroup label="Marca de Amplificador"><StyledSelect value={state.amplifierBrand || ""} onChange={(e) => {
                         const brand = e.target.value;
                         actions.updateProjectData({
                           amplifierBrand: brand || undefined,
                           amplifierModel: undefined,
                           ampTopology: brand ? 'modern_d' : 'legacy_ab'
                         });
                       }}><option value="" className="bg-slate-900 text-slate-200">⚠️ Genérico (Estimación Conservadora)</option><option value="Lab.gruppen" className="bg-slate-900 text-slate-200">Lab.gruppen</option><option value="Powersoft" className="bg-slate-900 text-slate-200">Powersoft</option><option value="d&b audiotechnik" className="bg-slate-900 text-slate-200">d&b audiotechnik</option><option value="Crown" className="bg-slate-900 text-slate-200">Crown</option><option value="QSC" className="bg-slate-900 text-slate-200">QSC</option><option value="L-Acoustics" className="bg-slate-900 text-slate-200">L-Acoustics</option><option value="Meyer Sound" className="bg-slate-900 text-slate-200">Meyer Sound</option><option value="Genérico/Otro" className="bg-slate-900 text-slate-200">Genérico/Otro</option></StyledSelect></InputGroup>
                       <InputGroup label="Modelo de Amplificador">{!state.amplifierBrand ? <div className="py-3 px-4 bg-slate-800/50 rounded-xl border border-white/10 text-xs text-slate-500 text-center">Selecciona una marca primero</div> : <StyledSelect value={state.amplifierModel || ""} onChange={(e) => {
                         const model = e.target.value;
                         const selectedAmp = AMPLIFIER_MODELS?.[state.amplifierBrand!]?.find((amp: any) => amp.name === model);
                         actions.updateProjectData({
                           amplifierModel: model || undefined,
                           ampTopology: selectedAmp?.ampTopology || 'modern_d'
                         });
                       }}><option value="" className="bg-slate-900 text-slate-200">-- Seleccionar Modelo --</option>{(() => {
                         if (!AMPLIFIER_MODELS) return <option disabled value="">Error: Datos de amplificadores no cargados</option>;
                         const models = AMPLIFIER_MODELS[state.amplifierBrand!] || [];
                         return models.map((amp: any) => (
                           <option key={amp.name} value={amp.name} className="bg-slate-900 text-slate-200">{amp.name} ({amp.maxPower/1000}kW, PF={amp.powerFactor})</option>
                         ));
                       })()}</StyledSelect>}</InputGroup>
                   </div>
                   <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-6 pt-6 border-t border-white/5">
                       <InputGroup label="Perfil de Carga (Consumo de Red, requiere modelo)"><StyledSelect value={state.ampDutyProfile || 'music'} onChange={(e) => actions.updateProjectData({ ampDutyProfile: e.target.value as 'music' | 'heavy' })}><option value="music" className="bg-slate-900 text-slate-200">Música (1/8 de potencia, IEC 60065)</option><option value="heavy" className="bg-slate-900 text-slate-200">Programa pesado / EDM (1/3 de potencia)</option></StyledSelect></InputGroup>
                       <InputGroup label="3.er armónico medido (% de la corriente de fase; vacío = estimar por PF)"><StyledInput type="number" min="0" max="100" step="1" placeholder="Estimación: √(1 − PF²)" value={state.thirdHarmonicPct ?? ''} onChange={(e) => { const v = parseFloat(e.target.value); actions.updateProjectData({ thirdHarmonicPct: isFinite(v) && v >= 0 ? Math.min(100, v) : undefined }); }} /></InputGroup>
                   </div>
                   <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-6 pt-6 border-t border-white/5">
                       <InputGroup label="Calibre Cable Altavoz (Gauge)"><StyledSelect value={state.speakerCableGauge} onChange={(e) => actions.updateProjectData({ speakerCableGauge: parseInt(e.target.value) as any })}><option value="16" className="bg-slate-900 text-slate-200">16 AWG (1.31mm²) - Muy fino</option><option value="14" className="bg-slate-900 text-slate-200">14 AWG (2.08mm²) - Estándar Corto</option><option value="12" className="bg-slate-900 text-slate-200">12 AWG (3.31mm²) - Estándar Pro</option><option value="10" className="bg-slate-900 text-slate-200">10 AWG (5.26mm²) - Heavy Duty</option><option value="8" className="bg-slate-900 text-slate-200">8 AWG (8.36mm²) - Subs / High Power</option><option value="4" className="bg-slate-900 text-slate-200">4 AWG (21.2mm²) - Feeder / Extreme</option></StyledSelect></InputGroup>
                       <InputGroup label={`Longitud Cable a Cajas: ${state.cableLengthMeters || 20}m`}><input type="range" min="5" max="100" step="5" value={state.cableLengthMeters || 20} onChange={(e) => actions.updateProjectData({ cableLengthMeters: parseInt(e.target.value) })} className="w-full h-2 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-yellow-400 mt-3" /><div className="flex justify-between text-[10px] text-slate-500 mt-1"><span>5m (Rack Volado)</span><span>100m (Torres Lejanas)</span></div></InputGroup>
                   </div>
                   <div className="mt-4 pt-4 border-t border-white/5"><label className={`flex items-center gap-3 cursor-pointer border p-3 rounded-xl w-full transition-all ${state.powerGroundCheck ? 'bg-emerald-500/10 border-emerald-500/30' : 'bg-red-500/10 border-red-500/30'}`}><div className={`w-5 h-5 rounded border flex items-center justify-center ${state.powerGroundCheck ? 'bg-emerald-500 border-emerald-500 text-black' : 'border-red-400'}`}>{state.powerGroundCheck && <CheckSquare size={14}/>}</div><input type="checkbox" checked={state.powerGroundCheck} onChange={(e) => actions.updateProjectData({ powerGroundCheck: e.target.checked })} className="hidden" /><span className={`text-xs font-bold uppercase ${state.powerGroundCheck ? 'text-emerald-400' : 'text-red-400'}`}>Tierra Física Verificada</span></label></div>
              </div>
               <div className="bg-slate-900/50 rounded-2xl p-4 md:p-6 border border-cyan-500/20">
                   <div className="flex items-center justify-between mb-6 border-b border-white/5 pb-3"><div className="flex items-center gap-3"><div className="p-2 bg-cyan-500/20 rounded-lg text-cyan-400"><Network size={18}/></div><div><h4 className="text-sm font-bold uppercase text-white tracking-widest">Red Digital Audio</h4><p className="text-[10px] text-slate-500">Ancho de banda para Dante / AVB</p></div></div><HelpTrigger topic="INFRA_NETWORK" onOpen={openHelp} /></div>
                   <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                      <InputGroup label="Protocolo"><StyledSelect value={state.networkConfig?.protocol} onChange={(e) => updateNetwork({protocol: e.target.value as any})}><option value="dante" className="bg-slate-900 text-slate-200">Dante</option><option value="avb" className="bg-slate-900 text-slate-200">AVB / Milan</option></StyledSelect></InputGroup>
                       <InputGroup label="Sample Rate"><StyledSelect value={state.networkConfig?.sampleRate} onChange={(e) => updateNetwork({sampleRate: parseInt(e.target.value) as any})}><option value="48000" className="bg-slate-900 text-slate-200">48 kHz</option><option value="96000" className="bg-slate-900 text-slate-200">96 kHz</option></StyledSelect></InputGroup>
                       <InputGroup label="Bit Depth"><StyledSelect value={state.networkConfig?.bitDepth} onChange={(e) => updateNetwork({bitDepth: parseInt(e.target.value) as any})}><option value="24" className="bg-slate-900 text-slate-200">24-bit</option><option value="32" className="bg-slate-900 text-slate-200">32-bit Float</option></StyledSelect></InputGroup>
                       <InputGroup label="Canales Totales"><StyledInput type="number" step="1" value={state.networkConfig?.channelCount} onChange={(e) => updateNetwork({channelCount: parseInt(e.target.value)})} /></InputGroup>
                   </div>
              </div>
              <div className="bg-slate-900/50 rounded-2xl p-4 md:p-6 border border-red-500/20">
                   <div className="flex items-center gap-3 mb-6 border-b border-white/5 pb-3"><div className="p-2 bg-red-500/20 rounded-lg text-red-400"><Activity size={18}/></div><div><h4 className="text-sm font-bold uppercase text-white tracking-widest">Rigging y Carga</h4><p className="text-[10px] text-slate-500">Límites estructurales del recinto</p></div></div>
                   <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8"><InputGroup label="Capacidad Máx. por Punto (SWL, kg)"><StyledInput type="number" step="10" value={state.riggingCapPerPoint} onChange={(e) => actions.updateProjectData({ riggingCapPerPoint: parseFloat(e.target.value) })} /><div className="text-[10px] text-slate-500 mt-1">Dato provisto por el Venue/Rigger.</div></InputGroup><InputGroup label="Motores por Array (Main)"><div className="flex gap-4 mt-1">{[1, 2].map(num => (<button key={num} onClick={() => actions.updateProjectData({ riggingPointsPerArray: num as 1|2 })} className={`flex-1 py-3 rounded-xl border text-xs font-bold transition-all ${state.riggingPointsPerArray === num ? 'bg-cyan-500 text-white border-cyan-500' : 'bg-black/20 border-white/10 text-slate-500 hover:bg-white/5'}`}>{num} Motor{num > 1 ? 'es' : ''}</button>))}</div></InputGroup></div>
                   {state.riggingPointsPerArray === 2 && (() => {
                       // Puntos del bumper para el reparto entre motores (rigging.ts, calculateArrayMechanics).
                       // Vacíos = no se calcula el reparto; el motor ignora pares incompletos o rear ≤ front.
                       const pick = state.bumperPickPointsM;
                       const setPick = (key: 'front' | 'rear', raw: string) => {
                           const next = { front: pick?.front ?? NaN, rear: pick?.rear ?? NaN, [key]: parseFloat(raw) };
                           actions.updateProjectData({ bumperPickPointsM: Number.isNaN(next.front) && Number.isNaN(next.rear) ? undefined : next });
                       };
                       const shown = (v?: number) => (v !== undefined && Number.isFinite(v) ? v : '');
                       return (
                           <div className="mt-6">
                               <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">
                                   <InputGroup label="Punto Delantero del Bumper (m)"><StyledInput type="number" step="0.05" min="0" value={shown(pick?.front)} onChange={(e) => setPick('front', e.target.value)} /></InputGroup>
                                   <InputGroup label="Punto Trasero del Bumper (m)"><StyledInput type="number" step="0.05" min="0" value={shown(pick?.rear)} onChange={(e) => setPick('rear', e.target.value)} /></InputGroup>
                               </div>
                               <div className="text-[10px] text-slate-500 mt-1">Distancia de cada punto detrás de la bisagra frontal de la primera caja, medida sobre el bumper (hoja del fabricante). Con ambos datos se calcula la carga real de cada motor según el centro de gravedad; si los dejas vacíos, se supone reparto igual.</div>
                           </div>
                       );
                   })()}
              </div>
         </div>
      </AccordionSection>

      {/* STICKY ACTION BAR */}
      <div className="mt-12 md:mt-20 mb-8 md:mb-12 sticky bottom-4 z-40 px-2 md:px-0">
        <div className="absolute inset-0 bg-slate-950/80 backdrop-blur-xl rounded-2xl -z-10 md:hidden border border-white/10"></div>
        <button
          onClick={calculate}
          disabled={calculating}
          aria-busy={calculating}
          className="group relative bg-cyan-500 hover:bg-cyan-400 disabled:opacity-70 disabled:cursor-wait text-slate-950 text-base md:text-lg font-bold py-4 px-8 md:py-5 md:px-20 rounded-2xl transition-all shadow-[0_0_40px_rgba(6,182,212,0.3)] hover:shadow-[0_0_80px_rgba(6,182,212,0.5)] transform hover:-translate-y-1 flex items-center justify-center gap-3 md:gap-4 overflow-hidden w-full md:w-auto mx-auto border-t border-white/20"
        >
          <div className="absolute inset-0 bg-white/30 translate-y-full group-hover:translate-y-0 transition-transform duration-500 skew-y-12"></div>
          <Calculator className={`relative z-10 w-[22px] h-[22px] md:w-[26px] md:h-[26px] ${calculating ? 'animate-pulse' : ''}`} />
          <span className="relative z-10 tracking-wide">{calculating ? 'CALCULANDO…' : 'CALCULAR SISTEMA'}</span>
        </button>
      </div>
    </div>
  );

};
