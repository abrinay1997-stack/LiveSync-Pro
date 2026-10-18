
import React, { useEffect, useState } from 'react';
import { Activity, Home, AlertCircle } from 'lucide-react';
import { api } from '../lib/api';

interface AccessGateProps {
  onBack: () => void;
  onPurchase: () => void;
}

export const AccessGate: React.FC<AccessGateProps> = ({ onBack, onPurchase }) => {
  const [loadingGoogle, setLoadingGoogle] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const AUTH_ERRORS: Record<string, string> = {
    cancelled: 'Cancelaste el inicio de sesión con Google.',
    oauth_email_unverified: 'Tu email de Google no está verificado.',
    account_conflict: 'Este email ya está vinculado a otra cuenta de Google.',
    login_not_configured: 'El inicio de sesión con Google aún no está configurado en este servidor.',
  };

  useEffect(() => {
    try {
      const code = sessionStorage.getItem('livesync_auth_error');
      if (code) {
        sessionStorage.removeItem('livesync_auth_error');
        setErrorMessage(AUTH_ERRORS[code] ?? 'No se pudo completar el inicio de sesión. Intenta de nuevo.');
      }
    } catch {
      /* sessionStorage no disponible */
    }
  }, []);

  const handleGoogleLogin = () => {
    setLoadingGoogle(true);
    setErrorMessage('');
    // Redirige al Worker (/api/auth/google/start), que gestiona OAuth con PKCE.
    api.loginWithGoogle('/');
  };

  return (
    <div className="fixed inset-0 z-[100] overflow-y-auto bg-[#050505] bg-opacity-95">
      <button 
        onClick={onBack}
        className="fixed top-4 left-4 z-[110] p-2.5 bg-white/5 hover:bg-cyan-500/10 border border-white/10 hover:border-cyan-500/30 rounded-xl text-slate-400 hover:text-cyan-400 transition-all backdrop-blur-md group"
      >
        <Home size={20} className="group-hover:scale-110 transition-transform" />
      </button>

      <div className="flex min-h-full items-center justify-center p-4">
        <div className="relative w-full z-10 flex justify-center">
            <div className="flex flex-col items-center w-full max-w-sm animate-in fade-in zoom-in duration-300">
              
              <div className="mb-10 flex flex-col items-center">
                 <div className="relative w-12 h-12 mb-4 group">
                    <div className="absolute inset-0 bg-cyan-500 blur-xl opacity-20 group-hover:opacity-40 transition-opacity"></div>
                    <Activity className="relative text-white w-full h-full opacity-90" strokeWidth={1.5} />
                 </div>
                 <h1 className="text-xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-purple-500 tracking-[0.2em]">LIVESYNC PRO</h1>
                 <p className="text-[#666] text-[10px] uppercase tracking-widest mt-1">System Engineering Suite</p>
              </div>

              <div className="w-full bg-[#0f0f0f] border border-[#333] rounded-lg p-6 shadow-2xl relative overflow-hidden">
                 <div className="absolute top-0 left-0 w-full h-0.5 bg-cyan-500/50 shadow-[0_0_10px_rgba(6,182,212,0.5)]"></div>
                 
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

                 {errorMessage && (
                    <div className="bg-red-500/10 border border-red-500/20 rounded-lg p-3 flex items-start gap-3 animate-in fade-in slide-in-from-top-2">
                        <AlertCircle className="text-red-500 shrink-0 mt-0.5" size={16} />
                        <div className="flex-1">
                            <p className="text-red-400 text-xs font-bold uppercase tracking-wide">Error de Conexión</p>
                            <p className="text-red-300/70 text-[10px] mt-1 leading-snug break-words">{errorMessage}</p>
                        </div>
                    </div>
                 )}

                 <div className="mt-6 pt-6 border-t border-[#222] text-center">
                    <p className="text-[#777] text-xs mb-2">Empieza gratis con tu cuenta de Google, sin tarjeta</p>
                    <p className="text-[#666] text-[10px] mb-3">Pasa a Pro cuando lo necesites</p>
                    <button
                      onClick={onPurchase}
                      className="text-cyan-400 text-xs font-bold hover:text-cyan-300 hover:underline transition-all uppercase tracking-wide"
                    >
                      Ver Planes y Precios
                    </button>
                 </div>
              </div>
              
              <div className="mt-8 text-[#333] text-[10px] font-mono">
                v1.1.2 | System Online
              </div>
            </div>
        </div>
      </div>
    </div>
  );
};
