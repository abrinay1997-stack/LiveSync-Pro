
import React, { useState, useCallback, useEffect } from 'react';
import { Activity, Plus, Trash2, Box, Settings, Ruler, ArrowLeft, Calculator, Waves, AudioWaveform, Zap, HelpCircle, LogOut, Speaker, ShieldCheck, CheckSquare, Network, Cuboid, FileDown, ClipboardCopy, CheckCircle2, PenTool, Home, Users, Menu, X, Sliders, Cpu, Cable, LayoutTemplate, Grid, ScanLine, Mic2, Lock, RefreshCw, Mail, Cloud, Database, Key, AlertTriangle, Check } from 'lucide-react';
import { AppState, Tab, DelayTower, CalculationResult, MonitorConfig } from './types';
import { SPEAKER_MODELS, MONITOR_MODELS } from './constants';
import { EnvironmentalControls } from './components/EnvironmentalControls';
import { ResultsVisualizer } from './components/ResultsVisualizer';
import { Visualizer3D } from './components/Visualizer3D';
import { generateSystemReportPDF } from './utils/pdfGenerator';
import { generateSystemDXF } from './utils/dxfGenerator';
import { runSystemSimulation } from './utils/systemEngine';
import { HelpModal, HelpTrigger, HelpTopicKey } from './components/HelpSystem';
import { AccessGate } from './components/AccessGate';
import { DirectoryView } from './components/DirectoryView';
import { ProjectHub } from './components/ProjectHub';
import { LandingPage } from './components/LandingPage';
import { useProjectManager } from './hooks/useProjectManager';
import { AccordionSection, InputGroup, StyledInput, StyledSelect } from './components/UILib';
import { SplayEditor } from './components/SplayEditor';
import { supabase } from './lib/supabaseClient'; 

// --- Main Application ---

const App: React.FC = () => {
  const { 
      projects, 
      activeProject, 
      activeProjectId, 
      state, 
      currentUser, 
      viewMode, 
      isLoadingProjects,
      syncStatus, // New
      syncMessage, // New
      actions,
      setViewMode,
      teamMembers
  } = useProjectManager();

  const [activeTab, setActiveTab] = useState<Tab>(Tab.BASIC);
  const [result, setResult] = useState<CalculationResult | null>(null);
  const [view, setView] = useState<'input' | 'results'>('input');
  const [openSections, setOpenSections] = useState<string[]>(['env', 'main']);
  const [show3D, setShow3D] = useState(false);
  const [copied, setCopied] = useState(false);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [showDirectory, setShowDirectory] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [activeHelpTopic, setActiveHelpTopic] = useState<HelpTopicKey | null>(null);
  
  const [lockedLicenseInput, setLockedLicenseInput] = useState('');
  const [redeemLoading, setRedeemLoading] = useState(false);

  // ... (Keep existing UI Helpers: handleOpenProject, handleBackToHub, etc. EXACTLY AS THEY WERE) ...
  const handleOpenProject = (id: string) => { actions.openProject(id); setView('input'); setResult(null); window.scrollTo(0, 0); };
  const handleBackToHub = () => { actions.closeProject(); setResult(null); };
  const handleLogout = () => { actions.logout(); setResult(null); setView('input'); };
  const openHelp = (topic: HelpTopicKey) => { setActiveHelpTopic(topic); setHelpOpen(true); };
  const resetConfig = () => { if(confirm("¿Estás seguro de reiniciar la configuración de ESTE proyecto a los valores por defecto?")) { actions.resetProject(); } };
  const toggleSection = (section: string) => { setOpenSections(prev => { if (prev.includes(section)) return prev.filter(s => s !== section); const newSections = [...prev, section]; if (newSections.length > 2) newSections.shift(); return newSections; }); };

  // State update wrappers (Same as before)
  const updateRoom = (updates: Partial<AppState['roomDimensions']>) => actions.updateProjectData({ roomDimensions: { ...state.roomDimensions!, ...updates } });
  const updateNetwork = (updates: Partial<AppState['networkConfig']>) => actions.updateProjectData({ networkConfig: { ...state.networkConfig!, ...updates } });
  const updateFoh = (updates: Partial<AppState['fohConfig']>) => actions.updateProjectData({ fohConfig: { ...state.fohConfig!, ...updates } });
  const updateFrontFill = (updates: Partial<AppState['frontFill']>) => actions.updateProjectData({ frontFill: { ...state.frontFill!, ...updates } });
  const updateOutFill = (updates: Partial<AppState['outFill']>) => actions.updateProjectData({ outFill: { ...state.outFill!, ...updates } });
  const updateMonitors = (updates: Partial<MonitorConfig>) => actions.updateProjectData({ monitorConfig: { ...state.monitorConfig, ...updates } });

  // Splay Preset Logic (Same)
  const splayCount = state.splayAngles ? state.splayAngles.split(',').filter(s => s.trim() !== '').length : 0;
  const splayMismatch = state.splayAngles !== "" && splayCount !== state.paBoxCount;
  const applySplayPreset = (type: 'J' | 'Arc' | 'Linear') => {
    let angles: number[] = []; const n = state.paBoxCount;
    if (type === 'Linear') { angles = Array(n).fill(0); } 
    else if (type === 'Arc') { angles = Array(n).fill(2.5); } 
    else if (type === 'J') { const third = Math.floor(n/3); for(let i=0; i<n; i++) { if (i < third) angles.push(0); else if (i < third * 2) angles.push(3); else angles.push(8); } }
    actions.updateProjectData({ splayAngles: angles.join(', ') });
  };

  const applyTargetPreset = (type: 'corp' | 'concert' | 'festival') => {
      if (type === 'corp') { actions.updateProjectData({ targetSPL: 95, fohDistance: 25, precedenceMs: 5 }); } 
      else if (type === 'concert') { actions.updateProjectData({ targetSPL: 102, fohDistance: 35, precedenceMs: 12 }); } 
      else if (type === 'festival') { actions.updateProjectData({ targetSPL: 105, fohDistance: 50, precedenceMs: 15 }); }
  };

  // Tower Helpers (Same)
  const addTower = (e: React.MouseEvent) => { e.stopPropagation(); const newTowers = [...state.towers, { id: `Delay ${state.towers.length + 1}`, distance: (state.towers.length + 1) * 50, distanceUnit: 'm' as const, height: 0, model: 'L-Acoustics Kara II', boxCount: 6, count: 2, width: 8 }]; actions.updateProjectData({ towers: newTowers }); };
  const removeTower = (index: number) => { actions.updateProjectData({ towers: state.towers.filter((_, i) => i !== index) }); };
  const updateTower = (index: number, updates: Partial<DelayTower>) => { const newTowers = [...state.towers]; newTowers[index] = { ...newTowers[index], ...updates }; actions.updateProjectData({ towers: newTowers }); };

  // Calculate & Export (Same)
  const calculate = useCallback(() => { if (!activeProject) return; const calculatedResults = runSystemSimulation(activeProject.data); setResult(calculatedResults); setView('results'); setShow3D(false); window.scrollTo({ top: 0, behavior: 'smooth' }); }, [activeProject]); 
  const handleCopyReport = async () => { if (!result) return; let text = `LIVESYNC PRO REPORT...`; /* ... abbreviated for brevity ... */ try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch (err) { console.error('Failed to copy', err); } };
  const handleDownloadPDF = async () => { if (!result || !activeProject) return; setGeneratingPdf(true); try { await generateSystemReportPDF(state, activeProject, result); } catch (e) { console.error(e); alert("Error generando PDF."); } finally { setGeneratingPdf(false); } };
  const handleDownloadDXF = () => { if (!result || !state || !activeProject) return; generateSystemDXF(state, activeProject.name); };

  const handleRedeemLocked = async () => { if (!lockedLicenseInput.trim()) return; setRedeemLoading(true); try { const { data, error } = await supabase.rpc('redeem_license_key', { input_code: lockedLicenseInput.trim() }); if (error) throw error; if (data && data.success) { alert(data.message); await actions.refreshUser(); } else { alert(data?.message || 'Error al canjear código.'); } } catch (err: any) { console.error(err); alert('Error de conexión o código inválido. ' + err.message); } finally { setRedeemLoading(false); setLockedLicenseInput(''); } };

  // --- RENDER MODES (Landing, Login, etc. - UNCHANGED) ---
  if (viewMode === 'landing') return ( <> {showDirectory && <DirectoryView onClose={() => setShowDirectory(false)} />} <LandingPage onLoginClick={() => setViewMode('login')} onOpenDirectory={() => setShowDirectory(true)} /> </> );
  if (viewMode === 'login') return <AccessGate onLogin={actions.loginWithPin} onBack={() => setViewMode('landing')} onJoinTeam={actions.joinTeam} />;
  if (viewMode === 'checking') return ( <div className="min-h-screen flex items-center justify-center bg-slate-950"> <div className="text-center"> <div className="w-12 h-12 border-4 border-cyan-500/30 border-t-cyan-500 rounded-full animate-spin mx-auto mb-4"></div> <p className="text-slate-400 text-sm animate-pulse">Verificando Licencia...</p> </div> </div> );
  if (viewMode === 'locked') { /* ... (Locked view content same as before) ... */ return ( <div className="min-h-screen flex flex-col items-center justify-center bg-slate-950 p-6 relative overflow-hidden"> <div className="relative z-10 w-full max-w-md bg-slate-900 border border-white/10 rounded-2xl p-8 shadow-2xl animate-in zoom-in-95 duration-300"> <div className="flex flex-col items-center text-center"> <h2 className="text-2xl font-bold text-white mb-2">Suscripción Inactiva</h2> <div className="bg-slate-800/50 p-4 rounded-xl border border-white/10 w-full mb-6 text-left"> <p className="text-[10px] text-emerald-400 uppercase font-bold mb-2 flex items-center gap-1"><Key size={12}/> Activar Licencia</p> <div className="flex gap-2"> <input type="text" placeholder="XXXX-XXXX" value={lockedLicenseInput} onChange={(e) => setLockedLicenseInput(e.target.value.toUpperCase())} className="bg-black/40 border border-white/10 rounded-lg px-3 py-2 text-xs text-white w-full outline-none focus:border-emerald-500 font-mono uppercase" onKeyDown={(e) => { if(e.key === 'Enter') handleRedeemLocked(); }} /> <button onClick={handleRedeemLocked} disabled={redeemLoading || !lockedLicenseInput} className="bg-emerald-500 hover:bg-emerald-400 text-black px-3 py-2 rounded-lg font-bold text-xs transition-colors disabled:opacity-50"> {redeemLoading ? '...' : 'Canjear'} </button> </div> </div> <button onClick={handleLogout} className="mt-6 text-xs text-slate-500 hover:text-red-400 flex items-center gap-2 transition-colors"> <LogOut size={12}/> Cerrar Sesión </button> </div> </div> </div> ); }

  // --- APP VIEW ---
  return (
    <div className="min-h-screen pb-20 selection:bg-cyan-500/30 selection:text-white flex flex-col">
      <HelpModal isOpen={helpOpen} onClose={() => setHelpOpen(false)} topicKey={activeHelpTopic} />
      {showDirectory && <DirectoryView onClose={() => setShowDirectory(false)} />}

      <header className="sticky top-0 z-50 backdrop-blur-2xl bg-slate-950/60 border-b border-white/5 shadow-2xl">
        <div className="max-w-7xl mx-auto px-4 md:px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3 md:gap-4">
            {!activeProjectId ? (
                <>
                    <div className="relative w-8 h-8 md:w-10 md:h-10 group cursor-pointer" onClick={handleBackToHub}>
                        <img alt="Logo" className="relative w-full h-full object-contain brightness-125 drop-shadow-[0_0_15px_rgba(6,182,212,0.8)]" src="https://hostedimages-cdn.aweber-static.com/MjM0MTQ0NQ==/thumbnail/188302f5ca5241bd9111d44862883f63.png"/>
                    </div>
                    <div>
                        <h1 className="text-lg md:text-2xl font-bold text-white tracking-tight leading-none">LiveSync <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-purple-400">Pro</span></h1>
                        <p className="text-[8px] md:text-[9px] text-slate-400 font-bold tracking-[0.2em] uppercase mt-1">Project Hub</p>
                    </div>
                </>
            ) : (
                <>
                    <button onClick={handleBackToHub} className="mr-2 p-2 rounded-lg bg-slate-800 text-slate-400 hover:text-white hover:bg-slate-700 transition-all border border-white/10" title="Volver al Hub"><Grid size={18} /></button>
                    <div>
                        <h1 className="text-lg md:text-xl font-bold text-white tracking-tight leading-none flex items-center gap-2">{activeProject?.name}</h1>
                        <div className="flex items-center gap-2 mt-1">
                            {activeProject?.client && <span className="text-[9px] text-slate-500 font-bold uppercase tracking-widest">{activeProject.client}</span>}
                            {currentUser && <span className="px-1.5 py-0.5 rounded-full bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 text-[8px] flex items-center gap-1" title="Cloud Sync"><Cloud size={8}/></span>}
                        </div>
                    </div>
                </>
            )}
          </div>
          
          <div className="flex items-center gap-3 md:gap-4">
             <button onClick={() => setShowDirectory(true)} className="hidden md:flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-slate-400 hover:text-cyan-400 transition-colors border border-transparent hover:border-cyan-500/20 hover:bg-cyan-500/10 px-3 py-2 rounded-lg"><Users size={16} /> Directorio</button>
             <button onClick={() => openHelp('ENV_BASIC')} className="hidden md:flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-slate-400 hover:text-cyan-400 transition-colors"><HelpCircle size={16} /> Ayuda</button>
             {activeProjectId && view === 'input' && ( <button onClick={resetConfig} className="p-2 md:p-2.5 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-all border border-transparent" title="Reiniciar Configuración"><Trash2 size={18} /></button> )}
             {activeProjectId && view === 'results' && ( <button onClick={() => setView('input')} className="bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white border border-white/10 hover:border-white/20 px-3 py-2 md:px-5 md:py-2.5 rounded-xl transition-all text-[10px] md:text-xs font-bold uppercase tracking-wider flex items-center gap-2 backdrop-blur-md"><ArrowLeft size={14} /> <span className="hidden md:inline">Configure</span></button> )}
             <button onClick={handleLogout} className="hidden md:flex p-2 md:p-2.5 rounded-xl text-slate-400 hover:text-red-400 hover:bg-red-500/10 transition-all border border-transparent hover:border-red-500/20" title="Cerrar Sesión"><LogOut size={18} /></button>
             <button onClick={() => setMobileMenuOpen(!mobileMenuOpen)} className="md:hidden p-2 text-slate-400 hover:text-white transition-colors">{mobileMenuOpen ? <X size={24} /> : <Menu size={24} />}</button>
          </div>
        </div>
      </header>

      {/* ... (Mobile Menu Logic Same as before) ... */}

      <main className="flex-1 w-full max-w-7xl mx-auto md:px-6 z-10">
          {!activeProjectId ? (
             <ProjectHub 
                projects={projects}
                onOpenProject={handleOpenProject}
                onCreateProject={actions.createProject}
                onDeleteProject={actions.deleteProject}
                onRenameProject={actions.renameProject}
                onDuplicateProject={actions.duplicateProject}
                onTogglePrivacy={actions.toggleProjectVisibility}
                isLoading={isLoadingProjects}
                onRefresh={actions.manualSync}
                currentUser={currentUser}
                onCreateTeam={actions.createTeam}
                onLeaveTeam={actions.leaveTeam}
                onJoinTeam={actions.joinTeam}
                teamMembers={teamMembers}
                onKickMember={actions.kickMember}
            />
          ) : (
            <div className="py-8 md:py-12">
               {view === 'input' && (
                 <div className="animate-in fade-in slide-in-from-bottom-4 duration-700 px-4 md:px-0">
                   <div className="text-center mb-12 md:mb-16">
                     <h2 className="text-3xl md:text-5xl font-bold text-white mb-4 md:mb-6 drop-shadow-2xl tracking-tight">Configuración del Sistema</h2>
                     <p className="text-slate-400 max-w-lg mx-auto text-sm md:text-lg font-light leading-relaxed">Proyecto: <span className="text-white font-bold">{activeProject.name}</span>. Define los parámetros acústicos y mecánicos.</p>
                   </div>
                   
                   <AccordionSection id="env" title="Entorno y Atmósfera" subTitle="Condiciones climáticas y físicas" icon={<Waves size={24} />} isOpen={openSections.includes('env')} onToggle={() => toggleSection('env')} onOpenHelp={() => openHelp('ENV_BASIC')}>
                     <div><EnvironmentalControls state={state} onChange={actions.updateProjectData} activeTab={activeTab} setActiveTab={setActiveTab} onOpenHelp={openHelp}/></div>
                   </AccordionSection>

                   <AccordionSection id="main" title="Sistema Principal (PA)" subTitle="Arreglos principales y posicionamiento" icon={<AudioWaveform size={24} />} isOpen={openSections.includes('main')} onToggle={() => toggleSection('main')} onOpenHelp={() => openHelp('SYS_MAIN')}>
                      <div className="space-y-8 md:space-y-10">
                        {/* ... Keep Main PA Controls ... */}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-10">
                          <InputGroup label="Configuración" icon={<Settings size={14}/>}><StyledSelect value={state.mainPASetup} onChange={(e) => actions.updateProjectData({ mainPASetup: e.target.value as any })}><option value="stereo" className="bg-slate-900 text-slate-200">Stereo (L/R Arrays)</option><option value="mono" className="bg-slate-900 text-slate-200">Mono / Center Array</option></StyledSelect></InputGroup>
                          <InputGroup label="Modelo Main (Top)" icon={<Box size={14}/>}><StyledSelect value={state.paModel} onChange={(e) => actions.updateProjectData({ paModel: e.target.value })}>{Object.keys(SPEAKER_MODELS).map(brand => ( <optgroup label={brand} key={brand} className="bg-slate-900 text-slate-400 font-bold">{SPEAKER_MODELS[brand].filter(m => m.category === 'top').map(m => (<option key={m.name} value={`${brand} ${m.name}`} className="bg-slate-900 text-slate-200 font-normal">{m.name}</option>))}</optgroup>))}</StyledSelect></InputGroup>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8"><InputGroup label="Cajas Main por Lado"><StyledInput type="number" min="1" max="24" value={state.paBoxCount} onChange={e => actions.updateProjectData({paBoxCount: parseInt(e.target.value) || 0})} /></InputGroup><InputGroup label="Altura Array (m)"><StyledInput type="number" step="0.1" value={state.paHeight} onChange={e => actions.updateProjectData({paHeight: parseFloat(e.target.value)})} /></InputGroup><InputGroup label="Ancho Escenario (m)"><StyledInput type="number" step="0.1" value={state.stageWidth} onChange={e => actions.updateProjectData({stageWidth: parseFloat(e.target.value)})} /></InputGroup></div>
                        {/* Subwoofer Section */}
                        <div className="p-4 md:p-6 bg-slate-900/50 border border-purple-500/20 rounded-2xl backdrop-blur-sm"><div className="flex items-center gap-3 mb-6 border-b border-white/5 pb-2"><div className="p-2 bg-purple-500/20 rounded-lg text-purple-400"><Speaker size={16}/></div><h4 className="text-xs font-bold uppercase text-slate-300 tracking-widest">Subwoofer Array Designer</h4></div><div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8"><div className="md:col-span-1"><InputGroup label="Modelo de Subwoofer"><StyledSelect value={state.subModel} onChange={(e) => actions.updateProjectData({ subModel: e.target.value })}>{Object.keys(SPEAKER_MODELS).map(brand => ( <optgroup label={brand} key={brand} className="bg-slate-900 text-slate-400 font-bold">{SPEAKER_MODELS[brand].filter(m => m.category === 'sub').map(m => (<option key={m.name} value={`${brand} ${m.name}`} className="bg-slate-900 text-slate-200 font-normal">{m.name}</option>))}</optgroup>))}</StyledSelect></InputGroup></div><InputGroup label="Topología / Modo"><StyledSelect value={state.subArrayMode} onChange={(e) => actions.updateProjectData({ subArrayMode: e.target.value as any })}><option value="omni" className="bg-slate-900 text-slate-200">Omnidireccional (Estándar)</option><option value="cardioid" className="bg-slate-900 text-slate-200">Cardioide Invertido (CSA)</option><option value="end-fire" className="bg-slate-900 text-slate-200">End-Fire Line</option></StyledSelect></InputGroup><InputGroup label="Cantidad Total Subs"><StyledInput type="number" min="0" max="64" value={state.subBoxCount} onChange={e => actions.updateProjectData({subBoxCount: parseInt(e.target.value) || 0})} /></InputGroup></div></div>
                        <InputGroup label="Ángulos de Separación (Splay)" error={splayMismatch ? `Cajas: ${state.paBoxCount} vs Ángulos: ${splayCount}` : undefined}><div className="flex justify-between items-center mb-2"><div className="flex items-center gap-2"><span className="hidden md:inline"></span></div><HelpTrigger topic="SYS_SPLAY" onOpen={openHelp} /></div><SplayEditor boxCount={state.paBoxCount} value={state.splayAngles} onChange={(val) => actions.updateProjectData({ splayAngles: val })} /><div className="flex flex-wrap items-center gap-2 mt-2"><span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">Presets Rápidos:</span><button onClick={() => applySplayPreset('Linear')} className="text-[10px] bg-white/5 hover:bg-white/10 border border-white/10 px-2 py-1 rounded text-slate-400 hover:text-white transition-colors">0° (Tiro Largo)</button><button onClick={() => applySplayPreset('J')} className="text-[10px] bg-white/5 hover:bg-white/10 border border-white/10 px-2 py-1 rounded text-slate-400 hover:text-white transition-colors">J-Shape</button><button onClick={() => applySplayPreset('Arc')} className="text-[10px] bg-white/5 hover:bg-white/10 border border-white/10 px-2 py-1 rounded text-slate-400 hover:text-white transition-colors">Arco Constante</button></div></InputGroup>
                     </div>
                   </AccordionSection>

                   <AccordionSection id="targets" title="Objetivos de Calibración" subTitle="Metas de SPL y Distancias" icon={<Ruler size={24} />} isOpen={openSections.includes('targets')} onToggle={() => toggleSection('targets')} onOpenHelp={() => openHelp('SYS_TARGETS')}>
                     {/* ... Targets Content ... */}
                     <div className="space-y-8"><div className="bg-cyan-500/10 border border-cyan-500/20 p-4 rounded-xl"><div className="flex items-center gap-2 mb-3"><Zap size={14} className="text-cyan-400"/><span className="text-[10px] font-bold uppercase tracking-widest text-cyan-300">Asistente de Objetivos (Presets Rápidos)</span></div><div className="grid grid-cols-3 gap-2"><button onClick={() => applyTargetPreset('corp')} className="bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 text-xs font-bold py-2 px-3 rounded-lg transition-all border border-transparent hover:border-cyan-500/40">Corporativo</button><button onClick={() => applyTargetPreset('concert')} className="bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 text-xs font-bold py-2 px-3 rounded-lg transition-all border border-transparent hover:border-cyan-500/40">Concierto</button><button onClick={() => applyTargetPreset('festival')} className="bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 text-xs font-bold py-2 px-3 rounded-lg transition-all border border-transparent hover:border-cyan-500/40">Festival</button></div></div><div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8"><InputGroup label="Offset Físico Subs (m)" icon={<ArrowLeft size={14}/>}><StyledInput type="number" step="0.1" value={state.subDistance} onChange={e => actions.updateProjectData({subDistance: parseFloat(e.target.value)})} /></InputGroup><div className="grid grid-cols-2 gap-4"><InputGroup label="Frec. Crossover (Hz)"><StyledInput type="number" value={state.crossoverFreq} onChange={e => actions.updateProjectData({crossoverFreq: parseFloat(e.target.value)})} /></InputGroup><InputGroup label="Tipo Filtro DSP"><StyledSelect value={state.crossoverFilterType} onChange={e => actions.updateProjectData({crossoverFilterType: e.target.value as any})}><option value="LR24" className="bg-slate-900 text-slate-200">L-R 24dB/oct (Std)</option><option value="BW24" className="bg-slate-900 text-slate-200">Butterworth 24dB</option></StyledSelect></InputGroup></div></div><div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8"><InputGroup label="SPL Objetivo (dB A-Weighted)"><StyledInput type="number" value={state.targetSPL} onChange={e => actions.updateProjectData({targetSPL: parseFloat(e.target.value)})} /></InputGroup><InputGroup label="Distancia FOH (m)"><StyledInput type="number" value={state.fohDistance} onChange={e => actions.updateProjectData({fohDistance: parseFloat(e.target.value)})} /></InputGroup></div></div>
                   </AccordionSection>

                   <div className="mt-12 md:mt-20 mb-8 md:mb-12 sticky bottom-4 z-40 px-2 md:px-0">
                     <div className="absolute inset-0 bg-slate-950/80 backdrop-blur-xl rounded-2xl -z-10 md:hidden border border-white/10"></div>
                     <button onClick={calculate} className="group relative bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-base md:text-lg font-bold py-4 px-8 md:py-5 md:px-20 rounded-2xl transition-all shadow-[0_0_40px_rgba(6,182,212,0.3)] hover:shadow-[0_0_80px_rgba(6,182,212,0.5)] transform hover:-translate-y-1 flex items-center justify-center gap-3 md:gap-4 overflow-hidden w-full md:w-auto mx-auto border-t border-white/20"><div className="absolute inset-0 bg-white/30 translate-y-full group-hover:translate-y-0 transition-transform duration-500 skew-y-12"></div><Calculator className="relative z-10 w-[22px] h-[22px] md:w-[26px] md:h-[26px]" /> <span className="relative z-10 tracking-wide">CALCULAR SISTEMA</span></button>
                   </div>
                 </div>
               )}

               {view === 'results' && (
                 <div className="animate-in slide-in-from-right duration-700 px-4 md:px-0">
                    <div className="flex flex-col md:flex-row items-center justify-between mb-6 bg-slate-950/40 px-4 md:px-6 py-4 rounded-2xl border border-white/10 backdrop-blur-xl shadow-2xl gap-4">
                       <div className="flex items-center gap-4 w-full md:w-auto"><div className="w-10 h-10 bg-gradient-to-br from-cyan-500 to-blue-600 rounded-lg flex items-center justify-center shadow-[0_0_20px_rgba(6,182,212,0.3)] shrink-0"><Activity className="text-white" size={18} /></div><div><h2 className="text-lg font-bold text-white leading-tight">Reporte Técnico</h2><p className="text-slate-400 text-[10px] font-medium tracking-wide uppercase">Análisis de alineación y logística</p></div></div>
                       <div className="flex gap-2 md:gap-3 w-full md:w-auto"><button onClick={() => setShow3D(!show3D)} className={`flex-1 md:flex-none justify-center px-4 py-2 rounded-lg flex items-center gap-2 transition-all font-bold tracking-wide text-[10px] uppercase border ${show3D ? 'bg-cyan-500 text-black border-cyan-500' : 'bg-black/30 text-cyan-400 border-cyan-500/30 hover:border-cyan-500/50'}`}><Cuboid size={14} /> {show3D ? 'Ocultar 3D' : '3D'}</button><button onClick={handleCopyReport} className="flex-1 md:flex-none justify-center flex items-center gap-2 bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/30 text-cyan-400 px-4 py-2 rounded-lg text-[10px] font-bold uppercase tracking-widest transition-all shadow-[0_0_15px_rgba(6,182,212,0.1)] hover:shadow-[0_0_25px_rgba(6,182,212,0.2)]">{copied ? <CheckCircle2 size={14} className="text-emerald-400"/> : <ClipboardCopy size={14}/>} {copied ? 'Copiado' : 'Copy'}</button><button onClick={handleDownloadPDF} disabled={generatingPdf} className="flex-1 md:flex-none justify-center flex items-center gap-2 bg-purple-500/10 hover:bg-purple-500/20 border border-purple-500/30 text-purple-300 px-4 py-2 rounded-lg text-[10px] font-bold uppercase tracking-widest transition-all shadow-[0_0_15px_rgba(168,85,247,0.1)] hover:shadow-[0_0_25px_rgba(168,85,247,0.2)]"><FileDown size={14}/> {generatingPdf ? '...' : 'PDF'}</button><button onClick={handleDownloadDXF} className="flex-1 md:flex-none justify-center flex items-center gap-2 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 text-emerald-400 px-4 py-2 rounded-lg text-[10px] font-bold uppercase tracking-widest transition-all shadow-[0_0_15px_rgba(16,185,129,0.1)] hover:shadow-[0_0_25px_rgba(16,185,129,0.2)]"><PenTool size={14}/> CAD</button></div>
                    </div>
                    {show3D && (<div className="mb-8 animate-in fade-in zoom-in duration-500"><div className="bg-slate-950/40 backdrop-blur-xl rounded-3xl border border-cyan-500/30 p-1 shadow-[0_0_40px_rgba(6,182,212,0.05)]"><Visualizer3D state={state} /></div><div className="text-center mt-2 text-[9px] md:text-[10px] text-slate-500 uppercase font-bold tracking-widest">Visualización Geométrica (Click + Arrastrar para rotar)</div></div>)}
                   <ResultsVisualizer result={result} state={state} onOpenHelp={openHelp} />
                   <div className="mt-20 flex justify-center pb-12"><button onClick={() => setView('input')} className="group text-slate-400 hover:text-white flex items-center gap-3 px-10 py-4 rounded-full bg-slate-950/30 hover:bg-slate-900 border border-white/5 hover:border-white/20 transition-all font-bold tracking-wide text-sm backdrop-blur-sm"><ArrowLeft size={18} className="group-hover:-translate-x-1 transition-transform" /> VOLVER A CONFIGURACIÓN</button></div>
                 </div>
               )}
            </div>
          )}
      </main>

      {/* UPDATED FOOTER WITH SYNC STATUS & RETRY BUTTON */}
      {currentUser && (
          <footer className="fixed bottom-0 left-0 w-full bg-black/80 backdrop-blur-md border-t border-white/10 px-4 py-2 text-[9px] text-slate-500 flex justify-between items-center z-[100] font-mono">
              <div className="flex items-center gap-3">
                  <div className="flex items-center gap-2">
                      <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></div>
                      <span>{currentUser.email}</span>
                  </div>
                  {/* Real-time Sync Status Indicator */}
                  {syncStatus === 'saving' && (
                      <span className="flex items-center gap-1 text-yellow-400 animate-pulse border-l border-white/10 pl-3">
                          <RefreshCw size={10} className="animate-spin"/> Guardando...
                      </span>
                  )}
                  {syncStatus === 'saved' && (
                      <span className="flex items-center gap-1 text-emerald-400 border-l border-white/10 pl-3 transition-opacity duration-1000">
                          <Check size={10}/> Guardado
                      </span>
                  )}
                  {syncStatus === 'error' && (
                      <div className="flex items-center gap-2 border-l border-white/10 pl-3">
                          <span className="flex items-center gap-1 text-red-400">
                              <AlertTriangle size={10}/> {syncMessage || 'Error al guardar'}
                          </span>
                          <button 
                            onClick={actions.manualSync}
                            className="bg-red-500/20 hover:bg-red-500/40 text-red-300 px-2 py-0.5 rounded transition-colors uppercase font-bold"
                          >
                              Reintentar
                          </button>
                      </div>
                  )}
              </div>
              
              <div className="flex items-center gap-4">
                  <span title="Supabase User UUID" className="hidden sm:inline">UID: {currentUser.id.substring(0,8)}...</span>
                  <span className={`font-bold border-l border-white/10 pl-4 flex items-center gap-1 ${syncStatus === 'error' ? 'text-red-500' : 'text-cyan-500'}`}>
                      <Database size={10} /> {syncStatus === 'error' ? 'OFFLINE' : 'CLOUD SYNC ACTIVE'}
                  </span>
              </div>
          </footer>
      )}
    </div>
  );
};

export default App;
