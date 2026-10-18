import React from 'react';
import { Grid, Users, HelpCircle, LogOut, CreditCard } from 'lucide-react';

interface MobileMenuProps {
  isOpen: boolean;
  onBackToHub: () => void;
  onShowDirectory: () => void;
  onOpenHelp: () => void;
  onLogout: () => void;
  onClose: () => void;
  /** Planes y licencia (canje, código de equipo, pago). */
  onShowPlans?: () => void;
  isFree?: boolean;
}

export const MobileMenu: React.FC<MobileMenuProps> = ({
  isOpen,
  onBackToHub,
  onShowDirectory,
  onOpenHelp,
  onLogout,
  onClose,
  onShowPlans,
  isFree = false,
}) => {
  if (!isOpen) return null;

  const handleAction = (action: () => void) => {
    action();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[45] bg-slate-950/95 backdrop-blur-xl pt-24 px-6 md:hidden flex flex-col gap-6 animate-in slide-in-from-top-10 duration-300">
      <button
        onClick={() => handleAction(onBackToHub)}
        className="flex items-center gap-4 text-lg font-bold text-slate-300 p-4 rounded-xl bg-white/5 border border-white/5"
      >
        <Grid size={20} className="text-slate-400"/> Proyectos
      </button>
      <button
        onClick={() => handleAction(onShowDirectory)}
        className="flex items-center gap-4 text-lg font-bold text-slate-300 p-4 rounded-xl bg-white/5 border border-white/5"
      >
        <Users size={20} className="text-cyan-400"/> Directorio
      </button>
      <button
        onClick={() => handleAction(onOpenHelp)}
        className="flex items-center gap-4 text-lg font-bold text-slate-300 p-4 rounded-xl bg-white/5 border border-white/5"
      >
        <HelpCircle size={20} className="text-cyan-400"/> Ayuda
      </button>
      {onShowPlans && (
        <button
          onClick={() => handleAction(onShowPlans)}
          className="flex items-center gap-4 text-lg font-bold text-slate-300 p-4 rounded-xl bg-white/5 border border-white/5"
        >
          <CreditCard size={20} className="text-purple-400"/> Planes{isFree ? ' · Gratis' : ''}
        </button>
      )}
      <button
        onClick={onLogout}
        className="flex items-center gap-4 text-lg font-bold text-red-400 p-4 rounded-xl bg-red-500/10 border border-red-500/20 mt-auto mb-10"
      >
        <LogOut size={20}/> Cerrar Sesión
      </button>
    </div>
  );
};