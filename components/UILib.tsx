
import React from 'react';
import { ChevronDown, HelpCircle, AlertTriangle, Plus, Minus } from 'lucide-react';
import { HelpTrigger } from './HelpSystem';

export const Card = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => (
  <div className={`bg-slate-950/40 backdrop-blur-xl border border-white/10 rounded-3xl shadow-2xl overflow-hidden ${className}`}>
    {children}
  </div>
);

export const AccordionSection: React.FC<{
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
    
    <div className={`grid transition-[grid-template-rows] duration-500 [transition-timing-function:cubic-bezier(0.4,0,0.2,1)] ${isOpen ? 'grid-rows-[1fr] mt-4' : 'grid-rows-[0fr]'}`}>
      <div className="overflow-hidden">
        <div className="p-5 md:p-8 bg-slate-950/40 border border-white/10 rounded-3xl backdrop-blur-xl shadow-2xl">
          {children}
        </div>
      </div>
    </div>
  </div>
);

export const InputGroup = ({ label, icon, children, error }: { label: string, icon?: React.ReactNode, children?: React.ReactNode, error?: string }) => (
  <div className="relative group">
    <label className="flex items-center gap-2 text-[10px] uppercase tracking-widest font-bold text-slate-500 mb-2.5 group-focus-within:text-cyan-400 transition-colors duration-300">
      {icon && <span className="text-slate-600 group-focus-within:text-cyan-500 transition-colors">{icon}</span>}
      {label}
    </label>
    {children}
    {error && <div className="absolute -bottom-6 left-0 text-[10px] text-red-400 flex items-center gap-1 bg-red-500/10 px-2 py-0.5 rounded-full border border-red-500/20"><AlertTriangle size={10}/> {error}</div>}
  </div>
);

// Enhanced Input with Steppers for Numbers
export const StyledInput = (props: React.InputHTMLAttributes<HTMLInputElement>) => {
  const isNumber = props.type === 'number';
  
  const handleStep = (direction: 1 | -1) => {
    if (!props.onChange) return;
    const currentVal = parseFloat(props.value as string) || 0;
    const step = props.step ? parseFloat(props.step as string) : 1;
    const newVal = currentVal + (step * direction);
    
    // Create a synthetic event to pass to onChange
    const event = {
      target: { value: newVal.toString() }
    } as React.ChangeEvent<HTMLInputElement>;
    
    props.onChange(event);
  };

  return (
    <div className="relative flex items-center">
      {isNumber && (
        <button 
          type="button"
          onClick={() => handleStep(-1)}
          className="absolute left-1 z-10 w-8 h-8 flex items-center justify-center text-slate-500 hover:text-white hover:bg-white/10 rounded-lg transition-colors"
          tabIndex={-1}
        >
          <Minus size={14} />
        </button>
      )}
      
      <input 
        {...props}
        className={`w-full bg-black/20 border border-white/10 text-slate-200 text-base md:text-sm rounded-xl px-4 py-3.5 outline-none transition-all duration-300 
          focus:bg-slate-900/60 focus:border-cyan-500/50 focus:shadow-[0_0_20px_rgba(6,182,212,0.1)] 
          placeholder:text-slate-700 hover:border-white/20 hover:bg-black/30 
          ${isNumber ? 'text-center px-10 font-mono font-bold' : ''} ${props.className}`}
      />

      {isNumber && (
        <button 
          type="button"
          onClick={() => handleStep(1)}
          className="absolute right-1 z-10 w-8 h-8 flex items-center justify-center text-slate-500 hover:text-white hover:bg-white/10 rounded-lg transition-colors"
          tabIndex={-1}
        >
          <Plus size={14} />
        </button>
      )}
    </div>
  );
};

export const StyledSelect = (props: React.SelectHTMLAttributes<HTMLSelectElement>) => (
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
