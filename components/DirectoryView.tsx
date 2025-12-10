
import React, { useState, useMemo, useEffect } from 'react';
import { X, Search, Mail, Phone, MapPin, Filter, Briefcase, Wrench, ChevronRight, Store, CheckCircle2, Star, ShieldCheck, Zap, Users, Globe, MessageCircle, Check } from 'lucide-react';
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
  const [selectedCities, setSelectedCities] = useState<string[]>([]);
  const [showPricing, setShowPricing] = useState(false);

  // Extract unique cities from DB
  const cities = useMemo(() => {
    const allCities = PROVIDERS_DB.map(p => p.location ? p.location.split(',')[0].trim() : '').filter(c => c);
    return Array.from(new Set(allCities)).sort();
  }, []);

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

  const toggleCity = (city: string) => {
    setSelectedCities(prev => 
      prev.includes(city) ? prev.filter(c => c !== city) : [...prev, city]
    );
  };

  // Filter Logic
  const filteredProviders = useMemo(() => {
    return PROVIDERS_DB.filter(provider => {
      // Text Search (Name, Description OR Location)
      const term = searchTerm.toLowerCase();
      const matchesText = provider.name.toLowerCase().includes(term) || 
                          provider.description?.toLowerCase().includes(term) ||
                          provider.location?.toLowerCase().includes(term);
      
      // Model Filter
      const matchesModel = selectedModels.length === 0 || 
                           selectedModels.some(m => provider.models.includes(m));

      // Specialty Filter
      const matchesSpecialty = selectedSpecialties.length === 0 || 
                               selectedSpecialties.some(s => provider.specialties.includes(s));

      // City Filter
      const providerCity = provider.location ? provider.location.split(',')[0].trim() : '';
      const matchesCity = selectedCities.length === 0 || selectedCities.includes(providerCity);

      return matchesText && matchesModel && matchesSpecialty && matchesCity;
    }).sort((a, b) => {
        // Sort PRO users to top
        if (a.tier === 'pro' && b.tier !== 'pro') return -1;
        if (a.tier !== 'pro' && b.tier === 'pro') return 1;
        return 0;
    });
  }, [searchTerm, selectedModels, selectedSpecialties, selectedCities]);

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

  // PayPal Integration
  useEffect(() => {
    if (showPricing) {
        const scriptId = 'paypal-sdk-script';
        
        const renderButtons = () => {
            // Standard Button
            const containerStd = document.getElementById('paypal-button-container-P-1T596709PG339233ENETWSOY');
            if (containerStd && (window as any).paypal) {
                containerStd.innerHTML = '';
                (window as any).paypal.Buttons({
                    style: {
                        shape: 'pill',
                        color: 'gold',
                        layout: 'vertical',
                        label: 'subscribe'
                    },
                    createSubscription: function(data: any, actions: any) {
                        return actions.subscription.create({
                            plan_id: 'P-1T596709PG339233ENETWSOY'
                        });
                    },
                    onApprove: function(data: any, actions: any) {
                        alert('Suscripción Estándar Exitosa: ' + data.subscriptionID);
                    }
                }).render('#paypal-button-container-P-1T596709PG339233ENETWSOY');
            }

            // Corporate PRO Button
            const containerCorp = document.getElementById('paypal-button-container-P-40M74619EP649391VNETWU5Q');
            if (containerCorp && (window as any).paypal) {
                containerCorp.innerHTML = '';
                (window as any).paypal.Buttons({
                    style: {
                        shape: 'rect',
                        color: 'gold',
                        layout: 'vertical',
                        label: 'subscribe'
                    },
                    createSubscription: function(data: any, actions: any) {
                        return actions.subscription.create({
                            plan_id: 'P-40M74619EP649391VNETWU5Q'
                        });
                    },
                    onApprove: function(data: any, actions: any) {
                        alert('Suscripción Corporativa Exitosa: ' + data.subscriptionID);
                    }
                }).render('#paypal-button-container-P-40M74619EP649391VNETWU5Q');
            }
        };

        if (!document.getElementById(scriptId)) {
            const script = document.createElement('script');
            script.id = scriptId;
            script.src = "https://www.paypal.com/sdk/js?client-id=AcIjfVo6DT8GJ5m1KR2yD_GUrrWdNR5oIkWHgBcY1Id1e6b16vy2hgbClB4nu_NMKUPoYxUsOYOmyRw_&vault=true&intent=subscription";
            script.setAttribute('data-sdk-integration-source', 'button-factory');
            script.async = true;
            script.onload = () => {
                setTimeout(renderButtons, 500); // Small delay to ensure DOM readiness
            };
            document.body.appendChild(script);
        } else {
            // If script already exists, wait for modal animation/DOM update
            setTimeout(renderButtons, 500);
        }
    }
  }, [showPricing]);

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
        <div className="flex items-center gap-3">
            <button 
                onClick={() => setShowPricing(true)}
                className="hidden md:flex items-center gap-2 text-xs font-bold uppercase tracking-widest bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white px-4 py-2 rounded-lg transition-all shadow-[0_0_15px_rgba(6,182,212,0.3)] hover:shadow-[0_0_25px_rgba(6,182,212,0.5)] border border-cyan-400/20"
            >
                <Store size={14} /> ¿Eres Proveedor? Únete
            </button>
            <button 
            onClick={onClose}
            className="p-2 hover:bg-white/10 rounded-full transition-colors text-slate-400 hover:text-white"
            >
            <X size={24} />
            </button>
        </div>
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
                    placeholder="Buscar empresa, ciudad..." 
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="w-full bg-black/40 border border-white/10 rounded-xl pl-10 pr-4 py-3 text-sm focus:border-cyan-500/50 focus:bg-slate-900/60 outline-none transition-all placeholder:text-slate-600"
                  />
               </div>
            </div>

            <div className="mb-8">
               <h3 className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-4 flex items-center gap-2">
                 <MapPin size={14} /> Ciudad
               </h3>
               <div className="space-y-2">
                  {cities.map(city => (
                    <label key={city} className="flex items-center gap-3 cursor-pointer group">
                       <div className={`w-4 h-4 rounded border flex items-center justify-center transition-all ${selectedCities.includes(city) ? 'bg-cyan-500 border-cyan-500' : 'border-slate-700 group-hover:border-slate-500'}`}>
                          {selectedCities.includes(city) && <Check size={10} className="text-black" />} 
                       </div>
                       <input 
                         type="checkbox" 
                         className="hidden"
                         checked={selectedCities.includes(city)}
                         onChange={() => toggleCity(city)}
                       />
                       <span className={`text-sm ${selectedCities.includes(city) ? 'text-white font-medium' : 'text-slate-400 group-hover:text-slate-300'}`}>{city}</span>
                    </label>
                  ))}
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
                          {selectedModels.includes(model) && <Check size={10} className="text-black" />}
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
        <div className="flex-1 overflow-y-auto p-4 md:p-8 bg-black/20 custom-scrollbar relative">
           
           {/* Mobile Filter Toggle / Search (Visible only on mobile) */}
           <div className="md:hidden mb-6 space-y-4">
              <button 
                onClick={() => setShowPricing(true)}
                className="w-full flex items-center justify-center gap-2 text-xs font-bold uppercase tracking-widest bg-gradient-to-r from-cyan-600 to-blue-600 text-white px-4 py-3 rounded-xl mb-4 shadow-lg"
              >
                <Store size={16} /> ¿Eres Proveedor? Únete
              </button>

              <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" size={16} />
                  <input 
                    type="text" 
                    placeholder="Buscar empresa, ciudad..." 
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
                <button onClick={() => { setSearchTerm(''); setSelectedModels([]); setSelectedSpecialties([]); setSelectedCities([]); }} className="mt-4 text-cyan-500 text-xs font-bold hover:underline">
                   Limpiar Filtros
                </button>
             </div>
           ) : (
             <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6">
                {filteredProviders.map(provider => (
                   <div key={provider.id} className={`bg-slate-900/40 backdrop-blur-xl border ${provider.tier === 'pro' ? 'border-cyan-500/30 shadow-[0_0_20px_rgba(6,182,212,0.15)]' : 'border-white/10 hover:border-cyan-500/30'} rounded-2xl p-6 transition-all group shadow-lg flex flex-col relative overflow-hidden`}>
                      
                      {/* PRO BADGE */}
                      {provider.tier === 'pro' && (
                          <div className="absolute top-0 right-0">
                             <div className="bg-gradient-to-bl from-cyan-500 to-blue-600 text-white text-[9px] font-bold px-3 py-1.5 rounded-bl-xl uppercase tracking-wider shadow-lg flex items-center gap-1">
                                <ShieldCheck size={10} /> Verificado PRO
                             </div>
                          </div>
                      )}

                      {/* HEADER */}
                      <div className="flex justify-between items-start mb-4 pr-16">
                         <div>
                            <h3 className={`text-lg font-bold ${provider.tier === 'pro' ? 'text-white group-hover:text-cyan-400' : 'text-slate-200 group-hover:text-white'} transition-colors`}>{provider.name}</h3>
                            {provider.location && (
                               <div className="flex items-center gap-1 text-slate-500 text-xs mt-1">
                                  <MapPin size={10} /> {provider.location}
                               </div>
                            )}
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
                      <div className="border-t border-white/5 pt-4 flex gap-2 flex-wrap">
                         {provider.website && (
                             <a 
                               href={provider.website} target="_blank" rel="noopener noreferrer"
                               className="flex-1 flex items-center justify-center gap-2 bg-purple-500/10 hover:bg-purple-500/20 border border-purple-500/20 hover:border-purple-500/30 py-2.5 rounded-xl text-xs font-bold text-purple-400 transition-all"
                             >
                                <Globe size={14} /> Web
                             </a>
                         )}
                         {provider.whatsapp && (
                             <a 
                               href={`https://wa.me/${provider.whatsapp.replace(/\D/g,'')}`} target="_blank" rel="noopener noreferrer"
                               className="flex-1 flex items-center justify-center gap-2 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/20 hover:border-emerald-500/30 py-2.5 rounded-xl text-xs font-bold text-emerald-400 transition-all"
                             >
                                <MessageCircle size={14} /> Chat
                             </a>
                         )}
                         {/* Fallback buttons if no modern contact methods */}
                         {!provider.website && !provider.whatsapp && (
                             <>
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
                             </>
                         )}
                      </div>

                   </div>
                ))}
             </div>
           )}

        </div>
      </div>

      {/* PRICING MODAL (MOBILE OPTIMIZED) */}
      {showPricing && (
          <div className="fixed inset-0 z-[210] bg-black/95 backdrop-blur-lg overflow-y-auto">
              <div className="flex min-h-full items-center justify-center p-0 md:p-4">
                  <div className="w-full max-w-5xl bg-slate-950 border-y md:border border-white/10 md:rounded-3xl shadow-2xl relative flex flex-col">
                      <button 
                        onClick={() => setShowPricing(false)}
                        className="absolute top-4 right-4 z-50 p-2 bg-black/50 rounded-full text-slate-400 hover:text-white hover:bg-white/10 transition-all backdrop-blur-md"
                      >
                        <X size={24} />
                      </button>

                      <div className="grid grid-cols-1 lg:grid-cols-5">
                          
                          {/* INTRO SIDEBAR */}
                          <div className="lg:col-span-2 bg-slate-900/50 p-6 md:p-8 lg:p-10 border-b lg:border-b-0 lg:border-r border-white/5 flex flex-col justify-center relative">
                              <div className="mb-6 mt-8 md:mt-0">
                                  <div className="w-12 h-12 bg-cyan-500/10 rounded-2xl flex items-center justify-center mb-4 border border-cyan-500/20">
                                      <Store className="text-cyan-400" size={24} />
                                  </div>
                                  <h2 className="text-2xl lg:text-3xl font-bold text-white tracking-tight mb-2">
                                      Partner <span className="text-cyan-400">Program</span>
                                  </h2>
                                  <p className="text-sm text-slate-400 leading-relaxed">
                                      Posiciona tu empresa ante miles de ingenieros, production managers y directores técnicos que usan LiveSync Pro diariamente para tomar decisiones críticas.
                                  </p>
                              </div>
                              <div className="space-y-4">
                                  <div className="flex gap-3">
                                      <div className="mt-1"><Users size={16} className="text-purple-400"/></div>
                                      <div>
                                          <h4 className="text-xs font-bold text-white uppercase tracking-wide">Audiencia Calificada</h4>
                                          <p className="text-[11px] text-slate-500">Llega directo a quien toma la decisión de alquiler y compra.</p>
                                      </div>
                                  </div>
                                  <div className="flex gap-3">
                                      <div className="mt-1"><Zap size={16} className="text-yellow-400"/></div>
                                      <div>
                                          <h4 className="text-xs font-bold text-white uppercase tracking-wide">Software Incluido</h4>
                                          <p className="text-[11px] text-slate-500">Equipa a tu staff con licencias de LiveSync Pro.</p>
                                      </div>
                                  </div>
                              </div>
                          </div>

                          {/* PRICING CARDS */}
                          <div className="lg:col-span-3 p-4 md:p-6 lg:p-10 bg-black/40">
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 lg:gap-6 h-full items-start md:items-center">
                                  
                                  {/* STANDARD TIER */}
                                  <div className="bg-slate-900/40 border border-white/5 rounded-2xl p-5 md:p-6 flex flex-col hover:border-white/10 transition-all">
                                      <div className="mb-4">
                                          <h3 className="text-sm font-bold text-slate-300 uppercase tracking-widest">Estándar</h3>
                                          <div className="flex items-baseline gap-1 mt-2">
                                              <span className="text-2xl font-bold text-white">$199</span>
                                              <span className="text-xs text-slate-500">/ año</span>
                                          </div>
                                          <p className="text-[10px] text-slate-500 mt-1">Para Freelancers y Pymes</p>
                                      </div>
                                      <ul className="space-y-3 mb-6 flex-1">
                                          <li className="flex items-center gap-2 text-xs text-slate-300"><CheckCircle2 size={14} className="text-slate-500"/> Ficha de Empresa Básica</li>
                                          <li className="flex items-center gap-2 text-xs text-slate-300"><CheckCircle2 size={14} className="text-slate-500"/> Búsqueda por Ciudad</li>
                                          <li className="flex items-center gap-2 text-xs text-slate-300"><CheckCircle2 size={14} className="text-slate-500"/> Contacto Directo (Tel/Mail)</li>
                                          <li className="flex items-center gap-2 text-xs font-bold text-emerald-400"><Zap size={14} /> BONUS: 1 Licencia Pro</li>
                                      </ul>
                                      <div id="paypal-button-container-P-1T596709PG339233ENETWSOY" className="mt-auto w-full min-h-[50px]"></div>
                                  </div>

                                  {/* PRO TIER */}
                                  <div className="bg-slate-900/80 border border-cyan-500/30 rounded-2xl p-5 md:p-6 flex flex-col relative shadow-[0_0_30px_rgba(6,182,212,0.1)] transform md:-translate-y-2 mt-4 md:mt-0">
                                      <div className="absolute top-0 right-0 bg-cyan-500 text-black text-[9px] font-bold px-2 py-1 rounded-bl-lg rounded-tr-lg uppercase">
                                          Recomendado
                                      </div>
                                      <div className="mb-4">
                                          <h3 className="text-sm font-bold text-cyan-400 uppercase tracking-widest">Corporativo PRO</h3>
                                          <div className="flex items-baseline gap-1 mt-2">
                                              <span className="text-3xl font-bold text-white">$499</span>
                                              <span className="text-xs text-slate-500">/ año</span>
                                          </div>
                                          <p className="text-[10px] text-slate-500 mt-1">Máxima Visibilidad & Herramientas</p>
                                      </div>
                                      <ul className="space-y-3 mb-6 flex-1">
                                          <li className="flex items-center gap-2 text-xs text-white font-medium"><Star size={14} className="text-yellow-400"/> Posicionamiento TOP</li>
                                          <li className="flex items-center gap-2 text-xs text-slate-300"><ShieldCheck size={14} className="text-cyan-500"/> Perfil Verificado & Logo</li>
                                          <li className="flex items-center gap-2 text-xs text-slate-300"><CheckCircle2 size={14} className="text-cyan-500"/> Badges de Especialidad</li>
                                          <li className="flex items-center gap-2 text-xs text-slate-300"><CheckCircle2 size={14} className="text-cyan-500"/> Link a Website & WhatsApp</li>
                                          <li className="flex items-center gap-2 text-xs font-bold text-emerald-400"><Zap size={14} /> BONUS: 5 Licencias Pro</li>
                                      </ul>
                                      <div id="paypal-button-container-P-40M74619EP649391VNETWU5Q" className="mt-auto w-full min-h-[50px]"></div>
                                  </div>

                              </div>
                          </div>
                      </div>
                  </div>
              </div>
          </div>
      )}
    </div>
  );
};
