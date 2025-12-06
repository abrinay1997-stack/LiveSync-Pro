import React, { useState, useCallback, useEffect, useRef } from 'react';
import { Activity, Plus, Trash2, Box, Settings, Ruler, AlertTriangle, ChevronDown, ArrowLeft, Calculator, Waves, AudioWaveform, Zap, HelpCircle, LogOut, Speaker, ShieldCheck, CheckSquare, Network, Cuboid, FileDown, ClipboardCopy, CheckCircle2, PenTool, Home, Users, Menu, X, Sliders, Cpu, Cable, LayoutTemplate, Grid, ScanLine, Mic2, Monitor, Lock, RefreshCw, Mail, Cloud, Database } from 'lucide-react';
import { AppState, Tab, DelayTower, CalculationResult, Project, MonitorConfig } from './types';
import { SPEAKER_MODELS, ACCESS_DB, MONITOR_MODELS } from './constants';
import { EnvironmentalControls } from './components/EnvironmentalControls';
import { ResultsVisualizer } from './components/ResultsVisualizer';
import { Visualizer3D } from './components/Visualizer3D';
import { calculatePhysics, calculateAtmosphericLoss, calculateAcousticAnalysis, generateLogisticsReport, calculateTemporalDrift, calculateGainShading, calculateSubPolarity, getLayoutMultiplier } from './utils/physics';
import { HelpModal, HelpTrigger, HelpTopicKey } from './components/HelpSystem';
import { AccessGate } from './components/AccessGate';
import { DirectoryView } from './components/DirectoryView';
import { ProjectHub } from './components/ProjectHub';
import { LandingPage } from './components/LandingPage';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { supabase } from './lib/supabaseClient';

const DEFAULT_STATE: AppState = {
  temperature: 20,
  showtimeTemperature: 20, 
  humidity: 50,
  altitude: 0,
  altitudeUnit: 'm',
  tempAtAltitude: false,
  windSpeed: 0,
  windDirection: 0,
  venueType: 'outdoor',
  stageLayout: 'proscenium', 
  groundType: 'grass',
  roomDimensions: { length: 30, width: 20, height: 10, wallMaterial: 'concrete', ceilingMaterial: 'metal', floorMaterial: 'concrete' },
  
  mainPASetup: 'stereo',
  paModel: 'L-Acoustics K2',
  paHeight: 6,
  stageWidth: 12,
  paBoxCount: 12,
  speakerCableGauge: 10, 
  cableLengthMeters: 20, 
  subModel: 'L-Acoustics KS28', 
  subBoxCount: 12,
  subArrayMode: 'omni', 
  subDistance: 0,
  crossoverFreq: 80,
  crossoverFilterType: 'LR24',
  splayAngles: "", 
  
  // FILLS
  frontFill: { enabled: false, model: 'L-Acoustics Kara II', count: 6, spacing: 2 },
  outFill: { enabled: false, model: 'L-Acoustics Kara II', count: 8 },

  // MONITORS (NEW)
  monitorConfig: {
      wedges: { enabled: false, model: 'L-Acoustics X15 HiQ', count: 8, mixes: 8 },
      sidefills: { enabled: false, model: 'L-Acoustics Kara II (Side)', count: 6 },
      iems: { enabled: false, count: 4, type: 'stereo' }
  },

  targetSPL: 105,
  targetDistance: 30,
  fohDistance: 40,
  precedenceMs: 15, 
  
  riggingCapPerPoint: 1000,
  riggingPointsPerArray: 2,
  powerVoltage: 220,
  powerPhase: 'three',
  powerGroundCheck: false,
  ampTopology: 'modern_pfc',
  networkConfig: { protocol: 'dante', sampleRate: 48000, bitDepth: 24, channelCount: 64, redundancy: true },
  
  fohConfig: {
      consoleModel: 'DiGiCo Quantum 338',
      consoleQuantity: 1,
      consoleMode: 'Main Only',
      driveProcessor: 'Lake LM44',
      snakeType: 'digital_fiber',
      fohInfrastructure: 'Riser 4m x 3m (Techada)',
      notes: ''
  },

  towers: [
    { id: 'Delay 1', distance: 20, distanceUnit: 'm', height: 0, model: 'L-Acoustics Kara II', boxCount: 8, count: 2, width: 10 }
  ]
};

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
      <div className={`absolute left-0 top-0 bottom-0 w-1.5 transition-all duration-500 ${isOpen ? 'bg-cyan-500 shadow-[0_0_15px_#06b6d4]' : 'bg-transparent'}`} />
      
      <div className="px-5 md:px-6 py-5 flex items-center justify-between cursor-pointer" onClick={onToggle}>
        <div className="flex items-center gap-4 md:gap-5 z-10 overflow-hidden">
          <div className={`p-3 rounded-2xl transition-all duration-500 shrink-0 ${isOpen ? 'bg-cyan-500/20 text-cyan-300 shadow-[0_0_20px_rgba(6,182,212,0.2)]' : 'bg-white/5 text-slate-500 group-hover:text-slate-300'}`}>
            {icon}
          </div>
          <div className="text-left min-w-0">
            <h3 className={`text-base md:text-xl font-bold tracking-tight transition-colors duration-300 truncate ${isOpen ? 'text-white' : 'text-slate-400 group-hover:text-white'}`}>
              {title}
            </h3>
            {subTitle && <p className="text-[9px] md:text-[10px] text-slate-500 font-medium tracking-widest uppercase mt-0.5 truncate">{subTitle}</p>}
          </div>
          {onOpenHelp && (
             <button 
               onClick={(e) => { e.stopPropagation(); onOpenHelp(); }}
               className="ml-2 p-2 text-slate-500 hover:text-cyan-400 hover:bg-cyan-500/10 rounded-full transition-all shrink-0"
               title="Ver Ayuda"
             >
                <HelpCircle size={18} />
             </button>
          )}
        </div>
        <div className={`transform transition-transform duration-500 shrink-0 ml-2 ${isOpen ? 'rotate-180 text-cyan-400 drop-shadow-[0_0_10px_rgba(6,182,212,0.5)]' : 'text-slate-600'}`}>
          <ChevronDown size={20} />
        </div>
      </div>
    </div>
    
    <div className={`grid transition-[grid-template-rows] duration-500 ease-[cubic-bezier(0.4,0,0.2,1)] ${isOpen ? 'grid-rows-[1fr] mt-4' : 'grid-rows-[0fr]'}`}>
      <div className="overflow-hidden">
        <div className="p-5 md:p-8 bg-slate-950/40 border border-white/10 rounded-3xl backdrop-blur-xl shadow-2xl">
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
    className={`w-full bg-black/20 border border-white/10 text-slate-200 text-base md:text-sm rounded-xl px-4 py-3.5 outline-none transition-all duration-300 
      focus:bg-slate-900/60 focus:border-cyan-500/50 focus:shadow-[0_0_20px_rgba(6,182,212,0.1)] 
      placeholder:text-slate-700 hover:border-white/20 hover:bg-black/30 ${props.className}`}
  />
);

const StyledSelect = (props: React.SelectHTMLAttributes<HTMLSelectElement>) => (
  <div className="relative">
    <select 
      {...props}
      className={`w-full appearance-none bg-black/20 border border-white/10 text-slate-200 text-base md:text-sm rounded-xl px-4 py-3.5 outline-none transition-all duration-300 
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
  // Auth State: 'landing' -> 'login' -> 'checking' -> 'locked' | 'app'
  const [viewMode, setViewMode] = useState<'landing' | 'login' | 'checking' | 'locked' | 'app'>('landing');
  const [currentUser, setCurrentUser] = useState<any>(null);
  
  // Projects Data
  const [projects, setProjects] = useState<Project[]>([]);
  const [isLoadingProjects, setIsLoadingProjects] = useState(false);

  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const activeProject = projects.find(p => p.id === activeProjectId);
  const state = activeProject ? activeProject.data : DEFAULT_STATE;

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

  // Debounce Ref for Autosave
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // --- CLOUD SYNC FUNCTIONS ---

  const fetchCloudProjects = async (userId: string) => {
      // Don't set loading true here if called from manual sync (it handles it)
      // This is for background or init fetch
      try {
          const { data, error } = await supabase
              .from('projects')
              .select('*')
              .order('updated_at', { ascending: false });
          
          if (error) throw error;

          if (data) {
              const mappedProjects: Project[] = data.map(p => ({
                  id: p.id,
                  name: p.name,
                  client: p.data._meta_client || '', // Trick to store client inside JSONB
                  createdAt: new Date(p.created_at).getTime(),
                  lastModified: new Date(p.updated_at).getTime(),
                  data: p.data
              }));
              setProjects(mappedProjects);
          }
      } catch (err) {
          console.error("Error fetching cloud projects:", err);
      }
  };

  const handleManualSync = async () => {
      if (!currentUser) return;
      setIsLoadingProjects(true);
      
      // 1. Push all current local projects to cloud (Fixes the "Bad Key" data loss issue)
      try {
          // We map promises to catch individual errors
          const pushPromises = projects.map(async (p) => {
              const payloadData = { ...p.data, _meta_client: p.client };
              
              const { error } = await supabase.from('projects').upsert({
                  id: p.id,
                  user_id: currentUser.id,
                  name: p.name,
                  data: payloadData,
                  updated_at: new Date(p.lastModified).toISOString()
              });

              if (error) throw error;
              return true;
          });

          // Wait for all pushes. If any fail, the catch block triggers.
          await Promise.all(pushPromises);

          // 2. ONLY if Push succeeds, Fetch latest from cloud
          await fetchCloudProjects(currentUser.id);
          
      } catch (err: any) {
          console.error("Manual Sync Failed:", err);
          let msg = "Error al sincronizar con la nube.";
          
          // Helper for RLS errors
          if (err.message && err.message.includes('policy')) {
              msg = "Error de Permisos (RLS). \nPor favor verifica que la tabla 'projects' tenga la política 'ALL' habilitada en Supabase.";
          } else if (err.code === '42501') {
              msg = "Permiso Denegado (RLS). \nLa base de datos rechazó la escritura. Revisa las Policies en Supabase.";
          } else if (err.code === '23503') {
              msg = "Error de Usuario (Foreign Key). \nEl ID de usuario no coincide en la base de datos.";
          }

          alert(msg);
          // CRITICAL: Do NOT fetch cloud projects here, to preserve local data
      } finally {
          setIsLoadingProjects(false);
      }
  };

  const saveProjectToCloud = async (project: Project, userId: string) => {
      // Inject client into data payload to persist it
      const payloadData = { ...project.data, _meta_client: project.client };
      
      const { error } = await supabase
          .from('projects')
          .upsert({
              id: project.id,
              user_id: userId,
              name: project.name,
              data: payloadData,
              updated_at: new Date().toISOString()
          });
      
      if (error) console.error("Cloud Auto-Save Error:", error);
  };

  // --- AUTH & INITIALIZATION ---

  const checkSubscription = async (userId: string, email: string) => {
      setViewMode('checking');
      try {
          let { data: profile, error } = await supabase
              .from('profiles')
              .select('*')
              .eq('id', userId)
              .single();

          if (!profile) {
              const { data: newProfile, error: insertError } = await supabase
                  .from('profiles')
                  .insert([{ id: userId, email: email, subscription_status: 'expired' }])
                  .select().single();
              if (insertError) throw insertError;
              profile = newProfile;
          }

          if (profile.subscription_status === 'active' || profile.subscription_status === 'partner') {
              setCurrentUser({ ...currentUser, ...profile });
              setViewMode('app');
              fetchCloudProjects(userId); // Fetch Cloud Data
          } else {
              setCurrentUser({ ...currentUser, ...profile });
              setViewMode('locked');
          }

      } catch (err) {
          console.error("Profile check failed:", err);
          setViewMode('locked'); 
      }
  };

  // Load Local Projects (Legacy Support)
  const loadLocalProjects = () => {
      const saved = localStorage.getItem('livesync_projects');
      if (saved) {
          try { setProjects(JSON.parse(saved)); } catch(e) {}
      }
  };

  useEffect(() => {
    // 1. Legacy PIN Check
    const token = localStorage.getItem('livesync_auth_token');
    if (token) {
        const expiryDateStr = ACCESS_DB[token];
        const expiryDate = expiryDateStr ? new Date(expiryDateStr) : null;
        const today = new Date(); today.setHours(0,0,0,0);
        
        if (expiryDate && today <= expiryDate) {
            setViewMode('app');
            loadLocalProjects(); // Load Local for PIN users
            return;
        } else {
            localStorage.removeItem('livesync_auth_token');
        }
    }

    // 2. Supabase Session Check
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) {
        checkSubscription(session.user.id, session.user.email || '');
      } else {
        if (!token) setViewMode('landing');
      }
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session) {
        checkSubscription(session.user.id, session.user.email || '');
      } else if (!localStorage.getItem('livesync_auth_token')) {
        setViewMode('landing');
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  // Sync LocalStorage (Only if NO cloud user)
  useEffect(() => {
    if (!currentUser) {
        localStorage.setItem('livesync_projects', JSON.stringify(projects));
    }
  }, [projects, currentUser]);

  // --- PROJECT ACTIONS ---

  const openHelp = (topic: HelpTopicKey) => {
    setActiveHelpTopic(topic);
    setHelpOpen(true);
  };

  const handleLoginSuccess = (pinUsed: string) => {
    localStorage.setItem('livesync_auth_token', pinUsed);
    loadLocalProjects();
    setViewMode('app');
  };

  const handleLogout = async () => {
    localStorage.removeItem('livesync_auth_token');
    await supabase.auth.signOut();
    setCurrentUser(null);
    setActiveProjectId(null);
    setResult(null);
    setView('input');
    setViewMode('landing');
  };

  const handleCreateProject = async (name: string, client: string) => {
      const newProject: Project = {
          id: crypto.randomUUID(),
          name,
          client,
          createdAt: Date.now(),
          lastModified: Date.now(),
          data: DEFAULT_STATE
      };

      setProjects(prev => [newProject, ...prev]);
      setActiveProjectId(newProject.id);

      if (currentUser) {
          // Cloud Create
          const payloadData = { ...newProject.data, _meta_client: client };
          const { error } = await supabase.from('projects').insert({
              id: newProject.id,
              user_id: currentUser.id,
              name: newProject.name,
              data: payloadData
          });
          
          if (error) {
              console.error("Cloud Create Error", error);
              alert("Error al guardar en la nube: " + (error.message || "Error desconocido"));
          }
      }
  };

  const handleDeleteProject = async (id: string) => {
      setProjects(prev => prev.filter(p => p.id !== id));
      if (activeProjectId === id) setActiveProjectId(null);

      if (currentUser) {
          // Cloud Delete
          await supabase.from('projects').delete().eq('id', id);
      }
  };

  const handleDuplicateProject = async (project: Project) => {
      const newId = crypto.randomUUID();
      const newProject: Project = {
          ...project,
          id: newId,
          name: `${project.name} (Copia)`,
          createdAt: Date.now(),
          lastModified: Date.now()
      };
      setProjects(prev => [newProject, ...prev]);

      if (currentUser) {
          const payloadData = { ...newProject.data, _meta_client: newProject.client };
          await supabase.from('projects').insert({
              id: newId,
              user_id: currentUser.id,
              name: newProject.name,
              data: payloadData
          });
      }
  };

  const handleRenameProject = async (id: string, newName: string) => {
       setProjects(prev => prev.map(p => p.id === id ? { ...p, name: newName, lastModified: Date.now() } : p));
       if (currentUser) {
           await supabase.from('projects').update({ name: newName, updated_at: new Date().toISOString() }).eq('id', id);
       }
  };

  const handleOpenProject = (id: string) => {
      setActiveProjectId(id);
      setView('input');
      setResult(null);
      window.scrollTo(0, 0);
  };

  const handleBackToHub = () => {
      setActiveProjectId(null);
      setResult(null);
  };

  // --- STATE UPDATE & AUTOSAVE ---

  const updateState = (updates: Partial<AppState>) => {
    if (!activeProjectId) return;
    
    setProjects(prev => prev.map(p => {
        if (p.id === activeProjectId) {
            const updatedProject = {
                ...p,
                lastModified: Date.now(),
                data: { ...p.data, ...updates }
            };
            
            // Cloud Auto-Save (Debounced)
            if (currentUser) {
                if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
                saveTimeoutRef.current = setTimeout(() => {
                    saveProjectToCloud(updatedProject, currentUser.id);
                }, 1500); // 1.5s delay to batch edits
            }
            
            return updatedProject;
        }
        return p;
    }));
  };
  
  const updateRoom = (updates: Partial<AppState['roomDimensions']>) => {
      updateState({ roomDimensions: { ...state.roomDimensions!, ...updates } });
  };
  const updateNetwork = (updates: Partial<AppState['networkConfig']>) => {
      updateState({ networkConfig: { ...state.networkConfig!, ...updates } });
  };
  const updateFoh = (updates: Partial<AppState['fohConfig']>) => {
      updateState({ fohConfig: { ...state.fohConfig!, ...updates } });
  };
  const updateFrontFill = (updates: Partial<AppState['frontFill']>) => {
      updateState({ frontFill: { ...state.frontFill!, ...updates } });
  };
  const updateOutFill = (updates: Partial<AppState['outFill']>) => {
      updateState({ outFill: { ...state.outFill!, ...updates } });
  };
  const updateMonitors = (updates: Partial<MonitorConfig>) => {
      updateState({ monitorConfig: { ...state.monitorConfig, ...updates } });
  };

  const resetConfig = () => {
      if(confirm("¿Estás seguro de reiniciar la configuración de ESTE proyecto a los valores por defecto?")) {
          updateState(DEFAULT_STATE);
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

  const splayCount = state.splayAngles ? state.splayAngles.split(',').filter(s => s.trim() !== '').length : 0;
  const splayMismatch = state.splayAngles !== "" && splayCount !== (state.paBoxCount - 1) && splayCount !== state.paBoxCount;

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
    updateState({ splayAngles: angles.join(', ') });
  };

  const applyTargetPreset = (type: 'corp' | 'concert' | 'festival') => {
      if (type === 'corp') {
          updateState({ targetSPL: 95, fohDistance: 25, precedenceMs: 5 });
      } else if (type === 'concert') {
          updateState({ targetSPL: 102, fohDistance: 35, precedenceMs: 12 });
      } else if (type === 'festival') {
          updateState({ targetSPL: 105, fohDistance: 50, precedenceMs: 15 });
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
    updateState({ towers: newTowers });
  };

  const removeTower = (index: number) => {
    updateState({ towers: state.towers.filter((_, i) => i !== index) });
  };

  const updateTower = (index: number, updates: Partial<DelayTower>) => {
      const newTowers = [...state.towers];
      newTowers[index] = { ...newTowers[index], ...updates };
      updateState({ towers: newTowers });
  };

  const calculate = useCallback(() => {
    if (!activeProject) return; 
    const currentState = activeProject.data;

    const altM = currentState.altitudeUnit === 'ft' ? currentState.altitude * 0.3048 : currentState.altitude;
    const physics = calculatePhysics(currentState.temperature, currentState.humidity, altM, currentState.windSpeed, currentState.windDirection);
    const resultsTowers: CalculationResult['towers'] = [];
    let rawBoxWeight = 0;
    let totalBoxes = 0;

    const paModelData = Object.values(SPEAKER_MODELS).flat().find(m => currentState.paModel.includes(m.name)) || { name: "Unknown", category: 'top', type: "point_source_single", spl: 140, weight: 50, verticalDispersion: 10 };
    const subModelData = Object.values(SPEAKER_MODELS).flat().find(m => currentState.subModel.includes(m.name)) || { name: "Unknown", category: 'sub', type: "subwoofer", spl: 135, weight: 60, verticalDispersion: 0 };

    let mainArraysCount = 1;
    if (currentState.stageLayout === 'proscenium') {
        mainArraysCount = currentState.mainPASetup === 'stereo' ? 2 : 1;
    } else {
        mainArraysCount = getLayoutMultiplier(currentState.stageLayout);
    }
    
    const mainSingleArrayWeight = (paModelData.weight * currentState.paBoxCount);
    const mainTotalWeight = mainSingleArrayWeight * mainArraysCount;
    rawBoxWeight += mainTotalWeight;
    totalBoxes += (currentState.paBoxCount * mainArraysCount);

    const subWeight = (subModelData.weight * currentState.subBoxCount);
    rawBoxWeight += subWeight;
    totalBoxes += currentState.subBoxCount;

    const physicalDelay = currentState.subDistance > 0 ? (currentState.subDistance / physics.speedOfSound) * 1000 : 0;
    const subAlignmentDelay = physicalDelay;
    
    const subPolarityInvert = calculateSubPolarity(currentState.subDistance, currentState.crossoverFreq, physics.speedOfSound);

    const mainMaxSPL = paModelData.spl + (20 * Math.log10(currentState.paBoxCount));

    resultsTowers.push({
      id: `Main PA (${currentState.stageLayout === 'proscenium' ? (currentState.mainPASetup === 'stereo' ? 'L/R' : 'Mono') : currentState.stageLayout.toUpperCase()})`,
      delayTime: 0, distanceMeters: 0, slantDistanceMeters: 0, splAtTarget: 0, headroomWarning: false, atmosphericLoss: {}, gainTrim: 0
    });

    // --- ADDED: Frontfill Alignment ---
    if (currentState.frontFill?.enabled) {
        // Calculate delay for listener at 3m from stage (typical frontfill zone)
        const listenerDist = 3;
        // Main PA Path: Hypotenuse from trim height to 3m
        const mainDx = listenerDist;
        const mainDy = currentState.paHeight - 1.7; // Ear height
        const mainPath = Math.sqrt(mainDx*mainDx + mainDy*mainDy);
        
        // Frontfill Path: From stage lip (approx 1.5m height, 0.2m depth)
        const ffDx = listenerDist - 0.2;
        const ffDy = Math.abs(1.5 - 1.7);
        const ffPath = Math.sqrt(ffDx*ffDx + ffDy*ffDy);
        
        const delayMs = Math.max(0, ((mainPath - ffPath) / physics.speedOfSound) * 1000);
        
        // Approx SPL calculation
        const ffModel = Object.values(SPEAKER_MODELS).flat().find(m => currentState.frontFill.model.includes(m.name));
        const predictedSpl = (ffModel?.spl || 130) - (20 * Math.log10(listenerDist));

        resultsTowers.push({
            id: 'Frontfill Zone',
            delayTime: delayMs + (currentState.precedenceMs || 0), // Apply Haas for localization to Main
            distanceMeters: listenerDist,
            slantDistanceMeters: ffPath,
            splAtTarget: predictedSpl,
            headroomWarning: false,
            atmosphericLoss: {}, // Minimal loss at 3m
            gainTrim: 0
        });
    }

    // --- ADDED: Outfill Alignment ---
    if (currentState.outFill?.enabled) {
        // Outfills usually hang slightly outside/behind main PA, angled out 45 deg
        // Simplified alignment check (usually 0 or small delay relative to Main)
        resultsTowers.push({
            id: 'Outfills (L/R)',
            delayTime: 0.5 + (currentState.precedenceMs || 0),
            distanceMeters: 10,
            slantDistanceMeters: 12,
            splAtTarget: mainMaxSPL - 3,
            headroomWarning: false,
            atmosphericLoss: calculateAtmosphericLoss(12, physics.tempK, currentState.humidity, physics.pressure),
            gainTrim: -3 // Usually shaded down relative to main
        });
    }

    const towerMultiplier = getLayoutMultiplier(currentState.stageLayout);

    currentState.towers.forEach(t => {
      const horizontalDistM = t.distanceUnit === 'ft' ? t.distance * 0.3048 : t.distance;
      const heightM = t.height || 0;
      
      const slantDistM = Math.sqrt(Math.pow(horizontalDistM, 2) + Math.pow(heightM, 2));
      const baseDelay = (slantDistM / physics.speedOfSound) * 1000;
      const delayTime = baseDelay + currentState.precedenceMs;

      const refDist = 1; 
      const splDrop = 20 * Math.log10(slantDistM / refDist);
      const towerModel = Object.values(SPEAKER_MODELS).flat().find(m => t.model.includes(m.name));
      const maxOutput = (towerModel?.spl || 130) + (20 * Math.log10(t.boxCount)); 
      const predictedSplAtTarget = maxOutput - splDrop; 
      
      const effectiveCount = t.count * towerMultiplier;

      const towerWeight = (towerModel?.weight || 30) * t.boxCount * effectiveCount;
      rawBoxWeight += towerWeight;
      totalBoxes += (t.boxCount * effectiveCount);
      
      const gainTrim = calculateGainShading(mainMaxSPL, maxOutput, slantDistM);
      const loss = calculateAtmosphericLoss(slantDistM, physics.tempK, currentState.humidity, physics.pressure);

      resultsTowers.push({
        id: t.id, delayTime: delayTime, distanceMeters: horizontalDistM, slantDistanceMeters: slantDistM, splAtTarget: predictedSplAtTarget, headroomWarning: predictedSplAtTarget < currentState.targetSPL, atmosphericLoss: loss, gainTrim
      });
    });
    const acousticAnalysis = calculateAcousticAnalysis(currentState, physics.speedOfSound, currentState.paBoxCount, paModelData, subModelData);
    const logistics = generateLogisticsReport(currentState, currentState.towers, rawBoxWeight, totalBoxes, mainSingleArrayWeight);
    const driftAnalysis = calculateTemporalDrift(physics, currentState, currentState.towers);

    setResult({ 
        soundSpeed: physics.speedOfSound, 
        localTemp: physics.localTemp, 
        subAlignmentDelay, 
        subPolarityInvert, 
        towers: resultsTowers, 
        acousticAnalysis, 
        logistics, 
        driftAnalysis 
    });
    setView('results');
    setShow3D(false); 
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [activeProject]); 

  const handleCopyReport = async () => {
    if (!result) return;
    
    let text = `LIVESYNC PRO REPORT - ${activeProject?.name || 'Project'}\n`;
    text += `Temp: ${state.temperature}°C | Hum: ${state.humidity}% | Wind: ${state.windSpeed}m/s\n\n`;
    
    text += "--- ALIGNMENT ---\n";
    result.towers.forEach(t => {
       text += `${t.id}: ${t.delayTime.toFixed(2)}ms | ${t.gainTrim.toFixed(1)}dB\n`;
    });
    
    text += "\n--- LOGISTICS ---\n";
    text += `Total Weight: ${result.logistics.totalWeight}kg\n`;
    text += `Power: ${result.logistics.powerRequirements}\n`;
    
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
        const doc = new jsPDF();
        const { logistics, acousticAnalysis, driftAnalysis } = result;

        doc.setFillColor(8, 1, 18); 
        doc.rect(0, 0, 210, 25, 'F');
        doc.setTextColor(6, 182, 212); 
        doc.setFontSize(18); 
        doc.text("LIVESYNC PRO | SYSTEM REPORT", 14, 16);
        doc.setTextColor(255, 255, 255); 
        doc.setFontSize(10); 
        doc.text(`Proyecto: ${activeProject.name}`, 14, 22);
        doc.text(`Fecha: ${new Date().toLocaleDateString()}`, 150, 16);
        doc.setFontSize(8);
        doc.setTextColor(200, 200, 200);
        doc.text(`Recinto: ${state.venueType.toUpperCase()} | Capacidad Est: ~${acousticAnalysis.estimatedCapacity} pax`, 14, 30);

        const allWarnings = [
             ...acousticAnalysis.structuralWarnings,
             ...(logistics.riggingAnalysis.safetyStatus === 'critical' ? [`RIGGING CRÍTICO: Peso (${logistics.riggingAnalysis.weightPerMainArray}kg) excede límites de seguridad.`] : []),
             ...(logistics.electricalAnalysis.status === 'critical' ? [`ELÉCTRICO CRÍTICO: ${logistics.electricalAnalysis.advice}`] : []),
             ...(!logistics.powerAnalysis.phaseBalanced ? [`DESBALANCE DE FASE: Neutro con ${logistics.powerAnalysis.phaseLoad.neutral}A.`] : []),
             ...(logistics.powerAnalysis.groundWarning ? [`PELIGRO: Sistema sin tierra física verificada.`] : []),
             ...(logistics.networkAnalysis.linkStatus === 'Critical' ? [`RED SATURADA: Ancho de banda > 900Mbps.`] : []),
             ...(logistics.fohValidation.status === 'critical' || logistics.fohValidation.status === 'warning' ? logistics.fohValidation.messages : [])
        ];

        let startY = 35;
        if (allWarnings.length > 0) {
            autoTable(doc, {
                startY: 35,
                head: [['INFORME DE SEGURIDAD Y ALERTAS']],
                body: allWarnings.map(w => [`• ${w}`]),
                headStyles: { fillColor: [220, 38, 38], textColor: 255, fontStyle: 'bold' },
                bodyStyles: { textColor: [220, 38, 38] },
                theme: 'grid'
            });
            startY = (doc as any).lastAutoTable.finalY + 10;
        }

        const sysOverview = [
            ['Modelo PA', state.paModel],
            ['Cantidad', `${state.paBoxCount} cajas por lado (${state.mainPASetup.toUpperCase()})`],
            ['Layout', state.stageLayout.toUpperCase()],
            ['Altura PA', `${state.paHeight}m`],
            ['Splay Angles', state.splayAngles || '0° (Linear)'],
            ['Target SPL', `${state.targetSPL}dB (Headroom: ${acousticAnalysis.systemHeadroom.toFixed(1)}dB)`]
        ];

        if (state.frontFill?.enabled) sysOverview.push(['Frontfills', `${state.frontFill.count}x ${state.frontFill.model} (Sp: ${state.frontFill.spacing}m)`]);
        if (state.outFill?.enabled) sysOverview.push(['Outfills', `${state.outFill.count * 2}x ${state.outFill.model} (L+R)`]);

        autoTable(doc, { 
            startY: startY, 
            head: [['SISTEMA PRINCIPAL', 'CONFIGURACIÓN']], 
            body: sysOverview, 
            theme: 'grid', 
            headStyles: { fillColor: [6, 182, 212] } 
        });
        
        let currentY = (doc as any).lastAutoTable.finalY + 10;

        doc.setFontSize(12);
        doc.setTextColor(0, 0, 0);
        doc.text("DISEÑO DE SUBGRAVES & TOPOLOGÍA", 14, currentY);
        currentY += 5;

        const canvas = document.getElementById('sub-polar-canvas') as HTMLCanvasElement;
        const imgData = canvas ? canvas.toDataURL('image/png') : null;
        
        autoTable(doc, {
            startY: currentY,
            head: [['PARÁMETRO', 'VALOR', 'DESCRIPCIÓN']],
            body: [
                ['Modelo', state.subModel, `${state.subBoxCount} Unidades`],
                ['Topología / Modo Array', state.subArrayMode.toUpperCase(), acousticAnalysis.subArrayStats?.description || 'Estándar'],
                ['SPL Máximo', `${acousticAnalysis.maxSubSPL.toFixed(0)} dB`, 'Teórico Half-Space'],
                ['Power Alley', `${acousticAnalysis.powerAlleySPL.toFixed(0)} dB`, 'Suma en eje central'],
                ['Rechazo Trasero', `${acousticAnalysis.subArrayStats?.rearRejectionDB || 0} dB`, 'Atenuación en escenario'],
                ['DSP Phase Shift', `${acousticAnalysis.phaseShiftAtXover}°`, `Filtro: ${state.crossoverFilterType}`],
                ['Sub Time Align', result.subAlignmentDelay > 0 ? `${result.subAlignmentDelay.toFixed(2)} ms` : '0.00 ms', result.subAlignmentDelay > 0 ? 'Delay necesario' : 'Alineado físicamente'],
                ['Polaridad', result.subPolarityInvert ? 'INVERTIDA (Ø)' : 'NORMAL', result.subPolarityInvert ? 'Inversión requerida por fase' : '']
            ],
            theme: 'striped',
            headStyles: { fillColor: [168, 85, 247] }, 
            columnStyles: { 0: { fontStyle: 'bold' } },
            margin: { right: 70 } 
        });

        if (imgData) {
            doc.addImage(imgData, 'PNG', 145, currentY, 50, 50);
            doc.setFontSize(8);
            doc.text("Patrón Polar @ 63Hz", 155, currentY + 55);
        }

        currentY = Math.max((doc as any).lastAutoTable.finalY, currentY + 60) + 10;

        autoTable(doc, {
             startY: currentY,
             head: [['TORRE / ZONA', 'DISTANCIA', 'DELAY TIME', 'SPL PRED.', 'GAIN TRIM']],
             body: result.towers.map(t => [
                 t.id,
                 `${t.slantDistanceMeters.toFixed(1)}m`,
                 `${t.delayTime.toFixed(2)}ms`,
                 `${t.splAtTarget.toFixed(1)}dB`,
                 t.gainTrim > 0 ? 'MAX' : `${t.gainTrim.toFixed(1)}dB`
             ]),
             headStyles: { fillColor: [16, 185, 129] }, 
             theme: 'grid'
        });
        currentY = (doc as any).lastAutoTable.finalY + 10;

        autoTable(doc, {
            startY: currentY,
            head: [['ESTRATEGIA DE EQ ATMOSFÉRICA & CORRECCIÓN (ISO 9613)']],
            body: [], 
            theme: 'plain',
            headStyles: { fillColor: [236, 72, 153], textColor: 255, halign: 'center', fontStyle: 'bold' } 
        });

        autoTable(doc, {
            startY: (doc as any).lastAutoTable.finalY,
            head: [['TORRE / ZONA', '1 kHz', '2 kHz', '4 kHz', '8 kHz', '12 kHz', '16 kHz']],
            body: result.towers.map(t => [
                t.id,
                `+${(t.atmosphericLoss[1000] || 0).toFixed(1)}`,
                `+${(t.atmosphericLoss[2000] || 0).toFixed(1)}`,
                `+${(t.atmosphericLoss[4000] || 0).toFixed(1)}`,
                `+${(t.atmosphericLoss[8000] || 0).toFixed(1)}`,
                `+${(t.atmosphericLoss[12000] || 0).toFixed(1)}`,
                `+${(t.atmosphericLoss[16000] || 0).toFixed(1)}`
            ]),
            theme: 'grid',
            headStyles: { fillColor: [80, 80, 80] }, 
            styles: { halign: 'center' },
            columnStyles: { 0: { halign: 'left', fontStyle: 'bold' } }
        });
        currentY = (doc as any).lastAutoTable.finalY + 10;

        // MONITORS SECTION
        if (state.monitorConfig.wedges?.enabled || state.monitorConfig.sidefills?.enabled || state.monitorConfig.iems?.enabled) {
            const monBody = [];
            if (state.monitorConfig.wedges.enabled) monBody.push(['Wedges', state.monitorConfig.wedges.model, `${state.monitorConfig.wedges.count} units / ${state.monitorConfig.wedges.mixes} mixes`]);
            if (state.monitorConfig.sidefills.enabled) monBody.push(['Sidefills', state.monitorConfig.sidefills.model, `${state.monitorConfig.sidefills.count} units (L/R)`]);
            if (state.monitorConfig.iems.enabled) monBody.push(['IEMs', 'Wireless Systems', `${state.monitorConfig.iems.count} packs (${state.monitorConfig.iems.type.toUpperCase()})`]);

            autoTable(doc, {
                startY: currentY,
                head: [['MONITOR WORLD & STAGE', 'MODELO', 'CANTIDAD / MIXES']],
                body: monBody,
                theme: 'striped',
                headStyles: { fillColor: [147, 51, 234] } // Purple
            });
            currentY = (doc as any).lastAutoTable.finalY + 10;
        }

        autoTable(doc, {
            startY: currentY,
            head: [['CONTROL FOH & INFRAESTRUCTURA']],
            body: [
                [`Consola: ${state.fohConfig.consoleQuantity}x ${state.fohConfig.consoleModel}`],
                [`Procesador: ${state.fohConfig.driveProcessor}`],
                [`Modo: ${state.fohConfig.consoleMode} | Snake: ${state.fohConfig.snakeType}`],
                [`Infraestructura: ${state.fohConfig.fohInfrastructure}`]
            ],
            theme: 'striped',
            headStyles: { fillColor: [71, 85, 105] }
        });
        currentY = (doc as any).lastAutoTable.finalY + 10;

        if (currentY > 200) { doc.addPage(); currentY = 20; }
        
        doc.setFontSize(12);
        doc.text("AUDITORÍA DE INGENIERÍA & LOGÍSTICA", 14, currentY);
        currentY += 5;

        autoTable(doc, {
            startY: currentY,
            head: [['INGENIERÍA ELÉCTRICA', 'VALOR', 'ESTADO']],
            body: [
                ['Consumo Total', `${(logistics.powerAnalysis.totalWatts/1000).toFixed(1)} kW`, `${logistics.powerAnalysis.totalAmps}A Total`],
                ['Generador Req.', logistics.powerAnalysis.generatorRecommend, state.powerPhase.toUpperCase()],
                ['Balance Fases', `L1:${logistics.powerAnalysis.phaseLoad.l1}A | L2:${logistics.powerAnalysis.phaseLoad.l2}A | L3:${logistics.powerAnalysis.phaseLoad.l3}A`, logistics.powerAnalysis.phaseBalanced ? 'OK' : 'DESBALANCEADO'],
                ['Voltaje / PFC', `${state.powerVoltage}V`, `PFC: ${logistics.powerAnalysis.powerFactorUsed}`],
                ['Cableado', `${state.cableLengthMeters}m @ ${state.speakerCableGauge}AWG`, `${logistics.electricalAnalysis.voltageDropPct.toFixed(1)}% Caída`],
                ['Damping Factor', logistics.electricalAnalysis.effectiveDampingFactor.toFixed(0), logistics.electricalAnalysis.status.toUpperCase()]
            ],
            theme: 'grid',
            headStyles: { fillColor: [245, 158, 11] }, 
            columnStyles: { 2: { fontStyle: 'bold' } }
        });

        autoTable(doc, {
            startY: (doc as any).lastAutoTable.finalY + 5,
            head: [['RIGGING & RED', 'DETALLES']],
            body: [
                ['Peso Total', `${logistics.totalWeight} kg (Incluye cableado y bumpers)`],
                ['Carga por Punto', `${logistics.riggingAnalysis.loadPerPoint} kg (Factor Dinámico 1.25x)`],
                ['Seguridad Rigging', `Margen usado: ${logistics.riggingAnalysis.safetyMargin}% (${logistics.riggingAnalysis.safetyStatus.toUpperCase()})`],
                ['Red Audio', `${state.networkConfig.protocol.toUpperCase()} @ ${state.networkConfig.sampleRate}Hz`],
                ['Ancho de Banda', `${logistics.networkAnalysis.bandwidthMbps} Mbps (${logistics.networkAnalysis.linkStatus})`]
            ],
            theme: 'striped',
            headStyles: { fillColor: [59, 130, 246] } 
        });

        doc.addPage();
        doc.text("LISTA DE PATCH & RUTEO", 14, 20);
        autoTable(doc, {
            startY: 25,
            head: [['ZONA', 'AMPLIFICADOR', 'CANAL', 'DEVICE / CARGA']],
            body: logistics.patchList.map(p => [p.zone, p.ampId, p.channel, p.device]),
            theme: 'grid',
            headStyles: { fillColor: [0, 0, 0] }
        });

        doc.save(`LiveSync_${activeProject.name.replace(/\s+/g, '_')}_Full_Report.pdf`);
    } catch (e) { console.error(e); alert("Error generando PDF completo. Revise la consola."); } finally { setGeneratingPdf(false); }
  };

  const handleDownloadDXF = () => {
    // ... Existing DXF Code ... (Kept exactly same)
    if (!result || !state || !activeProject) return;
    let dxf = "0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\nAC1009\n0\nENDSEC\n";
    const layers = [{name: "STAGE", color: 3}, {name: "PA", color: 4}, {name: "SUBS", color: 6}, {name: "DELAYS", color: 2}, {name: "FOH", color: 1}, {name: "TEXT", color: 7}];
    dxf += `0\nSECTION\n2\nTABLES\n0\nTABLE\n2\nLAYER\n70\n${layers.length}\n`;
    layers.forEach(l => { dxf += `0\nLAYER\n2\n${l.name}\n70\n0\n62\n${l.color}\n6\nCONTINUOUS\n0\n`; });
    dxf += "0\nENDTAB\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n";
    
    const v = (num: number | undefined | null): string => { if (num === undefined || num === null || !isFinite(num) || isNaN(num)) return "0.0000"; return num.toFixed(4); };
    const face = (x1: number, y1: number, z1: number, x2: number, y2: number, z2: number, x3: number, y3: number, z3: number, x4: number, y4: number, z4: number, layer: string) => {
        dxf += `0\n3DFACE\n8\n${layer}\n10\n${v(x1)}\n20\n${v(z1)}\n30\n${v(y1)}\n11\n${v(x2)}\n21\n${v(z2)}\n31\n${v(y2)}\n12\n${v(x3)}\n22\n${v(z3)}\n32\n${v(y3)}\n13\n${v(x4)}\n23\n${v(z4)}\n33\n${v(y4)}\n`;
    };
    const text = (x: number, y: number, z: number, h: number, str: string, layer: string) => {
        dxf += `0\nTEXT\n8\n${layer}\n10\n${v(x)}\n20\n${v(z)}\n30\n${v(y)}\n40\n${v(h)}\n1\n${str}\n`;
    };
    const drawBox = (x: number, y: number, z: number, w: number, h: number, d: number, layer: string) => {
         const xMin = x - w/2; const xMax = x + w/2; const yMin = y; const yMax = y + h; const zMin = z - d/2; const zMax = z + d/2;
         face(xMin, yMin, zMin, xMax, yMin, zMin, xMax, yMin, zMax, xMin, yMin, zMax, layer);
         face(xMin, yMax, zMin, xMin, yMax, zMax, xMax, yMax, zMax, xMax, yMax, zMin, layer);
         face(xMin, yMin, zMin, xMin, yMax, zMin, xMax, yMax, zMin, xMax, yMin, zMin, layer);
         face(xMax, yMin, zMax, xMax, yMax, zMax, xMin, yMax, zMax, xMin, yMin, zMax, layer);
         face(xMin, yMin, zMax, xMin, yMax, zMax, xMin, yMax, zMin, xMin, yMin, zMin, layer);
         face(xMax, yMin, zMin, xMax, yMax, zMin, xMax, yMax, zMax, xMax, yMin, zMax, layer);
    };
    const rotatePoint = (x: number, z: number, angleRad: number): {x: number, z: number} => {
        const cos = Math.cos(angleRad); const sin = Math.sin(angleRad); return { x: x * cos - z * sin, z: x * sin + z * cos };
    };
    const drawRotatedBox = (centerX: number, y: number, centerZ: number, w: number, h: number, d: number, rotationY: number, layer: string) => {
        const corners = [{x: -w/2, z: -d/2}, {x: w/2, z: -d/2}, {x: w/2, z: d/2}, {x: -w/2, z: d/2}];
        const rCorners = corners.map(p => { const rot = rotatePoint(p.x, p.z, rotationY); return { x: rot.x + centerX, z: rot.z + centerZ }; });
        const yMin = y; const yMax = y + h;
        face(rCorners[0].x, yMin, rCorners[0].z, rCorners[1].x, yMin, rCorners[1].z, rCorners[2].x, yMin, rCorners[2].z, rCorners[3].x, yMin, rCorners[3].z, layer);
        face(rCorners[0].x, yMax, rCorners[0].z, rCorners[3].x, yMax, rCorners[3].z, rCorners[2].x, yMax, rCorners[2].z, rCorners[1].x, yMax, rCorners[1].z, layer);
        for(let i=0; i<4; i++) { const next = (i+1)%4; face(rCorners[i].x, yMin, rCorners[i].z, rCorners[i].x, yMax, rCorners[i].z, rCorners[next].x, yMax, rCorners[next].z, rCorners[next].x, yMin, rCorners[next].z, layer); }
    };

    if (state.stageLayout === 'thrust') { drawBox(0, 0, -5, state.stageWidth, 1.5, 8, "STAGE"); drawBox(0, 0, 4, state.stageWidth * 0.4, 1.5, 8, "STAGE"); } 
    else if (state.stageLayout === 'arena_360' || state.stageLayout === 'circular') { drawBox(0, 0, 0, state.stageWidth, 1.5, state.stageWidth, "STAGE"); } 
    else if (state.stageLayout === 'traverse') { drawBox(0, 0, 0, state.stageWidth * 2, 1.5, 6, "STAGE"); } 
    else { drawBox(0, 0, -5, state.stageWidth, 1.5, 10, "STAGE"); }
    text(0, 1.6, -5, 0.5, `STAGE (${state.stageLayout.toUpperCase()})`, "TEXT");

    const boxH = 0.35; 
    const createArray = (x: number, z: number, label: string) => {
        const startY = state.paHeight;
        for(let i=0; i<state.paBoxCount; i++) { drawBox(x, startY - (i*boxH), z, 1, boxH, 0.5, "PA"); }
        drawBox(x, startY + 0.2, z, 1, 0.2, 0.8, "PA"); text(x, startY + 0.6, z, 0.5, label, "TEXT");
    };
    if (state.stageLayout === 'arena_360' || state.stageLayout === 'circular') { const off = state.stageWidth/2 + 1; createArray(0, -off, "PA NORTH"); createArray(0, off, "PA SOUTH"); createArray(-off, 0, "PA WEST"); createArray(off, 0, "PA EAST"); } 
    else if (state.stageLayout === 'thrust') { createArray(-state.stageWidth/2, -2, "PA LEFT"); createArray(state.stageWidth/2, -2, "PA RIGHT"); createArray(0, -4, "PA CENTER"); } 
    else if (state.stageLayout === 'traverse') { createArray(-2, -state.stageWidth/2, "PA SIDE L"); createArray(2, -state.stageWidth/2, "PA SIDE R"); createArray(-2, state.stageWidth/2, "PA SIDE L2"); createArray(2, state.stageWidth/2, "PA SIDE R2"); } 
    else { if (state.mainPASetup === 'stereo') { createArray(-state.stageWidth/2, 0, "MAIN L"); createArray(state.stageWidth/2, 0, "MAIN R"); } else { createArray(0, 0, "MAIN MONO"); } }

    const subSize = 0.8; const subY = 0; const subZ = state.subDistance; const width = state.stageWidth * 0.8; const spacing = width / (state.subBoxCount - 1 || 1); const startX = -width / 2;
    if (state.subArrayMode === 'cardioid') { const stacks = Math.floor(state.subBoxCount / 3); const stackSpacing = 2.0; const stackStartX = -((stacks - 1) * stackSpacing) / 2; for(let i=0; i<stacks; i++) { const x = stackStartX + (i * stackSpacing); drawBox(x, 0, subZ, subSize, subSize, subSize, "SUBS"); drawBox(x, subSize, subZ, subSize, subSize, subSize, "SUBS"); drawBox(x, subSize/2, subZ - subSize, subSize, subSize, subSize, "SUBS"); } text(0, subSize * 2.2, subZ, 0.5, `SUBS (${state.subArrayMode.toUpperCase()})`, "TEXT"); } 
    else { for(let i=0; i<state.subBoxCount; i++) { drawBox(startX + (i * spacing), subY, subZ, subSize, subSize, subSize, "SUBS"); } text(0, subSize + 0.5, subZ, 0.5, `SUBS (${state.subArrayMode.toUpperCase()})`, "TEXT"); }

    state.towers.forEach(t => {
        const tZ = t.distance; const tY = t.height || 0; const h = tY + 5; 
        const drawTower = (x: number, z: number, id: string, rotY: number = 0) => { drawRotatedBox(x, 0, z, 0.5, h, 0.5, rotY, "DELAYS"); const topY = h - 0.5; for(let i=0; i<t.boxCount; i++) { drawRotatedBox(x, topY - (i*0.3), z, 0.6, 0.3, 0.4, rotY, "DELAYS"); } text(x, h + 0.5, z, 0.5, id, "TEXT"); };
        if (state.stageLayout === 'arena_360' || state.stageLayout === 'circular') { const zones = 4; const towersPerZone = t.count; const radius = t.distance; const totalTowers = zones * towersPerZone; for (let i = 0; i < totalTowers; i++) { const angle = (i / totalTowers) * Math.PI * 2; const tx = Math.sin(angle) * radius; const tz = Math.cos(angle) * radius; const rot = Math.atan2(tx, tz); drawTower(tx, tz, `${t.id} #${i+1}`, rot); } } 
        else if (state.stageLayout === 'thrust') { const zones = 3; const towersPerZone = t.count; const totalTowers = zones * towersPerZone; const radius = t.distance; const angleSpan = Math.PI * 1.2; const startAngle = -angleSpan/2; for(let i=0; i<totalTowers; i++) { const angle = startAngle + ((i / Math.max(1, totalTowers-1)) * angleSpan); const tx = Math.sin(angle) * radius; const tz = Math.cos(angle) * radius; const rot = Math.atan2(tx, tz); drawTower(tx, Math.abs(tz), `${t.id} #${i+1}`, rot); } } 
        else if (state.stageLayout === 'traverse') { const towersPerSide = t.count; const sideDist = state.stageWidth + 4; const zSpan = t.distance * 2; const startZ = -zSpan/2; for(let i=0; i<towersPerSide; i++) { const zPos = startZ + ((i / Math.max(1, towersPerSide-1)) * zSpan); drawTower(-sideDist, zPos, `${t.id} L${i+1}`, -Math.PI/2); drawTower(sideDist, zPos, `${t.id} R${i+1}`, Math.PI/2); } } 
        else { if (t.count > 1) { drawTower(-t.width/2, tZ, `${t.id} L`, 0); drawTower(t.width/2, tZ, `${t.id} R`, 0); } else { drawTower(0, tZ, t.id, 0); } }
    });
    drawBox(0, 0, state.fohDistance, 4, 1, 2, "FOH"); text(0, 1.2, state.fohDistance, 0.5, "FOH CONTROL", "TEXT");
    dxf += "0\nENDSEC\n0\nEOF\n";
    const blob = new Blob([dxf], { type: 'application/dxf' }); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = `LiveSync_${activeProject?.name.replace(/\s+/g, '_')}_${state.stageLayout.toUpperCase()}.dxf`; document.body.appendChild(a); a.click(); document.body.removeChild(a); URL.revokeObjectURL(url);
  };

  // --- RENDER MODES ---

  if (viewMode === 'landing') {
      return <LandingPage onLoginClick={() => setViewMode('login')} />;
  }

  if (viewMode === 'login') {
      return <AccessGate onLogin={handleLoginSuccess} onBack={() => setViewMode('landing')} />;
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
      return (
          <div className="min-h-screen flex flex-col items-center justify-center bg-slate-950 p-6 relative overflow-hidden">
              {/* Background Glow */}
              <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] bg-red-900/10 rounded-full blur-[100px] pointer-events-none"></div>
              
              <div className="relative z-10 w-full max-w-md bg-slate-900 border border-white/10 rounded-2xl p-8 shadow-2xl animate-in zoom-in-95 duration-300">
                  <div className="flex flex-col items-center text-center">
                      <div className="w-20 h-20 bg-red-500/10 rounded-full flex items-center justify-center mb-6 border border-red-500/20">
                          <Lock size={40} className="text-red-500" />
                      </div>
                      <h2 className="text-2xl font-bold text-white mb-2">Suscripción Inactiva</h2>
                      <p className="text-slate-400 text-sm mb-6 leading-relaxed">
                          Hola <strong>{currentUser?.full_name || 'Usuario'}</strong>,<br/>
                          Tu cuenta está registrada pero no tienes una licencia activa en este momento.
                      </p>

                      <div className="bg-black/30 w-full p-4 rounded-xl border border-white/5 mb-6 text-left">
                          <p className="text-[10px] text-slate-500 uppercase font-bold mb-1">ID DE USUARIO (PARA SOPORTE)</p>
                          <div className="flex items-center justify-between gap-2">
                              <code className="text-xs text-cyan-400 font-mono truncate">{currentUser?.id}</code>
                              <button onClick={() => navigator.clipboard.writeText(currentUser?.id)} className="text-slate-500 hover:text-white"><ClipboardCopy size={14}/></button>
                          </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3 w-full">
                          <button 
                              onClick={() => {
                                  // Re-check logic
                                  window.location.reload();
                              }}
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
             {activeProjectId && (
               <button 
                  onClick={handleBackToHub}
                  className="mr-2 p-2 rounded-lg bg-slate-800 text-slate-400 hover:text-white hover:bg-slate-700 transition-all border border-white/10"
                  title="Volver al Hub de Proyectos"
               >
                   <Grid size={18} />
               </button>
             )}

            <div className="relative w-8 h-8 md:w-10 md:h-10 group cursor-pointer" onClick={handleBackToHub}>
                <img alt="Logo" className="relative w-full h-full object-contain brightness-125 drop-shadow-[0_0_15px_rgba(6,182,212,0.8)]" src="https://hostedimages-cdn.aweber-static.com/MjM0MTQ0NQ==/thumbnail/188302f5ca5241bd9111d44862883f63.png"/>
            </div>
            <div>
              <h1 className="text-lg md:text-2xl font-bold text-white tracking-tight leading-none">LiveSync <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-purple-400">Pro</span></h1>
              {activeProjectId ? (
                <p className="text-[8px] md:text-[9px] text-slate-400 font-bold tracking-[0.2em] md:tracking-[0.3em] uppercase mt-1 flex items-center gap-2">
                   <span className="text-cyan-500">•</span> {activeProject?.name}
                   {currentUser && <span className="ml-2 px-1.5 py-0.5 rounded-full bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 text-[8px] flex items-center gap-1"><Cloud size={8}/> CLOUD</span>}
                </p>
              ) : (
                <p className="text-[8px] md:text-[9px] text-slate-400 font-bold tracking-[0.2em] uppercase mt-1">Project Hub</p>
              )}
            </div>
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
                onCreateProject={handleCreateProject}
                onDeleteProject={handleDeleteProject}
                onRenameProject={handleRenameProject}
                onDuplicateProject={handleDuplicateProject}
                isLoading={isLoadingProjects}
                onRefresh={handleManualSync}
            />
          ) : (
            <div className="py-8 md:py-12">
               {/* Cloud Sync Indicator */}
               {currentUser && (
                   <div className="flex justify-end mb-4 px-4 md:px-0">
                       <div className="flex items-center gap-2 text-[10px] text-slate-500 bg-white/5 px-3 py-1 rounded-full">
                           <Cloud size={12} className="text-cyan-500"/>
                           Auto-Guardado en Nube Activo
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
                        <EnvironmentalControls state={state} onChange={updateState} activeTab={activeTab} setActiveTab={setActiveTab} onOpenHelp={openHelp}/>
                        {activeTab === Tab.VENUE && (
                           <div className="mt-8 border-t border-white/5 pt-6 animate-in fade-in">
                               <div className="flex items-center gap-2 text-cyan-400 font-bold uppercase text-xs tracking-widest mb-4"><LayoutTemplate size={14}/> Layout del Escenario</div>
                               <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                   <InputGroup label="Tipo de Escenario">
                                       <StyledSelect value={state.stageLayout} onChange={(e) => updateState({ stageLayout: e.target.value as any })}>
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
                            <StyledSelect value={state.mainPASetup} onChange={(e) => updateState({ mainPASetup: e.target.value as any })}>
                              <option value="stereo" className="bg-slate-900 text-slate-200">Stereo (L/R Arrays)</option>
                              <option value="mono" className="bg-slate-900 text-slate-200">Mono / Center Array</option>
                            </StyledSelect>
                          </InputGroup>
                          <InputGroup label="Modelo Main (Top)" icon={<Box size={14}/>}>
                            <StyledSelect value={state.paModel} onChange={(e) => updateState({ paModel: e.target.value })}>
                             {Object.keys(SPEAKER_MODELS).map(brand => ( <optgroup label={brand} key={brand} className="bg-slate-900 text-slate-400 font-bold">{SPEAKER_MODELS[brand].filter(m => m.category === 'top').map(m => (<option key={m.name} value={`${brand} ${m.name}`} className="bg-slate-900 text-slate-200 font-normal">{m.name}</option>))}</optgroup>))}
                           </StyledSelect>
                          </InputGroup>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8">
                          <InputGroup label="Cajas Main por Lado"><StyledInput type="number" min="1" max="24" value={state.paBoxCount} onChange={e => updateState({paBoxCount: parseInt(e.target.value) || 0})} /></InputGroup>
                          <InputGroup label="Altura Array (m)"><StyledInput type="number" step="0.1" value={state.paHeight} onChange={e => updateState({paHeight: parseFloat(e.target.value)})} /></InputGroup>
                          <InputGroup label="Ancho Escenario (m)"><StyledInput type="number" step="0.1" value={state.stageWidth} onChange={e => updateState({stageWidth: parseFloat(e.target.value)})} /></InputGroup>
                       </div>
                       
                       {/* SUBWOOFERS */}
                       <div className="p-4 md:p-6 bg-slate-900/50 border border-purple-500/20 rounded-2xl backdrop-blur-sm">
                         <div className="flex items-center gap-3 mb-6 border-b border-white/5 pb-2">
                            <div className="p-2 bg-purple-500/20 rounded-lg text-purple-400"><Speaker size={16}/></div>
                            <h4 className="text-xs font-bold uppercase text-slate-300 tracking-widest">Subwoofer Array Designer</h4>
                         </div>
                         <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8">
                            <div className="md:col-span-1">
                              <InputGroup label="Modelo de Subwoofer"><StyledSelect value={state.subModel} onChange={(e) => updateState({ subModel: e.target.value })}>{Object.keys(SPEAKER_MODELS).map(brand => ( <optgroup label={brand} key={brand} className="bg-slate-900 text-slate-400 font-bold">{SPEAKER_MODELS[brand].filter(m => m.category === 'sub').map(m => (<option key={m.name} value={`${brand} ${m.name}`} className="bg-slate-900 text-slate-200 font-normal">{m.name}</option>))}</optgroup>))}</StyledSelect></InputGroup>
                            </div>
                            <InputGroup label="Topología / Modo"><StyledSelect value={state.subArrayMode} onChange={(e) => updateState({ subArrayMode: e.target.value as any })}><option value="omni" className="bg-slate-900 text-slate-200">Omnidireccional (Estándar)</option><option value="cardioid" className="bg-slate-900 text-slate-200">Cardioide Invertido (CSA)</option><option value="end-fire" className="bg-slate-900 text-slate-200">End-Fire Line</option></StyledSelect></InputGroup>
                            <InputGroup label="Cantidad Total Subs"><StyledInput type="number" min="0" max="64" value={state.subBoxCount} onChange={e => updateState({subBoxCount: parseInt(e.target.value) || 0})} /></InputGroup>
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
                                        <div className="col-span-1"><InputGroup label="Modelo"><StyledSelect value={state.frontFill?.model} onChange={e => updateFrontFill({ model: e.target.value })} className="!py-2 !text-xs">{Object.keys(SPEAKER_MODELS).map(brand => ( <optgroup label={brand} key={brand} className="bg-slate-900 text-slate-400 font-bold">{SPEAKER_MODELS[brand].filter(m => m.category === 'top').map(m => (<option key={m.name} value={`${brand} ${m.name}`} className="bg-slate-900 text-slate-200 font-normal">{m.name}</option>))}</optgroup>))}</StyledSelect></InputGroup></div>
                                        <div className="col-span-1"><InputGroup label="Cantidad"><StyledInput type="number" value={state.frontFill?.count} onChange={e => updateFrontFill({ count: parseInt(e.target.value) })} className="!py-2 !text-xs" /></InputGroup></div>
                                        <div className="col-span-1"><InputGroup label="Separación (m)"><StyledInput type="number" step="0.5" value={state.frontFill?.spacing} onChange={e => updateFrontFill({ spacing: parseFloat(e.target.value) })} className="!py-2 !text-xs" /></InputGroup></div>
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
                                        <div className="col-span-1"><InputGroup label="Modelo"><StyledSelect value={state.outFill?.model} onChange={e => updateOutFill({ model: e.target.value })} className="!py-2 !text-xs">{Object.keys(SPEAKER_MODELS).map(brand => ( <optgroup label={brand} key={brand} className="bg-slate-900 text-slate-400 font-bold">{SPEAKER_MODELS[brand].filter(m => m.category === 'top').map(m => (<option key={m.name} value={`${brand} ${m.name}`} className="bg-slate-900 text-slate-200 font-normal">{m.name}</option>))}</optgroup>))}</StyledSelect></InputGroup></div>
                                        <div className="col-span-1"><InputGroup label="Cajas por Lado"><StyledInput type="number" value={state.outFill?.count} onChange={e => updateOutFill({ count: parseInt(e.target.value) })} className="!py-2 !text-xs" /></InputGroup></div>
                                    </div>
                                )}
                            </div>
                         </div>
                       </div>

                       <InputGroup label="Ángulos de Separación (Splay)" error={splayMismatch ? `Cajas: ${state.paBoxCount} vs Ángulos: ${splayCount}` : undefined}>
                         <div className="flex justify-between items-center mb-2"><div className="flex items-center gap-2"><span className="hidden md:inline"></span></div><HelpTrigger topic="SYS_SPLAY" onOpen={openHelp} /></div>
                         <StyledInput type="text" value={state.splayAngles} onChange={e => updateState({splayAngles: e.target.value})} placeholder="e.g. 0, 1, 2, 3, 4.5, 6..." className={splayMismatch ? "!border-red-500/50 !focus:border-red-500" : ""} />
                         <div className="flex flex-wrap items-center gap-2 mt-2"><span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">Presets Rápidos:</span><button onClick={() => applySplayPreset('Linear')} className="text-[10px] bg-white/5 hover:bg-white/10 border border-white/10 px-2 py-1 rounded text-slate-400 hover:text-white transition-colors">0° (Tiro Largo)</button><button onClick={() => applySplayPreset('J')} className="text-[10px] bg-white/5 hover:bg-white/10 border border-white/10 px-2 py-1 rounded text-slate-400 hover:text-white transition-colors">J-Shape</button><button onClick={() => applySplayPreset('Arc')} className="text-[10px] bg-white/5 hover:bg-white/10 border border-white/10 px-2 py-1 rounded text-slate-400 hover:text-white transition-colors">Arco Constante</button></div>
                       </InputGroup>
                     </div>
                   </AccordionSection>

                   {/* NEW: STAGE & MONITORS SECTION */}
                   <AccordionSection id="monitors" title="Monitores y Escenario (Stage World)" subTitle="Wedges, Sidefills e IEMs" icon={<Mic2 size={24} />} isOpen={openSections.includes('monitors')} onToggle={() => toggleSection('monitors')}>
                       <div className="space-y-6">
                           
                           {/* Wedges */}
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
                                       <div className="md:col-span-1"><InputGroup label="Modelo"><StyledSelect value={state.monitorConfig.wedges.model} onChange={e => updateMonitors({ wedges: { ...state.monitorConfig.wedges, model: e.target.value } })} className="!py-2 !text-xs">{Object.keys(MONITOR_MODELS).map(brand => ( <optgroup label={brand} key={brand} className="bg-slate-900 text-slate-400 font-bold">{MONITOR_MODELS[brand].map(m => (<option key={m.name} value={`${brand} ${m.name}`} className="bg-slate-900 text-slate-200 font-normal">{m.name}</option>))}</optgroup>))}</StyledSelect></InputGroup></div>
                                       <div className="md:col-span-1"><InputGroup label="Cantidad Total"><StyledInput type="number" value={state.monitorConfig.wedges.count} onChange={e => updateMonitors({ wedges: { ...state.monitorConfig.wedges, count: parseInt(e.target.value) } })} className="!py-2 !text-xs" /></InputGroup></div>
                                       <div className="md:col-span-1"><InputGroup label="Mezclas"><StyledInput type="number" value={state.monitorConfig.wedges.mixes} onChange={e => updateMonitors({ wedges: { ...state.monitorConfig.wedges, mixes: parseInt(e.target.value) } })} className="!py-2 !text-xs" /></InputGroup></div>
                                   </div>
                               )}
                           </div>

                           {/* Sidefills */}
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
                                       <div className="md:col-span-1"><InputGroup label="Modelo"><StyledSelect value={state.monitorConfig.sidefills.model} onChange={e => updateMonitors({ sidefills: { ...state.monitorConfig.sidefills, model: e.target.value } })} className="!py-2 !text-xs">{Object.keys(MONITOR_MODELS).map(brand => ( <optgroup label={brand} key={brand} className="bg-slate-900 text-slate-400 font-bold">{MONITOR_MODELS[brand].map(m => (<option key={m.name} value={`${brand} ${m.name}`} className="bg-slate-900 text-slate-200 font-normal">{m.name}</option>))}</optgroup>))}</StyledSelect></InputGroup></div>
                                       <div className="md:col-span-1"><InputGroup label="Cajas Totales (L+R)"><StyledInput type="number" value={state.monitorConfig.sidefills.count} onChange={e => updateMonitors({ sidefills: { ...state.monitorConfig.sidefills, count: parseInt(e.target.value) } })} className="!py-2 !text-xs" /></InputGroup></div>
                                   </div>
                               )}
                           </div>

                           {/* IEMs */}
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
                                       <div className="md:col-span-1"><InputGroup label="Cantidad de Sistemas"><StyledInput type="number" value={state.monitorConfig.iems.count} onChange={e => updateMonitors({ iems: { ...state.monitorConfig.iems, count: parseInt(e.target.value) } })} className="!py-2 !text-xs" /></InputGroup></div>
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
                          <div className="grid grid-cols-3 gap-2"><button onClick={() => applyTargetPreset('corp')} className="bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 text-xs font-bold py-2 px-3 rounded-lg transition-all border border-transparent hover:border-cyan-500/40">Corporativo<span className="block text-[9px] font-normal text-cyan-400 mt-0.5">95dB @ 25m</span></button><button onClick={() => applyTargetPreset('concert')} className="bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 text-xs font-bold py-2 px-3 rounded-lg transition-all border border-transparent hover:border-cyan-500/40">Concierto<span className="block text-[9px] font-normal text-cyan-400 mt-0.5">102dB @ 35m</span></button><button onClick={() => applyTargetPreset('festival')} className="bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 text-xs font-bold py-2 px-3 rounded-lg transition-all border border-transparent hover:border-cyan-500/40">Festival<span className="block text-[9px] font-normal text-cyan-400 mt-0.5">105dB @ 50m</span></button></div>
                       </div>
                       <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">
                          <InputGroup label="Offset Físico Subs (m)" icon={<ArrowLeft size={14}/>}><StyledInput type="number" step="0.1" value={state.subDistance} onChange={e => updateState({subDistance: parseFloat(e.target.value)})} /><div className="text-[10px] text-slate-500 mt-1">Distancia física entre Mains y Subs (e.g., Subs delante del escenario).</div></InputGroup>
                          <div className="grid grid-cols-2 gap-4">
                              <InputGroup label="Frec. Crossover (Hz)"><StyledInput type="number" value={state.crossoverFreq} onChange={e => updateState({crossoverFreq: parseFloat(e.target.value)})} /></InputGroup>
                              <InputGroup label="Tipo Filtro DSP"><StyledSelect value={state.crossoverFilterType} onChange={e => updateState({crossoverFilterType: e.target.value as any})}><option value="LR24" className="bg-slate-900 text-slate-200">L-R 24dB/oct (Std)</option><option value="BW24" className="bg-slate-900 text-slate-200">Butterworth 24dB</option><option value="BW12" className="bg-slate-900 text-slate-200">Butterworth 12dB</option></StyledSelect></InputGroup>
                          </div>
                       </div>
                       <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">
                          <InputGroup label="SPL Objetivo (dB A-Weighted)"><StyledInput type="number" value={state.targetSPL} onChange={e => updateState({targetSPL: parseFloat(e.target.value)})} /><div className="text-[10px] text-slate-500 mt-1">Nivel promedio deseado (LEQ) en la consola.</div></InputGroup>
                          <InputGroup label="Distancia FOH (m)"><StyledInput type="number" value={state.fohDistance} onChange={e => updateState({fohDistance: parseFloat(e.target.value)})} /><div className="text-[10px] text-slate-500 mt-1 flex items-center gap-1">Recomendado: 1.5x Ancho Escenario (Aprox 30-40m).</div></InputGroup>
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
                               <div className="md:col-span-3"><label className="text-[10px] text-slate-500 uppercase font-bold mb-2 block">Nombre</label><StyledInput value={tower.id} onChange={(e) => updateTower(index, { id: e.target.value })} className="!py-2.5 !text-xs" /></div>
                               <div className="grid grid-cols-2 md:contents gap-4"><div className="md:col-span-2"><label className="text-[10px] text-slate-500 uppercase font-bold mb-2 block">Dist. (m)</label><StyledInput type="number" value={tower.distance} onChange={(e) => updateTower(index, { distance: parseFloat(e.target.value) })} className="!py-2.5 !text-xs font-mono text-cyan-400" /></div><div className="md:col-span-2"><label className="text-[10px] text-slate-500 uppercase font-bold mb-2 block" title="Diferencia de Altura (Altura Torre - Altura PA)">Alt. Rel. (m)</label><StyledInput type="number" value={tower.height} onChange={(e) => updateTower(index, { height: parseFloat(e.target.value) })} className="!py-2.5 !text-xs font-mono text-purple-400" placeholder="0" /></div></div>
                               <div className="md:col-span-3"><label className="text-[10px] text-slate-500 uppercase font-bold mb-2 block">Modelo</label><StyledSelect value={tower.model} onChange={(e) => updateTower(index, { model: e.target.value })} className="!py-2.5 !text-xs">{Object.keys(SPEAKER_MODELS).map(brand => (<optgroup label={brand} key={brand} className="bg-slate-900 text-slate-400">{SPEAKER_MODELS[brand].filter(m => m.category === 'top').map(m => (<option key={m.name} value={`${brand} ${m.name}`} className="bg-slate-900 text-slate-200">{m.name}</option>))}</optgroup>))}</StyledSelect></div>
                               <div className="md:col-span-2 flex gap-3"><div className="flex-1"><label className="text-[10px] text-slate-500 uppercase font-bold mb-2 block text-center">Cajas</label><StyledInput type="number" min="1" value={tower.boxCount} onChange={(e) => updateTower(index, { boxCount: parseInt(e.target.value) })} className="!py-2.5 !text-xs text-center" /></div><div className="flex-1"><label className="text-[10px] text-cyan-500/70 uppercase font-bold mb-2 block text-center">Cant.</label><StyledInput type="number" min="1" value={tower.count} onChange={(e) => updateTower(index, { count: parseInt(e.target.value) })} className="!py-2.5 !text-xs text-center !border-cyan-500/20" /></div></div>
                            </div>
                         </div>
                       ))}
                     </div>
                   </AccordionSection>

                   <AccordionSection id="infra" title="Infraestructura, Red y Seguridad" subTitle="Rigging, Electricidad y Dante/AVB" icon={<ShieldCheck size={24} />} isOpen={openSections.includes('infra')} onToggle={() => toggleSection('infra')} onOpenHelp={() => openHelp('RES_WEIGHT')}>
                       <div className="space-y-8">
                           <div className="bg-slate-900/50 rounded-2xl p-4 md:p-6 border border-yellow-500/20">
                                <div className="flex items-center justify-between mb-6 border-b border-white/5 pb-3"><div className="flex items-center gap-3"><div className="p-2 bg-yellow-500/20 rounded-lg text-yellow-400"><Zap size={18}/></div><div><h4 className="text-sm font-bold uppercase text-white tracking-widest">Energía y Factor de Potencia</h4></div></div><HelpTrigger topic="INFRA_POWER" onOpen={openHelp} /></div>
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8">
                                    <InputGroup label="Voltaje de Amplificación (V)"><StyledSelect value={state.powerVoltage} onChange={(e) => updateState({ powerVoltage: parseInt(e.target.value) })}><optgroup label="US / Japan" className="bg-slate-900 text-slate-400"><option value="110" className="bg-slate-900 text-slate-200">110V (Residencial)</option><option value="120" className="bg-slate-900 text-slate-200">120V (Std US)</option><option value="208" className="bg-slate-900 text-slate-200">208V (Pro Audio 3P)</option></optgroup><optgroup label="Europa / LatAm" className="bg-slate-900 text-slate-400"><option value="220" className="bg-slate-900 text-slate-200">220V</option><option value="230" className="bg-slate-900 text-slate-200">230V (Std EU)</option><option value="240" className="bg-slate-900 text-slate-200">240V (UK/AU)</option></optgroup></StyledSelect></InputGroup>
                                    <InputGroup label="Fases"><StyledSelect value={state.powerPhase} onChange={(e) => updateState({ powerPhase: e.target.value as any })}><option value="single" className="bg-slate-900 text-slate-200">Monofásica (Single Phase)</option><option value="three" className="bg-slate-900 text-slate-200">Trifásica (3-Phase)</option></StyledSelect></InputGroup>
                                    <InputGroup label="Topología Amp (PFC)"><StyledSelect value={state.ampTopology} onChange={(e) => updateState({ ampTopology: e.target.value as any })}><option value="modern_pfc" className="bg-slate-900 text-slate-200">Modern Class D (PFC 0.95)</option><option value="legacy_ab" className="bg-slate-900 text-slate-200">Legacy Class AB (PFC 0.7)</option></StyledSelect></InputGroup>
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-6 pt-6 border-t border-white/5">
                                    <InputGroup label="Calibre Cable Altavoz (Gauge)"><StyledSelect value={state.speakerCableGauge} onChange={(e) => updateState({ speakerCableGauge: parseInt(e.target.value) as any })}><option value="16" className="bg-slate-900 text-slate-200">16 AWG (1.31mm²) - Muy fino</option><option value="14" className="bg-slate-900 text-slate-200">14 AWG (2.08mm²) - Estándar Corto</option><option value="12" className="bg-slate-900 text-slate-200">12 AWG (3.31mm²) - Estándar Pro</option><option value="10" className="bg-slate-900 text-slate-200">10 AWG (5.26mm²) - Heavy Duty</option><option value="8" className="bg-slate-900 text-slate-200">8 AWG (8.36mm²) - Subs / High Power</option><option value="4" className="bg-slate-900 text-slate-200">4 AWG (21.2mm²) - Feeder / Extreme</option></StyledSelect></InputGroup>
                                    <InputGroup label={`Longitud Cable a Cajas: ${state.cableLengthMeters || 20}m`}><input type="range" min="5" max="100" step="5" value={state.cableLengthMeters || 20} onChange={(e) => updateState({ cableLengthMeters: parseInt(e.target.value) })} className="w-full h-2 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-yellow-400 mt-3" /><div className="flex justify-between text-[10px] text-slate-500 mt-1"><span>5m (Rack Volado)</span><span>100m (Torres Lejanas)</span></div></InputGroup>
                                </div>
                                <div className="mt-4 pt-4 border-t border-white/5"><label className={`flex items-center gap-3 cursor-pointer border p-3 rounded-xl w-full transition-all ${state.powerGroundCheck ? 'bg-emerald-500/10 border-emerald-500/30' : 'bg-red-500/10 border-red-500/30'}`}><div className={`w-5 h-5 rounded border flex items-center justify-center ${state.powerGroundCheck ? 'bg-emerald-500 border-emerald-500 text-black' : 'border-red-400'}`}>{state.powerGroundCheck && <CheckSquare size={14}/>}</div><input type="checkbox" checked={state.powerGroundCheck} onChange={(e) => updateState({ powerGroundCheck: e.target.checked })} className="hidden" /><span className={`text-xs font-bold uppercase ${state.powerGroundCheck ? 'text-emerald-400' : 'text-red-400'}`}>Tierra Física Verificada</span></label></div>
                           </div>
                            <div className="bg-slate-900/50 rounded-2xl p-4 md:p-6 border border-cyan-500/20">
                                <div className="flex items-center justify-between mb-6 border-b border-white/5 pb-3"><div className="flex items-center gap-3"><div className="p-2 bg-cyan-500/20 rounded-lg text-cyan-400"><Network size={18}/></div><div><h4 className="text-sm font-bold uppercase text-white tracking-widest">Red Digital Audio</h4><p className="text-[10px] text-slate-500">Ancho de banda para Dante / AVB</p></div></div><HelpTrigger topic="INFRA_NETWORK" onOpen={openHelp} /></div>
                                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                                    <InputGroup label="Protocolo"><StyledSelect value={state.networkConfig?.protocol} onChange={(e) => updateNetwork({protocol: e.target.value as any})}><option value="dante" className="bg-slate-900 text-slate-200">Dante</option><option value="avb" className="bg-slate-900 text-slate-200">AVB / Milan</option></StyledSelect></InputGroup>
                                    <InputGroup label="Sample Rate"><StyledSelect value={state.networkConfig?.sampleRate} onChange={(e) => updateNetwork({sampleRate: parseInt(e.target.value) as any})}><option value="48000" className="bg-slate-900 text-slate-200">48 kHz</option><option value="96000" className="bg-slate-900 text-slate-200">96 kHz</option></StyledSelect></InputGroup>
                                    <InputGroup label="Bit Depth"><StyledSelect value={state.networkConfig?.bitDepth} onChange={(e) => updateNetwork({bitDepth: parseInt(e.target.value) as any})}><option value="24" className="bg-slate-900 text-slate-200">24-bit</option><option value="32" className="bg-slate-900 text-slate-200">32-bit Float</option></StyledSelect></InputGroup>
                                    <InputGroup label="Canales Totales"><StyledInput type="number" value={state.networkConfig?.channelCount} onChange={(e) => updateNetwork({channelCount: parseInt(e.target.value)})} /></InputGroup>
                                </div>
                           </div>
                           <div className="bg-slate-900/50 rounded-2xl p-4 md:p-6 border border-red-500/20">
                                <div className="flex items-center gap-3 mb-6 border-b border-white/5 pb-3"><div className="p-2 bg-red-500/20 rounded-lg text-red-400"><Activity size={18}/></div><div><h4 className="text-sm font-bold uppercase text-white tracking-widest">Rigging y Carga</h4><p className="text-[10px] text-slate-500">Límites estructurales del recinto</p></div></div>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8"><InputGroup label="Capacidad Máx. por Punto (SWL)"><div className="relative"><StyledInput type="number" value={state.riggingCapPerPoint} onChange={(e) => updateState({ riggingCapPerPoint: parseFloat(e.target.value) })} /><span className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-500 text-xs font-bold">kg</span></div><div className="text-[10px] text-slate-500 mt-1">Dato provisto por el Venue/Rigger.</div></InputGroup><InputGroup label="Motores por Array (Main)"><div className="flex gap-4 mt-1">{[1, 2].map(num => (<button key={num} onClick={() => updateState({ riggingPointsPerArray: num as 1|2 })} className={`flex-1 py-3 rounded-xl border text-xs font-bold transition-all ${state.riggingPointsPerArray === num ? 'bg-cyan-500 text-white border-cyan-500' : 'bg-black/20 border-white/10 text-slate-500 hover:bg-white/5'}`}>{num} Motor{num > 1 ? 'es' : ''}</button>))}</div></InputGroup></div>
                           </div>
                       </div>
                   </AccordionSection>

                   <div className="mt-12 md:mt-20 mb-8 md:mb-12 flex justify-center">
                     <button 
                       onClick={calculate}
                       className="group relative bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-base md:text-lg font-bold py-4 px-8 md:py-5 md:px-20 rounded-2xl transition-all shadow-[0_0_40px_rgba(6,182,212,0.3)] hover:shadow-[0_0_80px_rgba(6,182,212,0.5)] transform hover:-translate-y-1 flex items-center gap-3 md:gap-4 overflow-hidden w-full md:w-auto justify-center"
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