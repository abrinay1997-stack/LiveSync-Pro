import React from 'react';
import { LOGO_URL, onLogoError } from '../../lib/brand';
import { Grid, HelpCircle, Trash2, ArrowLeft, LogOut, Menu, X, Cloud, Users, Zap } from 'lucide-react';
import { HelpTopicKey } from '../HelpSystem';
import { UserProfile } from '../../types';

interface AppHeaderProps {
  activeProjectId: string | null;
  activeProject: { name: string; client?: string } | null;
  currentUser: UserProfile | null;
  view: 'input' | 'results';
  mobileMenuOpen: boolean;
  onBackToHub: () => void;
  onShowDirectory: () => void;
  onOpenHelp: (topic: HelpTopicKey) => void;
  onResetConfig: () => void;
  onBackToInput: () => void;
  onLogout: () => void;
  onToggleMobileMenu: () => void;
  /** Plan Gratis: distintivo "GRATIS" con botón "Mejorar a Pro". */
  isFree?: boolean;
  onUpgrade?: () => void;
}

export const AppHeader: React.FC<AppHeaderProps> = ({
  activeProjectId,
  activeProject,
  currentUser,
  view,
  mobileMenuOpen,
  onBackToHub,
  onShowDirectory,
  onOpenHelp,
  onResetConfig,
  onBackToInput,
  onLogout,
  onToggleMobileMenu,
  isFree = false,
  onUpgrade,
}) => {
  return (
    <header className="sticky top-0 z-50 backdrop-blur-2xl bg-slate-950/60 border-b border-white/5 shadow-2xl">
      <div className="max-w-7xl mx-auto px-4 md:px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3 md:gap-4">

          {!activeProjectId ? (
            // --- VISTA HUB (Branding Completo) ---
            <>
              <div className="relative w-8 h-8 md:w-10 md:h-10 group cursor-pointer" onClick={onBackToHub}>
                <img
                  alt="Logo"
                  className="relative w-full h-full object-contain brightness-125 drop-shadow-[0_0_15px_rgba(6,182,212,0.8)]"
                  src={LOGO_URL}
                  onError={onLogoError}
                />
              </div>
              <div>
                <h1 className="text-lg md:text-2xl font-bold text-white tracking-tight leading-none">
                  LiveSync <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-purple-400">Pro</span>
                </h1>
                <p className="text-[8px] md:text-[9px] text-slate-400 font-bold tracking-[0.2em] uppercase mt-1">Project Hub</p>
              </div>
            </>
          ) : (
            // --- VISTA PROYECTO (Minimalista) ---
            <>
              <button
                onClick={onBackToHub}
                className="mr-2 p-2 rounded-lg bg-slate-800 text-slate-400 hover:text-white hover:bg-slate-700 transition-all border border-white/10"
                title="Volver al Hub de Proyectos"
              >
                <Grid size={18} />
              </button>
              <div>
                <h1 className="text-lg md:text-xl font-bold text-white tracking-tight leading-none flex items-center gap-2">
                  {activeProject?.name}
                </h1>
                <div className="flex items-center gap-2 mt-1">
                  {activeProject?.client && (
                    <span className="text-[9px] text-slate-500 font-bold uppercase tracking-widest">
                      {activeProject.client}
                    </span>
                  )}
                  {currentUser && (
                    <span className="px-1.5 py-0.5 rounded-full bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 text-[8px] flex items-center gap-1" title="Cloud Sync">
                      <Cloud size={8}/>
                    </span>
                  )}
                  {currentUser?.team_id && (
                    <span className="px-1.5 py-0.5 rounded-full bg-purple-500/10 text-purple-400 border border-purple-500/20 text-[8px] flex items-center gap-1" title="Team Project">
                      <Users size={8}/>
                    </span>
                  )}
                </div>
              </div>
            </>
          )}

        </div>

        <div className="flex items-center gap-3 md:gap-4">
          {isFree && (
            <div className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 p-1 pl-2">
              <span className="text-[9px] font-bold tracking-[0.2em] text-slate-300" title="Plan Gratis">GRATIS</span>
              {onUpgrade && (
                <button
                  onClick={onUpgrade}
                  className="flex items-center gap-1 rounded-lg bg-gradient-to-r from-cyan-500 to-purple-600 px-2 py-1 md:px-2.5 text-[10px] font-bold text-white hover:from-cyan-400 hover:to-purple-500 transition-colors"
                >
                  <Zap size={12} /> <span className="hidden sm:inline">Mejorar a Pro</span><span className="sm:hidden">Pro</span>
                </button>
              )}
            </div>
          )}
          <button
            onClick={onShowDirectory}
            className="hidden md:flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-slate-400 hover:text-cyan-400 transition-colors border border-transparent hover:border-cyan-500/20 hover:bg-cyan-500/10 px-3 py-2 rounded-lg"
          >
            <Users size={16} /> Directorio
          </button>
          <button
            onClick={() => onOpenHelp('ENV_BASIC')}
            className="hidden md:flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-slate-400 hover:text-cyan-400 transition-colors"
          >
            <HelpCircle size={16} /> Ayuda
          </button>

          {activeProjectId && view === 'input' && (
            <button
              onClick={onResetConfig}
              className="p-2 md:p-2.5 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-all border border-transparent"
              title="Reiniciar Configuración"
            >
              <Trash2 size={18} />
            </button>
          )}
          {activeProjectId && view === 'results' && (
            <button
              onClick={onBackToInput}
              className="bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white border border-white/10 hover:border-white/20 px-3 py-2 md:px-5 md:py-2.5 rounded-xl transition-all text-[10px] md:text-xs font-bold uppercase tracking-wider flex items-center gap-2 backdrop-blur-md"
            >
              <ArrowLeft size={14} /> <span className="hidden md:inline">Configure</span>
            </button>
          )}

          <button
            onClick={onLogout}
            className="hidden md:flex p-2 md:p-2.5 rounded-xl text-slate-400 hover:text-red-400 hover:bg-red-500/10 transition-all border border-transparent hover:border-red-500/20"
            title="Cerrar Sesión"
          >
            <LogOut size={18} />
          </button>
          <button
            onClick={onToggleMobileMenu}
            className="md:hidden p-2 text-slate-400 hover:text-white transition-colors"
          >
            {mobileMenuOpen ? <X size={24} /> : <Menu size={24} />}
          </button>
        </div>
      </div>
    </header>
  );
};