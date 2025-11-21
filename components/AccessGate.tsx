import React, { useState } from 'react';
import { Lock, Star, Zap, Activity, ShieldCheck, CheckCircle2, X, Waves, Layout, Cpu, Mic2, Network, FileText, Box } from 'lucide-react';

interface AccessGateProps {
  onLogin: () => void;
}

export const AccessGate: React.FC<AccessGateProps> = ({ onLogin }) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState(false);
  const [showLicense, setShowLicense] = useState(false);

  const handleLogin = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (pin.toLowerCase() === 'avalon') {
      onLogin();
    } else {
      setError(true);
      setTimeout(() => setError(false), 500);
      setPin('');
    }
  };

  // --- VST/DAW Style Design System ---
  // Darker, Solid backgrounds. Cyan/Purple Accents.
  
  return (
    <div className="fixed inset-0 z-[100] overflow-y-auto bg-[#050505] bg-opacity-95">
      
      <div className="flex min-h-full items-center justify-center p-4">
        
        <div className="relative w-full z-10 flex justify-center">
          
          {!showLicense ? (
            /* --- LOGIN VIEW (Reference 2) --- */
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
                 {/* Cyan Top Line Accent */}
                 <div className="absolute top-0 left-0 w-full h-0.5 bg-cyan-500/50 shadow-[0_0_10px_rgba(6,182,212,0.5)]"></div>
                 
                 <form onSubmit={handleLogin} className="space-y-5">
                    <div>
                      <label className="block text-[10px] uppercase tracking-widest text-[#666] font-bold mb-2">
                        Clave de Acceso
                      </label>
                      <input 
                        type="password" 
                        value={pin}
                        onChange={(e) => setPin(e.target.value)}
                        placeholder="Introduce tu pin..."
                        className={`w-full bg-[#1a1a1a] border ${error ? 'border-red-500 shadow-[0_0_10px_rgba(239,68,68,0.2)]' : 'border-[#333] focus:border-cyan-500 focus:shadow-[0_0_10px_rgba(6,182,212,0.1)]'} text-white text-sm rounded px-4 py-3 outline-none transition-all placeholder:text-[#444] ${error ? 'animate-shake' : ''}`}
                        autoFocus
                      />
                    </div>

                    <button 
                      type="submit"
                      className="w-full bg-cyan-600 hover:bg-cyan-500 text-white font-bold py-3 rounded text-xs uppercase tracking-wider transition-all shadow-lg shadow-cyan-900/20 hover:shadow-cyan-500/20"
                    >
                      Acceder
                    </button>
                 </form>
              </div>

              {/* Secondary Action */}
              <div className="mt-8">
                <p className="text-[#444] text-[10px] mb-3 text-center">¿Aún no tienes acceso?</p>
                <button 
                  onClick={() => setShowLicense(true)}
                  className="flex items-center gap-2 bg-transparent border border-cyan-500/30 hover:border-cyan-400 text-cyan-500 hover:text-cyan-400 px-6 py-2 rounded text-[10px] font-bold uppercase tracking-wider transition-all hover:bg-cyan-950/30"
                >
                  <Star size={10} fill="currentColor"/> Obtén Licencia
                </button>
              </div>
            </div>
          ) : (
            /* --- LICENSE VIEW (Reference 1) --- */
            <div className="w-full max-w-4xl animate-in fade-in slide-in-from-bottom-4 duration-500">
              
              {/* Main Container - 2 Columns (Reverse on Mobile to show Checkout first) */}
              <div className="bg-[#0b0b0b] rounded-xl overflow-hidden shadow-[0_0_100px_rgba(6,182,212,0.05)] border border-[#222] flex flex-col-reverse md:grid md:grid-cols-3 min-h-[500px]">
                 
                 {/* LEFT: Features Column (Span 2) */}
                 <div className="md:col-span-2 p-6 md:p-10 bg-[#0f0f0f]">
                    <div className="mb-8">
                       <div className="flex items-center gap-3 mb-2">
                          <h2 className="text-2xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-purple-500">LIVESYNC PRO</h2>
                          <span className="bg-[#1a1a1a] text-[#888] text-[10px] font-bold px-2 py-1 rounded border border-[#333]">SUITE v1.0</span>
                       </div>
                       <p className="text-[#888] text-sm leading-relaxed">
                          La herramienta definitiva de ingeniería de sistemas para eventos en vivo. Diseño, Alineación, Seguridad y Logística en una sola plataforma.
                       </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 md:gap-4">
                       {[
                          { title: "Atmospheric Physics", desc: "Absorción ISO 9613-1 y Drift Térmico.", icon: <Waves size={16} className="text-cyan-400"/> },
                          { title: "Auto-Patch Routing", desc: "Generador automático de líneas de amp.", icon: <Layout size={16} className="text-purple-400"/> },
                          { title: "Power & Safety", desc: "Cálculo de Rigging, Fases y Voltaje.", icon: <ShieldCheck size={16} className="text-emerald-400"/> },
                          { title: "Subwoofer Designer", desc: "Cardioide, End-Fire y Rechazo Trasero.", icon: <Box size={16} className="text-orange-400"/> },
                          { title: "3D Visualizer", desc: "Verificación geométrica de recintos.", icon: <Cpu size={16} className="text-cyan-400"/> },
                          { title: "Network Audio", desc: "Calculadora de ancho de banda Dante/AVB.", icon: <Network size={16} className="text-blue-400"/> },
                          { title: "Master PDF Report", desc: "Exportación de Rider Técnico completo.", icon: <FileText size={16} className="text-pink-400"/> },
                          { title: "Detailed PDF Export", desc: "Reportes detallados de ingeniería.", icon: <FileText size={16} className="text-yellow-400"/> }
                       ].map((feat, i) => (
                          <div key={i} className="bg-[#141414] border border-[#252525] p-3 rounded-lg flex items-start gap-3 hover:border-[#333] hover:bg-[#181818] transition-colors group">
                             <div className="bg-[#1a1a1a] p-2 rounded border border-[#2a2a2a] group-hover:border-cyan-500/30 transition-colors shadow-inner mt-0.5">{feat.icon}</div>
                             <div>
                                <h4 className="text-xs font-bold text-[#ddd] group-hover:text-white transition-colors">{feat.title}</h4>
                                <p className="text-[10px] text-[#666] mt-0.5 font-medium leading-tight">{feat.desc}</p>
                             </div>
                          </div>
                       ))}
                    </div>
                 </div>

                 {/* RIGHT: Checkout Column (Span 1) */}
                 <div className="bg-black border-b md:border-b-0 md:border-l border-[#222] p-6 md:p-10 flex flex-col justify-between relative">
                    <button onClick={() => setShowLicense(false)} className="absolute top-4 right-4 text-[#444] hover:text-white transition-colors z-20">
                      <X size={20} />
                    </button>

                    <div>
                       <h3 className="text-white font-bold text-lg mb-8 border-b border-[#222] pb-4">Licencia de Usuario</h3>
                       
                       <div className="space-y-4 mb-8 hidden md:block">
                          <div className="flex justify-between items-center text-sm">
                             <span className="text-[#888]">Acceso Suite Completa</span>
                             <span className="text-white font-bold">Incluido</span>
                          </div>
                          <div className="flex justify-between items-center text-sm">
                             <span className="text-[#888]">Actualizaciones Futuras</span>
                             <span className="text-white font-bold">Incluido</span>
                          </div>
                          <div className="flex justify-between items-center text-sm">
                             <span className="text-[#888]">Suscripción Mensual</span>
                             <span className="text-purple-400 font-bold">NO</span>
                          </div>
                       </div>
                       
                       <div className="border-t border-[#222] my-6 hidden md:block"></div>

                       <div className="flex items-end gap-2 mb-1">
                          <span className="text-[#444] line-through text-sm mb-1">$197 USD</span>
                       </div>
                       <div className="flex items-baseline gap-2">
                          <span className="text-4xl font-bold text-cyan-400">$67</span>
                          <span className="text-sm text-[#666] font-bold">USD</span>
                       </div>
                       <p className="text-[10px] text-[#555] mt-1">Pago Único (Lifetime)</p>
                    </div>

                    <div className="mt-8">
                       <a 
                         href="https://www.paypal.com/ncp/payment/9G8MHZR4DJ5AA" 
                         target="_blank" 
                         rel="noopener noreferrer"
                         className="w-full bg-white hover:bg-cyan-50 text-black font-bold py-4 rounded flex items-center justify-center gap-2 transition-colors mb-4 shadow-[0_0_20px_rgba(255,255,255,0.1)]"
                       >
                          <Lock size={16} /> Comprar Licencia
                       </a>
                       <p className="text-[9px] text-[#444] text-center leading-relaxed px-2">
                          Pago seguro procesado por PayPal. Garantía de devolución de 14 días si no estás satisfecho.
                       </p>
                    </div>
                 </div>

              </div>
            </div>
          )}

        </div>
      </div>
      
      <style>{`
        @keyframes shake {
          0%, 100% { transform: translateX(0); }
          10%, 30%, 50%, 70%, 90% { transform: translateX(-4px); }
          20%, 40%, 60%, 80% { transform: translateX(4px); }
        }
        .animate-shake {
          animation: shake 0.4s cubic-bezier(.36,.07,.19,.97) both;
        }
      `}</style>
    </div>
  );
};