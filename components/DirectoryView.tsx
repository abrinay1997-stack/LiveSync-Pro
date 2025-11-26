
import React, { useState, useMemo } from 'react';
import { X, Search, Mail, Phone, MapPin, Filter, Briefcase, Wrench, ChevronRight } from 'lucide-react';
import { PROVIDERS_DB } from '../constants';
import { BusinessModel, Specialty } from '../types';

interface DirectoryViewProps {
  onClose: () => void;
}

const BUSINESS_MODELS: BusinessModel[] = ['Venta', 'Alquiler', 'Producción', 'Servicio Integral'];
const SPECIALTIES: Specialty[] = ['Main PA', 'Infraestructura', 'Red y Seguridad', 'Rigging', 'Electricidad', 'Dante/AVB', 'Sub Array', 'FOH', 'Line Array'];

export const DirectoryView: React.FC<DirectoryViewProps> = ({ onClose }) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedModels, setSelectedModels] = useState<BusinessModel[]>([]);
  const [selectedSpecialties, setSelectedSpecialties] = useState<Specialty[]>([]);

  // Toggle Filters
  const toggleModel = (model: BusinessModel) => {
    setSelectedModels(prev => 
      prev.includes(model) ? prev.filter(m => m !== model) : [...prev, model]
    );
  };

  const toggleSpecialty = (spec: Specialty) => {
    setSelectedSpecialties(prev => 
      prev.includes(spec) ? prev.filter(s => s !== spec) : [...prev, spec]
    );
  };

  // Filter Logic
  const filteredProviders = useMemo(() => {
    return PROVIDERS_DB.filter(provider => {
      // Text Search
      const matchesText = provider.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
                          provider.description?.toLowerCase().includes(searchTerm.toLowerCase());
      
      // Model Filter (OR logic within models, AND logic with other filters)
      const matchesModel = selectedModels.length === 0 || 
                           selectedModels.some(m => provider.models.includes(m));

      // Specialty Filter (OR logic within specialties)
      const matchesSpecialty = selectedSpecialties.length === 0 || 
                               selectedSpecialties.some(s => provider.specialties.includes(s));

      return matchesText && matchesModel && matchesSpecialty;
    });
  }, [searchTerm, selectedModels, selectedSpecialties]);

  // Color Helpers
  const getModelColor = (model: BusinessModel) => {
    switch(model) {
      case 'Alquiler': return 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30';
      case 'Venta': return 'bg-cyan-500/20 text-cyan-400 border-cyan-500/30';
      case 'Producción': return 'bg-purple-500/20 text-purple-400 border-purple-500/30';
      case 'Servicio Integral': return 'bg-orange-500/20 text-orange-400 border-orange-500/30';
      default: return 'bg-slate-500/20 text-slate-400';
    }
  };

  return (
    <div className="fixed inset-0 z-[200] bg-[#080112] text-slate-200 overflow-hidden flex flex-col animate-in fade-in duration-300">
      
      {/* HEADER */}
      <div className="flex-none bg-slate-950/80 backdrop-blur-md border-b border-white/10 px-6 py-4 flex justify-between items-center z-20">
        <div className="flex items-center gap-3">
          <Briefcase className="text-cyan-500" size={24} />
          <div>
            <h1 className="text-xl font-bold text-white tracking-tight">Directorio Audiovisual</h1>
            <p className="text-[10px] uppercase tracking-widest text-slate-500 font-bold">Proveedores Verificados</p>
          </div>
        </div>
        <button 
          onClick={onClose}
          className="p-2 hover:bg-white/10 rounded-full transition-colors text-slate-400 hover:text-white"
        >
          <X size={24} />
        </button>
      </div>

      {/* MAIN LAYOUT */}
      <div className="flex-1 flex overflow-hidden">
        
        {/* SIDEBAR FILTERS (Desktop) */}
        <div className="w-80 bg-slate-950/40 border-r border-white/5 p-6 overflow-y-auto hidden md:block">
            
            <div className="mb-8">
               <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" size={16} />
                  <input 
                    type="text" 
                    placeholder="Buscar empresa..." 
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="w-full bg-black/40 border border-white/10 rounded-xl pl-10 pr-4 py-3 text-sm focus:border-cyan-500/50 focus:bg-slate-900/60 outline-none transition-all"
                  />
               </div>
            </div>

            <div className="mb-8">
               <h3 className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-4 flex items-center gap-2">
                 <Filter size={14} /> Modelo de Negocio
               </h3>
               <div className="space-y-2">
                  {BUSINESS_MODELS.map(model => (
                    <label key={model} className="flex items-center gap-3 cursor-pointer group">
                       <div className={`w-4 h-4 rounded border flex items-center justify-center transition-all ${selectedModels.includes(model) ? 'bg-cyan-500 border-cyan-500' : 'border-slate-700 group-hover:border-slate-500'}`}>
                          {selectedModels.includes(model) && <X size={10} className="text-black" />}
                       </div>
                       <input 
                         type="checkbox" 
                         className="hidden"
                         checked={selectedModels.includes(model)}
                         onChange={() => toggleModel(model)}
                       />
                       <span className={`text-sm ${selectedModels.includes(model) ? 'text-white font-medium' : 'text-slate-400 group-hover:text-slate-300'}`}>{model}</span>
                    </label>
                  ))}
               </div>
            </div>

            <div>
               <h3 className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-4 flex items-center gap-2">
                 <Wrench size={14} /> Especialidad
               </h3>
               <div className="flex flex-wrap gap-2">
                  {SPECIALTIES.map(spec => (
                    <button
                      key={spec}
                      onClick={() => toggleSpecialty(spec)}
                      className={`text-[10px] font-bold px-3 py-1.5 rounded-lg border transition-all ${selectedSpecialties.includes(spec) ? 'bg-purple-500/20 border-purple-500 text-purple-300 shadow-[0_0_10px_rgba(168,85,247,0.2)]' : 'bg-white/5 border-white/10 text-slate-500 hover:bg-white/10 hover:text-slate-300'}`}
                    >
                       {spec}
                    </button>
                  ))}
               </div>
            </div>
        </div>

        {/* RESULTS GRID */}
        <div className="flex-1 overflow-y-auto p-4 md:p-8 bg-black/20 custom-scrollbar">
           
           {/* Mobile Filter Toggle / Search (Visible only on mobile) */}
           <div className="md:hidden mb-6 space-y-4">
              <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" size={16} />
                  <input 
                    type="text" 
                    placeholder="Buscar empresa..." 
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="w-full bg-black/40 border border-white/10 rounded-xl pl-10 pr-4 py-3 text-sm focus:border-cyan-500/50 outline-none"
                  />
               </div>
               {/* Simple horizontal scroll filters for mobile */}
               <div className="flex gap-2 overflow-x-auto pb-2 no-scrollbar">
                  {BUSINESS_MODELS.map(model => (
                     <button
                        key={model}
                        onClick={() => toggleModel(model)}
                        className={`whitespace-nowrap px-3 py-1.5 rounded-lg text-xs font-bold border ${selectedModels.includes(model) ? 'bg-cyan-500/20 border-cyan-500 text-cyan-400' : 'bg-white/5 border-white/10 text-slate-400'}`}
                     >
                        {model}
                     </button>
                  ))}
               </div>
           </div>

           <div className="mb-4 text-xs font-bold text-slate-500 uppercase tracking-widest">
              {filteredProviders.length} Resultados Encontrados
           </div>

           {filteredProviders.length === 0 ? (
             <div className="h-64 flex flex-col items-center justify-center text-slate-500 border-2 border-dashed border-white/5 rounded-2xl">
                <Search size={48} className="mb-4 opacity-20" />
                <p>No se encontraron proveedores con estos filtros.</p>
                <button onClick={() => { setSearchTerm(''); setSelectedModels([]); setSelectedSpecialties([]); }} className="mt-4 text-cyan-500 text-xs font-bold hover:underline">
                   Limpiar Filtros
                </button>
             </div>
           ) : (
             <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6">
                {filteredProviders.map(provider => (
                   <div key={provider.id} className="bg-slate-900/40 backdrop-blur-xl border border-white/10 hover:border-cyan-500/30 rounded-2xl p-6 transition-all group shadow-lg hover:shadow-[0_0_20px_rgba(6,182,212,0.05)] flex flex-col">
                      
                      {/* HEADER */}
                      <div className="flex justify-between items-start mb-4">
                         <div>
                            <h3 className="text-lg font-bold text-white group-hover:text-cyan-400 transition-colors">{provider.name}</h3>
                            {provider.location && (
                               <div className="flex items-center gap-1 text-slate-500 text-xs mt-1">
                                  <MapPin size={10} /> {provider.location}
                               </div>
                            )}
                         </div>
                         <div className="bg-white/5 p-2 rounded-lg text-slate-400 group-hover:bg-cyan-500/10 group-hover:text-cyan-400 transition-all">
                            <Briefcase size={18} />
                         </div>
                      </div>

                      {/* BADGES */}
                      <div className="flex flex-wrap gap-2 mb-4">
                         {provider.models.map(model => (
                            <span key={model} className={`text-[10px] font-bold px-2 py-1 rounded border uppercase tracking-wider ${getModelColor(model)}`}>
                               {model}
                            </span>
                         ))}
                      </div>

                      {/* DESCRIPTION */}
                      {provider.description && (
                         <p className="text-sm text-slate-400 leading-relaxed mb-6 flex-1">
                            {provider.description}
                         </p>
                      )}

                      {/* TECH TAGS */}
                      <div className="flex flex-wrap gap-1.5 mb-6">
                         {provider.specialties.map(spec => (
                            <span key={spec} className="text-[10px] text-slate-500 bg-black/40 border border-white/5 px-2 py-0.5 rounded">
                               #{spec}
                            </span>
                         ))}
                      </div>

                      {/* FOOTER ACTIONS */}
                      <div className="border-t border-white/5 pt-4 flex gap-3">
                         <a 
                           href={`mailto:${provider.email}`} 
                           className="flex-1 flex items-center justify-center gap-2 bg-white/5 hover:bg-white/10 border border-white/10 hover:border-white/20 py-2.5 rounded-xl text-xs font-bold text-slate-300 transition-all"
                         >
                            <Mail size={14} /> Email
                         </a>
                         <a 
                           href={`tel:${provider.phone}`} 
                           className="flex-1 flex items-center justify-center gap-2 bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/20 hover:border-cyan-500/30 py-2.5 rounded-xl text-xs font-bold text-cyan-400 transition-all"
                         >
                            <Phone size={14} /> Llamar
                         </a>
                      </div>

                   </div>
                ))}
             </div>
           )}

        </div>
      </div>
    </div>
  );
};
