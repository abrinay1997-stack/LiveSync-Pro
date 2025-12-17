import React from 'react';
import { Calculator, Waves, AudioWaveform, Mic2, Sliders, Ruler, Zap, ShieldCheck, Box, Settings, Speaker, CheckCircle2, Plus, Trash2, LayoutTemplate, Home, ScanLine, CheckSquare, Network, Activity, ArrowLeft, Cpu, Cable } from 'lucide-react';
import { AppState, Tab, DelayTower, MonitorConfig } from '../../types';
import { SPEAKER_MODELS, MONITOR_MODELS } from '../../constants';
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
}) => {
  return (
    <div className="animate-in fade-in slide-in-from-bottom-4 duration-700 px-4 md:px-0">
      <div className="text-center mb-12 md:mb-16">
        <h2 className="text-3xl md:text-5xl font-bold text-white mb-4 md:mb-6 drop-shadow-2xl tracking-tight">
          Configuración del Sistema
        </h2>
        <p className="text-slate-400 max-w-lg mx-auto text-sm md:text-lg font-light leading-relaxed">
          Proyecto: <span className="text-white font-bold">{activeProject.name}</span>. Define los parámetros acústicos y mecánicos.
        </p>
      </div>

      {/* NOTA: El contenido completo (AccordionSections) se importará del archivo original */}
      <div className="space-y-6">
        <p className="text-center text-slate-500 text-sm">
          ConfigurationView - Componente en construcción
        </p>
        <p className="text-center text-xs text-slate-600">
          Este componente será poblado con el contenido completo de configuración
        </p>
      </div>

      {/* STICKY ACTION BAR */}
      <div className="mt-12 md:mt-20 mb-8 md:mb-12 sticky bottom-4 z-40 px-2 md:px-0">
        <div className="absolute inset-0 bg-slate-950/80 backdrop-blur-xl rounded-2xl -z-10 md:hidden border border-white/10"></div>
        <button
          onClick={onCalculate}
          className="group relative bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-base md:text-lg font-bold py-4 px-8 md:py-5 md:px-20 rounded-2xl transition-all shadow-[0_0_40px_rgba(6,182,212,0.3)] hover:shadow-[0_0_80px_rgba(6,182,212,0.5)] transform hover:-translate-y-1 flex items-center justify-center gap-3 md:gap-4 overflow-hidden w-full md:w-auto mx-auto border-t border-white/20"
        >
          <div className="absolute inset-0 bg-white/30 translate-y-full group-hover:translate-y-0 transition-transform duration-500 skew-y-12"></div>
          <Calculator className="relative z-10 w-[22px] h-[22px] md:w-[26px] md:h-[26px]" />
          <span className="relative z-10 tracking-wide">CALCULAR SISTEMA</span>
        </button>
      </div>
    </div>
  );
};
