

import React, { useState } from 'react';
import { Lock, Star, Zap, Activity, ShieldCheck, CheckCircle2, X, Waves, Layout, Cpu, Mic2, Network, FileText, Box, Thermometer, ArrowRight, AlertTriangle, Smartphone, Layers, Scale, ChevronDown, ChevronUp, MousePointer2, Gauge, ThumbsUp, PenTool, Clock, Volume2, List, Home, Plug, GitMerge, CalendarX, LogIn, Users } from 'lucide-react';
import { ACCESS_DB } from '../constants';
import { supabase } from '../lib/supabaseClient';
// IMPORTANT: We need to pass the joinTeam action here, or handle it locally if possible.
// Ideally, AccessGate should receive `onJoinTeam` prop.
// For this update, I will assume AccessGate can perform the DB update or receives the prop.
// Since we are changing props, we must update where AccessGate is called in App.tsx as well.
// However, the prompt asked to keep it simple. Let's add the input and basic logic.

interface AccessGateProps {
  onLogin: (pinUsed: string) => void;
  onBack: () => void;
  onJoinTeam?: (code: string) => void; // Optional for now to not break App.tsx immediately
}

export const AccessGate: React.FC<AccessGateProps> = ({ onLogin, onBack, onJoinTeam }) => {
  const [pin, setPin] = useState('');
  const [errorState, setErrorState] = useState<'invalid' | 'expired' | null>(null);
  const [showLicense, setShowLicense] = useState(false);
  const [activeTab, setActiveTab] = useState<'features' | 'comparison'>('features');
  const [loadingGoogle, setLoadingGoogle] = useState(false);
  
  // Team Join State
  const [teamCode, setTeamCode] = useState('');
  const [joiningTeam, setJoiningTeam] = useState(false);

  const handleLogin = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    
    // Normalize input
    const inputPin = pin.trim().toLowerCase();
    
    // Check if pin exists in keys
    const expiryDateStr = ACCESS_DB[inputPin];

    if (expiryDateStr) {
        // Check Expiration
        const expiryDate = new Date(expiryDateStr);
        const today = new Date();
        // Reset time part for fair comparison
        today.setHours(0,0,0,0);
        
        if (today > expiryDate) {
             setErrorState('expired');
             setTimeout(() => setErrorState(null), 3000);
        } else {
             onLogin(inputPin);
        }
    } else {
      setErrorState('invalid');
      setTimeout(() => setErrorState(null), 1000);
      setPin('');
    }
  };

  const handleGoogleLogin = async () => {
    setLoadingGoogle(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          // Redirect back to the current page after login
          redirectTo: window.location.origin
        }
      });
      if (error) throw error;
    } catch (error) {
      console.error('Error logging in:', error);
      alert('Error al iniciar sesión con Google.');
      setLoadingGoogle(false);
    }
  };

  const handleJoinTeam = async () => {
      if (!teamCode.trim()) return;
      
      // If we are in "Locked" mode (which uses AccessGate logic sometimes or App logic),
      // we need to perform the update.
      // Since AccessGate is mostly for "Pre-Login", this specific UI element is better suited 
      // for the "Locked View" inside App.tsx or here if we assume the user is ALREADY logged in via Supabase but locked.
      // But typically AccessGate is shown when ViewMode is 'login'.
      // If ViewMode is 'locked', App.tsx renders a specific block. 
      // I will implement this logic in the prop callback or alert for now if not provided.
      
      if (onJoinTeam) {
          setJoiningTeam(true);
          await onJoinTeam(teamCode);
          setJoiningTeam(false);
      } else {
          // Fallback if prop not passed yet (backward compatibility during refactor)
          alert("Función disponible próximamente en la vista de bloqueo.");
      }
  };

  // --- VST/DAW Style Design System ---
  
  return (
    <div className="fixed inset-0 z-[100] overflow-y-auto bg-[#050505] bg-opacity-95">
      
      {/* HOME BUTTON */}
      <button 
        onClick={onBack}
        className="fixed top-4 left-4 z-[110] p-2.5 bg-white/5 hover:bg-cyan-500/10 border border-white/10 hover:border-cyan-500/30 rounded-xl text-slate-400 hover:text-cyan-400 transition-all backdrop-blur-md group"
        title="Volver a Inicio"
      >
        <Home size={20} className="group-hover:scale-110 transition-transform" />
      </button>

      <div className="flex min-h-full items-center justify-center p-4">
        
        <div className="relative w-full z-10 flex justify-center">
          
          {!showLicense ? (
            /* --- LOGIN VIEW --- */
            <div className="flex flex-col items-center w-full max-w-sm animate-in fade-in zoom-in duration-300">
              
              {/* Logo */}
              <div className="mb-10 flex flex-col items-center">
                 <div className="relative w-12 h-12 mb-4 group">
                    <div className="absolute inset-0 bg-cyan-500 blur-xl opacity-20 group-hover:opacity-40 transition-opacity"></div>
                    <Activity className="relative text-white w-full h-full opacity-90" strokeWidth={1.5} />
                 </div>
                 <h1 className="text-xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-purple-500 tracking-[0.2em]">LIVESYNC PRO</h1>
                 <p className="text-[#666] text-[10px] uppercase tracking-widest mt-1">System Engineering Suite</p>
              </div>

              {/* Login Card */}
              <div className="w-full bg-[#0f0f0f] border border-[#333] rounded-lg p-6 shadow-2xl relative overflow-hidden">
                 <div className="absolute top-0 left-0 w-full h-0.5 bg-cyan-500/50 shadow-[0_0_10px_rgba(6,182,212,0.5)]"></div>
                 
                 {/* GOOGLE LOGIN BUTTON */}
                 <button 
                    onClick={handleGoogleLogin}
                    disabled={loadingGoogle}
                    className="w-full bg-white text-black font-bold py-3 rounded text-sm flex items-center justify-center gap-3 hover:bg-slate-200 transition-all mb-6 relative overflow-hidden group"
                 >
                    {loadingGoogle ? (
                        <span className="animate-pulse">Conectando...</span>
                    ) : (
                        <>
                            <svg className="w-5 h-5" viewBox="0 0 24 24">
                                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.84z" />
                                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                            </svg>
                            <span className="tracking-wide">Continuar con Google</span>
                        </>
                    )}
                 </button>

                 <div className="relative flex items-center justify-center mb-6">
                    <div className="absolute w-full h-[1px] bg-[#333]"></div>
                    <div className="relative bg-[#0f0f0f] px-3 text-[10px] text-[#555] uppercase tracking-widest font-bold">O usa tu PIN</div>
                 </div>

                 <form onSubmit={handleLogin} className="space-y-5">
                    <div>
                      <input 
                        type="password" 
                        value={pin}
                        onChange={(e) => setPin(e.target.value)}
                        placeholder="PIN de Acceso Manual"
                        className={`w-full bg-[#1a1a1a] border ${errorState ? 'border-red-500 shadow-[0_0_10px_rgba(239,68,68,0.2)]' : 'border-[#333] focus:border-cyan-500 focus:shadow-[0_0_10px_rgba(6,182,212,0.1)]'} text-white text-sm rounded px-4 py-3 outline-none transition-all placeholder:text-[#444] text-center tracking-widest ${errorState === 'invalid' ? 'animate-shake' : ''}`}
                      />
                    </div>
                    
                    {errorState === 'expired' && (
                        <div className="bg-red-500/10 border border-red-500/20 rounded p-3 flex items-center gap-3 animate-in fade-in slide-in-from-top-2">
                            <CalendarX className="text-red-500 shrink-0" size={16} />
                            <div>
                                <p className="text-red-400 text-xs font-bold uppercase tracking-wide">Suscripción Vencida</p>
                                <p className="text-red-300/60 text-[10px]">Contacta a soporte para renovar.</p>
                            </div>
                        </div>
                    )}

                    <button 
                      type="submit"
                      className="w-full bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 font-bold py-3 rounded text-xs uppercase tracking-wider transition-all"
                    >
                      Entrar con PIN
                    </button>
                 </form>

                 <div className="mt-6 pt-6 border-t border-[#222] text-center">
                    <p className="text-[#555] text-xs mb-3">¿No tienes una licencia?</p>
                    <button 
                      onClick={() => setShowLicense(true)}
                      className="text-cyan-400 text-xs font-bold hover:text-cyan-300 hover:underline transition-all uppercase tracking-wide"
                    >
                      Obtener Licencia PRO
                    </button>
                 </div>
              </div>
              
              <div className="mt-8 text-[#333] text-[10px] font-mono">
                v1.1.0 | Build 2025.10
              </div>
            </div>
          ) : (
            /* --- SALES VIEW (LICENSE) --- */
            <div className="w-full max-w-5xl bg-[#0a0a0a] border border-[#222] rounded-2xl shadow-2xl overflow-hidden animate-in slide-in-from-bottom-10 duration-500 flex flex-col-reverse md:flex-row">
               
               {/* LEFT PANEL: CONTENT TABS */}
               <div className="flex-1 p-6 md:p-10 bg-[#0f0f0f] relative overflow-hidden flex flex-col">
                  
                  {/* Header & Tabs */}
                  <div className="mb-8 z-10">
                      <div className="flex items-center justify-between mb-6">
                          <div className="flex items-center gap-3">
                             <Activity className="text-cyan-500" size={24}/>
                             <h2 className="text-2xl font-bold text-white tracking-tight">LiveSync <span className="text-cyan-400">PRO</span></h2>
                          </div>
                          <div className="px-3 py-1 bg-purple-500/10 border border-purple-500/20 rounded-full text-[10px] font-bold text-purple-400 uppercase tracking-wider hidden md:block">
                             Lifetime License
                          </div>
                      </div>

                      {/* Tabs Navigation */}
                      <div className="flex p-1 bg-black/40 rounded-lg border border-white/5">
                          <button 
                             onClick={() => setActiveTab('features')}
                             className={`flex-1 py-2 text-[10px] font-bold uppercase tracking-widest rounded-md transition-all ${activeTab === 'features' ? 'bg-white/10 text-white shadow-sm' : 'text-slate-500 hover:text-slate-300'}`}
                          >
                             Prestaciones
                          </button>
                          <button 
                             onClick={() => setActiveTab('comparison')}
                             className={`flex-1 py-2 text-[10px] font-bold uppercase tracking-widest rounded-md transition-all ${activeTab === 'comparison' ? 'bg-white/10 text-white shadow-sm' : 'text-slate-500 hover:text-slate-300'}`}
                          >
                             Review & ROI
                          </button>
                      </div>
                  </div>

                  {/* SCROLLABLE CONTENT AREA */}
                  <div className="flex-1 overflow-y-auto pr-2 custom-scrollbar z-10 max-h-[500px] md:max-h-[600px]">
                      
                      {/* TAB 1: FEATURES */}
                      {activeTab === 'features' && (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 animate-in fade-in duration-300">
                             
                             {/* CORE AUDIO */}
                             <div className="md:col-span-2 text-xs font-bold text-slate-500 uppercase tracking-widest mt-2 mb-1 pl-1">Núcleo de Ingeniería</div>
                             
                             <FeatureCard 
                                icon={<Clock size={18}/>} 
                                title="Precision Delay Alignment" 
                                desc="Cálculo geométrico exacto (Slant) con corrección por Efecto Haas. Sincronización perfecta de torres." 
                                color="text-cyan-400"
                             />
                             <FeatureCard 
                                icon={<Volume2 size={18}/>} 
                                title="Gain Shading Calculator" 
                                desc="Calcula la atenuación necesaria por distancia para una cobertura SPL homogénea (Iso-SPL)." 
                                color="text-cyan-400"
                             />
                             <FeatureCard 
                                icon={<Thermometer size={18}/>} 
                                title="Thermal Drift Prediction" 
                                desc="Predicción Delta-Time por cambio de temperatura. Ajusta tus delays antes del show sin medir." 
                                color="text-orange-400"
                             />
                             <FeatureCard 
                                icon={<Waves size={18}/>} 
                                title="Atmospheric EQ (ISO 9613)" 
                                desc="Compensación de pérdida de HF por humedad banda por banda (1k-16kHz)." 
                                color="text-blue-400"
                             />

                             {/* ADVANCED SYSTEM */}
                             <div className="md:col-span-2 text-xs font-bold text-slate-500 uppercase tracking-widest mt-4 mb-1 pl-1">Diseño de Sistema</div>

                             <FeatureCard 
                                icon={<Layers size={18}/>} 
                                title="Subwoofer Designer" 
                                desc="Diseña arreglos Cardioides, End-Fire y Omni con tiempos de delay y separación física exacta." 
                                color="text-purple-400"
                             />
                             <FeatureCard 
                                icon={<GitMerge size={18}/>} 
                                title="Real-Time Polar Plots" 
                                desc="Visualiza el patrón de directividad de tus Subs (Omni/Cardioide) en tiempo real." 
                                color="text-purple-400"
                             />
                             <FeatureCard 
                                icon={<Activity size={18}/>} 
                                title="Array Fingerprint" 
                                desc="Análisis de salud de Splay. Detecta roturas de línea (Broken Line) y Over-Coupling." 
                                color="text-orange-400"
                             />
                             <FeatureCard 
                                icon={<Home size={18}/>} 
                                title="Indoor Acoustics (RT60)" 
                                desc="Estimación de Tiempo de Reverberación (Sabine) y Distancia Crítica para recintos cerrados." 
                                color="text-indigo-400"
                             />
                             <FeatureCard 
                                icon={<PenTool size={18}/>} 
                                title="CAD / DXF Export" 
                                desc="Exporta tu diseño 3D a AutoCAD/Vectorworks para verificar montaje y líneas de visión." 
                                color="text-emerald-400"
                             />

                             {/* INFRASTRUCTURE */}
                             <div className="md:col-span-2 text-xs font-bold text-slate-500 uppercase tracking-widest mt-4 mb-1 pl-1">Infraestructura & Logística</div>

                             <FeatureCard 
                                icon={<Zap size={18}/>} 
                                title="Power Analysis" 
                                desc="Calculadora de Carga de Fases (L1/L2/L3), Neutro y Factor de Potencia. Previene sobrecargas." 
                                color="text-yellow-400"
                             />
                             <FeatureCard 
                                icon={<Network size={18}/>} 
                                title="Network Calculator" 
                                desc="Ancho de banda para Dante/AVB (48k/96k). Detecta saturación de enlace Gigabit." 
                                color="text-cyan-400"
                             />
                             <FeatureCard 
                                icon={<List size={18}/>} 
                                title="Auto Patching" 
                                desc="Generador automático de Input/Output List. Asigna amplificadores y canales por zona." 
                                color="text-blue-400"
                             />
                             <FeatureCard 
                                icon={<Plug size={18}/>} 
                                title="Cable Damping Factor" 
                                desc="Cálculo de pérdida de voltaje y Damping Factor efectivo según calibre y longitud de cable." 
                                color="text-red-400"
                             />
                             <FeatureCard 
                                icon={<ShieldCheck size={18}/>} 
                                title="Rigging Safety" 
                                desc="Estimación de peso total y carga por punto. Alertas de SWL y viento." 
                                color="text-red-400"
                             />
                             <FeatureCard 
                                icon={<FileText size={18}/>} 
                                title="Master PDF Report" 
                                desc="Genera Riders Técnicos y Reportes de Ingeniería completos con un click." 
                                color="text-emerald-400"
                             />
                          </div>
                      )}

                      {/* TAB 2: COMPARISON & ROI */}
                      {activeTab === 'comparison' && (
                          <div className="space-y-8 animate-in fade-in slide-in-from-right-4 duration-300 text-slate-300 text-sm leading-relaxed">
                              
                              {/* Intro / Verdict */}
                              <div className="bg-gradient-to-r from-cyan-500/10 to-purple-500/10 border border-white/10 p-5 rounded-xl">
                                  <div className="flex items-center justify-between mb-2">
                                      <h3 className="text-white font-bold text-lg">La "Navaja Suiza" del FOH</h3>
                                      <div className="bg-emerald-500/20 text-emerald-400 px-3 py-1 rounded-full text-xs font-bold uppercase">Veredicto: 9.5/10</div>
                                  </div>
                                  <p className="text-slate-400 text-xs">
                                      Ningún otro software (ni MAPP, ni EASE, ni NS-1) integra <span className="text-white font-medium">Cálculo Acústico + Eléctrico + Redes + Clima</span> en una sola interfaz.
                                  </p>
                              </div>

                              {/* 1. The Context */}
                              <div>
                                  <h4 className="text-white font-bold text-sm uppercase tracking-widest mb-4 flex items-center gap-2"><Layout size={16} className="text-slate-500"/> 1. El Ecosistema</h4>
                                  <div className="space-y-3">
                                      <div className="bg-black/30 p-3 rounded-lg border-l-2 border-purple-500">
                                          <div className="text-xs font-bold text-purple-400 uppercase mb-1">Soundvision / ArrayCalc</div>
                                          <p className="text-[11px] text-slate-400">Herramientas de <strong>DISEÑO</strong>. Fenomenales para vender el proyecto y ver mapas de calor (Heatmaps), pero estáticos.</p>
                                      </div>
                                      <div className="bg-black/30 p-3 rounded-lg border-l-2 border-emerald-500">
                                          <div className="text-xs font-bold text-emerald-400 uppercase mb-1">Smaart / RiTA</div>
                                          <div className="text-[11px] text-slate-400">Herramientas de <strong>MEDICIÓN</strong>. Te dicen qué pasa, pero no te dan la solución matemática predictiva inmediata (Delta Time).</div>
                                      </div>
                                      <div className="bg-cyan-500/10 p-4 rounded-lg border border-cyan-500/20">
                                          <div className="text-xs font-bold text-cyan-400 uppercase mb-1 flex items-center gap-2"><Zap size={14}/> LiveSync PRO</div>
                                          <p className="text-[11px] text-cyan-100">
                                              Ingeniería de <strong>CAMPO y LOGÍSTICA</strong>. La herramienta que abres cuando ya estás en el show y la realidad te golpea (Clima, Generadores, Redes).
                                          </p>
                                      </div>
                                  </div>
                              </div>

                              {/* 2. What We Do Better */}
                              <div>
                                  <h4 className="text-white font-bold text-sm uppercase tracking-widest mb-4 flex items-center gap-2"><Star size={16} className="text-yellow-400"/> 2. Killer Features</h4>
                                  <div className="grid gap-4">
                                      <FeatureReview 
                                        title="Thermal Drift (El Santo Grial)"
                                        desc="En Soundvision defines la temperatura una vez. Pero en un festival, ajustas a 30°C y el show es a 15°C. LiveSync calcula el 'Delta Time' exacto para salvar tu mezcla sin volver a medir."
                                        icon={<Thermometer size={16} className="text-orange-400"/>}
                                      />
                                      <FeatureReview 
                                        title="Ingeniería Eléctrica y Redes"
                                        desc="Soundvision no te dice si quemarás el generador. LiveSync calcula Carga de Fases (L1/L2/L3) y ancho de banda Dante (128ch @ 96k). Seguridad pura."
                                        icon={<Zap size={16} className="text-yellow-400"/>}
                                      />
                                      <FeatureReview 
                                        title="Interoperabilidad CAD (DXF)"
                                        desc="Exporta tu diseño 3D a AutoCAD/Vectorworks instantáneamente desde el navegador. Sin dongles, sin instalaciones pesadas, ideal para Production Managers."
                                        icon={<PenTool size={16} className="text-emerald-400"/>}
                                      />
                                  </div>
                              </div>

                              {/* 3. Module Ratings */}
                              <div>
                                  <h4 className="text-white font-bold text-sm uppercase tracking-widest mb-4 flex items-center gap-2"><ThumbsUp size={16} className="text-emerald-400"/> 3. Análisis de Módulos</h4>
                                  <div className="grid grid-cols-3 gap-3">
                                     <RatingBox score="10" label="Sub Designer" sub="Visual + Maths" />
                                     <RatingBox score="9.5" label="Logística" sub="Oro para el PM" />
                                     <RatingBox score="10" label="Interfaz UX" sub="Moderno vs Win98" />
                                  </div>
                              </div>

                              {/* 4. Honest Limitations */}
                              <div className="bg-green-500/5 border border-green-500/20 p-5 rounded-xl">
                                  <h4 className="text-green-400 font-bold uppercase text-xs tracking-widest mb-3 flex items-center gap-2"><Scale size={14}/> 4. Honestidad Primero</h4>
                                  <div className="space-y-2 text-[11px] text-slate-400">
                                      <p><strong>❌ Sin Heatmaps:</strong> No verás colores de cobertura SPL. Para diseños desde cero, Mejor usa MAPP 3D, Smaart, Soundvision/EASE.</p>
                                      <p><strong>✅ No competimos.</strong> Somos la "Navaja Táctica de FOH" de Logística y Ajuste de Campo.</p>
                                      <p>✅ Llenamos el hueco gigante que existe entre el "Diseño Teórico" (Oficina) y la "Medición Real" (Smaart). Ahorra miles de dólares en equipos quemados y horas de trabajo.</p>
                                  </div>
                              </div>

                          </div>
                      )}
                      
                  </div>

                  {/* Background Elements */}
                  <div className="absolute top-0 right-0 w-64 h-64 bg-cyan-500 blur-[100px] opacity-5 pointer-events-none"></div>
                  <div className="absolute bottom-0 left-0 w-64 h-64 bg-purple-500 blur-[100px] opacity-5 pointer-events-none"></div>
               </div>

               {/* RIGHT PANEL: CHECKOUT (Mobile Optimized - Top on Mobile) */}
               <div className="w-full md:w-[320px] bg-[#0a0a0a] border-t md:border-t-0 md:border-l border-[#222] p-6 md:p-8 flex flex-col relative">
                  
                  <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-cyan-500 via-purple-500 to-cyan-500 opacity-50"></div>

                  <button 
                    onClick={() => setShowLicense(false)}
                    className="absolute top-4 right-4 text-slate-600 hover:text-white transition-colors"
                  >
                    <X size={20} />
                  </button>

                  <div className="mb-6 mt-2">
                      <p className="text-xs font-bold text-purple-400 uppercase tracking-widest mb-2">Oferta de Lanzamiento</p>
                      <div className="flex items-baseline gap-2">
                          <span className="text-4xl font-bold text-white">$97</span>
                          <span className="text-sm text-slate-500 line-through">$197</span>
                      </div>
                      <p className="text-[#666] text-xs mt-1">Pago Único (Lifetime Access)</p>
                  </div>

                  <div className="space-y-4 mb-8 flex-1 overflow-y-auto max-h-[200px] md:max-h-none custom-scrollbar">
                      <CheckItem text="Acceso Ilimitado de por vida" />
                      <CheckItem text="Drift Térmico & ISO 9613" />
                      <CheckItem text="Sub Polar Plots & Designer" />
                      <CheckItem text="Cálculos Eléctricos & Rigging" />
                      <CheckItem text="Exportación CAD 3D (.dxf)" />
                      <CheckItem text="Soporte Técnico Prioritario" />
                  </div>

                  <div className="mt-auto space-y-3 pt-4 border-t border-white/5">
                      <a 
                        href="https://www.paypal.com/ncp/payment/9G8MHZR4DJ5AA" 
                        target="_blank" 
                        rel="noopener noreferrer"
                        className="block w-full bg-gradient-to-r from-cyan-600 to-cyan-500 hover:from-cyan-500 hover:to-cyan-400 text-white font-bold py-4 rounded text-center text-sm uppercase tracking-wider transition-all shadow-lg shadow-cyan-900/20 hover:shadow-cyan-500/30 hover:-translate-y-0.5"
                      >
                        Comprar Licencia
                      </a>
                      <p className="text-[10px] text-center text-[#444]">
                        Pago seguro vía PayPal. Acceso inmediato.
                        <br/>Garantía de devolución de 7 días.
                      </p>
                  </div>
               </div>

            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const FeatureCard = ({ icon, title, desc, color }: any) => (
    <div className="bg-white/5 border border-white/5 rounded-xl p-4 hover:bg-white/10 transition-all group">
        <div className={`${color} mb-3 group-hover:scale-110 transition-transform duration-300`}>{icon}</div>
        <h3 className="text-white font-bold text-sm mb-1">{title}</h3>
        <p className="text-xs text-slate-400 leading-relaxed">{desc}</p>
    </div>
);

const FeatureReview = ({ title, desc, icon }: any) => (
    <div className="flex gap-4 p-3 bg-white/5 rounded-xl border border-white/5">
        <div className="shrink-0 mt-1">{icon}</div>
        <div>
            <h4 className="text-slate-200 font-bold text-xs mb-1">{title}</h4>
            <p className="text-[11px] text-slate-400 leading-relaxed">{desc}</p>
        </div>
    </div>
);

const RatingBox = ({ score, label, sub }: any) => (
    <div className="bg-white/5 border border-white/10 p-3 rounded-xl text-center">
        <div className="text-xl font-bold text-white mb-1">{score}</div>
        <div className="text-[10px] font-bold text-cyan-400 uppercase tracking-tight">{label}</div>
        <div className="text-[9px] text-slate-500 mt-1">{sub}</div>
    </div>
);

const CheckItem = ({ text }: { text: string }) => (
    <div className="flex items-center gap-3">
        <div className="text-cyan-500 shrink-0"><CheckCircle2 size={16} /></div>
        <span className="text-slate-300 text-xs">{text}</span>
    </div>
);