
import React, { useState, useCallback, useEffect } from 'react';
import { Activity, Plus, Trash2, Sparkles, Box, Settings, Ruler, AlertTriangle, ChevronDown, ChevronUp, ArrowLeft, Calculator, Waves, AudioWaveform, Zap, Info, MousePointerClick, HelpCircle, LogOut, Speaker, ShieldCheck, CheckSquare, Gauge, GitMerge, Network, Home, Cuboid } from 'lucide-react';
import { AppState, Tab, DelayTower, CalculationResult } from './types';
import { SPEAKER_MODELS } from './constants';
import { EnvironmentalControls } from './components/EnvironmentalControls';
import { ResultsVisualizer } from './components/ResultsVisualizer';
import { Visualizer3D } from './components/Visualizer3D';
import { calculatePhysics, calculateAtmosphericLoss, calculateAcousticAnalysis, generateLogisticsReport, calculateTemporalDrift, calculateGainShading, calculateSubPolarity } from './utils/physics';
import { analyzeSystem } from './services/geminiService';
import { HelpModal, HelpTrigger, HelpTopicKey } from './components/HelpSystem';
import { AccessGate } from './components/AccessGate';

const DEFAULT_STATE: AppState = {
  temperature: 20,
  showtimeTemperature: 20, // Sync by default
  humidity: 50,
  altitude: 0,
  altitudeUnit: 'm',
  tempAtAltitude: false,
  windSpeed: 0,
  windDirection: 0,
  venueType: 'outdoor',
  groundType: 'grass',
  roomDimensions: { length: 30, width: 20, height: 10, wallMaterial: 'concrete', ceilingMaterial: 'metal', floorMaterial: 'concrete' },
  
  mainPASetup: 'stereo',
  paModel: 'L-Acoustics K2',
  paHeight: 6,
  stageWidth: 12,
  paBoxCount: 12,
  speakerCableGauge: 12, // Default 12 AWG
  subModel: 'L-Acoustics KS28', // Default Sub
  subBoxCount: 12,
  subArrayMode: 'omni', // Default
  subDistance: 0,
  crossoverFreq: 80,
  crossoverFilterType: 'LR24',
  splayAngles: "", 
  targetSPL: 105,
  targetDistance: 30,
  fohDistance: 40,
  precedenceMs: 15, // HAAS DEFAULT
  
  // Infrastructure Defaults
  riggingCapPerPoint: 1000,
  riggingPointsPerArray: 2,
  powerVoltage: 220,
  powerPhase: 'three',
  powerGroundCheck: false,
  ampTopology: 'modern_pfc',
  networkConfig: { protocol: 'dante', sampleRate: 48000, bitDepth: 24, channelCount: 64, redundancy: true },

  towers: [
    { id: 'Delay 1', distance: 60, distanceUnit: 'm', height: 0, model: 'L-Acoustics Kara II', boxCount: 8, count: 2, width: 10 }
  ]
};

// --- High-End UI Components ---

const Card = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => (
  <div className={`bg-slate-950/40 backdrop-blur-xl border border-white/10 rounded-3xl shadow-2xl overflow-hidden ${className}`}>
    {children}
  </div>
);

const AccordionSection: React.FC<{
  id: string;
  title: string;
  isOpen: boolean;
  onToggle: () => void;
  children: React.ReactNode;
  icon?: React.ReactNode;
  subTitle?: string;
  onOpenHelp?: () => void;
}> = ({ id, title, isOpen, onToggle, children, icon, subTitle, onOpenHelp }) => (
  <div className={`group mb-6 transition-all duration-500 ease-out ${isOpen ? 'opacity-100' : 'opacity-90 hover:opacity-100'}`}>
    <div 
      className={`w-full relative overflow-hidden rounded-3xl border transition-all duration-500 ${
        isOpen 
          ? 'bg-slate-900/50 border-cyan-500/30 shadow-[0_0_40px_rgba(6,182,212,0.15)]' 
          : 'bg-slate-950/40 border-white/5 hover:bg-slate-900/60 hover:border-white/20 hover:shadow-2xl'
      } backdrop-blur-xl`}
    >
      {/* Active Indicator Line */}
      <div className={`absolute left-0 top-0 bottom-0 w-1.5 transition-all duration-500 ${isOpen ? 'bg-cyan-500 shadow-[0_0_15px_#06b6d4]' : 'bg-transparent'}`} />
      
      <div className="px-6 py-5 flex items-center justify-between cursor-pointer" onClick={onToggle}>
        <div className="flex items-center gap-5 z-10">
          <div className={`p-3 rounded-2xl transition-all duration-500 ${isOpen ? 'bg-cyan-500/20 text-cyan-300 shadow-[0_0_20px_rgba(6,182,212,0.2)]' : 'bg-white/5 text-slate-500 group-hover:text-slate-300'}`}>
            {icon}
          </div>
          <div className="text-left">
            <h3 className={`text-lg md:text-xl font-bold tracking-tight transition-colors duration-300 ${isOpen ? 'text-white' : 'text-slate-400 group-hover:text-white'}`}>
              {title}
            </h3>
            {subTitle && <p className="text-[10px] text-slate-500 font-medium tracking-widest uppercase mt-0.5">{subTitle}</p>}
          </div>
          {onOpenHelp && (
             <button 
               onClick={(e) => { e.stopPropagation(); onOpenHelp(); }}
               className="ml-2 p-2 text-slate-500 hover:text-cyan-400 hover:bg-cyan-500/10 rounded-full transition-all"
               title="Ver Ayuda"
             >
                <HelpCircle size={18} />
             </button>
          )}
        </div>
        <div className={`transform transition-transform duration-500 ${isOpen ? 'rotate-180 text-cyan-400 drop-shadow-[0_0_10px_rgba(6,182,212,0.5)]' : 'text-slate-600'}`}>
          <ChevronDown size={20} />
        </div>
      </div>
    </div>
    
    <div className={`grid transition-[grid-template-rows] duration-500 ease-[cubic-bezier(0.4,0,0.2,1)] ${isOpen ? 'grid-rows-[1fr] mt-4' : 'grid-rows-[0fr]'}`}>
      <div className="overflow-hidden">
        <div className="p-6 md:p-8 bg-slate-950/40 border border-white/10 rounded-3xl backdrop-blur-xl shadow-2xl">
          {children}
        </div>
      </div>
    </div>
  </div>
);

const InputGroup = ({ label, icon, children, error }: { label: string, icon?: React.ReactNode, children?: React.ReactNode, error?: string }) => (
  <div className="relative group">
    <label className="flex items-center gap-2 text-[10px] uppercase tracking-widest font-bold text-slate-500 mb-2.5 group-focus-within:text-cyan-400 transition-colors duration-300">
      {icon && <span className="text-slate-600 group-focus-within:text-cyan-500 transition-colors">{icon}</span>}
      {label}
    </label>
    {children}
    {error && <div className="absolute -bottom-6 left-0 text-[10px] text-red-400 flex items-center gap-1 bg-red-500/10 px-2 py-0.5 rounded-full border border-red-500/20"><AlertTriangle size={10}/> {error}</div>}
  </div>
);

const StyledInput = (props: React.InputHTMLAttributes<HTMLInputElement>) => (
  <input 
    {...props}
    className={`w-full bg-black/20 border border-white/10 text-slate-200 text-sm rounded-xl px-4 py-3.5 outline-none transition-all duration-300 
      focus:bg-slate-900/60 focus:border-cyan-500/50 focus:shadow-[0_0_20px_rgba(6,182,212,0.1)] 
      placeholder:text-slate-700 hover:border-white/20 hover:bg-black/30 ${props.className}`}
  />
);

const StyledSelect = (props: React.SelectHTMLAttributes<HTMLSelectElement>) => (
  <div className="relative">
    <select 
      {...props}
      className={`w-full appearance-none bg-black/20 border border-white/10 text-slate-200 text-sm rounded-xl px-4 py-3.5 outline-none transition-all duration-300 
        focus:bg-slate-900/60 focus:border-cyan-500/50 focus:shadow-[0_0_20px_rgba(6,182,212,0.1)] 
        hover:border-white/20 hover:bg-black/30 cursor-pointer ${props.className}`}
    >
      {props.children}
    </select>
    <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-slate-500">
      <ChevronDown size={16} />
    </div>
  </div>
);

// --- Main Application ---

const App: React.FC = () => {
  // AUTH STATE WITH PERSISTENCE
  const [isAuthenticated, setIsAuthenticated] = useState(() => {
    return localStorage.getItem('livesync_auth') === 'true';
  });

  // STATE PERSISTENCE INIT
  const [state, setState] = useState<AppState>(() => {
    const saved = localStorage.getItem('livesync_state');
    if (saved) {
      try {
        // Merge with default to ensure new fields from updates are present
        return { ...DEFAULT_STATE, ...JSON.parse(saved) };
      } catch (e) {
        console.error("Failed to load state", e);
        return DEFAULT_STATE;
      }
    }
    return DEFAULT_STATE;
  });

  const [activeTab, setActiveTab] = useState<Tab>(Tab.BASIC);
  const [result, setResult] = useState<CalculationResult | null>(null);
  const [view, setView] = useState<'input' | 'results'>('input');
  const [openSections, setOpenSections] = useState<string[]>(['env', 'main']);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [aiAnalysis, setAiAnalysis] = useState<string | null>(null);
  const [show3D, setShow3D] = useState(false); // New 3D Toggle
  
  // HELP SYSTEM STATE
  const [helpOpen, setHelpOpen] = useState(false);
  const [activeHelpTopic, setActiveHelpTopic] = useState<HelpTopicKey | null>(null);

  // SAVE STATE ON CHANGE
  useEffect(() => {
    localStorage.setItem('livesync_state', JSON.stringify(state));
  }, [state]);

  const openHelp = (topic: HelpTopicKey) => {
    setActiveHelpTopic(topic);
    setHelpOpen(true);
  };

  const handleLoginSuccess = () => {
    localStorage.setItem('livesync_auth', 'true');
    setIsAuthenticated(true);
  };

  const handleLogout = () => {
    localStorage.removeItem('livesync_auth');
    setIsAuthenticated(false);
    setResult(null);
    setView('input');
  };

  const resetConfig = () => {
      if(confirm("¿Estás seguro de reiniciar toda la configuración a los valores por defecto?")) {
          setState(DEFAULT_STATE);
      }
  }

  // Accordion Logic
  const toggleSection = (section: string) => {
    setOpenSections(prev => {
      if (prev.includes(section)) return prev.filter(s => s !== section);
      const newSections = [...prev, section];
      if (newSections.length > 2) newSections.shift();
      return newSections;
    });
  };

  const splayCount = state.splayAngles.split(',').filter(s => s.trim() !== '').length;
  const splayMismatch = state.splayAngles !== "" && splayCount !== (state.paBoxCount - 1) && splayCount !== state.paBoxCount;

  const updateState = (updates: Partial<AppState>) => {
    setState(prev => ({ ...prev, ...updates }));
    setAiAnalysis(null);
  };
  
  const updateRoom = (updates: Partial<AppState['roomDimensions']>) => {
      setState(prev => ({
          ...prev,
          roomDimensions: { ...prev.roomDimensions!, ...updates }
      }));
  };
  
  const updateNetwork = (updates: Partial<AppState['networkConfig']>) => {
      setState(prev => ({
          ...prev,
          networkConfig: { ...prev.networkConfig!, ...updates }
      }));
  };

  // Auto-Generate Splay Presets
  const applySplayPreset = (type: 'J' | 'Arc' | 'Linear') => {
    let angles: number[] = [];
    const n = state.paBoxCount;
    if (type === 'Linear') {
      angles = Array(n).fill(0);
    } else if (type === 'Arc') {
      angles = Array(n).fill(2.5); // Simple constant curve
    } else if (type === 'J') {
       // 1/3 straight, 1/3 transition, 1/3 wide
       const third = Math.floor(n/3);
       for(let i=0; i<n; i++) {
         if (i < third) angles.push(0);
         else if (i < third * 2) angles.push(3);
         else angles.push(8);
       }
    }
    updateState({ splayAngles: angles.join(', ') });
  };

  // Tower Management
  const addTower = (e: React.MouseEvent) => {
    e.stopPropagation();
    setState(prev => ({
      ...prev,
      towers: [
        ...prev.towers,
        {
          id: `Delay ${prev.towers.length + 1}`,
          distance: (prev.towers.length + 1) * 50,
          distanceUnit: 'm',
          height: 0,
          model: 'L-Acoustics Kara II',
          boxCount: 6,
          count: 2,
          width: 8
        }
      ]
    }));
  };

  const removeTower = (index: number) => {
    setState(prev => ({ ...prev, towers: prev.towers.filter((_, i) => i !== index) }));
  };

  const updateTower = (index: number, updates: Partial<DelayTower>) => {
    setState(prev => {
      const newTowers = [...prev.towers];
      newTowers[index] = { ...newTowers[index], ...updates };
      return { ...prev, towers: newTowers };
    });
  };

  // Core Calculation Logic (Preserved)
  const calculate = useCallback(() => {
    const altM = state.altitudeUnit === 'ft' ? state.altitude * 0.3048 : state.altitude;
    const physics = calculatePhysics(state.temperature, state.humidity, altM, state.windSpeed, state.windDirection);
    const resultsTowers: CalculationResult['towers'] = [];
    let rawBoxWeight = 0;
    let totalBoxes = 0;

    const paModelData = Object.values(SPEAKER_MODELS).flat().find(m => state.paModel.includes(m.name)) || { name: "Unknown", category: 'top', type: "point_source_single", spl: 140, weight: 50, verticalDispersion: 10 };
    const subModelData = Object.values(SPEAKER_MODELS).flat().find(m => state.subModel.includes(m.name)) || { name: "Unknown", category: 'sub', type: "subwoofer", spl: 135, weight: 60, verticalDispersion: 0 };

    const mainArraysCount = state.mainPASetup === 'stereo' ? 2 : 1;
    
    // Main Weight & Boxes
    const mainSingleArrayWeight = (paModelData.weight * state.paBoxCount);
    const mainTotalWeight = mainSingleArrayWeight * mainArraysCount;
    rawBoxWeight += mainTotalWeight;
    totalBoxes += (state.paBoxCount * mainArraysCount);

    // Sub Weight
    const subWeight = (subModelData.weight * state.subBoxCount);
    rawBoxWeight += subWeight;
    totalBoxes += state.subBoxCount;

    const physicalDelay = state.subDistance > 0 ? (state.subDistance / physics.speedOfSound) * 1000 : 0;
    const subAlignmentDelay = physicalDelay;
    
    // Sub Polarity Check
    const subPolarityInvert = calculateSubPolarity(state.subDistance, state.crossoverFreq, physics.speedOfSound);

    // Calculate Max SPL of Main PA (Theoretical) for Gain Shading reference
    const mainMaxSPL = paModelData.spl + (20 * Math.log10(state.paBoxCount));

    resultsTowers.push({
      id: `Main PA (${state.mainPASetup === 'stereo' ? 'L/R' : 'Mono'})`,
      delayTime: 0, distanceMeters: 0, slantDistanceMeters: 0, splAtTarget: 0, headroomWarning: false, atmosphericLoss: {}, gainTrim: 0
    });
    
    state.towers.forEach(t => {
      const horizontalDistM = t.distanceUnit === 'ft' ? t.distance * 0.3048 : t.distance;
      const heightM = t.height || 0;
      
      // PYTHAGORAS: Calculate correct slant distance
      const slantDistM = Math.sqrt(Math.pow(horizontalDistM, 2) + Math.pow(heightM, 2));

      // DELAY CALCULATION WITH HAAS OFFSET using Slant Distance
      const baseDelay = (slantDistM / physics.speedOfSound) * 1000;
      const delayTime = baseDelay + state.precedenceMs; // Add Psychoacoustic offset

      const refDist = 1; 
      const splDrop = 20 * Math.log10(slantDistM / refDist);
      const towerModel = Object.values(SPEAKER_MODELS).flat().find(m => t.model.includes(m.name));
      const maxOutput = (towerModel?.spl || 130) + (20 * Math.log10(t.boxCount)); 
      const predictedSplAtTarget = maxOutput - splDrop; 
      const towerWeight = (towerModel?.weight || 30) * t.boxCount * t.count;
      rawBoxWeight += towerWeight;
      totalBoxes += (t.boxCount * t.count);
      
      // GAIN SHADING (Level Alignment)
      const gainTrim = calculateGainShading(mainMaxSPL, maxOutput, slantDistM);

      // IMPORTANT: Pass the calculated pressure to the atmospheric loss function
      const loss = calculateAtmosphericLoss(slantDistM, physics.tempK, state.humidity, physics.pressure);

      resultsTowers.push({
        id: t.id, delayTime: delayTime, distanceMeters: horizontalDistM, slantDistanceMeters: slantDistM, splAtTarget: predictedSplAtTarget, headroomWarning: predictedSplAtTarget < state.targetSPL, atmosphericLoss: loss, gainTrim
      });
    });
    const acousticAnalysis = calculateAcousticAnalysis(state, physics.speedOfSound, state.paBoxCount, paModelData, subModelData);
    const logistics = generateLogisticsReport(state, state.towers, rawBoxWeight, totalBoxes, mainSingleArrayWeight);
    
    // PRO FEATURE: Drift Analysis
    const driftAnalysis = calculateTemporalDrift(physics, state, state.towers);

    setResult({ 
        soundSpeed: physics.speedOfSound, 
        localTemp: physics.localTemp, 
        subAlignmentDelay, 
        subPolarityInvert, // Add polarity result
        towers: resultsTowers, 
        acousticAnalysis, 
        logistics,
        driftAnalysis 
    });
    setView('results');
    setShow3D(false); // Reset view preference
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [state]);

  const handleAIAnalysis = async () => {
    if (!result) return;
    setIsAnalyzing(true);
    const analysis = await analyzeSystem(state, result);
    setAiAnalysis(analysis);
    setIsAnalyzing(false);
  };

  // --- ACCESS CONTROL ---
  if (!isAuthenticated) {
    return <AccessGate onLogin={handleLoginSuccess} />;
  }

  return (
    <div className="min-h-screen pb-20 selection:bg-cyan-500/30 selection:text-white">
      
      {/* Global Help Modal */}
      <HelpModal 
        isOpen={helpOpen} 
        onClose={() => setHelpOpen(false)} 
        topicKey={activeHelpTopic} 
      />

      {/* Header */}
      <header className="sticky top-0 z-50 backdrop-blur-2xl bg-slate-950/60 border-b border-white/5 shadow-2xl">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className="relative w-10 h-10 group cursor-pointer">
                <div className="absolute inset-0 bg-cyan-500/20 rounded-xl rotate-3 transition-transform group-hover:rotate-6"></div>
                <img 
                  alt="Logo" 
                  className="relative w-full h-full object-contain drop-shadow-[0_0_15px_rgba(6,182,212,0.5)]" 
                  src="https://hostedimages-cdn.aweber-static.com/MjM0MTQ0NQ==/thumbnail/188302f5ca5241bd9111d44862883f63.png"
                />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-white tracking-tight leading-none">LiveSync <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-purple-400">Pro</span></h1>
              <p className="text-[9px] text-slate-400 font-bold tracking-[0.3em] uppercase mt-1">System Alignment Engine</p>
            </div>
          </div>
          
          <div className="flex items-center gap-4">
             {/* Global Help Button */}
             <button 
               onClick={() => openHelp('ENV_BASIC')} // Starts with basic intro
               className="hidden md:flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-slate-400 hover:text-cyan-400 transition-colors"
             >
               <HelpCircle size={16} /> Ayuda
             </button>

             {/* Reset Config (New) */}
             {view === 'input' && (
                 <button 
                   onClick={resetConfig}
                   className="p-2.5 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-all border border-transparent"
                   title="Reiniciar Configuración"
                 >
                   <Trash2 size={18} />
                 </button>
             )}

             {view === 'results' && (
               <button 
                 onClick={() => setView('input')}
                 className="bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white border border-white/10 hover:border-white/20 px-5 py-2.5 rounded-xl transition-all text-xs font-bold uppercase tracking-wider flex items-center gap-2 backdrop-blur-md"
               >
                 <ArrowLeft size={16} /> Configure
               </button>
             )}

             {/* Logout Button */}
             <button 
                onClick={handleLogout}
                className="p-2.5 rounded-xl text-slate-400 hover:text-red-400 hover:bg-red-500/10 transition-all border border-transparent hover:border-red-500/20"
                title="Cerrar Sesión"
             >
                <LogOut size={18} />
             </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-6 py-12 relative z-10">
        
        {/* --- CONFIGURATION VIEW --- */}
        {view === 'input' && (
          <div className="animate-in fade-in slide-in-from-bottom-4 duration-700">
            <div className="text-center mb-16">
              <h2 className="text-4xl md:text-5xl font-bold text-white mb-6 drop-shadow-2xl tracking-tight">Configuración del Sistema</h2>
              <p className="text-slate-400 max-w-lg mx-auto text-lg font-light leading-relaxed">
                Define los parámetros acústicos y mecánicos de tu entorno para un análisis de precisión.
              </p>
            </div>

            {/* 1. Environment & Venue */}
            <AccordionSection 
              id="env"
              title="Entorno y Atmósfera"
              subTitle="Condiciones climáticas y físicas"
              icon={<Waves size={24} />}
              isOpen={openSections.includes('env')} 
              onToggle={() => toggleSection('env')}
              onOpenHelp={() => openHelp('ENV_BASIC')}
            >
              <div>
                 <EnvironmentalControls 
                    state={state} 
                    onChange={updateState} 
                    activeTab={activeTab} 
                    setActiveTab={setActiveTab} 
                    onOpenHelp={openHelp}
                />
                {/* RT60 ROOM ACOUSTICS INPUT - Show only if Indoor */}
                {state.venueType === 'indoor' && activeTab === Tab.VENUE && (
                    <div className="mt-8 border-t border-white/5 pt-6 animate-in fade-in">
                        <div className="flex items-center gap-2 text-purple-400 font-bold uppercase text-xs tracking-widest mb-4">
                            <Home size={14}/> Acústica de Sala (RT60)
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <div className="space-y-2">
                                <label className="text-[10px] text-slate-500 uppercase font-bold">Dimensiones (m)</label>
                                <div className="flex gap-2">
                                    <StyledInput placeholder="L" type="number" value={state.roomDimensions?.length} onChange={(e) => updateRoom({length: parseFloat(e.target.value)})} />
                                    <StyledInput placeholder="W" type="number" value={state.roomDimensions?.width} onChange={(e) => updateRoom({width: parseFloat(e.target.value)})} />
                                    <StyledInput placeholder="H" type="number" value={state.roomDimensions?.height} onChange={(e) => updateRoom({height: parseFloat(e.target.value)})} />
                                </div>
                            </div>
                            <div className="space-y-2">
                                <label className="text-[10px] text-slate-500 uppercase font-bold">Paredes</label>
                                <StyledSelect value={state.roomDimensions?.wallMaterial} onChange={(e) => updateRoom({wallMaterial: e.target.value as any})}>
                                    <option value="concrete">Concreto</option>
                                    <option value="brick">Ladrillo</option>
                                    <option value="drywall">Drywall / Pladur</option>
                                    <option value="wood">Madera</option>
                                    <option value="curtain">Cortinaje Pesado</option>
                                </StyledSelect>
                            </div>
                            <div className="space-y-2">
                                <label className="text-[10px] text-slate-500 uppercase font-bold">Techo</label>
                                <StyledSelect value={state.roomDimensions?.ceilingMaterial} onChange={(e) => updateRoom({ceilingMaterial: e.target.value as any})}>
                                    <option value="concrete">Concreto</option>
                                    <option value="acoustic_tile">Cielo Acústico</option>
                                    <option value="metal">Metal / Estructura</option>
                                    <option value="wood">Madera</option>
                                </StyledSelect>
                            </div>
                        </div>
                    </div>
                )}
              </div>
            </AccordionSection>

            {/* 2. Infrastructure & Safety (NEW) */}
            <AccordionSection
                id="infra"
                title="Infraestructura, Red y Seguridad"
                subTitle="Rigging, Electricidad y Dante/AVB"
                icon={<ShieldCheck size={24} />}
                isOpen={openSections.includes('infra')}
                onToggle={() => toggleSection('infra')}
                onOpenHelp={() => openHelp('RES_WEIGHT')} // Reusing weight help for now
            >
                <div className="space-y-8">
                    {/* Power Section */}
                    <div className="bg-slate-900/50 rounded-2xl p-6 border border-yellow-500/20">
                         <div className="flex items-center gap-3 mb-6 border-b border-white/5 pb-3">
                             <div className="p-2 bg-yellow-500/20 rounded-lg text-yellow-400"><Zap size={18}/></div>
                             <div>
                                 <h4 className="text-sm font-bold uppercase text-white tracking-widest">Energía y Factor de Potencia</h4>
                             </div>
                         </div>
                         <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                             <InputGroup label="Voltaje (V)">
                                 <StyledSelect value={state.powerVoltage} onChange={(e) => updateState({ powerVoltage: parseInt(e.target.value) })}>
                                     <option value="110">110V - 120V (US/MX)</option>
                                     <option value="220">220V (EU/LatAm)</option>
                                     <option value="230">230V (UK)</option>
                                     <option value="240">240V (AU)</option>
                                 </StyledSelect>
                             </InputGroup>
                             <InputGroup label="Fases">
                                 <StyledSelect value={state.powerPhase} onChange={(e) => updateState({ powerPhase: e.target.value as any })}>
                                     <option value="single">Monofásica (Single Phase)</option>
                                     <option value="three">Trifásica (3-Phase)</option>
                                 </StyledSelect>
                             </InputGroup>
                             <InputGroup label="Topología Amp (PFC)">
                                 <StyledSelect value={state.ampTopology} onChange={(e) => updateState({ ampTopology: e.target.value as any })}>
                                     <option value="modern_pfc">Modern Class D (PFC 0.95)</option>
                                     <option value="legacy_ab">Legacy Class AB (PFC 0.7)</option>
                                 </StyledSelect>
                             </InputGroup>
                         </div>
                         <div className="mt-4 pt-4 border-t border-white/5">
                                 <label className={`flex items-center gap-3 cursor-pointer border p-3 rounded-xl w-full transition-all ${state.powerGroundCheck ? 'bg-emerald-500/10 border-emerald-500/30' : 'bg-red-500/10 border-red-500/30'}`}>
                                     <div className={`w-5 h-5 rounded border flex items-center justify-center ${state.powerGroundCheck ? 'bg-emerald-500 border-emerald-500 text-black' : 'border-red-400'}`}>
                                         {state.powerGroundCheck && <CheckSquare size={14}/>}
                                     </div>
                                     <input type="checkbox" checked={state.powerGroundCheck} onChange={(e) => updateState({ powerGroundCheck: e.target.checked })} className="hidden" />
                                     <span className={`text-xs font-bold uppercase ${state.powerGroundCheck ? 'text-emerald-400' : 'text-red-400'}`}>Tierra Física Verificada</span>
                                 </label>
                         </div>
                    </div>

                    {/* Network Audio Section */}
                     <div className="bg-slate-900/50 rounded-2xl p-6 border border-cyan-500/20">
                         <div className="flex items-center gap-3 mb-6 border-b border-white/5 pb-3">
                             <div className="p-2 bg-cyan-500/20 rounded-lg text-cyan-400"><Network size={18}/></div>
                             <div>
                                 <h4 className="text-sm font-bold uppercase text-white tracking-widest">Red Digital Audio</h4>
                                 <p className="text-[10px] text-slate-500">Ancho de banda para Dante / AVB</p>
                             </div>
                         </div>
                         <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                             <InputGroup label="Protocolo">
                                 <StyledSelect value={state.networkConfig?.protocol} onChange={(e) => updateNetwork({protocol: e.target.value as any})}>
                                     <option value="dante">Dante</option>
                                     <option value="avb">AVB / Milan</option>
                                 </StyledSelect>
                             </InputGroup>
                             <InputGroup label="Sample Rate">
                                 <StyledSelect value={state.networkConfig?.sampleRate} onChange={(e) => updateNetwork({sampleRate: parseInt(e.target.value) as any})}>
                                     <option value="48000">48 kHz</option>
                                     <option value="96000">96 kHz</option>
                                 </StyledSelect>
                             </InputGroup>
                             <InputGroup label="Bit Depth">
                                 <StyledSelect value={state.networkConfig?.bitDepth} onChange={(e) => updateNetwork({bitDepth: parseInt(e.target.value) as any})}>
                                     <option value="24">24-bit</option>
                                     <option value="32">32-bit Float</option>
                                 </StyledSelect>
                             </InputGroup>
                             <InputGroup label="Canales Totales">
                                 <StyledInput type="number" value={state.networkConfig?.channelCount} onChange={(e) => updateNetwork({channelCount: parseInt(e.target.value)})} />
                             </InputGroup>
                         </div>
                    </div>

                    {/* Rigging Section */}
                    <div className="bg-slate-900/50 rounded-2xl p-6 border border-red-500/20">
                         <div className="flex items-center gap-3 mb-6 border-b border-white/5 pb-3">
                             <div className="p-2 bg-red-500/20 rounded-lg text-red-400"><Activity size={18}/></div>
                             <div>
                                 <h4 className="text-sm font-bold uppercase text-white tracking-widest">Rigging y Carga</h4>
                                 <p className="text-[10px] text-slate-500">Límites estructurales del recinto</p>
                             </div>
                         </div>
                         <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                             <InputGroup label="Capacidad Máx. por Punto (SWL)">
                                 <div className="relative">
                                    <StyledInput type="number" value={state.riggingCapPerPoint} onChange={(e) => updateState({ riggingCapPerPoint: parseFloat(e.target.value) })} />
                                    <span className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-500 text-xs font-bold">kg</span>
                                 </div>
                                 <div className="text-[10px] text-slate-500 mt-1">Dato provisto por el Venue/Rigger.</div>
                             </InputGroup>
                             <InputGroup label="Motores por Array (Main)">
                                  <div className="flex gap-4 mt-1">
                                      {[1, 2].map(num => (
                                          <button 
                                            key={num}
                                            onClick={() => updateState({ riggingPointsPerArray: num as 1|2 })}
                                            className={`flex-1 py-3 rounded-xl border text-xs font-bold transition-all ${state.riggingPointsPerArray === num ? 'bg-cyan-500 text-white border-cyan-500' : 'bg-black/20 border-white/10 text-slate-500 hover:bg-white/5'}`}
                                          >
                                              {num} Motor{num > 1 ? 'es' : ''}
                                          </button>
                                      ))}
                                  </div>
                             </InputGroup>
                         </div>
                    </div>
                </div>
            </AccordionSection>

            {/* 2. Main System */}
            <AccordionSection 
              id="main"
              title="Sistema Principal (PA)"
              subTitle="Arreglos principales y posicionamiento"
              icon={<AudioWaveform size={24} />}
              isOpen={openSections.includes('main')}
              onToggle={() => toggleSection('main')}
              onOpenHelp={() => openHelp('SYS_MAIN')}
            >
               <div className="space-y-10">
                 <div className="grid grid-cols-1 md:grid-cols-2 gap-10">
                   <InputGroup label="Configuración" icon={<Settings size={14}/>}>
                     <StyledSelect value={state.mainPASetup} onChange={(e) => updateState({ mainPASetup: e.target.value as any })}>
                       <option value="stereo" className="bg-slate-900 text-slate-200">Stereo (L/R Arrays)</option>
                       <option value="mono" className="bg-slate-900 text-slate-200">Mono / Center Array</option>
                     </StyledSelect>
                   </InputGroup>
                   
                   <InputGroup label="Modelo Main (Top)" icon={<Box size={14}/>}>
                     <StyledSelect value={state.paModel} onChange={(e) => updateState({ paModel: e.target.value })}>
                      {Object.keys(SPEAKER_MODELS).map(brand => (
                        <optgroup label={brand} key={brand} className="bg-slate-900 text-slate-400 font-bold">
                          {SPEAKER_MODELS[brand].filter(m => m.category === 'top').map(m => (
                             <option key={m.name} value={`${brand} ${m.name}`} className="text-slate-200 font-normal">{m.name}</option>
                          ))}
                        </optgroup>
                      ))}
                    </StyledSelect>
                   </InputGroup>
                 </div>

                 <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                   <InputGroup label="Cajas Main por Lado">
                      <StyledInput type="number" min="1" max="24" value={state.paBoxCount} onChange={e => updateState({paBoxCount: parseInt(e.target.value) || 0})} />
                   </InputGroup>
                   <InputGroup label="Altura Array (m)">
                      <StyledInput type="number" step="0.1" value={state.paHeight} onChange={e => updateState({paHeight: parseFloat(e.target.value)})} />
                   </InputGroup>
                   <InputGroup label="Ancho Escenario (m)">
                      <StyledInput type="number" step="0.1" value={state.stageWidth} onChange={e => updateState({stageWidth: parseFloat(e.target.value)})} />
                   </InputGroup>
                </div>

                {/* Subwoofer Section */}
                <div className="p-6 bg-slate-900/50 border border-purple-500/20 rounded-2xl backdrop-blur-sm">
                  <div className="flex items-center gap-3 mb-6 border-b border-white/5 pb-2">
                     <div className="p-2 bg-purple-500/20 rounded-lg text-purple-400"><Speaker size={16}/></div>
                     <h4 className="text-xs font-bold uppercase text-slate-300 tracking-widest">Subwoofer Array Designer</h4>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                     <div className="md:col-span-1">
                       <InputGroup label="Modelo de Subwoofer">
                         <StyledSelect value={state.subModel} onChange={(e) => updateState({ subModel: e.target.value })}>
                          {Object.keys(SPEAKER_MODELS).map(brand => (
                            <optgroup label={brand} key={brand} className="bg-slate-900 text-slate-400 font-bold">
                              {SPEAKER_MODELS[brand].filter(m => m.category === 'sub').map(m => (
                                 <option key={m.name} value={`${brand} ${m.name}`} className="text-slate-200 font-normal">{m.name}</option>
                              ))}
                            </optgroup>
                          ))}
                        </StyledSelect>
                       </InputGroup>
                     </div>
                     <InputGroup label="Topología / Modo">
                         <StyledSelect value={state.subArrayMode} onChange={(e) => updateState({ subArrayMode: e.target.value as any })}>
                             <option value="omni">Omnidireccional (Estándar)</option>
                             <option value="cardioid">Cardioide Invertido (CSA)</option>
                             <option value="end-fire">End-Fire Line</option>
                         </StyledSelect>
                     </InputGroup>
                     <InputGroup label="Cantidad Total Subs">
                        <StyledInput type="number" min="0" max="64" value={state.subBoxCount} onChange={e => updateState({subBoxCount: parseInt(e.target.value) || 0})} />
                     </InputGroup>
                  </div>
                </div>

                <InputGroup label="Ángulos de Separación (Splay)" error={splayMismatch ? `Cajas: ${state.paBoxCount} vs Ángulos: ${splayCount}` : undefined}>
                  <div className="flex justify-between items-center mb-2">
                     <div className="flex items-center gap-2">
                       <span className="hidden md:inline"></span> 
                     </div>
                     <HelpTrigger topic="SYS_SPLAY" onOpen={openHelp} />
                  </div>
                  <StyledInput 
                    type="text" 
                    value={state.splayAngles} 
                    onChange={e => updateState({splayAngles: e.target.value})} 
                    placeholder="e.g. 0, 1, 2, 3, 4.5, 6..."
                    className={splayMismatch ? "!border-red-500/50 !focus:border-red-500" : ""}
                  />
                  {/* PRO: Auto Splay Buttons */}
                  <div className="flex items-center gap-2 mt-2">
                     <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">Presets Rápidos:</span>
                     <button onClick={() => applySplayPreset('Linear')} className="text-[10px] bg-white/5 hover:bg-white/10 border border-white/10 px-2 py-1 rounded text-slate-400 hover:text-white transition-colors">0° (Tiro Largo)</button>
                     <button onClick={() => applySplayPreset('J')} className="text-[10px] bg-white/5 hover:bg-white/10 border border-white/10 px-2 py-1 rounded text-slate-400 hover:text-white transition-colors">J-Shape</button>
                     <button onClick={() => applySplayPreset('Arc')} className="text-[10px] bg-white/5 hover:bg-white/10 border border-white/10 px-2 py-1 rounded text-slate-400 hover:text-white transition-colors">Arco Constante</button>
                  </div>
                </InputGroup>
              </div>
            </AccordionSection>

            {/* 3. Targets */}
            <AccordionSection 
              id="targets"
              title="Objetivos de Calibración"
              subTitle="Metas de SPL y Distancias"
              icon={<Ruler size={24} />}
              isOpen={openSections.includes('targets')}
              onToggle={() => toggleSection('targets')}
              onOpenHelp={() => openHelp('SYS_TARGETS')}
            >
              <div className="space-y-8">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                   <InputGroup label="Offset Físico Subs (m)" icon={<ArrowLeft size={14}/>}>
                      <StyledInput type="number" step="0.1" value={state.subDistance} onChange={e => updateState({subDistance: parseFloat(e.target.value)})} />
                      <div className="text-[10px] text-slate-500 mt-1">Distancia física entre Mains y Subs (e.g., Subs delante del escenario).</div>
                   </InputGroup>
                   <div className="grid grid-cols-2 gap-4">
                       <InputGroup label="Frec. Crossover (Hz)">
                          <StyledInput type="number" value={state.crossoverFreq} onChange={e => updateState({crossoverFreq: parseFloat(e.target.value)})} />
                       </InputGroup>
                       <InputGroup label="Tipo Filtro DSP">
                          <StyledSelect value={state.crossoverFilterType} onChange={e => updateState({crossoverFilterType: e.target.value as any})}>
                              <option value="LR24">L-R 24dB/oct (Std)</option>
                              <option value="BW24">Butterworth 24dB</option>
                              <option value="BW12">Butterworth 12dB</option>
                          </StyledSelect>
                       </InputGroup>
                   </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                   <InputGroup label="SPL Objetivo (dB)">
                      <StyledInput type="number" value={state.targetSPL} onChange={e => updateState({targetSPL: parseFloat(e.target.value)})} />
                   </InputGroup>
                   <InputGroup label="Distancia FOH (m)">
                      <StyledInput type="number" value={state.fohDistance} onChange={e => updateState({fohDistance: parseFloat(e.target.value)})} />
                   </InputGroup>
                </div>
              </div>
            </AccordionSection>

            {/* 4. Delays */}
            <AccordionSection 
              id="delays"
              title="Torres de Delay"
              subTitle="Zonas de refuerzo sonoro"
              icon={<Zap size={24} />}
              isOpen={openSections.includes('delays')}
              onToggle={() => toggleSection('delays')}
              onOpenHelp={() => openHelp('DELAY_THEORY')}
            >
              <div className="space-y-6">
                <div className="flex justify-between items-center mb-6 border-b border-white/5 pb-4">
                   <h4 className="text-xs font-bold uppercase text-slate-500 tracking-widest">Inventario de Torres {state.mainPASetup === 'stereo' ? '(L/R)' : ''}</h4>
                   <button 
                    onClick={addTower} 
                    className="text-[10px] font-bold bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-400 px-4 py-2 rounded-lg border border-cyan-500/20 transition-all flex items-center gap-2 hover:shadow-[0_0_15px_rgba(6,182,212,0.2)]"
                   >
                    <Plus size={14} /> AÑADIR FILA
                  </button>
                </div>
                
                {state.towers.length === 0 && (
                  <div className="p-10 border-2 border-dashed border-white/5 rounded-2xl text-center text-slate-500 text-sm bg-black/20">
                    No hay torres configuradas. Añade una para comenzar el cálculo.
                  </div>
                )}

                {state.towers.map((tower, index) => (
                  <div key={index} className="bg-black/20 border border-white/5 rounded-2xl p-6 relative group hover:border-white/10 transition-all shadow-inner">
                     <button onClick={(e) => { e.stopPropagation(); removeTower(index); }} className="absolute top-4 right-4 text-slate-600 hover:text-red-400 transition-colors p-2 hover:bg-red-500/10 rounded-lg">
                        <Trash2 size={18} />
                     </button>
                     
                     <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-end">
                        <div className="md:col-span-3">
                           <label className="text-[10px] text-slate-500 uppercase font-bold mb-2 block">Nombre</label>
                           <StyledInput value={tower.id} onChange={(e) => updateTower(index, { id: e.target.value })} className="!py-2.5 !text-xs" />
                        </div>
                        <div className="md:col-span-2">
                           <label className="text-[10px] text-slate-500 uppercase font-bold mb-2 block">Dist. (m)</label>
                           <StyledInput type="number" value={tower.distance} onChange={(e) => updateTower(index, { distance: parseFloat(e.target.value) })} className="!py-2.5 !text-xs font-mono text-cyan-400" />
                        </div>
                        <div className="md:col-span-2">
                           <label className="text-[10px] text-slate-500 uppercase font-bold mb-2 block" title="Diferencia de Altura (Altura Torre - Altura PA)">Alt. Rel. (m)</label>
                           <StyledInput type="number" value={tower.height} onChange={(e) => updateTower(index, { height: parseFloat(e.target.value) })} className="!py-2.5 !text-xs font-mono text-purple-400" placeholder="0" />
                        </div>
                        <div className="md:col-span-3">
                           <label className="text-[10px] text-slate-500 uppercase font-bold mb-2 block">Modelo</label>
                           <StyledSelect value={tower.model} onChange={(e) => updateTower(index, { model: e.target.value })} className="!py-2.5 !text-xs">
                               {Object.keys(SPEAKER_MODELS).map(brand => (
                                  <optgroup label={brand} key={brand} className="bg-slate-900 text-slate-400">
                                    {SPEAKER_MODELS[brand].filter(m => m.category === 'top').map(m => (
                                      <option key={m.name} value={`${brand} ${m.name}`} className="text-slate-200">{m.name}</option>
                                    ))}
                                  </optgroup>
                                ))}
                           </StyledSelect>
                        </div>
                        <div className="md:col-span-2 flex gap-3">
                           <div className="flex-1">
                             <label className="text-[10px] text-slate-500 uppercase font-bold mb-2 block text-center">Cajas</label>
                             <StyledInput type="number" min="1" value={tower.boxCount} onChange={(e) => updateTower(index, { boxCount: parseInt(e.target.value) })} className="!py-2.5 !text-xs text-center" />
                           </div>
                           <div className="flex-1">
                             <label className="text-[10px] text-cyan-500/70 uppercase font-bold mb-2 block text-center">Cant.</label>
                             <StyledInput type="number" min="1" value={tower.count} onChange={(e) => updateTower(index, { count: parseInt(e.target.value) })} className="!py-2.5 !text-xs text-center !border-cyan-500/20" />
                           </div>
                        </div>
                     </div>
                  </div>
                ))}
              </div>
            </AccordionSection>

            {/* Calculate Action */}
            <div className="mt-20 mb-12 flex justify-center">
              <button 
                onClick={calculate}
                className="group relative bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-lg font-bold py-5 px-20 rounded-2xl transition-all shadow-[0_0_40px_rgba(6,182,212,0.3)] hover:shadow-[0_0_80px_rgba(6,182,212,0.5)] transform hover:-translate-y-1 flex items-center gap-4 overflow-hidden"
              >
                <div className="absolute inset-0 bg-white/30 translate-y-full group-hover:translate-y-0 transition-transform duration-500 skew-y-12"></div>
                <Calculator size={26} className="relative z-10" /> 
                <span className="relative z-10 tracking-wide">CALCULAR SISTEMA</span>
              </button>
            </div>
          </div>
        )}

        {/* --- RESULTS VIEW --- */}
        {view === 'results' && (
          <div className="animate-in slide-in-from-right duration-700">
             
             {/* Results Header Compact - Optimized Size */}
             <div className="flex flex-col md:flex-row items-center justify-between mb-6 bg-slate-950/40 px-6 py-4 rounded-2xl border border-white/10 backdrop-blur-xl shadow-2xl">
                <div className="flex items-center gap-4">
                  <div className="w-10 h-10 bg-gradient-to-br from-cyan-500 to-blue-600 rounded-lg flex items-center justify-center shadow-[0_0_20px_rgba(6,182,212,0.3)]">
                    <Activity className="text-white" size={18} />
                  </div>
                  <div>
                    <h2 className="text-lg font-bold text-white leading-tight">Reporte Técnico</h2>
                    <p className="text-slate-400 text-[10px] font-medium tracking-wide uppercase">Análisis de alineación y logística</p>
                  </div>
                </div>
                
                <div className="flex gap-3 mt-3 md:mt-0">
                   {/* 3D Toggle Button */}
                   <button 
                    onClick={() => setShow3D(!show3D)}
                    className={`px-5 py-2 rounded-lg flex items-center gap-2 transition-all font-bold tracking-wide text-[10px] uppercase border ${show3D ? 'bg-cyan-500 text-black border-cyan-500' : 'bg-black/30 text-cyan-400 border-cyan-500/30 hover:border-cyan-500/50'}`}
                   >
                     <Cuboid size={14} /> {show3D ? 'Ocultar Visualizador 3D' : 'Ver Modelo 3D'}
                   </button>

                   {result && (
                    <button 
                      onClick={handleAIAnalysis}
                      disabled={isAnalyzing}
                      className="bg-purple-500/10 hover:bg-purple-500/20 border border-purple-500/30 text-purple-300 px-5 py-2 rounded-lg flex items-center gap-2 transition-all font-bold hover:shadow-[0_0_15px_rgba(168,85,247,0.2)] backdrop-blur-sm tracking-wide text-[10px] uppercase"
                    >
                      <Sparkles size={12} className={isAnalyzing ? "animate-spin" : ""} /> 
                      {isAnalyzing ? 'AUDITANDO...' : 'AUDITORÍA IA'}
                    </button>
                   )}
                </div>
             </div>

             {/* 3D VISUALIZER PANEL */}
             {show3D && (
                 <div className="mb-8 animate-in fade-in zoom-in duration-500">
                    <div className="bg-slate-950/40 backdrop-blur-xl rounded-3xl border border-cyan-500/30 p-1 shadow-[0_0_40px_rgba(6,182,212,0.05)]">
                       <Visualizer3D state={state} />
                    </div>
                    <div className="text-center mt-2 text-[10px] text-slate-500 uppercase font-bold tracking-widest">
                       Visualización Geométrica (Click + Arrastrar para rotar)
                    </div>
                 </div>
             )}

             {aiAnalysis && (
              <div className="mb-10 bg-slate-950/40 border border-purple-500/30 rounded-3xl p-10 shadow-2xl animate-in fade-in slide-in-from-top-4 duration-700 backdrop-blur-xl relative overflow-hidden">
                 <div className="absolute -top-10 -right-10 p-10 opacity-20 bg-purple-500 blur-[100px] rounded-full w-64 h-64 pointer-events-none"></div>
                 <h3 className="text-purple-300 font-bold mb-6 flex items-center gap-3 text-xl border-b border-white/5 pb-6">
                   <div className="bg-purple-500/20 p-2.5 rounded-xl shadow-[0_0_15px_rgba(168,85,247,0.2)]"><Sparkles size={22} /></div> 
                   Análisis Inteligente Gemini
                 </h3>
                 <div className="prose prose-invert prose-sm max-w-none text-slate-300 leading-relaxed font-light tracking-wide">
                    <div dangerouslySetInnerHTML={{ __html: aiAnalysis.replace(/\n/g, '<br/>').replace(/\*\*(.*?)\*\*/g, '<strong class="text-purple-200 font-bold text-base">$1</strong>') }} />
                 </div>
              </div>
            )}

            <ResultsVisualizer result={result} state={state} onOpenHelp={openHelp} />

            <div className="mt-20 flex justify-center pb-12">
              <button 
                onClick={() => setView('input')}
                className="group text-slate-400 hover:text-white flex items-center gap-3 px-10 py-4 rounded-full bg-slate-950/30 hover:bg-slate-900 border border-white/5 hover:border-white/20 transition-all font-bold tracking-wide text-sm backdrop-blur-sm"
              >
                <ArrowLeft size={18} className="group-hover:-translate-x-1 transition-transform" /> VOLVER A CONFIGURACIÓN
              </button>
            </div>
          </div>
        )}

      </main>
    </div>
  );
};

export default App;
