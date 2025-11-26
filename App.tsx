import React, { useState, useCallback, useEffect } from 'react';
import { Activity, Plus, Trash2, Box, Settings, Ruler, AlertTriangle, ChevronDown, ArrowLeft, Calculator, Waves, AudioWaveform, Zap, HelpCircle, LogOut, Speaker, ShieldCheck, CheckSquare, Network, Cuboid, FileDown, ClipboardCopy, CheckCircle2, PenTool, Home, Users, Menu, X } from 'lucide-react';
import { AppState, Tab, DelayTower, CalculationResult } from './types';
import { SPEAKER_MODELS, ACCESS_PINS } from './constants';
import { EnvironmentalControls } from './components/EnvironmentalControls';
import { ResultsVisualizer } from './components/ResultsVisualizer';
import { Visualizer3D } from './components/Visualizer3D';
import { calculatePhysics, calculateAtmosphericLoss, calculateAcousticAnalysis, generateLogisticsReport, calculateTemporalDrift, calculateGainShading, calculateSubPolarity } from './utils/physics';
import { HelpModal, HelpTrigger, HelpTopicKey } from './components/HelpSystem';
import { AccessGate } from './components/AccessGate';
import { DirectoryView } from './components/DirectoryView';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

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

// UX FIX: Text-base on mobile prevents iOS zoom. Text-sm on desktop looks cleaner.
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
  // AUTH STATE WITH SECURITY CHECK
  // We check if the stored token MATCHES any of the current valid ACCESS_PINS.
  const [isAuthenticated, setIsAuthenticated] = useState(() => {
    const token = localStorage.getItem('livesync_auth_token');
    if (!token) return false;
    return ACCESS_PINS.some(pin => pin.toLowerCase() === token.toLowerCase());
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
  const [show3D, setShow3D] = useState(false);
  const [copied, setCopied] = useState(false);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [showDirectory, setShowDirectory] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  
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

  const handleLoginSuccess = (pinUsed: string) => {
    // Store the ACTUAL PIN used
    localStorage.setItem('livesync_auth_token', pinUsed);
    setIsAuthenticated(true);
  };

  const handleLogout = () => {
    localStorage.removeItem('livesync_auth_token');
    setIsAuthenticated(false);
    setResult(null);
    setView('input');
    // Redirect to landing page
    window.location.href = "https://livesynclanding.netlify.app/";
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

  // --- DXF EXPORT LOGIC ---
  const handleDownloadDXF = () => {
    if (!result) return;
    
    let dxf = "";
    // Header
    dxf += "0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\nAC1009\n0\nENDSEC\n";
    // Tables (Layers)
    dxf += "0\nSECTION\n2\nTABLES\n0\nTABLE\n2\nLAYER\n70\n6\n";
    // Layers setup
    dxf += "0\nLAYER\n2\n0\n70\n0\n62\n7\n6\nCONTINUOUS\n0\n";
    dxf += "0\nLAYER\n2\nSTAGE\n70\n0\n62\n3\n6\nCONTINUOUS\n0\n"; // Green
    dxf += "0\nLAYER\n2\nPA\n70\n0\n62\n4\n6\nCONTINUOUS\n0\n"; // Cyan
    dxf += "0\nLAYER\n2\nSUBS\n70\n0\n62\n6\n6\nCONTINUOUS\n0\n"; // Magenta
    dxf += "0\nLAYER\n2\nDELAYS\n70\n0\n62\n2\n6\nCONTINUOUS\n0\n"; // Yellow
    dxf += "0\nLAYER\n2\nFOH\n70\n0\n62\n1\n6\nCONTINUOUS\n0\n"; // Red
    dxf += "0\nENDTAB\n0\nENDSEC\n";
    
    // Entities
    dxf += "0\nSECTION\n2\nENTITIES\n";

    // Helper for Line
    const addLine = (x1: number, y1: number, z1: number, x2: number, y2: number, z2: number, layer: string) => {
        dxf += `0\nLINE\n8\n${layer}\n10\n${x1}\n20\n${y1}\n30\n${z1}\n11\n${x2}\n21\n${y2}\n31\n${z2}\n`;
    };

    // Helper for Box Wireframe
    const addBox = (x: number, y: number, z: number, w: number, h: number, d: number, layer: string) => {
        const xMin = x - w/2; const xMax = x + w/2;
        // Vertices for box centered at X,Z but Y is bottom
        const yMin = y; const yMax = y + h;
        const zMin = z - d/2; const zMax = z + d/2;

        // Bottom Loop
        addLine(xMin, yMin, zMin, xMax, yMin, zMin, layer);
        addLine(xMax, yMin, zMin, xMax, yMin, zMax, layer);
        addLine(xMax, yMin, zMax, xMin, yMin, zMax, layer);
        addLine(xMin, yMin, zMax, xMin, yMin, zMin, layer);
        
        // Top Loop
        addLine(xMin, yMax, zMin, xMax, yMax, zMin, layer);
        addLine(xMax, yMax, zMin, xMax, yMax, zMax, layer);
        addLine(xMax, yMax, zMax, xMin, yMax, zMax, layer);
        addLine(xMin, yMax, zMax, xMin, yMax, zMin, layer);
        
        // Vertical pillars
        addLine(xMin, yMin, zMin, xMin, yMax, zMin, layer);
        addLine(xMax, yMin, zMin, xMax, yMax, zMin, layer);
        addLine(xMax, yMin, zMax, xMax, yMax, zMax, layer);
        addLine(xMin, yMin, zMax, xMin, yMax, zMax, layer);
    };

    // STAGE (Green)
    const stageH = 1.5;
    const stageD = 10;
    addBox(0, 0, -stageD/2, state.stageWidth, stageH, stageD, "STAGE");

    // PA (Cyan)
    const paY = state.paHeight; 
    const arrayLen = state.paBoxCount * 0.3;
    const xOff = state.stageWidth / 2;
    // Left & Right
    if (state.mainPASetup === 'stereo') {
        addBox(-xOff, paY - arrayLen, 0, 1, arrayLen, 0.5, "PA");
        addBox(xOff, paY - arrayLen, 0, 1, arrayLen, 0.5, "PA");
    } else {
        addBox(0, paY - arrayLen, 0, 1, arrayLen, 0.5, "PA");
    }

    // SUBS (Magenta)
    const subSize = 0.8;
    const subZ = state.subDistance;
    if (state.subArrayMode === 'omni') {
         const width = state.stageWidth * 0.8;
         const spacing = state.subBoxCount > 1 ? width / (state.subBoxCount - 1) : 0;
         const startX = -width / 2;
         for(let i=0; i<state.subBoxCount; i++) {
             addBox(startX + (i*spacing), 0, subZ, subSize, subSize, subSize, "SUBS");
         }
    } else {
         // Simplified representation for others
         const width = state.stageWidth * 0.6;
         const spacing = state.subBoxCount > 1 ? width / (state.subBoxCount - 1) : 0;
         const startX = -width / 2;
         for(let i=0; i<state.subBoxCount; i++) {
             addBox(startX + (i*spacing), 0, subZ, subSize, subSize, subSize, "SUBS");
         }
    }

    // DELAYS (Yellow)
    state.towers.forEach(t => {
        const z = t.distance;
        const h = t.height || 0; 
        const towerH = 5 + h;
        const w = t.width || 10;
        
        const drawTower = (x: number) => {
            addLine(x, 0, z, x, towerH, z, "DELAYS"); // Pillar
            addBox(x, towerH - 1, z, 0.6, 1, 0.5, "DELAYS"); // Array
        };

        if (t.count > 1) {
             drawTower(-w/2);
             drawTower(w/2);
        } else {
             drawTower(0);
        }
    });
    
    // FOH (Red)
    addBox(0, 0, state.fohDistance, 4, 1.2, 2, "FOH");

    dxf += "0\nENDSEC\n0\nEOF\n";

    // Trigger Download
    const blob = new Blob([dxf], { type: 'application/dxf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = "LiveSync_Design.dxf";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // --- REPORT GENERATION LOGIC (Moved from Visualizer) ---

  const handleDownloadPDF = () => {
    if (!result) return;
    setGeneratingPdf(true);
    const { acousticAnalysis, logistics, driftAnalysis } = result;
    const { arrayCoupling } = acousticAnalysis;
    const doc = new jsPDF();
    const stageHalfW = state.stageWidth / 2;
    const date = new Date().toLocaleString();
    
    // Brand Colors
    const CYAN = [6, 182, 212];
    const DARK = [15, 23, 42];
    
    // --- PAGE 1: COVER & DESIGN GEOMETRY ---
    
    // Header
    doc.setFillColor(DARK[0], DARK[1], DARK[2]);
    doc.rect(0, 0, 210, 40, 'F');
    doc.setFontSize(24);
    doc.setTextColor(255, 255, 255);
    doc.text("LIVESYNC PRO", 14, 20);
    doc.setFontSize(10);
    doc.setTextColor(CYAN[0], CYAN[1], CYAN[2]);
    doc.text("MASTER ENGINEERING REPORT", 14, 28);
    
    doc.setFontSize(10);
    doc.setTextColor(150, 150, 150);
    doc.text(`Fecha: ${date}`, 195, 20, { align: 'right' });
    
    // 1. Environment
    doc.setTextColor(0, 0, 0);
    doc.setFontSize(14);
    doc.text("1. ENTORNO Y ATMÓSFERA", 14, 55);
    doc.setLineWidth(0.5);
    doc.setDrawColor(CYAN[0], CYAN[1], CYAN[2]);
    doc.line(14, 58, 100, 58);
    
    doc.setFontSize(10);
    const envData = [
        [`Temperatura: ${state.temperature}°C`, `Velocidad Sonido: ${result.soundSpeed.toFixed(2)} m/s`],
        [`Humedad: ${state.humidity}%`, `Presión: ${(101.325 * Math.pow(1 - 2.25577e-5 * state.altitude, 5.25588)).toFixed(1)} kPa`],
        [`Viento: ${state.windSpeed} m/s (${state.windDirection}°)`, `Haas Offset: ${state.precedenceMs} ms`]
    ];
    autoTable(doc, {
        startY: 65,
        head: [],
        body: envData,
        theme: 'plain',
        styles: { fontSize: 10, cellPadding: 1 },
        columnStyles: { 0: { cellWidth: 80 }, 1: { cellWidth: 80 } }
    });
    
    // 2. System Geometry (3D)
    const startYGeo = (doc as any).lastAutoTable.finalY + 20;
    doc.setFontSize(14);
    doc.text("2. GEOMETRÍA DEL SISTEMA (3D)", 14, startYGeo);
    doc.line(14, startYGeo + 3, 100, startYGeo + 3);
    
    const mainData = [
        ["SISTEMA PRINCIPAL (MAIN PA)", ""],
        ["Configuración:", `${state.mainPASetup.toUpperCase()} (${state.paBoxCount} cajas/lado)`],
        ["Modelo:", state.paModel],
        ["Altura (Trim):", `+${state.paHeight.toFixed(2)}m`],
        ["Coordenadas X:", `±${stageHalfW.toFixed(2)}m`],
        ["Fingerprint Score:", `${arrayCoupling?.score}% (${arrayCoupling?.recommendation.substring(0, 50)}...)`]
    ];
    
    const subData = [
        ["DISEÑO DE SUBGRAVES", ""],
        ["Modelo:", `${state.subModel} (${state.subBoxCount} total)`],
        ["Modo:", state.subArrayMode.toUpperCase()],
        ["Posición Z (Offset):", `+${state.subDistance.toFixed(2)}m`],
        ["Alineación:", `${result.subAlignmentDelay.toFixed(2)}ms ${result.subPolarityInvert ? '(INVERT Ø)' : ''}`],
        ["Separación Física Req:", acousticAnalysis.subArrayStats ? `${acousticAnalysis.subArrayStats.requiredSpacing.toFixed(2)}m` : "N/A"]
    ];
    
    autoTable(doc, {
        startY: startYGeo + 10,
        body: [...mainData, ["", ""], ...subData],
        theme: 'striped',
        headStyles: { fillColor: DARK },
        styles: { fontSize: 9 },
        columnStyles: { 0: { fontStyle: 'bold', cellWidth: 60 } }
    });

    // --- INJECT POLAR PLOT IMAGE ---
    const polarCanvas = document.getElementById('sub-polar-canvas') as HTMLCanvasElement;
    if (polarCanvas) {
        try {
            const imgData = polarCanvas.toDataURL('image/png');
            // Position the image on the right side of the geometry table
            // Adjust positions based on page layout
            doc.addImage(imgData, 'PNG', 140, startYGeo + 15, 50, 50);
            doc.setFontSize(8);
            doc.text("Visualización Polar @ 63Hz", 165, startYGeo + 68, { align: 'center' });
        } catch (e) {
            console.error("Could not add polar plot image", e);
        }
    }
    
    // Tower Geometry
    const towerGeoData = result.towers.filter(t => !t.id.includes('Main')).map(t => {
         const src = state.towers.find(st => st.id === t.id);
         return [t.id, `${src?.count}x ${src?.model}`, `${t.distanceMeters.toFixed(1)}m`, `+${src?.height}m`, `${t.slantDistanceMeters.toFixed(1)}m`];
    });
    
    if (towerGeoData.length > 0) {
        autoTable(doc, {
            startY: (doc as any).lastAutoTable.finalY + 10,
            head: [['Torre ID', 'Config', 'Distancia Z', 'Altura Rel Y', 'Hipotenusa']],
            body: towerGeoData,
            theme: 'grid',
            headStyles: { fillColor: [80, 80, 80] },
            styles: { fontSize: 9 }
        });
    }
    
    // --- PAGE 2: ALIGNMENT & EQ ---
    doc.addPage();
    doc.setFontSize(14);
    doc.text("3. ALINEACIÓN Y EQ ATMOSFÉRICA", 14, 20);
    doc.line(14, 23, 100, 23);
    
    const alignBody = result.towers.map(t => [
        t.id,
        `${t.delayTime.toFixed(2)} ms`,
        t.gainTrim > 0 ? 'MAX (0dB)' : `${t.gainTrim.toFixed(1)} dB`,
        `${t.splAtTarget.toFixed(1)} dB`,
        (t.headroomWarning ? 'LOW HEADROOM' : 'OK')
    ]);
    
    autoTable(doc, {
        startY: 30,
        head: [['Zona', 'Delay Time', 'Gain Trim', 'SPL Pred', 'Status']],
        body: alignBody,
        theme: 'grid',
        headStyles: { fillColor: CYAN, textColor: [0,0,0] },
        styles: { fontSize: 10, halign: 'center' },
        columnStyles: { 0: { halign: 'left', fontStyle: 'bold' } }
    });
    
    // EQ Matrix
    doc.text("Compensación HF (Pérdida de Aire)", 14, (doc as any).lastAutoTable.finalY + 20);
    
    const freqs = [1000, 2000, 4000, 8000, 12000, 16000];
    const eqHeader = ['Torre', ...freqs.map(f => f >= 1000 ? `${f/1000}k` : `${f}`)];
    const eqRows = result.towers.filter(t => !t.id.includes('Main')).map(t => {
        return [t.id, ...freqs.map(f => `+${t.atmosphericLoss[f]?.toFixed(1)}`)];
    });
    
    autoTable(doc, {
        startY: (doc as any).lastAutoTable.finalY + 25,
        head: [eqHeader],
        body: eqRows,
        theme: 'grid',
        styles: { fontSize: 9, halign: 'center' },
        headStyles: { fillColor: [255, 0, 255] } // Magenta for EQ
    });
    
    // --- THERMAL DRIFT SECTION ---
    if (driftAnalysis) {
        const driftY = (doc as any).lastAutoTable.finalY + 15;
        doc.setFontSize(12);
        doc.setTextColor(0, 0, 0);
        doc.text(`ANÁLISIS DE DRIFT TÉRMICO (Predicción @ ${state.showtimeTemperature}°C)`, 14, driftY);
        
        const driftData = driftAnalysis.towers.map(t => [
            t.id,
            `${t.originalDelay.toFixed(2)} ms`,
            `${t.driftMs > 0 ? '+' : ''}${t.driftMs.toFixed(2)} ms`,
            `${t.newDelayRequired.toFixed(2)} ms`,
            Math.abs(t.driftMs) > 0.5 ? 'CRÍTICO (>0.5ms)' : 'OK'
        ]);

        autoTable(doc, {
            startY: driftY + 5,
            head: [['Torre', 'Delay Original', 'Drift (+/-)', 'Nuevo Delay', 'Status']],
            body: driftData,
            theme: 'grid',
            headStyles: { fillColor: [99, 102, 241] }, // Indigo
            styles: { fontSize: 9, halign: 'center' },
            columnStyles: { 
                0: { halign: 'left', fontStyle: 'bold' },
                4: { fontStyle: 'bold' }
            },
            didParseCell: (data) => {
                if (data.section === 'body' && data.column.index === 4) {
                    if (data.cell.raw === 'CRÍTICO (>0.5ms)') {
                        data.cell.styles.textColor = [220, 38, 38];
                    } else {
                        data.cell.styles.textColor = [22, 163, 74];
                    }
                }
            }
        });
    }

    doc.setFontSize(10);
    doc.setTextColor(0,0,0);
    doc.text(`Coherencia Predicha: ${(acousticAnalysis.predictedCoherence * 100).toFixed(0)}% ${acousticAnalysis.predictedCoherence < 0.5 ? '(CRÍTICO: Viento/Distancia)' : ''}`, 14, (doc as any).lastAutoTable.finalY + 15);
    
    // --- PAGE 3: INFRASTRUCTURE ---
    doc.addPage();
    doc.setFontSize(14);
    doc.text("4. INGENIERÍA ELÉCTRICA Y SEGURIDAD", 14, 20);
    doc.line(14, 23, 100, 23);
    
    const powerData = [
        ["Voltaje:", `${logistics.powerAnalysis.voltage}V (${logistics.powerAnalysis.phase === 'three' ? 'Trifásica' : 'Mono'})`],
        ["Consumo Total:", `${logistics.powerAnalysis.totalAmps} Amperios`],
        ["Generador:", logistics.powerAnalysis.generatorRecommend],
        ["Tierra Física:", logistics.powerAnalysis.groundWarning ? "⚠️ NO DETECTADA" : "✅ OK"],
        ["Balance L1/L2/L3:", `${logistics.powerAnalysis.phaseLoad.l1}A / ${logistics.powerAnalysis.phaseLoad.l2}A / ${logistics.powerAnalysis.phaseLoad.l3}A`],
        ["Neutro:", `${logistics.powerAnalysis.phaseLoad.neutral}A ${!logistics.powerAnalysis.phaseBalanced ? '(DESBALANCEADO)' : ''}`]
    ];
    
    autoTable(doc, {
        startY: 30,
        body: powerData,
        theme: 'plain',
        styles: { fontSize: 11 },
        columnStyles: { 0: { fontStyle: 'bold', cellWidth: 50 } }
    });
    
    doc.text("Rigging y Carga", 14, (doc as any).lastAutoTable.finalY + 15);
    const riggingData = [
        ["Peso Total Sistema:", `${logistics.totalWeight} kg`],
        ["Peso por Array Main:", `${logistics.riggingAnalysis.weightPerMainArray} kg`],
        ["Carga por Punto:", `${logistics.riggingAnalysis.loadPerPoint} kg`],
        ["Capacidad (SWL):", `${logistics.riggingAnalysis.capacityPerPoint} kg`],
        ["Safety Status:", logistics.riggingAnalysis.safetyStatus.toUpperCase()]
    ];
     autoTable(doc, {
        startY: (doc as any).lastAutoTable.finalY + 20,
        body: riggingData,
        theme: 'plain',
        styles: { fontSize: 10 }
    });

    doc.text("Red de Audio (Digital)", 14, (doc as any).lastAutoTable.finalY + 15);
     const networkData = [
        ["Protocolo:", state.networkConfig.protocol.toUpperCase()],
        ["Formato:", `${state.networkConfig.sampleRate/1000}kHz / ${state.networkConfig.bitDepth}bit`],
        ["Ancho de Banda:", `${logistics.networkAnalysis.bandwidthMbps} Mbps`],
        ["Estado Enlace:", logistics.networkAnalysis.linkStatus]
    ];
     autoTable(doc, {
        startY: (doc as any).lastAutoTable.finalY + 20,
        body: networkData,
        theme: 'plain',
        styles: { fontSize: 10 }
    });
    
    // --- PAGE 4: PATCH LIST ---
    doc.addPage();
    doc.setFontSize(14);
    doc.text("5. LISTA DE PATCH (AUTOMÁTICA)", 14, 20);
    doc.line(14, 23, 100, 23);
    
    const patchRows = logistics.patchList.map(p => [p.zone, p.ampId, p.channel, p.device]);
    
    autoTable(doc, {
        startY: 30,
        head: [['Zona', 'Amplificador', 'CH', 'Carga (Device)']],
        body: patchRows,
        theme: 'striped',
        headStyles: { fillColor: DARK },
        styles: { fontSize: 9 }
    });
    
    // Save
    doc.save('LiveSyncPro_MasterReport.pdf');
    setGeneratingPdf(false);
  };

  const handleCopyReport = () => {
    if (!result) return;
    const { acousticAnalysis, logistics, driftAnalysis } = result;
    const { arrayCoupling } = acousticAnalysis;
    const date = new Date().toLocaleString();
    const stageHalfW = state.stageWidth / 2;
    const freqs = [500, 1000, 2000, 4000, 8000, 12000, 16000];

    // Build EQ Matrix String
    let eqTable = "Frecuencia |";
    result.towers.filter(t => !t.id.includes('Main')).forEach(t => { eqTable += ` ${t.id.padEnd(12)} |` });
    eqTable += "\n" + "-".repeat(eqTable.length) + "\n";
    
    freqs.forEach(f => {
        eqTable += `${(f >= 1000 ? f/1000 + 'kHz' : f + 'Hz').padEnd(10)} |`;
        result.towers.filter(t => !t.id.includes('Main')).forEach(t => {
            const val = `+${t.atmosphericLoss[f]?.toFixed(1)}dB`;
            eqTable += ` ${val.padEnd(12)} |`;
        });
        eqTable += "\n";
    });

    // Build Patch List String
    let patchText = "Zona".padEnd(20) + " | " + "Amp ID".padEnd(10) + " | " + "CH".padEnd(4) + " | " + "Carga (Device)\n";
    patchText += "-".repeat(60) + "\n";
    logistics.patchList.forEach(p => {
        patchText += `${p.zone.padEnd(20)} | ${p.ampId.padEnd(10)} | ${p.channel.padEnd(4)} | ${p.device}\n`;
    });

    const text = `
LIVE SYNC PRO - REPORTE MAESTRO DE INGENIERÍA
Generado: ${date}
================================================

SECCIÓN 1: DISEÑO Y GEOMETRÍA 3D
------------------------------------------------
SISTEMA PRINCIPAL (MAIN PA):
- Configuración: ${state.mainPASetup.toUpperCase()} (${state.paBoxCount} cajas por lado)
- Modelo: ${state.paModel}
- Altura Trim: +${state.paHeight.toFixed(2)}m
- Coordenadas X: ±${stageHalfW.toFixed(2)}m (Desde centro)
- Ángulos Splay: ${state.splayAngles || "No definidos"}
- Salud del Arreglo (Fingerprint): ${arrayCoupling?.score}% (${arrayCoupling?.recommendation})

DISEÑO DE SUBGRAVES:
- Modelo: ${state.subModel} (Total: ${state.subBoxCount})
- Modo: ${state.subArrayMode.toUpperCase()}
- Distancia Offset Z: +${state.subDistance.toFixed(2)}m
- Polaridad: ${result.subPolarityInvert ? 'INVERTIDA (Ø)' : 'NORMAL'}
- Delay de Alineación (Time Align): ${result.subAlignmentDelay.toFixed(2)}ms
${acousticAnalysis.subArrayStats ? `
DETALLE ARREGLO SUBS (${state.subArrayMode.toUpperCase()}):
- Separación Física Requerida: ${acousticAnalysis.subArrayStats.requiredSpacing.toFixed(2)}m
- Delay Electrónico (Back/Rear): ${acousticAnalysis.subArrayStats.requiredDelay.toFixed(2)}ms
- Rechazo Trasero Estimado: -${acousticAnalysis.subArrayStats.rearRejectionDB}dB
` : ''}

ZONAS DE DELAY Y POSICIONAMIENTO:
${result.towers.filter(t => !t.id.includes('Main')).map(t => {
    const src = state.towers.find(st => st.id === t.id);
    if (!src) return '';
    return `[${t.id}]
  - Config: ${src.count}x Torres (${src.model})
  - Distancia (Z): ${t.distanceMeters.toFixed(1)}m
  - Altura Relativa (Y): ${src.height}m
  - Hipotenusa Real: ${t.slantDistanceMeters.toFixed(1)}m`;
}).join('\n')}

SECCIÓN 2: DATOS DE ALINEACIÓN & DSP
------------------------------------------------
ENTORNO:
- Temp: ${state.temperature}°C | Humedad: ${state.humidity}% | Presión: ${(101.325 * Math.pow(1 - 2.25577e-5 * state.altitude, 5.25588)).toFixed(1)} kPa
- Velocidad Sonido: ${result.soundSpeed.toFixed(1)} m/s
- Offset Psicoacústico (Haas): ${state.precedenceMs}ms

TIEMPOS DE DELAY Y NIVELES:
${result.towers.map(t => `  > ${t.id}: Delay ${t.delayTime.toFixed(2)}ms | Gain Trim ${t.gainTrim.toFixed(1)}dB | SPL Pred: ${t.splAtTarget.toFixed(1)}dB`).join('\n')}

${driftAnalysis ? `PREDICCIÓN DE DRIFT TÉRMICO (Show @ ${state.showtimeTemperature}°C):
- Delta Temp: ${(state.showtimeTemperature - state.temperature).toFixed(1)}°C
- Delta Velocidad: ${driftAnalysis.deltaSpeed.toFixed(1)} m/s
- Tonal Drift (12kHz): ${driftAnalysis.tonalDrift > 0 ? '+' : ''}${driftAnalysis.tonalDrift.toFixed(1)} dB
Ajustes Sugeridos:
${driftAnalysis.towers.map(t => `  > ${t.id}: Drift ${t.driftMs > 0 ? '+' : ''}${t.driftMs.toFixed(2)}ms -> Nuevo Delay: ${t.newDelayRequired.toFixed(2)}ms ${Math.abs(t.driftMs) > 0.5 ? '[CRÍTICO]' : ''}`).join('\n')}
` : ''}

CORRECCIÓN ATMOSFÉRICA (EQ DE AIRE):
Coherencia Predicha: ${(acousticAnalysis.predictedCoherence * 100).toFixed(0)}% ${acousticAnalysis.predictedCoherence < 0.5 ? '(CRÍTICO: Viento/Distancia)' : '(Estable)'}

${eqTable}

SECCIÓN 3: INGENIERÍA ELÉCTRICA & REDES
------------------------------------------------
ANÁLISIS DE POTENCIA:
- Voltaje: ${logistics.powerAnalysis.voltage}V (${logistics.powerAnalysis.phase === 'three' ? 'Trifásica' : 'Monofásica'})
- Consumo Total Estimado: ${logistics.powerAnalysis.totalAmps} Amperios
- Generador Recomendado: ${logistics.powerAnalysis.generatorRecommend}
- Factor de Potencia (PFC): ${logistics.powerAnalysis.powerFactorUsed}
- Tierra Física: ${logistics.powerAnalysis.groundWarning ? '⚠️ NO DETECTADA' : '✅ OK'}

BALANCEO DE FASES (ESTIMADO):
- L1: ${logistics.powerAnalysis.phaseLoad.l1}A
- L2: ${logistics.powerAnalysis.phaseLoad.l2}A
- L3: ${logistics.powerAnalysis.phaseLoad.l3}A
- Neutro: ${logistics.powerAnalysis.phaseLoad.neutral}A ${!logistics.powerAnalysis.phaseBalanced ? '(⚠️ DESBALANCE ALTO)' : ''}

CABLEADO Y AMPLIFICACIÓN:
- Caída de Voltaje (Speaker Line): ${logistics.electricalAnalysis.voltageDropPct.toFixed(2)}%
- Damping Factor Efectivo: ${logistics.electricalAnalysis.effectiveDampingFactor.toFixed(0)} ${logistics.electricalAnalysis.status === 'critical' ? '(CRÍTICO: Bajos fangosos)' : ''}

RED DE AUDIO (DIGITAL):
- Protocolo: ${state.networkConfig.protocol.toUpperCase()}
- Formato: ${state.networkConfig.sampleRate/1000}kHz / ${state.networkConfig.bitDepth}bit
- Ancho de Banda: ${logistics.networkAnalysis.bandwidthMbps} Mbps
- Status Enlace: ${logistics.networkAnalysis.linkStatus}

SECCIÓN 4: LOGÍSTICA & RIGGING
------------------------------------------------
RESUMEN DE CARGA:
- Peso Total Sistema: ${logistics.totalWeight} kg
- Total Cajas: ${logistics.totalBoxes}
- Amplificadores Totales: ${logistics.amplifiers}

SEGURIDAD ESTRUCTURAL (POR ARRAY MAIN):
- Peso por Array: ${logistics.riggingAnalysis.weightPerMainArray} kg
- Puntos de Colgado: ${state.riggingPointsPerArray}
- Carga por Punto: ${logistics.riggingAnalysis.loadPerPoint} kg
- Capacidad (SWL): ${logistics.riggingAnalysis.capacityPerPoint} kg
- Margen de Seguridad: ${logistics.riggingAnalysis.safetyMargin.toFixed(1)}% utilizado
- Status: ${logistics.riggingAnalysis.safetyStatus.toUpperCase()}

SECCIÓN 5: PATCH LIST (RUTEO AUTOMÁTICO)
------------------------------------------------
${patchText}

Aviso Legal
ESTOS DATOS SON ESTIMACIONES MATEMÁTICAS PARA ASISTENCIA EN CAMPO.
NO SUSTITUYEN PLANOS DE INGENIERÍA ESTRUCTURAL NI SIMULACIÓN ACÚSTICA 3D DEL FABRICANTE.
    `.trim();

    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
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

      {/* Directory Modal */}
      {showDirectory && (
        <DirectoryView onClose={() => setShowDirectory(false)} />
      )}

      {/* Header */}
      <header className="sticky top-0 z-50 backdrop-blur-2xl bg-slate-950/60 border-b border-white/5 shadow-2xl">
        <div className="max-w-6xl mx-auto px-4 md:px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3 md:gap-4">
            <div className="relative w-8 h-8 md:w-10 md:h-10 group cursor-pointer">
                <img 
                  alt="Logo" 
                  className="relative w-full h-full object-contain brightness-125 drop-shadow-[0_0_15px_rgba(6,182,212,0.8)] hover:drop-shadow-[0_0_20px_rgba(6,182,212,1)] transition-all duration-300" 
                  src="https://hostedimages-cdn.aweber-static.com/MjM0MTQ0NQ==/thumbnail/188302f5ca5241bd9111d44862883f63.png"
                />
            </div>
            <div>
              <h1 className="text-lg md:text-2xl font-bold text-white tracking-tight leading-none">LiveSync <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-purple-400">Pro</span></h1>
              <p className="text-[8px] md:text-[9px] text-slate-400 font-bold tracking-[0.2em] md:tracking-[0.3em] uppercase mt-1">System Alignment Engine</p>
            </div>
          </div>
          
          <div className="flex items-center gap-3 md:gap-4">
             {/* DESKTOP MENU ITEMS */}
             <button 
               onClick={() => setShowDirectory(true)}
               className="hidden md:flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-slate-400 hover:text-cyan-400 transition-colors border border-transparent hover:border-cyan-500/20 hover:bg-cyan-500/10 px-3 py-2 rounded-lg"
             >
               <Users size={16} /> Directorio
             </button>

             <button 
               onClick={() => openHelp('ENV_BASIC')} // Starts with basic intro
               className="hidden md:flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-slate-400 hover:text-cyan-400 transition-colors"
             >
               <HelpCircle size={16} /> Ayuda
             </button>

             {/* CONTEXT BUTTONS (VISIBLE ON MOBILE & DESKTOP) */}
             {view === 'input' && (
                 <button 
                   onClick={resetConfig}
                   className="p-2 md:p-2.5 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-all border border-transparent"
                   title="Reiniciar Configuración"
                 >
                   <Trash2 size={18} />
                 </button>
             )}

             {view === 'results' && (
               <button 
                 onClick={() => setView('input')}
                 className="bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white border border-white/10 hover:border-white/20 px-3 py-2 md:px-5 md:py-2.5 rounded-xl transition-all text-[10px] md:text-xs font-bold uppercase tracking-wider flex items-center gap-2 backdrop-blur-md"
               >
                 <ArrowLeft size={14} /> <span className="hidden md:inline">Configure</span>
               </button>
             )}

             {/* DESKTOP LOGOUT */}
             <button 
                onClick={handleLogout}
                className="hidden md:flex p-2 md:p-2.5 rounded-xl text-slate-400 hover:text-red-400 hover:bg-red-500/10 transition-all border border-transparent hover:border-red-500/20"
                title="Cerrar Sesión"
             >
                <LogOut size={18} />
             </button>

             {/* MOBILE MENU TOGGLE */}
             <button
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                className="md:hidden p-2 text-slate-400 hover:text-white transition-colors"
             >
                {mobileMenuOpen ? <X size={24} /> : <Menu size={24} />}
             </button>
          </div>
        </div>
      </header>

      {/* MOBILE MENU OVERLAY */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-[45] bg-slate-950/95 backdrop-blur-xl pt-24 px-6 md:hidden flex flex-col gap-6 animate-in slide-in-from-top-10 duration-300">
            <button 
               onClick={() => { setShowDirectory(true); setMobileMenuOpen(false); }}
               className="flex items-center gap-4 text-lg font-bold text-slate-300 p-4 rounded-xl bg-white/5 border border-white/5 active:bg-white/10"
            >
               <Users size={20} className="text-cyan-400"/> Directorio
            </button>
            <button 
               onClick={() => { openHelp('ENV_BASIC'); setMobileMenuOpen(false); }}
               className="flex items-center gap-4 text-lg font-bold text-slate-300 p-4 rounded-xl bg-white/5 border border-white/5 active:bg-white/10"
            >
               <HelpCircle size={20} className="text-cyan-400"/> Ayuda
            </button>
            <button 
               onClick={handleLogout}
               className="flex items-center gap-4 text-lg font-bold text-red-400 p-4 rounded-xl bg-red-500/10 border border-red-500/20 mt-auto mb-10 active:bg-red-500/20"
            >
               <LogOut size={20}/> Cerrar Sesión
            </button>
        </div>
      )}

      <main className="max-w-5xl mx-auto px-4 md:px-6 py-8 md:py-12 relative z-10">
        
        {/* --- CONFIGURATION VIEW --- */}
        {view === 'input' && (
          <div className="animate-in fade-in slide-in-from-bottom-4 duration-700">
            <div className="text-center mb-12 md:mb-16">
              <h2 className="text-3xl md:text-5xl font-bold text-white mb-4 md:mb-6 drop-shadow-2xl tracking-tight">Configuración del Sistema</h2>
              <p className="text-slate-400 max-w-lg mx-auto text-sm md:text-lg font-light leading-relaxed">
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
                    <div className="bg-slate-900/50 rounded-2xl p-4 md:p-6 border border-yellow-500/20">
                         <div className="flex items-center gap-3 mb-6 border-b border-white/5 pb-3">
                             <div className="p-2 bg-yellow-500/20 rounded-lg text-yellow-400"><Zap size={18}/></div>
                             <div>
                                 <h4 className="text-sm font-bold uppercase text-white tracking-widest">Energía y Factor de Potencia</h4>
                             </div>
                         </div>
                         <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8">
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
                     <div className="bg-slate-900/50 rounded-2xl p-4 md:p-6 border border-cyan-500/20">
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
                    <div className="bg-slate-900/50 rounded-2xl p-4 md:p-6 border border-red-500/20">
                         <div className="flex items-center gap-3 mb-6 border-b border-white/5 pb-3">
                             <div className="p-2 bg-red-500/20 rounded-lg text-red-400"><Activity size={18}/></div>
                             <div>
                                 <h4 className="text-sm font-bold uppercase text-white tracking-widest">Rigging y Carga</h4>
                                 <p className="text-[10px] text-slate-500">Límites estructurales del recinto</p>
                             </div>
                         </div>
                         <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">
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

                 <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8">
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
                <div className="p-4 md:p-6 bg-slate-900/50 border border-purple-500/20 rounded-2xl backdrop-blur-sm">
                  <div className="flex items-center gap-3 mb-6 border-b border-white/5 pb-2">
                     <div className="p-2 bg-purple-500/20 rounded-lg text-purple-400"><Speaker size={16}/></div>
                     <h4 className="text-xs font-bold uppercase text-slate-300 tracking-widest">Subwoofer Array Designer</h4>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8">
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
                  <div className="flex flex-wrap items-center gap-2 mt-2">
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
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">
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
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">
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
                     <button onClick={(e) => { e.stopPropagation(); removeTower(index); }} className="absolute top-4 right-4 text-slate-600 hover:text-red-400 transition-colors p-2 hover:bg-red-500/10 rounded-lg z-10">
                        <Trash2 size={18} />
                     </button>
                     
                     <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-end">
                        <div className="md:col-span-3">
                           <label className="text-[10px] text-slate-500 uppercase font-bold mb-2 block">Nombre</label>
                           <StyledInput value={tower.id} onChange={(e) => updateTower(index, { id: e.target.value })} className="!py-2.5 !text-xs" />
                        </div>
                        <div className="grid grid-cols-2 md:contents gap-4">
                           <div className="md:col-span-2">
                              <label className="text-[10px] text-slate-500 uppercase font-bold mb-2 block">Dist. (m)</label>
                              <StyledInput type="number" value={tower.distance} onChange={(e) => updateTower(index, { distance: parseFloat(e.target.value) })} className="!py-2.5 !text-xs font-mono text-cyan-400" />
                           </div>
                           <div className="md:col-span-2">
                              <label className="text-[10px] text-slate-500 uppercase font-bold mb-2 block" title="Diferencia de Altura (Altura Torre - Altura PA)">Alt. Rel. (m)</label>
                              <StyledInput type="number" value={tower.height} onChange={(e) => updateTower(index, { height: parseFloat(e.target.value) })} className="!py-2.5 !text-xs font-mono text-purple-400" placeholder="0" />
                           </div>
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

            {/* Calculate Action - Responsive Button Size */}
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

        {/* --- RESULTS VIEW --- */}
        {view === 'results' && (
          <div className="animate-in slide-in-from-right duration-700">
             
             {/* Results Header Compact - Optimized Size */}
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
                
                {/* Consolidated Action Buttons */}
                <div className="flex gap-2 md:gap-3 w-full md:w-auto">
                   {/* 3D Toggle Button */}
                   <button 
                    onClick={() => setShow3D(!show3D)}
                    className={`flex-1 md:flex-none justify-center px-4 py-2 rounded-lg flex items-center gap-2 transition-all font-bold tracking-wide text-[10px] uppercase border ${show3D ? 'bg-cyan-500 text-black border-cyan-500' : 'bg-black/30 text-cyan-400 border-cyan-500/30 hover:border-cyan-500/50'}`}
                   >
                     <Cuboid size={14} /> {show3D ? 'Ocultar 3D' : 'Ver 3D'}
                   </button>

                   <button 
                      onClick={handleCopyReport}
                      className="flex-1 md:flex-none justify-center flex items-center gap-2 bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/30 text-cyan-400 px-4 py-2 rounded-lg text-[10px] font-bold uppercase tracking-widest transition-all shadow-[0_0_15px_rgba(6,182,212,0.1)] hover:shadow-[0_0_25px_rgba(6,182,212,0.2)]"
                   >
                      {copied ? <CheckCircle2 size={14} className="text-emerald-400"/> : <ClipboardCopy size={14}/>}
                      {copied ? 'Copiado' : 'Copiar Texto'}
                   </button>
                   
                   <button 
                      onClick={handleDownloadPDF}
                      disabled={generatingPdf}
                      className="flex-1 md:flex-none justify-center flex items-center gap-2 bg-purple-500/10 hover:bg-purple-500/20 border border-purple-500/30 text-purple-300 px-4 py-2 rounded-lg text-[10px] font-bold uppercase tracking-widest transition-all shadow-[0_0_15px_rgba(168,85,247,0.1)] hover:shadow-[0_0_25px_rgba(168,85,247,0.2)]"
                   >
                      <FileDown size={14}/>
                      {generatingPdf ? '...' : 'PDF'}
                   </button>
                   
                   <button 
                      onClick={handleDownloadDXF}
                      className="flex-1 md:flex-none justify-center flex items-center gap-2 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 text-emerald-400 px-4 py-2 rounded-lg text-[10px] font-bold uppercase tracking-widest transition-all shadow-[0_0_15px_rgba(16,185,129,0.1)] hover:shadow-[0_0_25px_rgba(16,185,129,0.2)]"
                   >
                      <PenTool size={14}/>
                      CAD
                   </button>
                </div>
             </div>

             {/* 3D VISUALIZER PANEL */}
             {show3D && (
                 <div className="mb-8 animate-in fade-in zoom-in duration-500">
                    <div className="bg-slate-950/40 backdrop-blur-xl rounded-3xl border border-cyan-500/30 p-1 shadow-[0_0_40px_rgba(6,182,212,0.05)]">
                       <Visualizer3D state={state} />
                    </div>
                    <div className="text-center mt-2 text-[9px] md:text-[10px] text-slate-500 uppercase font-bold tracking-widest">
                       Visualización Geométrica (Click + Arrastrar para rotar)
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