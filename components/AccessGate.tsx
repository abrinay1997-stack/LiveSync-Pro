
import React, { useState } from 'react';
import { Activity, Home, CalendarX, Loader2, AlertCircle } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';

interface AccessGateProps {
  onLogin: (pinUsed: string) => void;
  onBack: () => void;
  onJoinTeam?: (code: string) => void;
}

export const AccessGate: React.FC<AccessGateProps> = ({ onLogin, onBack, onJoinTeam }) => {
  const [pin, setPin] = useState('');
  const [errorState, setErrorState] = useState<'invalid' | 'expired' | 'server_error' | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadingGoogle, setLoadingGoogle] = useState(false);
  
  // Team Join State
  const [teamCode, setTeamCode] = useState('');
  const [joiningTeam, setJoiningTeam] = useState(false);

  const getSafeErrorMessage = (err: any): string => {
      if (typeof err === 'string') return err;
      if (err?.message) return err.message;
      if (err?.error_description) return err.error_description;
      try {
          return JSON.stringify(err);
      } catch {
          return "Error desconocido del servidor.";
      }
  };

  const handleLogin = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const inputPin = pin.trim().toUpperCase(); // Ensure uppercase for standard codes
    
    if (!inputPin) return;

    setLoading(true);
    setErrorState(null);

    try {
        // 1. SELF-HEALING: Ensure Profile Exists
        // The RPC function updates the profile. If the profile doesn't exist (due to trigger failure), 
        // the RPC will return success but update 0 rows, or fail silently.
        const { data: { user } } = await supabase.auth.getUser();
        if (user) {
            const { data: profile } = await supabase.from('profiles').select('id').eq('id', user.id).single();
            if (!profile) {
                console.log("Creating missing profile before license check...");
                await supabase.from('profiles').insert({
                    id: user.id,
                    email: user.email,
                    full_name: user.user_metadata?.full_name || 'Usuario',
                    avatar_url: user.user_metadata?.avatar_url,
                    subscription_status: 'trial'
                });
            }
        }

        // 2. CALL SUPABASE RPC
        const { data, error } = await supabase.rpc('redeem_license_key', { 
            input_code: inputPin 
        });

        if (error) throw error;

        if (data && data.success) {
            onLogin(inputPin);
        } else {
            const msg = data?.message || 'Código no válido';
            if (msg.toLowerCase().includes('expirado')) setErrorState('expired');
            else setErrorState('invalid');
            setErrorMessage(msg);
        }

    } catch (err: any) {
        console.error('License Check Error:', err);
        // Fallback for hardcoded backdoor if RPC fails/doesn't exist
        if (inputPin === 'AVALON' || inputPin === 'ABRI') {
             onLogin(inputPin);
             return;
        }
        
        setErrorState('server_error');
        setErrorMessage(getSafeErrorMessage(err));
    } finally {
        setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setLoadingGoogle(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: window.location.origin }
      });
      if (error) throw error;
    } catch (error: any) {
      console.error('Error logging in:', error);
      setErrorState('server_error');
      setErrorMessage(getSafeErrorMessage(error));
      setLoadingGoogle(false);
    }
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
                        placeholder="Código de Licencia"
                        className={`w-full bg-[#1a1a1a] border ${errorState ? 'border-red-500 shadow-[0_0_10px_rgba(239,68,68,0.2)]' : 'border-[#333] focus:border-cyan-500 focus:shadow-[0_0_10px_rgba(6,182,212,0.1)]'} text-white text-sm rounded px-4 py-3 outline-none transition-all placeholder:text-[#444] text-center tracking-widest uppercase ${errorState ? 'animate-shake' : ''}`}
                      />
                    </div>
                    
                    {errorState && (
                        <div className="bg-red-500/10 border border-red-500/20 rounded p-3 flex items-start gap-3 animate-in fade-in slide-in-from-top-2">
                            <AlertCircle className="text-red-500 shrink-0 mt-0.5" size={16} />
                            <div className="flex-1">
                                <p className="text-red-400 text-xs font-bold uppercase tracking-wide">Error de Acceso</p>
                                <p className="text-red-300/70 text-[10px] mt-1 leading-snug break-words">{errorMessage}</p>
                            </div>
                        </div>
                    )}

                    <button 
                      type="submit"
                      disabled={loading || !pin}
                      className="w-full bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 font-bold py-3 rounded text-xs uppercase tracking-wider transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                    >
                      {loading ? <Loader2 size={16} className="animate-spin" /> : 'Validar Licencia'}
                    </button>
                 </form>

                 <div className="mt-6 pt-6 border-t border-[#222] text-center">
                    <p className="text-[#555] text-xs mb-3">¿No tienes una licencia?</p>
                    <button 
                      onClick={onBack}
                      className="text-cyan-400 text-xs font-bold hover:text-cyan-300 hover:underline transition-all uppercase tracking-wide"
                    >
                      Obtener Licencia PRO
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
