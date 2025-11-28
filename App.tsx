import React, { useState, useCallback, useEffect } from 'react';
import { Activity, Plus, Trash2, Box, Settings, Ruler, AlertTriangle, ChevronDown, ArrowLeft, Calculator, Waves, AudioWaveform, Zap, HelpCircle, LogOut, Speaker, ShieldCheck, CheckSquare, Network, Cuboid, FileDown, ClipboardCopy, CheckCircle2, PenTool, Home, Users, Menu, X, Sliders, Cpu, Cable, LayoutTemplate } from 'lucide-react';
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
  speakerCableGauge: 10, // Default 10 AWG (Thicker)
  cableLengthMeters: 20, // Default 20m (Realistic)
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
  
  // FOH / Control Defaults (NEW)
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

  const updateFoh = (updates: Partial<AppState['fohConfig']>) => {
      setState(prev => ({
          ...prev,
          fohConfig: { ...prev.fohConfig!, ...updates }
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
    const layers = [
        {name: "STAGE", color: 3}, // Green
        {name: "PA", color: 4},    // Cyan
        {name: "SUBS", color: 6},  // Magenta
        {name: "DELAYS", color: 2},// Yellow
        {name: "FOH", color: 1},   // Red
        {name: "TEXT", color: 7}   // White
    ];

    dxf += `0\nSECTION\n2\nTABLES\n0\nTABLE\n2\nLAYER\n70\n${layers.length}\n`;

    layers.forEach(l => {
        dxf += `0\nLAYER\n2\n${l.name}\n70\n0\n62\n${l.color}\n6\nCONTINUOUS\n0\n`;
    });
    dxf += "0\nENDTAB\n0\nENDSEC\n";

    // Entities
    dxf += "0\nSECTION\n2\nENTITIES\n";

    // Safe number formatting to avoid NaN and Scientific Notation (1e-10) which breaks DXF
    const v = (num: number | undefined | null): string => {
        if (num === undefined || num === null || !isFinite(num) || isNaN(num)) return "0.0000";
        return num.toFixed(4); 
    };

    // Helper: 3DFACE (Solid Geometry)
    // COORDINATE MAPPING: App(x, y, z) -> CAD(x, z, y)
    // App Y is Height -> CAD Z (Elevation)
    // App Z is Depth -> CAD Y (Plan View North/South)
    const face = (x1: number, y1: number, z1: number, x2: number, y2: number, z2: number, x3: number, y3: number, z3: number, x4: number, y4: number, z4: number, layer: string) => {
        dxf += "0\n3DFACE\n";
        dxf += `8\n${layer}\n`;
        // Point 1
        dxf += `10\n${v(x1)}\n20\n${v(z1)}\n30\n${v(y1)}\n`;
        // Point 2
        dxf += `11\n${v(x2)}\n21\n${v(z2)}\n31\n${v(y2)}\n`;
        // Point 3
        dxf += `12\n${v(x3)}\n22\n${v(z3)}\n32\n${v(y3)}\n`;
        // Point 4
        dxf += `13\n${v(x4)}\n23\n${v(z4)}\n33\n${v(y4)}\n`;
    };

    // Helper: TEXT Entity
    const text = (x: number, y: number, z: number, h: number, str: string, layer: string) => {
        dxf += "0\nTEXT\n";
        dxf += `8\n${layer}\n`;
        dxf += `10\n${v(x)}\n20\n${v(z)}\n30\n${v(y)}\n`;
        dxf += `40\n${v(h)}\n`; // Text Height
        dxf += `1\n${str}\n`;
    };

    // Helper: Draw Box (Cube) using 6 faces with CORRECT Winding Order (CCW relative to Outward Normal)
    // App Coordinates: X (Width), Y (Height), Z (Depth)
    const drawBox = (x: number, y: number, z: number, w: number, h: number, d: number, layer: string) => {
         const xMin = x - w/2; const xMax = x + w/2;
         const yMin = y;       const yMax = y + h;
         const zMin = z - d/2; const zMax = z + d/2;

         // Note on Coordinates for Winding:
         // We map App(X,Y,Z) to CAD(X,Z,Y). But the winding logic should be consistent with local geometry.
         // Let's define the faces relative to the Cube center.
         
         // 1. Bottom Face (App Y=yMin). Normal points Down (-Y in App).
         // Winding looking from outside (Bottom) should be CCW.
         // Sequence: xMin,zMin -> xMax,zMin -> xMax,zMax -> xMin,zMax (Clockwise from Top = CCW from Bottom)
         face(xMin, yMin, zMin, xMax, yMin, zMin, xMax, yMin, zMax, xMin, yMin, zMax, layer);
         
         // 2. Top Face (App Y=yMax). Normal points Up (+Y in App).
         // Winding looking from Top should be CCW.
         // Sequence: xMin,zMin -> xMin,zMax -> xMax,zMax -> xMax,zMin
         face(xMin, yMax, zMin, xMin, yMax, zMax, xMax, yMax, zMax, xMax, yMax, zMin, layer);
         
         // 3. Front Face (App Z=zMin). Normal points Forward (-Z).
         // Sequence: xMin,yMin -> xMin,yMax -> xMax,yMax -> xMax,yMin
         face(xMin, yMin, zMin, xMin, yMax, zMin, xMax, yMax, zMin, xMax, yMin, zMin, layer);
         
         // 4. Back Face (App Z=zMax). Normal points Backward (+Z).
         // Sequence: xMax,yMin -> xMax,yMax -> xMin,yMax -> xMin,yMin
         face(xMax, yMin, zMax, xMax, yMax, zMax, xMin, yMax, zMax, xMin, yMin, zMax, layer);
         
         // 5. Left Face (App X=xMin). Normal points Left (-X).
         // Sequence: xMin,yMin,zMax -> xMin,yMax,zMax -> xMin,yMax,zMin -> xMin,yMin,zMin
         face(xMin, yMin, zMax, xMin, yMax, zMax, xMin, yMax, zMin, xMin, yMin, zMin, layer);
         
         // 6. Right Face (App X=xMax). Normal points Right (+X).
         // Sequence: xMax,yMin,zMin -> xMax,yMax,zMin -> xMax,yMax,zMax -> xMax,yMin,zMax
         face(xMax, yMin, zMin, xMax, yMax, zMin, xMax, yMax, zMax, xMax, yMin, zMax, layer);
    };

    // 1. Stage
    drawBox(0, 0, -5, state.stageWidth, 1.5, 10, "STAGE");
    text(0, 1.6, -5, 0.5, "STAGE", "TEXT");

    // 2. PA
    const boxH = 0.35; 
    const createArray = (x: number, label: string) => {
        const startY = state.paHeight;
        for(let i=0; i<state.paBoxCount; i++) {
            drawBox(x, startY - (i*boxH), 0, 1, boxH, 0.5, "PA");
        }
        // Bumper
        drawBox(x, startY + 0.2, 0, 1, 0.2, 0.8, "PA");
        text(x, startY + 0.6, 0, 0.5, label, "TEXT");
    };
    if (state.mainPASetup === 'stereo') {
        createArray(-state.stageWidth/2, "MAIN L");
        createArray(state.stageWidth/2, "MAIN R");
    } else {
        createArray(0, "MAIN MONO");
    }

    // 3. Subs
    const subSize = 0.8;
    const subY = 0;
    const subZ = state.subDistance;
    const width = state.stageWidth * 0.8;
    const spacing = width / (state.subBoxCount - 1 || 1);
    const startX = -width / 2;
    
    // Draw Subs
    if (state.subArrayMode === 'cardioid') {
        // Stacks of 3
        const stacks = Math.floor(state.subBoxCount / 3);
        const stackSpacing = 2.0;
        const stackStartX = -((stacks - 1) * stackSpacing) / 2;
        for(let i=0; i<stacks; i++) {
             const x = stackStartX + (i * stackSpacing);
             drawBox(x, 0, subZ, subSize, subSize, subSize, "SUBS"); // Bot
             drawBox(x, subSize, subZ, subSize, subSize, subSize, "SUBS"); // Top
             drawBox(x, subSize/2, subZ - subSize, subSize, subSize, subSize, "SUBS"); // Rear
        }
        text(0, subSize * 2.2, subZ, 0.5, `SUBS (${state.subArrayMode.toUpperCase()})`, "TEXT");

    } else {
        // Linear / End Fire (simplified line for CAD)
        for(let i=0; i<state.subBoxCount; i++) {
            drawBox(startX + (i * spacing), subY, subZ, subSize, subSize, subSize, "SUBS");
        }
        text(0, subSize + 0.5, subZ, 0.5, `SUBS (${state.subArrayMode.toUpperCase()})`, "TEXT");
    }

    // 4. Towers
    state.towers.forEach(t => {
        const tZ = t.distance;
        const tY = t.height || 0;
        const h = tY + 5; // Truss height relative to ground (assumed)
        
        const drawTower = (x: number, id: string) => {
            drawBox(x, 0, tZ, 0.5, h, 0.5, "DELAYS"); // Truss Pillar
            // Boxes
            const topY = h - 0.5;
            for(let i=0; i<t.boxCount; i++) {
                drawBox(x, topY - (i*0.3), tZ+0.5, 0.6, 0.3, 0.4, "DELAYS");
            }
            text(x, h + 0.5, tZ, 0.5, id, "TEXT");
        };

        if (t.count > 1) {
            drawTower(-t.width/2, `${t.id} L`);
            drawTower(t.width/2, `${t.id} R`);
        } else {
            drawTower(0, t.id);
        }
    });

    // 5. FOH
    drawBox(0, 0, state.fohDistance, 4, 1, 2, "FOH");
    text(0, 1.2, state.fohDistance, 0.5, "FOH CONTROL", "TEXT");

    dxf += "0\nENDSEC\n0\nEOF\n";

    const blob = new Blob([dxf], { type: 'application/dxf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = "LiveSync_Design_3D.dxf";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleCopyReport = () => {
    if (!result) return;
    const { logistics, acousticAnalysis, driftAnalysis } = result;
    
    let text = `LIVESYNC PRO - REPORTE TÉCNICO\n`;
    text += `Fecha: ${new Date().toLocaleDateString()} ${new Date().toLocaleTimeString()}\n`;
    text += `------------------------------------------------\n\n`;

    text += `1. CONDICIONES ATMOSFÉRICAS\n`;
    text += `Temp: ${state.temperature}°C | Humedad: ${state.humidity}%\n`;
    if (driftAnalysis) {
        text += `DRIFT SHOW: ${state.showtimeTemperature}°C (Delta: ${driftAnalysis.deltaSpeed.toFixed(1)} m/s)\n`;
    }
    text += `\n`;

    text += `2. SISTEMA PRINCIPAL (PA)\n`;
    text += `Modelo: ${state.paModel} (${state.mainPASetup.toUpperCase()})\n`;
    text += `Cantidad: ${state.paBoxCount} cajas por lado\n`;
    text += `Splay Angles: ${state.splayAngles || 'N/A'}\n`;
    text += `Subwoofers: ${state.subBoxCount}x ${state.subModel} (${state.subArrayMode.toUpperCase()})\n`;
    text += `\n`;

    text += `3. CONTROL & FOH (INFRAESTRUCTURA)\n`;
    text += `Consola: ${state.fohConfig.consoleQuantity}x ${state.fohConfig.consoleModel} [${state.fohConfig.consoleMode}]\n`;
    text += `Procesador: ${state.fohConfig.driveProcessor}\n`;
    text += `Snake/Transporte: ${state.fohConfig.snakeType.toUpperCase()}\n`;
    text += `Infraestructura: ${state.fohConfig.fohInfrastructure}\n`;
    text += `\n`;

    text += `4. ALINEACIÓN Y DELAYS\n`;
    result.towers.forEach(t => {
        text += `[${t.id}] ${t.distanceMeters.toFixed(1)}m | Delay: ${t.delayTime.toFixed(2)}ms | Trim: ${t.gainTrim.toFixed(1)}dB\n`;
    });
    if (driftAnalysis) {
        text += `\nPREDICCIÓN DE DRIFT TÉRMICO:\n`;
        driftAnalysis.towers.forEach(t => {
             text += ` -> ${t.id}: Drift ${t.driftMs > 0 ? '+' : ''}{t.driftMs.toFixed(2)}ms (Req: ${t.newDelayRequired.toFixed(2)}ms)\n`;
        });
    }
    text += `\n`;

    text += `5. LOGÍSTICA\n`;
    text += `Peso Total Estimado: ${logistics.totalWeight} kg\n`;
    text += `Potencia: ${logistics.powerRequirements}\n`;
    text += `Generador Sugerido: ${logistics.powerAnalysis.generatorRecommend}\n`;
    text += `\n`;
    
    text += `6. PATCH LIST (Resumen)\n`;
    logistics.patchList.slice(0, 5).forEach(p => {
        text += `${p.ampId} [${p.channel}] -> ${p.device} (${p.zone})\n`;
    });
    text += `(Ver PDF para lista completa)\n`;

    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadPDF = async () => {
    if (!result) return;
    setGeneratingPdf(true);
    
    try {
        const doc = new jsPDF();
        const { logistics, acousticAnalysis, driftAnalysis } = result;
        
        // --- PAGE 1: HEADER & SUMMARY ---
        doc.setFillColor(8, 1, 18); // Dark BG Header
        doc.rect(0, 0, 210, 25, 'F');
        doc.setTextColor(6, 182, 212); // Cyan
        doc.setFontSize(18);
        doc.text("LIVESYNC PRO | SYSTEM REPORT", 14, 16);
        doc.setTextColor(255, 255, 255);
        doc.setFontSize(10);
        doc.text(`Fecha: ${new Date().toLocaleDateString()}`, 150, 16);

        // --- NEW: CRITICAL ALERTS ---
        const criticalWarnings = [
             ...acousticAnalysis.structuralWarnings,
             ...(logistics.riggingAnalysis.safetyStatus === 'critical' ? ['PELIGRO DE SOBRECARGA: El sistema excede la capacidad de Rigging.'] : []),
             ...(logistics.networkAnalysis.linkStatus === 'Critical' ? ['SATURACIÓN DE RED: Ancho de banda excede 1Gbps.'] : []),
             ...(logistics.electricalAnalysis.status === 'critical' ? ['PROBLEMA ELÉCTRICO: Damping Factor crítico o caída de voltaje excesiva.'] : [])
        ];

        let startY = 35;

        if (criticalWarnings.length > 0) {
            autoTable(doc, {
                startY: 35,
                head: [['ALERTAS CRÍTICAS DE SEGURIDAD E INGENIERÍA']],
                body: criticalWarnings.map(w => [`• ${w}`]),
                headStyles: { fillColor: [220, 38, 38], textColor: 255, fontStyle: 'bold', halign: 'center' },
                styles: { textColor: [220, 38, 38], fontStyle: 'bold' },
                theme: 'plain'
            });
            startY = (doc as any).lastAutoTable.finalY + 10;
        }

        // SYSTEM SPECS TABLE
        doc.setTextColor(0, 0, 0);
        autoTable(doc, {
            startY: startY,
            head: [['SISTEMA PRINCIPAL (PA)', 'SUBWOOFERS']],
            body: [[
                `${state.paBoxCount}x ${state.paModel} (${state.mainPASetup})\nAltura: ${state.paHeight}m | Splay: ${state.splayAngles || 'N/A'}`,
                `${state.subBoxCount}x ${state.subModel}\nModo: ${state.subArrayMode.toUpperCase()}\nSeparación: ${acousticAnalysis.subArrayStats?.requiredSpacing.toFixed(2) || 0}m`
            ]],
            theme: 'grid',
            headStyles: { fillColor: [6, 182, 212], textColor: 255, fontStyle: 'bold' },
            styles: { fontSize: 10, cellPadding: 4 },
            margin: { right: 70 } // Fix: Leave space for polar plot image
        });

        const firstTableFinalY = (doc as any).lastAutoTable.finalY;

        // --- NEW: ACOUSTIC HEALTH TABLE (Left Side, under Specs) ---
        // Includes the requested missing metrics: Sub SPL, Rejection, Fingerprint, Room Acoustics
        const acousticsBody = [
            ['Sub SPL Max (Calc)', `${acousticAnalysis.maxSubSPL.toFixed(0)} dB`],
            ['Power Alley Sum', `${acousticAnalysis.powerAlleySPL.toFixed(0)} dB`],
            ['Rechazo Trasero', `${acousticAnalysis.subArrayStats?.rearRejectionDB || 0} dB`],
            ['Array Fingerprint', `${acousticAnalysis.arrayCoupling?.score || 0}% (${acousticAnalysis.arrayCoupling?.recommendation.substring(0, 30)}...)`]
        ];

        if (state.venueType === 'indoor') {
            acousticsBody.push(['RT60 (Sabine)', `${acousticAnalysis.rt60.toFixed(2)} s`]);
            acousticsBody.push(['Distancia Crítica', `${acousticAnalysis.criticalDistance.toFixed(1)} m`]);
        }

        autoTable(doc, {
            startY: firstTableFinalY + 5,
            head: [['Parámetro Acústico', 'Valor Estimado']],
            body: acousticsBody,
            theme: 'striped',
            headStyles: { fillColor: [71, 85, 105], textColor: 255, fontSize: 8 },
            styles: { fontSize: 8, cellPadding: 2 },
            margin: { right: 70 } // Keep right clear for image
        });

        const acousticTableFinalY = (doc as any).lastAutoTable.finalY;

        // SUB POLAR PLOT IMAGE INJECTION
        const canvas = document.getElementById('sub-polar-canvas') as HTMLCanvasElement;
        let nextStartY = Math.max(firstTableFinalY, acousticTableFinalY) + 10;

        if (canvas) {
            const imgData = canvas.toDataURL("image/png");
            // Position image in the empty space to the right
            const imgSize = 50;
            const imgX = 145;
            const imgY = startY; // Align with top of Specs table
            
            doc.addImage(imgData, 'PNG', imgX, imgY, imgSize, imgSize);
            
            // Check if image is taller than table stack, push next table down if so
            if ((imgY + imgSize) > nextStartY) {
                nextStartY = imgY + imgSize + 10;
            }
        }

        // --- UPDATED: CONTROL FOH TABLE (With Sufficiency Check) ---
        // Logic to determine if console count is sufficient based on box count
        const systemScale = state.paBoxCount > 16 ? "Large Format" : state.paBoxCount > 8 ? "Medium Format" : "Small Format";
        const consoleCheck = (state.paBoxCount > 16 && state.fohConfig.consoleQuantity < 2) 
            ? "ALERTA: Se recomienda sistema redundante (2 consolas) para este formato."
            : "Configuración Suficiente.";

        autoTable(doc, {
            startY: nextStartY,
            head: [['CONTROL FOH & DRIVE SYSTEM']],
            body: [
                [`Consola: ${state.fohConfig.consoleQuantity}x ${state.fohConfig.consoleModel}`],
                [`Evaluación de Suficiencia: ${consoleCheck} (${systemScale})`],
                [`Modo Operativo: ${state.fohConfig.consoleMode}`],
                [`Procesador (Drive): ${state.fohConfig.driveProcessor}`],
                [`Snake / Transporte: ${state.fohConfig.snakeType.toUpperCase()}`],
                [`Infraestructura FOH: ${state.fohConfig.fohInfrastructure}`]
            ],
            theme: 'striped',
            headStyles: { fillColor: [168, 85, 247], textColor: 255 }, // Purple
            styles: { fontSize: 10 }
        });

        // ALIGNMENT TABLE
        const alignBody = result.towers.map(t => [
            t.id, 
            `${t.slantDistanceMeters.toFixed(1)}m`, 
            `${t.delayTime.toFixed(2)}ms`, 
            `${t.splAtTarget.toFixed(1)}dB`,
            `${t.gainTrim.toFixed(1)}dB`
        ]);

        autoTable(doc, {
            startY: (doc as any).lastAutoTable.finalY + 15,
            head: [['Torre / Zona', 'Distancia (Slant)', 'Delay Time (Total)', 'SPL Pred.', 'Gain Trim']],
            body: alignBody,
            headStyles: { fillColor: [16, 185, 129], textColor: 255 }, // Emerald
            theme: 'striped'
        });

        // --- NEW: EQ CORRECTION TABLE (HF COMPENSATION) ---
        // As requested by user to bring back detailed EQ data per tower
        const eqHeaders = [['Torre / Zona', '1 kHz', '2 kHz', '4 kHz', '8 kHz', '12 kHz', '16 kHz']];
        const eqBody = result.towers.map(t => [
            t.id,
            `+${(t.atmosphericLoss[1000] || 0).toFixed(1)}`,
            `+${(t.atmosphericLoss[2000] || 0).toFixed(1)}`,
            `+${(t.atmosphericLoss[4000] || 0).toFixed(1)}`,
            `+${(t.atmosphericLoss[8000] || 0).toFixed(1)}`,
            `+${(t.atmosphericLoss[12000] || 0).toFixed(1)}`,
            `+${(t.atmosphericLoss[16000] || 0).toFixed(1)} dB`
        ]);

        doc.setFontSize(11);
        doc.setTextColor(236, 72, 153); // Pink color for EQ section
        doc.text("ESTRATEGIA DE EQ ATMOSFÉRICA (HF COMPENSATION)", 14, (doc as any).lastAutoTable.finalY + 10);

        autoTable(doc, {
            startY: (doc as any).lastAutoTable.finalY + 12,
            head: eqHeaders,
            body: eqBody,
            headStyles: { fillColor: [236, 72, 153], textColor: 255 }, // Pink header
            theme: 'grid',
            styles: { fontSize: 9, halign: 'center' },
            columnStyles: { 0: { halign: 'left', fontStyle: 'bold' } }
        });

        // DRIFT ANALYSIS
        if (driftAnalysis) {
             const driftBody = driftAnalysis.towers.map(t => [
                t.id,
                `${t.originalDelay.toFixed(2)}ms`,
                `${t.driftMs > 0 ? '+' : ''}${t.driftMs.toFixed(2)}ms`,
                `${t.newDelayRequired.toFixed(2)}ms`
             ]);
             
             const driftStartY = (doc as any).lastAutoTable.finalY + 10;
             doc.setFontSize(11);
             doc.setTextColor(249, 115, 22); // Orange
             doc.text(`PREDICCIÓN DRIFT TÉRMICO (${state.temperature}°C -> ${state.showtimeTemperature}°C)`, 14, driftStartY);
             
             autoTable(doc, {
                startY: driftStartY + 2,
                head: [['Torre', 'Delay Original', 'Drift (+/-)', 'Nuevo Delay (Show)']],
                body: driftBody,
                headStyles: { fillColor: [249, 115, 22], textColor: 255 }, // Orange
                theme: 'striped'
            });
        }

        // --- PAGE 2: LOGISTICS & PATCH ---
        doc.addPage();
        doc.setFillColor(8, 1, 18);
        doc.rect(0, 0, 210, 15, 'F');
        doc.setTextColor(168, 85, 247); // Purple
        doc.setFontSize(14);
        doc.text("INFRAESTRUCTURA & LOGÍSTICA", 14, 10);
        
        autoTable(doc, {
            startY: 20,
            head: [['Electricidad', 'Rigging & Peso', 'Redes']],
            body: [[
                `${logistics.powerRequirements}\nGen: ${logistics.powerAnalysis.generatorRecommend}\nCarga L1: ${logistics.powerAnalysis.phaseLoad.l1}A`,
                `Total: ${logistics.totalWeight} kg\nCarga/Punto: ${logistics.riggingAnalysis.loadPerPoint} kg\nStatus: ${logistics.riggingAnalysis.safetyStatus.toUpperCase()}`,
                `${logistics.networkAnalysis.description}\nBandwidth: ${logistics.networkAnalysis.bandwidthMbps} Mbps`
            ]],
            theme: 'grid',
            headStyles: { fillColor: [50, 50, 50], textColor: 255 }
        });

        // PATCH LIST
        const patchBody = logistics.patchList.map(p => [p.zone, p.ampId, p.channel, p.device]);
        
        const patchY = (doc as any).lastAutoTable.finalY + 15;
        doc.setTextColor(6, 182, 212); // Cyan
        doc.text("PATCH LIST (AMPLIFICACIÓN)", 14, patchY);
        
        autoTable(doc, {
            startY: patchY + 5,
            head: [['Zona', 'Amp ID', 'Ch', 'Carga (Cajas)']],
            body: patchBody,
            theme: 'striped',
            headStyles: { fillColor: [6, 182, 212], textColor: 255 },
            styles: { fontSize: 9 }
        });

        doc.save('LiveSync_Pro_Technical_Report.pdf');

    } catch (e) {
        console.error("PDF Generation Error", e);
        alert("Error generando PDF.");
    } finally {
        setGeneratingPdf(false);
    }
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
               onClick={() => openHelp('ENV_BASIC')} 
               className="hidden md:flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-slate-400 hover:text-cyan-400 transition-colors"
             >
               <HelpCircle size={16} /> Ayuda
             </button>

             {/* CONTEXT BUTTONS */}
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

      {/* MOBILE MENU */}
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
                                    <option value="concrete" className="bg-slate-900 text-slate-200">Concreto</option>
                                    <option value="brick" className="bg-slate-900 text-slate-200">Ladrillo</option>
                                    <option value="drywall" className="bg-slate-900 text-slate-200">Drywall / Pladur</option>
                                    <option value="wood" className="bg-slate-900 text-slate-200">Madera</option>
                                    <option value="curtain" className="bg-slate-900 text-slate-200">Cortinaje Pesado</option>
                                </StyledSelect>
                            </div>
                            <div className="space-y-2">
                                <label className="text-[10px] text-slate-500 uppercase font-bold">Techo</label>
                                <StyledSelect value={state.roomDimensions?.ceilingMaterial} onChange={(e) => updateRoom({ceilingMaterial: e.target.value as any})}>
                                    <option value="concrete" className="bg-slate-900 text-slate-200">Concreto</option>
                                    <option value="acoustic_tile" className="bg-slate-900 text-slate-200">Cielo Acústico</option>
                                    <option value="metal" className="bg-slate-900 text-slate-200">Metal / Estructura</option>
                                    <option value="wood" className="bg-slate-900 text-slate-200">Madera</option>
                                </StyledSelect>
                            </div>
                        </div>
                    </div>
                )}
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
                             <option key={m.name} value={`${brand} ${m.name}`} className="bg-slate-900 text-slate-200 font-normal">{m.name}</option>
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
                                 <option key={m.name} value={`${brand} ${m.name}`} className="bg-slate-900 text-slate-200 font-normal">{m.name}</option>
                              ))}
                            </optgroup>
                          ))}
                        </StyledSelect>
                       </InputGroup>
                     </div>
                     <InputGroup label="Topología / Modo">
                         <StyledSelect value={state.subArrayMode} onChange={(e) => updateState({ subArrayMode: e.target.value as any })}>
                             <option value="omni" className="bg-slate-900 text-slate-200">Omnidireccional (Estándar)</option>
                             <option value="cardioid" className="bg-slate-900 text-slate-200">Cardioide Invertido (CSA)</option>
                             <option value="end-fire" className="bg-slate-900 text-slate-200">End-Fire Line</option>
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
                  <div className="flex flex-wrap items-center gap-2 mt-2">
                     <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">Presets Rápidos:</span>
                     <button onClick={() => applySplayPreset('Linear')} className="text-[10px] bg-white/5 hover:bg-white/10 border border-white/10 px-2 py-1 rounded text-slate-400 hover:text-white transition-colors">0° (Tiro Largo)</button>
                     <button onClick={() => applySplayPreset('J')} className="text-[10px] bg-white/5 hover:bg-white/10 border border-white/10 px-2 py-1 rounded text-slate-400 hover:text-white transition-colors">J-Shape</button>
                     <button onClick={() => applySplayPreset('Arc')} className="text-[10px] bg-white/5 hover:bg-white/10 border border-white/10 px-2 py-1 rounded text-slate-400 hover:text-white transition-colors">Arco Constante</button>
                  </div>
                </InputGroup>
              </div>
            </AccordionSection>

            {/* NEW: CONTROL FOH & DRIVE */}
            <AccordionSection
                id="control"
                title="Control FOH & Drive"
                subTitle="Especificaciones de Consola y Proceso"
                icon={<Sliders size={24} />}
                isOpen={openSections.includes('control')}
                onToggle={() => toggleSection('control')}
                onOpenHelp={() => openHelp('FOH_DETAILS')} 
            >
                <div className="space-y-8">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <InputGroup label="Consola FOH Preferida" icon={<Sliders size={14} />}>
                            <div className="flex gap-4">
                                <div className="flex-none w-20">
                                    <StyledInput 
                                        type="number" 
                                        min="1" 
                                        value={state.fohConfig?.consoleQuantity} 
                                        onChange={(e) => updateFoh({ consoleQuantity: parseInt(e.target.value) || 1 })}
                                        className="text-center !px-2"
                                    />
                                </div>
                                <div className="flex-1">
                                    <StyledSelect 
                                        value={state.fohConfig?.consoleModel} 
                                        onChange={(e) => updateFoh({ consoleModel: e.target.value })}
                                    >
                                        <option value="" className="bg-slate-900 text-slate-500">Seleccionar Consola...</option>
                                        
                                        {/* A. PROSUMER */}
                                        <optgroup label="Prosumer / Small Format" className="bg-slate-900 text-slate-400">
                                            <option value="PreSonus StudioLive 64S" className="bg-slate-900 text-slate-200">PreSonus StudioLive 64S</option>
                                            <option value="PreSonus StudioLive 32S" className="bg-slate-900 text-slate-200">PreSonus StudioLive 32S</option>
                                            <option value="QSC TouchMix-30 Pro" className="bg-slate-900 text-slate-200">QSC TouchMix-30 Pro</option>
                                            <option value="Mackie DL32S" className="bg-slate-900 text-slate-200">Mackie DL32S</option>
                                            <option value="Yamaha TF5" className="bg-slate-900 text-slate-200">Yamaha TF5</option>
                                            <option value="Yamaha DM3-D" className="bg-slate-900 text-slate-200">Yamaha DM3-D</option>
                                            <option value="Allen & Heath SQ-5" className="bg-slate-900 text-slate-200">Allen & Heath SQ-5</option>
                                            <option value="Allen & Heath SQ-7" className="bg-slate-900 text-slate-200">Allen & Heath SQ-7</option>
                                            <option value="Behringer X32" className="bg-slate-900 text-slate-200">Behringer X32</option>
                                            <option value="Behringer WING" className="bg-slate-900 text-slate-200">Behringer WING</option>
                                            <option value="Midas M32 LIVE" className="bg-slate-900 text-slate-200">Midas M32 LIVE</option>
                                        </optgroup>

                                        {/* B. RENTAL / STANDARD */}
                                        <optgroup label="Rental / Professional Standard" className="bg-slate-900 text-slate-400">
                                            <option value="Allen & Heath dLive S7000" className="bg-slate-900 text-slate-200">A&H dLive S7000</option>
                                            <option value="Allen & Heath dLive C3500" className="bg-slate-900 text-slate-200">A&H dLive C3500</option>
                                            <option value="Allen & Heath Avantis" className="bg-slate-900 text-slate-200">A&H Avantis</option>
                                            <option value="Yamaha CL5" className="bg-slate-900 text-slate-200">Yamaha CL5</option>
                                            <option value="Yamaha QL5" className="bg-slate-900 text-slate-200">Yamaha QL5</option>
                                            <option value="Midas PRO2" className="bg-slate-900 text-slate-200">Midas PRO2</option>
                                            <option value="DiGiCo SD12" className="bg-slate-900 text-slate-200">DiGiCo SD12</option>
                                            <option value="DiGiCo SD10" className="bg-slate-900 text-slate-200">DiGiCo SD10</option>
                                        </optgroup>

                                        {/* C. HIGH-END */}
                                        <optgroup label="High-End / Touring" className="bg-slate-900 text-slate-400">
                                            <option value="DiGiCo SD7 Quantum" className="bg-slate-900 text-slate-200">DiGiCo SD7 Quantum</option>
                                            <option value="DiGiCo Quantum 338" className="bg-slate-900 text-slate-200">DiGiCo Quantum 338</option>
                                            <option value="DiGiCo Quantum 852" className="bg-slate-900 text-slate-200">DiGiCo Quantum 852</option>
                                            <option value="Avid S6L-48D" className="bg-slate-900 text-slate-200">Avid S6L-48D</option>
                                            <option value="Avid S6L-24C" className="bg-slate-900 text-slate-200">Avid S6L-24C</option>
                                            <option value="Yamaha Rivage PM10" className="bg-slate-900 text-slate-200">Yamaha Rivage PM10</option>
                                            <option value="Yamaha Rivage PM7" className="bg-slate-900 text-slate-200">Yamaha Rivage PM7</option>
                                            <option value="SSL Live L650" className="bg-slate-900 text-slate-200">SSL Live L650</option>
                                            <option value="Midas Heritage D" className="bg-slate-900 text-slate-200">Midas Heritage D (HD96)</option>
                                        </optgroup>
                                    </StyledSelect>
                                </div>
                            </div>
                        </InputGroup>

                        <InputGroup label="Drive Processor" icon={<Cpu size={14} />}>
                            <StyledSelect 
                                value={state.fohConfig?.driveProcessor} 
                                onChange={(e) => updateFoh({ driveProcessor: e.target.value })}
                            >
                                <option value="Lake LM44" className="bg-slate-900 text-slate-200">Lake LM44/26</option>
                                <option value="Meyer Galaxy 816" className="bg-slate-900 text-slate-200">Meyer Galaxy 816</option>
                                <option value="Outline Newton" className="bg-slate-900 text-slate-200">Outline Newton</option>
                                <option value="DirectAudio.MP" className="bg-slate-900 text-slate-200">Prodigy.MP</option>
                                <option value="Internal Console Matrix" className="bg-slate-900 text-slate-200">Internal Matrix (Consola)</option>
                            </StyledSelect>
                        </InputGroup>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <InputGroup label="Modo de Operación" icon={<LayoutTemplate size={14} />}>
                            <StyledSelect 
                                value={state.fohConfig?.consoleMode} 
                                onChange={(e) => updateFoh({ consoleMode: e.target.value as any })}
                            >
                                <option value="Main Only" className="bg-slate-900 text-slate-200">Main Only (Solo FOH)</option>
                                <option value="Main + Backup" className="bg-slate-900 text-slate-200">Main + Backup (Redundante)</option>
                                <option value="FOH + Monitors" className="bg-slate-900 text-slate-200">FOH + Monitores (Separados)</option>
                                <option value="Split (A/B)" className="bg-slate-900 text-slate-200">Split A/B (Festivales)</option>
                                <option value="Broadcast Feed" className="bg-slate-900 text-slate-200">Broadcast Feed</option>
                            </StyledSelect>
                        </InputGroup>

                        <InputGroup label="Transporte / Snake" icon={<Cable size={14} />}>
                            <StyledSelect 
                                value={state.fohConfig?.snakeType} 
                                onChange={(e) => updateFoh({ snakeType: e.target.value as any })}
                            >
                                <option value="digital_fiber" className="bg-slate-900 text-slate-200">Fibra Óptica (Optocore/Redundante)</option>
                                <option value="digital_cat6" className="bg-slate-900 text-slate-200">Digital CAT6 (Dante/AES50)</option>
                                <option value="analog_copper" className="bg-slate-900 text-slate-200">Analógico (Cobre Multipin)</option>
                                <option value="mixed" className="bg-slate-900 text-slate-200">Híbrido (Digital + Analog Backup)</option>
                            </StyledSelect>
                        </InputGroup>
                    </div>
                    
                    <InputGroup label="Infraestructura FOH">
                        <StyledInput 
                            type="text" 
                            value={state.fohConfig?.fohInfrastructure} 
                            onChange={(e) => updateFoh({ fohInfrastructure: e.target.value })}
                            placeholder="Ej: Riser 4x3m, Carpa 4x4, EasyUp..."
                        />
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
                              <option value="LR24" className="bg-slate-900 text-slate-200">L-R 24dB/oct (Std)</option>
                              <option value="BW24" className="bg-slate-900 text-slate-200">Butterworth 24dB</option>
                              <option value="BW12" className="bg-slate-900 text-slate-200">Butterworth 12dB</option>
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
              {/* Existing Delay Tower UI */}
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
                                      <option key={m.name} value={`${brand} ${m.name}`} className="bg-slate-900 text-slate-200">{m.name}</option>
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

            {/* 5. Infrastructure (Already present - No changes) */}
            <AccordionSection
                id="infra"
                title="Infraestructura, Red y Seguridad"
                subTitle="Rigging, Electricidad y Dante/AVB"
                icon={<ShieldCheck size={24} />}
                isOpen={openSections.includes('infra')}
                onToggle={() => toggleSection('infra')}
                onOpenHelp={() => openHelp('RES_WEIGHT')} 
            >
                <div className="space-y-8">
                    {/* Power Section */}
                    <div className="bg-slate-900/50 rounded-2xl p-4 md:p-6 border border-yellow-500/20">
                         <div className="flex items-center justify-between mb-6 border-b border-white/5 pb-3">
                             <div className="flex items-center gap-3">
                                 <div className="p-2 bg-yellow-500/20 rounded-lg text-yellow-400"><Zap size={18}/></div>
                                 <div>
                                     <h4 className="text-sm font-bold uppercase text-white tracking-widest">Energía y Factor de Potencia</h4>
                                 </div>
                             </div>
                             <HelpTrigger topic="INFRA_POWER" onOpen={openHelp} />
                         </div>
                         <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8">
                             <InputGroup label="Voltaje de Amplificación (V)">
                                 <StyledSelect value={state.powerVoltage} onChange={(e) => updateState({ powerVoltage: parseInt(e.target.value) })}>
                                     <optgroup label="US / Japan" className="bg-slate-900 text-slate-400">
                                         <option value="110" className="bg-slate-900 text-slate-200">110V (Residencial)</option>
                                         <option value="120" className="bg-slate-900 text-slate-200">120V (Std US)</option>
                                         <option value="208" className="bg-slate-900 text-slate-200">208V (Pro Audio 3P)</option>
                                     </optgroup>
                                     <optgroup label="Europa / LatAm" className="bg-slate-900 text-slate-400">
                                         <option value="220" className="bg-slate-900 text-slate-200">220V</option>
                                         <option value="230" className="bg-slate-900 text-slate-200">230V (Std EU)</option>
                                         <option value="240" className="bg-slate-900 text-slate-200">240V (UK/AU)</option>
                                     </optgroup>
                                 </StyledSelect>
                             </InputGroup>
                             <InputGroup label="Fases">
                                 <StyledSelect value={state.powerPhase} onChange={(e) => updateState({ powerPhase: e.target.value as any })}>
                                     <option value="single" className="bg-slate-900 text-slate-200">Monofásica (Single Phase)</option>
                                     <option value="three" className="bg-slate-900 text-slate-200">Trifásica (3-Phase)</option>
                                 </StyledSelect>
                             </InputGroup>
                             <InputGroup label="Topología Amp (PFC)">
                                 <StyledSelect value={state.ampTopology} onChange={(e) => updateState({ ampTopology: e.target.value as any })}>
                                     <option value="modern_pfc" className="bg-slate-900 text-slate-200">Modern Class D (PFC 0.95)</option>
                                     <option value="legacy_ab" className="bg-slate-900 text-slate-200">Legacy Class AB (PFC 0.7)</option>
                                 </StyledSelect>
                             </InputGroup>
                         </div>

                         {/* CABLE GAUGE & LENGTH (New Controls for Damping Factor) */}
                         <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-6 pt-6 border-t border-white/5">
                             <InputGroup label="Calibre Cable Altavoz (Gauge)">
                                 <StyledSelect value={state.speakerCableGauge} onChange={(e) => updateState({ speakerCableGauge: parseInt(e.target.value) as any })}>
                                     <option value="16" className="bg-slate-900 text-slate-200">16 AWG (1.31mm²) - Muy fino</option>
                                     <option value="14" className="bg-slate-900 text-slate-200">14 AWG (2.08mm²) - Estándar Corto</option>
                                     <option value="12" className="bg-slate-900 text-slate-200">12 AWG (3.31mm²) - Estándar Pro</option>
                                     <option value="10" className="bg-slate-900 text-slate-200">10 AWG (5.26mm²) - Heavy Duty</option>
                                     <option value="8" className="bg-slate-900 text-slate-200">8 AWG (8.36mm²) - Subs / High Power</option>
                                     <option value="4" className="bg-slate-900 text-slate-200">4 AWG (21.2mm²) - Feeder / Extreme</option>
                                 </StyledSelect>
                             </InputGroup>
                             <InputGroup label={`Longitud Cable a Cajas: ${state.cableLengthMeters || 20}m`}>
                                 <input 
                                    type="range" 
                                    min="5" max="100" step="5"
                                    value={state.cableLengthMeters || 20}
                                    onChange={(e) => updateState({ cableLengthMeters: parseInt(e.target.value) })}
                                    className="w-full h-2 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-yellow-400 mt-3"
                                 />
                                 <div className="flex justify-between text-[10px] text-slate-500 mt-1">
                                     <span>5m (Rack Volado)</span>
                                     <span>100m (Torres Lejanas)</span>
                                 </div>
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
                         <div className="flex items-center justify-between mb-6 border-b border-white/5 pb-3">
                             <div className="flex items-center gap-3">
                                 <div className="p-2 bg-cyan-500/20 rounded-lg text-cyan-400"><Network size={18}/></div>
                                 <div>
                                     <h4 className="text-sm font-bold uppercase text-white tracking-widest">Red Digital Audio</h4>
                                     <p className="text-[10px] text-slate-500">Ancho de banda para Dante / AVB</p>
                                 </div>
                             </div>
                             <HelpTrigger topic="INFRA_NETWORK" onOpen={openHelp} />
                         </div>
                         <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                             <InputGroup label="Protocolo">
                                 <StyledSelect value={state.networkConfig?.protocol} onChange={(e) => updateNetwork({protocol: e.target.value as any})}>
                                     <option value="dante" className="bg-slate-900 text-slate-200">Dante</option>
                                     <option value="avb" className="bg-slate-900 text-slate-200">AVB / Milan</option>
                                 </StyledSelect>
                             </InputGroup>
                             <InputGroup label="Sample Rate">
                                 <StyledSelect value={state.networkConfig?.sampleRate} onChange={(e) => updateNetwork({sampleRate: parseInt(e.target.value) as any})}>
                                     <option value="48000" className="bg-slate-900 text-slate-200">48 kHz</option>
                                     <option value="96000" className="bg-slate-900 text-slate-200">96 kHz</option>
                                 </StyledSelect>
                             </InputGroup>
                             <InputGroup label="Bit Depth">
                                 <StyledSelect value={state.networkConfig?.bitDepth} onChange={(e) => updateNetwork({bitDepth: parseInt(e.target.value) as any})}>
                                     <option value="24" className="bg-slate-900 text-slate-200">24-bit</option>
                                     <option value="32" className="bg-slate-900 text-slate-200">32-bit Float</option>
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

            {/* Calculate Action */}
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

        {/* ... (Results View Logic from existing file) ... */}
        {view === 'results' && (
          <div className="animate-in slide-in-from-right duration-700">
             
             {/* Results Header */}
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
                
                {/* Action Buttons */}
                <div className="flex gap-2 md:gap-3 w-full md:w-auto">
                   <button 
                    onClick={() => setShow3D(!show3D)}
                    className={`flex-1 md:flex-none justify-center px-4 py-2 rounded-lg flex items-center gap-2 transition-all font-bold tracking-wide text-[10px] uppercase border ${show3D ? 'bg-cyan-500 text-black border-cyan-500' : 'bg-black/30 text-cyan-400 border-cyan-500/30 hover:border-cyan-500/50'}`}
                   >
                     <Cuboid size={14} /> {show3D ? 'Ocultar 3D' : '3D'}
                   </button>

                   <button 
                      onClick={handleCopyReport}
                      className="flex-1 md:flex-none justify-center flex items-center gap-2 bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/30 text-cyan-400 px-4 py-2 rounded-lg text-[10px] font-bold uppercase tracking-widest transition-all shadow-[0_0_15px_rgba(6,182,212,0.1)] hover:shadow-[0_0_25px_rgba(6,182,212,0.2)]"
                   >
                      {copied ? <CheckCircle2 size={14} className="text-emerald-400"/> : <ClipboardCopy size={14}/>}
                      {copied ? 'Copiado' : 'Copy'}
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