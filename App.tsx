
import React, { useState, useCallback, useEffect } from 'react';
import { Activity, Plus, Trash2, Box, Settings, Ruler, ArrowLeft, Calculator, Waves, AudioWaveform, Zap, HelpCircle, LogOut, Speaker, ShieldCheck, CheckSquare, Network, Cuboid, FileDown, ClipboardCopy, CheckCircle2, PenTool, Home, Users, Menu, X, Sliders, Cpu, Cable, LayoutTemplate, Grid, ScanLine, Mic2, Lock, RefreshCw, Mail, Cloud, Database, Key } from 'lucide-react';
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

// --- Main Application ---

const App: React.FC = () => {
  // Use Custom Hook for all Logic
  const { 
      projects, 
      activeProject, 
      activeProjectId, 
      state, 
      currentUser, 
      viewMode, 
      isLoadingProjects,
      actions,
      setViewMode 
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

  // --- UI Helpers ---

  const handleOpenProject = (id: string) => {
      actions.openProject(id);
      setView('input');
      setResult(null);
      window.scrollTo(0, 0);
  };

  const handleBackToHub = () => {
      actions.closeProject();
      setResult(null);
  };

  const handleLogout = () => {
      actions.logout();
      setResult(null);
      setView('input');
  };

  const openHelp = (topic: HelpTopicKey) => {
    setActiveHelpTopic(topic);
    setHelpOpen(true);
  };

  const resetConfig = () => {
      if(confirm("¿Estás seguro de reiniciar la configuración de ESTE proyecto a los valores por defecto?")) {
          actions.resetProject();
      }
  }

  const toggleSection = (section: string) => {
    setOpenSections(prev => {
      if (prev.includes(section)) return prev.filter(s => s !== section);
      const newSections = [...prev, section];
      if (newSections.length > 2) newSections.shift();
      return newSections;
    });
  };

  // State update wrappers
  const updateRoom = (updates: Partial<AppState['roomDimensions']>) => actions.updateProjectData({ roomDimensions: { ...state.roomDimensions!, ...updates } });
  const updateNetwork = (updates: Partial<AppState['networkConfig']>) => actions.updateProjectData({ networkConfig: { ...state.networkConfig!, ...updates } });
  const updateFoh = (updates: Partial<AppState['fohConfig']>) => actions.updateProjectData({ fohConfig: { ...state.fohConfig!, ...updates } });
  const updateFrontFill = (updates: Partial<AppState['frontFill']>) => actions.updateProjectData({ frontFill: { ...state.frontFill!, ...updates } });
  const updateOutFill = (updates: Partial<AppState['outFill']>) => actions.updateProjectData({ outFill: { ...state.outFill!, ...updates } });
  const updateMonitors = (updates: Partial<MonitorConfig>) => actions.updateProjectData({ monitorConfig: { ...state.monitorConfig, ...updates } });

  // Specialized State Updaters
  const splayCount = state.splayAngles ? state.splayAngles.split(',').filter(s => s.trim() !== '').length : 0;
  const splayMismatch = state.splayAngles !== "" && splayCount !== state.paBoxCount;

  const applySplayPreset = (type: 'J' | 'Arc' | 'Linear') => {
    let angles: number[] = [];
    const n = state.paBoxCount;
    if (type === 'Linear') {
      angles = Array(n).fill(0);
    } else if (type === 'Arc') {
      angles = Array(n).fill(2.5); 
    } else if (type === 'J') {
       const third = Math.floor(n/3);
       for(let i=0; i<n; i++) {
         if (i < third) angles.push(0);
         else if (i < third * 2) angles.push(3);
         else angles.push(8);
       }
    }
    actions.updateProjectData({ splayAngles: angles.join(', ') });
  };

  const applyTargetPreset = (type: 'corp' | 'concert' | 'festival') => {
      if (type === 'corp') {
          actions.updateProjectData({ targetSPL: 95, fohDistance: 25, precedenceMs: 5 });
      } else if (type === 'concert') {
          actions.updateProjectData({ targetSPL: 102, fohDistance: 35, precedenceMs: 12 });
      } else if (type === 'festival') {
          actions.updateProjectData({ targetSPL: 105, fohDistance: 50, precedenceMs: 15 });
      }
  };

  const addTower = (e: React.MouseEvent) => {
    e.stopPropagation();
    const newTowers = [
        ...state.towers,
        {
          id: `Delay ${state.towers.length + 1}`,
          distance: (state.towers.length + 1) * 50,
          distanceUnit: 'm' as const,
          height: 0,
          model: 'L-Acoustics Kara II',
          boxCount: 6,
          count: 2,
          width: 8
        }
    ];
    actions.updateProjectData({ towers: newTowers });
  };

  const removeTower = (index: number) => {
    actions.updateProjectData({ towers: state.towers.filter((_, i) => i !== index) });
  };

  const updateTower = (index: number, updates: Partial<DelayTower>) => {
      const newTowers = [...state.towers];
      newTowers[index] = { ...newTowers[index], ...updates };
      actions.updateProjectData({ towers: newTowers });
  };

  // --- CALCULATION ENGINE ---
  const calculate = useCallback(() => {
    if (!activeProject) return; 
    const calculatedResults = runSystemSimulation(activeProject.data);
    setResult(calculatedResults);
    setView('results');
    setShow3D(false); 
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [activeProject]); 

  const handleCopyReport = async () => {
    if (!result) return;
    let text = `LIVESYNC PRO REPORT - ${activeProject?.name || 'Project'}\n`;
    text += `Temp: ${state.temperature}°C | Hum: ${state.humidity}% | Wind: ${state.windSpeed}m/s\n`;
    text += `\n--- ACOUSTIC HEALTH ---\n`;
    text += `STI: ${result.acousticAnalysis.sti.toFixed(2)}\n`;
    text += `WST Compliant: ${result.acousticAnalysis.wstAnalysis.isWSTCompliant ? 'YES' : 'NO'}\n`;
    text += `Refraction: ${result.acousticAnalysis.refraction.gradientType}\n`;
    text += "\n--- ALIGNMENT ---\n";
    result.towers.forEach(t => { text += `${t.id}: ${t.delayTime.toFixed(2)}ms | ${t.gainTrim.toFixed(1)}dB\n`; });
    text += "\n--- LOGISTICS ---\n";
    text += `Total Weight: ${result.logistics.totalWeight}kg\n`;
    text += `Power: ${result.logistics.powerRequirements}\n`;
    text += `Thermal Compression: ${result.logistics.powerDynamics.powerCompressionDB}dB (Est. Voice Coil: ${result.logistics.powerDynamics.voiceCoilTemp}°C)\n`;
    try {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    } catch (err) {
        console.error('Failed to copy', err);
    }
  };

  const handleDownloadPDF = async () => {
    if (!result || !activeProject) return;
    setGeneratingPdf(true);
    try {
        await generateSystemReportPDF(state, activeProject, result);
    } catch (e) {
        console.error(e);
        alert("Error generando PDF completo. Revise la consola.");
    } finally {
        setGeneratingPdf(false);
    }
  };

  const handleDownloadDXF = () => {
    if (!result || !state || !activeProject) return;
    generateSystemDXF(state, activeProject.name);
  };

  // --- RENDER MODES ---

  if (viewMode === 'landing') {
      return (
        <>
            {showDirectory && <DirectoryView onClose={() => setShowDirectory(false)} />}
            <LandingPage onLoginClick={() => setViewMode('login')} onOpenDirectory={() => setShowDirectory(true)} />
        </>
      );
  }

  if (viewMode === 'login') {
      return <AccessGate onLogin={actions.loginWithPin} onBack={() => setViewMode('landing')} onJoinTeam={actions.joinTeam} />;
  }

  if (viewMode === 'checking') {
      return (
          <div className="min-h-screen flex items-center justify-center bg-slate-950">
              <div className="text-center">
                  <div className="w-12 h-12 border-4 border-cyan-500/30 border-t-cyan-500 rounded-full animate-spin mx-auto mb-4"></div>
                  <p className="text-slate-400 text-sm animate-pulse">Verificando Licencia...</p>
              </div>
          </div>
      );
  }

  if (viewMode === 'locked') {
      const hasError = (currentUser as any)._debug_error;
      return (
          <div className="min-h-screen flex flex-col items-center justify-center bg-slate-950 p-6 relative overflow-hidden">
              <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] bg-red-900/10 rounded-full blur-[100px] pointer-events-none"></div>
              
              <div className="relative z-10 w-full max-w-md bg-slate-900 border border-white/10 rounded-2xl p-8 shadow-2xl animate-in zoom-in-95 duration-300">
                  <div className="flex flex-col items-center text-center">
                      <div className="w-20 h-20 bg-red-500/10 rounded-full flex items-center justify-center mb-6 border border-red-500/20">
                          <Lock size={40} className="text-red-500" />
                      </div>
                      <h2 className="text-2xl font-bold text-white mb-2">Suscripción Inactiva</h2>
                      <p className="text-slate-400 text-sm mb-6 leading-relaxed">
                          Hola <strong>{currentUser?.email || 'Usuario'}</strong>,<br/>
                          Tu cuenta está registrada pero no tienes una licencia activa en este momento.
                      </p>

                      <div className="bg-black/30 w-full p-4 rounded-xl border border-white/5 mb-6 text-left">
                          <p className="text-[10px] text-slate-500 uppercase font-bold mb-1">ID DE USUARIO (PARA SOPORTE)</p>
                          <div className="flex items-center justify-between gap-2">
                              <code className="text-xs text-cyan-400 font-mono truncate">{currentUser?.id || 'ID no disponible'}</code>
                              <button onClick={() => navigator.clipboard.writeText(currentUser?.id || '')} className="text-slate-500 hover:text-white"><ClipboardCopy size={14}/></button>
                          </div>
                      </div>

                      {/* NEW: REDEEM LICENSE (Self-Service) */}
                      <div className="bg-emerald-500/10 p-4 rounded-xl border border-emerald-500/20 w-full mb-4 text-left">
                          <p className="text-[10px] text-emerald-400 uppercase font-bold mb-2 flex items-center gap-1"><Key size={12}/> Tengo una Licencia Personal</p>
                          <div className="flex gap-2">
                              <input 
                                type="text" 
                                placeholder="XXXX-XXXX-XXXX" 
                                className="bg-black/40 border border-white/10 rounded-lg px-3 py-2 text-xs text-white w-full outline-none focus:border-emerald-500 uppercase font-mono"
                                onKeyDown={(e) => {
                                    if(e.key === 'Enter') actions.redeemLicense((e.target as HTMLInputElement).value);
                                }}
                              />
                              <button 
                                onClick={(e) => {
                                    const input = e.currentTarget.previousElementSibling as HTMLInputElement;
                                    actions.redeemLicense(input.value);
                                }}
                                className="bg-emerald-500 hover:bg-emerald-400 text-black px-3 py-2 rounded-lg font-bold text-xs transition-colors"
                              >
                                  Activar
                              </button>
                          </div>
                      </div>

                      {/* JOIN TEAM OPTION */}
                      <div className="bg-purple-500/10 p-4 rounded-xl border border-purple-500/20 w-full mb-6 text-left">
                          <p className="text-[10px] text-purple-400 uppercase font-bold mb-2 flex items-center gap-1"><Users size={12}/> Unirme a un Equipo</p>
                          <div className="flex gap-2">
                              <input 
                                type="text" 
                                placeholder="Código de Equipo" 
                                className="bg-black/40 border border-white/10 rounded-lg px-3 py-2 text-xs text-white w-full outline-none focus:border-purple-500"
                                onKeyDown={(e) => {
                                    if(e.key === 'Enter') actions.joinTeam((e.target as HTMLInputElement).value);
                                }}
                              />
                              <button 
                                onClick={(e) => {
                                    const input = e.currentTarget.previousElementSibling as HTMLInputElement;
                                    actions.joinTeam(input.value);
                                }}
                                className="bg-purple-500 hover:bg-purple-400 text-black px-3 py-2 rounded-lg font-bold text-xs transition-colors"
                              >
                                  Unirse
                              </button>
                          </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3 w-full">
                          <button 
                              onClick={() => window.location.reload()}
                              className="py-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-white font-bold text-xs flex items-center justify-center gap-2 transition-all"
                          >
                              <RefreshCw size={14}/> Verificar Pago
                          </button>
                          <a 
                              href="mailto:support@livesync.pro?subject=Activación de Cuenta"
                              className="py-3 rounded-xl bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/20 text-cyan-400 font-bold text-xs flex items-center justify-center gap-2 transition-all"
                          >
                              <Mail size={14}/> Contactar Soporte
                          </a>
                      </div>

                      <button onClick={handleLogout} className="mt-6 text-xs text-slate-500 hover:text-red-400 flex items-center gap-2 transition-colors">
                          <LogOut size={12}/> Cerrar Sesión
                      </button>
                      
                      <div className="mt-8 pt-4 border-t border-white/5 w-full text-[9px] text-slate-600 font-mono text-center">
                          DEBUG: Status: {currentUser?.subscription_status} | Role: {currentUser?.role} | Team: {currentUser?.team_id || 'null'}
                          {hasError && (
                              <div className="text-red-900 mt-1 font-bold">
                                  Err: {hasError}
                              </div>
                          )}
                      </div>
                  </div>
              </div>
          </div>
      );
  }

  // --- APP VIEW ---
  return (
    <div className="min-h-screen pb-20 selection:bg-cyan-500/30 selection:text-white flex flex-col">
      <HelpModal isOpen={helpOpen} onClose={() => setHelpOpen(false)} topicKey={activeHelpTopic} />
      {showDirectory && <DirectoryView onClose={() => setShowDirectory(false)} />}

      <header className="sticky top-0 z-50 backdrop-blur-2xl bg-slate-950/60 border-b border-white/5 shadow-2xl">
        <div className="max-w-7xl mx-auto px-4 md:px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3 md:gap-4">
            
            {!activeProjectId ? (
                // --- VISTA HUB (Branding Completo) ---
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
                // --- VISTA PROYECTO (Minimalista) ---
                <>
                    <button 
                        onClick={handleBackToHub}
                        className="mr-2 p-2 rounded-lg bg-slate-800 text-slate-400 hover:text-white hover:bg-slate-700 transition-all border border-white/10"
                        title="Volver al Hub de Proyectos"
                    >
                        <Grid size={18} />
                    </button>
                    <div>
                        <h1 className="text-lg md:text-xl font-bold text-white tracking-tight leading-none flex items-center gap-2">
                            {activeProject?.name}
                        </h1>
                        <div className="flex items-center gap-2 mt-1">
                            {activeProject?.client && <span className="text-[9px] text-slate-500 font-bold uppercase tracking-widest">{activeProject.client}</span>}
                            {currentUser && <span className="px-1.5 py-0.5 rounded-full bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 text-[8px] flex items-center gap-1" title="Cloud Sync"><Cloud size={8}/></span>}
                            {currentUser?.team_id && <span className="px-1.5 py-0.5 rounded-full bg-purple-500/10 text-purple-400 border border-purple-500/20 text-[8px] flex items-center gap-1" title="Team Project"><Users size={8}/></span>}
                        </div>
                    </div>
                </>
            )}

          </div>
          
          <div className="flex items-center gap-3 md:gap-4">
             <button onClick={() => setShowDirectory(true)} className="hidden md:flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-slate-400 hover:text-cyan-400 transition-colors border border-transparent hover:border-cyan-500/20 hover:bg-cyan-500/10 px-3 py-2 rounded-lg"><Users size={16} /> Directorio</button>
             <button onClick={() => openHelp('ENV_BASIC')} className="hidden md:flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-slate-400 hover:text-cyan-400 transition-colors"><HelpCircle size={16} /> Ayuda</button>

             {activeProjectId && view === 'input' && (
                 <button onClick={resetConfig} className="p-2 md:p-2.5 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-all border border-transparent" title="Reiniciar Configuración"><Trash2 size={18} /></button>
             )}
             {activeProjectId && view === 'results' && (
               <button onClick={() => setView('input')} className="bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white border border-white/10 hover:border-white/20 px-3 py-2 md:px-5 md:py-2.5 rounded-xl transition-all text-[10px] md:text-xs font-bold uppercase tracking-wider flex items-center gap-2 backdrop-blur-md"><ArrowLeft size={14} /> <span className="hidden md:inline">Configure</span></button>
             )}
             
             <button onClick={handleLogout} className="hidden md:flex p-2 md:p-2.5 rounded-xl text-slate-400 hover:text-red-400 hover:bg-red-500/10 transition-all border border-transparent hover:border-red-500/20" title="Cerrar Sesión"><LogOut size={18} /></button>
             <button onClick={() => setMobileMenuOpen(!mobileMenuOpen)} className="md:hidden p-2 text-slate-400 hover:text-white transition-colors">{mobileMenuOpen ? <X size={24} /> : <Menu size={24} />}</button>
          </div>
        </div>
      </header>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-[45] bg-slate-950/95 backdrop-blur-xl pt-24 px-6 md:hidden flex flex-col gap-6 animate-in slide-in-from-top-10 duration-300">
            <button onClick={() => { handleBackToHub(); setMobileMenuOpen(false); }} className="flex items-center gap-4 text-lg font-bold text-slate-300 p-4 rounded-xl bg-white/5 border border-white/5"><Grid size={20} className="text-slate-400"/> Proyectos</button>
            <button onClick={() => { setShowDirectory(true); setMobileMenuOpen(false); }} className="flex items-center gap-4 text-lg font-bold text-slate-300 p-4 rounded-xl bg-white/5 border border-white/5"><Users size={20} className="text-cyan-400"/> Directorio</button>
            <button onClick={() => { openHelp('ENV_BASIC'); setMobileMenuOpen(false); }} className="flex items-center gap-4 text-lg font-bold text-slate-300 p-4 rounded-xl bg-white/5 border border-white/5"><HelpCircle size={20} className="text-cyan-400"/> Ayuda</button>
            <button onClick={handleLogout} className="flex items-center gap-4 text-lg font-bold text-red-400 p-4 rounded-xl bg-red-500/10 border border-red-500/20 mt-auto mb-10"><LogOut size={20}/> Cerrar Sesión</button>
        </div>
      )}

      <main className="flex-1 w-full max-w-7xl mx-auto md:px-6 z-10">
          {!activeProjectId ? (
             <ProjectHub 
                projects={projects}
                onOpenProject={handleOpenProject}
                onCreateProject={actions.createProject}
                onDeleteProject={actions.deleteProject}
                onRenameProject={actions.renameProject}
                onDuplicateProject={actions.duplicateProject}
                isLoading={isLoadingProjects}
                onRefresh={actions.manualSync}
                currentUser={currentUser}
                onCreateTeam={actions.createTeam}
                onLeaveTeam={actions.leaveTeam}
                onJoinTeam={actions.joinTeam}
            />
          ) : (
            <div className="py-8 md:py-12">
               {currentUser && (
                   <div className="flex justify-end mb-4 px-4 md:px-0">
                       <div className="flex items-center gap-2 text-[10px] text-slate-500 bg-white/5 px-3 py-1 rounded-full">
                           <Cloud size={12} className="text-cyan-500"/>
                           {currentUser.team_id ? `Team Sync: ${currentUser.team_id}` : 'Auto-Guardado Personal'}
                       </div>
                   </div>
               )}

               {view === 'input' && (
                 <div className="animate-in fade-in slide-in-from-bottom-4 duration-700 px-4 md:px-0">
                   <div className="text-center mb-12 md:mb-16">
                     <h2 className="text-3xl md:text-5xl font-bold text-white mb-4 md:mb-6 drop-shadow-2xl tracking-tight">Configuración del Sistema</h2>
                     <p className="text-slate-400 max-w-lg mx-auto text-sm md:text-lg font-light leading-relaxed">
                       Proyecto: <span className="text-white font-bold">{activeProject.name}</span>. Define los parámetros acústicos y mecánicos.
                     </p>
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
                            <StyledSelect value={state.paModel} onChange={(e) => actions.updateProjectData({ paModel: e.target.value })}>
                             {Object.keys(SPEAKER_MODELS).map(brand => ( <optgroup label={brand} key={brand} className="bg-slate-900 text-slate-400 font-bold">{SPEAKER_MODELS[brand].filter(m => m.category === 'top').map(m => (<option key={m.name} value={`${brand} ${m.name}`} className="bg-slate-900 text-slate-200 font-normal">{m.name}</option>))}</optgroup>))}
                           </StyledSelect>
                          </InputGroup>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8">
                          <InputGroup label="Cajas Main por Lado"><StyledInput type="number" min="1" max="24" value={state.paBoxCount} onChange={e => actions.updateProjectData({paBoxCount: parseInt(e.target.value) || 0})} /></InputGroup>
                          <InputGroup label="Altura Array (m)"><StyledInput type="number" step="0.1" value={state.paHeight} onChange={e => actions.updateProjectData({paHeight: parseFloat(e.target.value)})} /></InputGroup>
                          <InputGroup label="Ancho Escenario (m)"><StyledInput type="number" step="0.1" value={state.stageWidth} onChange={e => actions.updateProjectData({stageWidth: parseFloat(e.target.value)})} /></InputGroup>
                       </div>
                       
                       {/* SUBWOOFERS */}
                       <div className="p-4 md:p-6 bg-slate-900/50 border border-purple-500/20 rounded-2xl backdrop-blur-sm">
                         <div className="flex items-center gap-3 mb-6 border-b border-white/5 pb-2">
                            <div className="p-2 bg-purple-500/20 rounded-lg text-purple-400"><Speaker size={16}/></div>
                            <h4 className="text-xs font-bold uppercase text-slate-300 tracking-widest">Subwoofer Array Designer</h4>
                         </div>
                         <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8">
                            <div className="md:col-span-1">
                              <InputGroup label="Modelo de Subwoofer"><StyledSelect value={state.subModel} onChange={(e) => actions.updateProjectData({ subModel: e.target.value })}>{Object.keys(SPEAKER_MODELS).map(brand => ( <optgroup label={brand} key={brand} className="bg-slate-900 text-slate-400 font-bold">{SPEAKER_MODELS[brand].filter(m => m.category === 'sub').map(m => (<option key={m.name} value={`${brand} ${m.name}`} className="bg-slate-900 text-slate-200 font-normal">{m.name}</option>))}</optgroup>))}</StyledSelect></InputGroup>
                            </div>
                            <InputGroup label="Topología / Modo"><StyledSelect value={state.subArrayMode} onChange={(e) => actions.updateProjectData({ subArrayMode: e.target.value as any })}><option value="omni" className="bg-slate-900 text-slate-200">Omnidireccional (Estándar)</option><option value="cardioid" className="bg-slate-900 text-slate-200">Cardioide Invertido (CSA)</option><option value="end-fire" className="bg-slate-900 text-slate-200">End-Fire Line</option></StyledSelect></InputGroup>
                            <InputGroup label="Cantidad Total Subs"><StyledInput type="number" min="0" max="64" value={state.subBoxCount} onChange={e => actions.updateProjectData({subBoxCount: parseInt(e.target.value) || 0})} /></InputGroup>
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
                                        <div className="col-span-3"><InputGroup label="Modelo"><StyledSelect value={state.frontFill?.model} onChange={e => updateFrontFill({ model: e.target.value })} className="!py-2 !text-xs">{Object.keys(SPEAKER_MODELS).map(brand => ( <optgroup label={brand} key={brand} className="bg-slate-900 text-slate-400 font-bold">{SPEAKER_MODELS[brand].filter(m => m.category === 'top').map(m => (<option key={m.name} value={`${brand} ${m.name}`} className="bg-slate-900 text-slate-200 font-normal">{m.name}</option>))}</optgroup>))}</StyledSelect></InputGroup></div>
                                        <div className="col-span-3"><InputGroup label="Cantidad"><StyledInput type="number" value={state.frontFill?.count} onChange={e => updateFrontFill({ count: parseInt(e.target.value) })} className="!py-2 !text-xs" /></InputGroup></div>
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
                                        <div className="col-span-3"><InputGroup label="Modelo"><StyledSelect value={state.outFill?.model} onChange={e => updateOutFill({ model: e.target.value })} className="!py-2 !text-xs">{Object.keys(SPEAKER_MODELS).map(brand => ( <optgroup label={brand} key={brand} className="bg-slate-900 text-slate-400 font-bold">{SPEAKER_MODELS[brand].filter(m => m.category === 'top').map(m => (<option key={m.name} value={`${brand} ${m.name}`} className="bg-slate-900 text-slate-200 font-normal">{m.name}</option>))}</optgroup>))}</StyledSelect></InputGroup></div>
                                        <div className="col-span-3"><InputGroup label="Cajas por Lado"><StyledInput type="number" value={state.outFill?.count} onChange={e => updateOutFill({ count: parseInt(e.target.value) })} className="!py-2 !text-xs" /></InputGroup></div>
                                    </div>
                                )}
                            </div>
                         </div>
                       </div>

                       {/* SPLAY EDITOR */}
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

                   {/* ... Other sections omitted for brevity, logic remains identical ... */}
                   <AccordionSection id="targets" title="Objetivos de Calibración" subTitle="Metas de SPL y Distancias" icon={<Ruler size={24} />} isOpen={openSections.includes('targets')} onToggle={() => toggleSection('targets')} onOpenHelp={() => openHelp('SYS_TARGETS')}>
                     <div className="space-y-8">
                       <div className="bg-cyan-500/10 border border-cyan-500/20 p-4 rounded-xl">
                          <div className="flex items-center gap-2 mb-3"><Zap size={14} className="text-cyan-400"/><span className="text-[10px] font-bold uppercase tracking-widest text-cyan-300">Asistente de Objetivos (Presets Rápidos)</span></div>
                          <div className="grid grid-cols-3 gap-2"><button onClick={() => applyTargetPreset('corp')} className="bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 text-xs font-bold py-2 px-3 rounded-lg transition-all border border-transparent hover:border-cyan-500/40">Corporativo<span className="block text-[9px] font-normal text-cyan-400 mt-0.5">95dB @ 25m</span></button><button onClick={() => applyTargetPreset('concert')} className="bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 text-xs font-bold py-2 px-3 rounded-lg transition-all border border-transparent hover:border-cyan-500/40">Concierto<span className="block text-[9px] font-normal text-cyan-400 mt-0.5">102dB @ 35m</span></button><button onClick={() => applyTargetPreset('festival')} className="bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 text-xs font-bold py-2 px-3 rounded-lg transition-all border border-transparent hover:border-cyan-500/40">Festival<span className="block text-[9px] font-normal text-cyan-400 mt-0.5">105dB @ 50m</span></button></div>
                       </div>
                       <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">
                          <InputGroup label="Offset Físico Subs (m)" icon={<ArrowLeft size={14}/>}><StyledInput type="number" step="0.1" value={state.subDistance} onChange={e => actions.updateProjectData({subDistance: parseFloat(e.target.value)})} /><div className="text-[10px] text-slate-500 mt-1">Distancia física entre Mains y Subs (e.g., Subs delante del escenario).</div></InputGroup>
                          <div className="grid grid-cols-2 gap-4">
                              <InputGroup label="Frec. Crossover (Hz)"><StyledInput type="number" value={state.crossoverFreq} onChange={e => actions.updateProjectData({crossoverFreq: parseFloat(e.target.value)})} /></InputGroup>
                              <InputGroup label="Tipo Filtro DSP"><StyledSelect value={state.crossoverFilterType} onChange={e => actions.updateProjectData({crossoverFilterType: e.target.value as any})}><option value="LR24" className="bg-slate-900 text-slate-200">L-R 24dB/oct (Std)</option><option value="BW24" className="bg-slate-900 text-slate-200">Butterworth 24dB</option><option value="BW12" className="bg-slate-900 text-slate-200">Butterworth 12dB</option></StyledSelect></InputGroup>
                          </div>
                       </div>
                       <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">
                          <InputGroup label="SPL Objetivo (dB A-Weighted)"><StyledInput type="number" value={state.targetSPL} onChange={e => actions.updateProjectData({targetSPL: parseFloat(e.target.value)})} /><div className="text-[10px] text-slate-500 mt-1">Nivel promedio deseado (LEQ) en la consola.</div></InputGroup>
                          <InputGroup label="Distancia FOH (m)"><StyledInput type="number" value={state.fohDistance} onChange={e => actions.updateProjectData({fohDistance: parseFloat(e.target.value)})} /><div className="text-[10px] text-slate-500 mt-1 flex items-center gap-1">Recomendado: 1.5x Ancho Escenario (Aprox 30-40m).</div></InputGroup>
                       </div>
                     </div>
                   </AccordionSection>

                   <AccordionSection id="delays" title="Torres de Delay" subTitle="Zonas de refuerzo sonoro" icon={<Zap size={24} />} isOpen={openSections.includes('delays')} onToggle={() => toggleSection('delays')} onOpenHelp={() => openHelp('DELAY_THEORY')}>
                     <div className="space-y-6">
                       <div className="flex justify-between items-center mb-6 border-b border-white/5 pb-4"><h4 className="text-xs font-bold uppercase text-slate-500 tracking-widest">Inventario de Torres {state.mainPASetup === 'stereo' ? '(L/R)' : ''}</h4><button onClick={addTower} className="text-[10px] font-bold bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-400 px-4 py-2 rounded-lg border border-cyan-500/20 transition-all flex items-center gap-2 hover:shadow-[0_0_15px_rgba(6,182,212,0.2)]"><Plus size={14} /> AÑADIR FILA</button></div>
                       {state.towers.length === 0 && (<div className="p-10 border-2 border-dashed border-white/5 rounded-2xl text-center text-slate-500 text-sm bg-black/20">No hay torres configuradas. Añade una para comenzar el cálculo.</div>)}
                       {state.towers.map((tower, index) => (
                         <div key={index} className="bg-black/20 border border-white/5 rounded-2xl p-6 relative group hover:border-white/10 transition-all shadow-inner">
                            <button onClick={(e) => { e.stopPropagation(); removeTower(index); }} className="absolute top-4 right-4 text-slate-600 hover:text-red-400 transition-colors p-2 hover:bg-red-500/10 rounded-lg z-10"><Trash2 size={18} /></button>
                            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-end">
                               <div className="md:col-span-2"><label className="text-[10px] text-slate-500 uppercase font-bold mb-2 block">Nombre</label><StyledInput value={tower.id} onChange={(e) => updateTower(index, { id: e.target.value })} className="!py-2.5 !text-xs" /></div>
                               <div className="grid grid-cols-2 md:contents gap-4"><div className="md:col-span-2"><label className="text-[10px] text-slate-500 uppercase font-bold mb-2 block">Dist. (m)</label><StyledInput type="number" value={tower.distance} onChange={(e) => updateTower(index, { distance: parseFloat(e.target.value) })} className="!py-2.5 !text-xs font-mono text-cyan-400" /></div><div className="md:col-span-2"><label className="text-[10px] text-slate-500 uppercase font-bold mb-2 block" title="Diferencia de Altura (Altura Torre - Altura PA)">Alt. Rel. (m)</label><StyledInput type="number" value={tower.height} onChange={(e) => updateTower(index, { height: parseFloat(e.target.value) })} className="!py-2.5 !text-xs font-mono text-purple-400" placeholder="0" /></div></div>
                               <div className="md:col-span-3"><label className="text-[10px] text-slate-500 uppercase font-bold mb-2 block">Modelo</label><StyledSelect value={tower.model} onChange={(e) => updateTower(index, { model: e.target.value })} className="!py-2.5 !text-xs">{Object.keys(SPEAKER_MODELS).map(brand => (<optgroup label={brand} key={brand} className="bg-slate-900 text-slate-400">{SPEAKER_MODELS[brand].filter(m => m.category === 'top').map(m => (<option key={m.name} value={`${brand} ${m.name}`} className="bg-slate-900 text-slate-200">{m.name}</option>))}</optgroup>))}</StyledSelect></div>
                               <div className="md:col-span-3 flex gap-3"><div className="flex-1"><label className="text-[10px] text-slate-500 uppercase font-bold mb-2 block text-center">Cajas</label><StyledInput type="number" min="1" value={tower.boxCount} onChange={(e) => updateTower(index, { boxCount: parseInt(e.target.value) })} className="!py-2.5 !text-xs text-center" /></div><div className="flex-1"><label className="text-[10px] text-cyan-500/70 uppercase font-bold mb-2 block text-center">Cant.</label><StyledInput type="number" min="1" value={tower.count} onChange={(e) => updateTower(index, { count: parseInt(e.target.value) })} className="!py-2.5 !text-xs text-center !border-cyan-500/20" /></div></div>
                            </div>
                         </div>
                       ))}
                     </div>
                   </AccordionSection>

                   <div className="mt-12 md:mt-20 mb-8 md:mb-12 sticky bottom-4 z-40 px-2 md:px-0">
                     <div className="absolute inset-0 bg-slate-950/80 backdrop-blur-xl rounded-2xl -z-10 md:hidden border border-white/10"></div>
                     <button 
                       onClick={calculate}
                       className="group relative bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-base md:text-lg font-bold py-4 px-8 md:py-5 md:px-20 rounded-2xl transition-all shadow-[0_0_40px_rgba(6,182,212,0.3)] hover:shadow-[0_0_80px_rgba(6,182,212,0.5)] transform hover:-translate-y-1 flex items-center justify-center gap-3 md:gap-4 overflow-hidden w-full md:w-auto mx-auto border-t border-white/20"
                     >
                       <div className="absolute inset-0 bg-white/30 translate-y-full group-hover:translate-y-0 transition-transform duration-500 skew-y-12"></div>
                       <Calculator className="relative z-10 w-[22px] h-[22px] md:w-[26px] md:h-[26px]" /> 
                       <span className="relative z-10 tracking-wide">CALCULAR SISTEMA</span>
                     </button>
                   </div>
                 </div>
               )}

               {view === 'results' && (
                 <div className="animate-in slide-in-from-right duration-700 px-4 md:px-0">
                    <div className="flex flex-col md:flex-row items-center justify-between mb-6 bg-slate-950/40 px-4 md:px-6 py-4 rounded-2xl border border-white/10 backdrop-blur-xl shadow-2xl gap-4">
                       <div className="flex items-center gap-4 w-full md:w-auto">
                         <div className="w-10 h-10 bg-gradient-to-br from-cyan-500 to-blue-600 rounded-lg flex items-center justify-center shadow-[0_0_20px_rgba(6,182,212,0.3)] shrink-0"><Activity className="text-white" size={18} /></div>
                         <div><h2 className="text-lg font-bold text-white leading-tight">Reporte Técnico</h2><p className="text-slate-400 text-[10px] font-medium tracking-wide uppercase">Análisis de alineación y logística</p></div>
                       </div>
                       <div className="flex gap-2 md:gap-3 w-full md:w-auto">
                          <button onClick={() => setShow3D(!show3D)} className={`flex-1 md:flex-none justify-center px-4 py-2 rounded-lg flex items-center gap-2 transition-all font-bold tracking-wide text-[10px] uppercase border ${show3D ? 'bg-cyan-500 text-black border-cyan-500' : 'bg-black/30 text-cyan-400 border-cyan-500/30 hover:border-cyan-500/50'}`}><Cuboid size={14} /> {show3D ? 'Ocultar 3D' : '3D'}</button>
                          <button onClick={handleCopyReport} className="flex-1 md:flex-none justify-center flex items-center gap-2 bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/30 text-cyan-400 px-4 py-2 rounded-lg text-[10px] font-bold uppercase tracking-widest transition-all shadow-[0_0_15px_rgba(6,182,212,0.1)] hover:shadow-[0_0_25px_rgba(6,182,212,0.2)]">{copied ? <CheckCircle2 size={14} className="text-emerald-400"/> : <ClipboardCopy size={14}/>} {copied ? 'Copiado' : 'Copy'}</button>
                          <button onClick={handleDownloadPDF} disabled={generatingPdf} className="flex-1 md:flex-none justify-center flex items-center gap-2 bg-purple-500/10 hover:bg-purple-500/20 border border-purple-500/30 text-purple-300 px-4 py-2 rounded-lg text-[10px] font-bold uppercase tracking-widest transition-all shadow-[0_0_15px_rgba(168,85,247,0.1)] hover:shadow-[0_0_25px_rgba(168,85,247,0.2)]"><FileDown size={14}/> {generatingPdf ? '...' : 'PDF'}</button>
                          <button onClick={handleDownloadDXF} className="flex-1 md:flex-none justify-center flex items-center gap-2 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 text-emerald-400 px-4 py-2 rounded-lg text-[10px] font-bold uppercase tracking-widest transition-all shadow-[0_0_15px_rgba(16,185,129,0.1)] hover:shadow-[0_0_25px_rgba(16,185,129,0.2)]"><PenTool size={14}/> CAD</button>
                       </div>
                    </div>
                    {show3D && (<div className="mb-8 animate-in fade-in zoom-in duration-500"><div className="bg-slate-950/40 backdrop-blur-xl rounded-3xl border border-cyan-500/30 p-1 shadow-[0_0_40px_rgba(6,182,212,0.05)]"><Visualizer3D state={state} /></div><div className="text-center mt-2 text-[9px] md:text-[10px] text-slate-500 uppercase font-bold tracking-widest">Visualización Geométrica (Click + Arrastrar para rotar)</div></div>)}
                   <ResultsVisualizer result={result} state={state} onOpenHelp={openHelp} />
                   <div className="mt-20 flex justify-center pb-12"><button onClick={() => setView('input')} className="group text-slate-400 hover:text-white flex items-center gap-3 px-10 py-4 rounded-full bg-slate-950/30 hover:bg-slate-900 border border-white/5 hover:border-white/20 transition-all font-bold tracking-wide text-sm backdrop-blur-sm"><ArrowLeft size={18} className="group-hover:-translate-x-1 transition-transform" /> VOLVER A CONFIGURACIÓN</button></div>
                 </div>
               )}
            </div>
          )}
      </main>

      {/* DEBUG FOOTER - Shows User Connection Status */}
      {currentUser && (
          <footer className="fixed bottom-0 left-0 w-full bg-black/80 backdrop-blur-md border-t border-white/10 px-4 py-2 text-[9px] text-slate-500 flex justify-between items-center z-[100] font-mono">
              <div className="flex items-center gap-2">
                  <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></div>
                  <span>CONNECTED AS: <span className="text-white font-bold">{currentUser.email}</span></span>
              </div>
              <div className="flex items-center gap-4">
                  <span title="Supabase User UUID">UID: {currentUser.id.substring(0,8)}...</span>
                  <span className="text-cyan-500 font-bold border-l border-white/10 pl-4 flex items-center gap-1">
                      <Database size={10} /> CLOUD SYNC ACTIVE
                  </span>
              </div>
          </footer>
      )}
    </div>
  );
};

export default App;
