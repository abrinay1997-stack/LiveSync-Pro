
import React, { useState, useEffect } from 'react';
import { Project, AppState, UserProfile, PlanFeatures } from '../types';
import { CORPORATE_SEATS, annualPerMonth, canCreateProject, formatUsd, priceLabel, type UpgradeReason } from '../lib/plan';
import { IntervalToggle } from './billing/IntervalToggle';
import type { BillingInterval } from '../lib/api';
import { FolderOpen, Plus, Trash2, Calendar, MapPin, Speaker, Mic2, Search, Edit2, Copy, MoreVertical, Layout, Box, AlertTriangle, RefreshCw, Loader2, Users, Crown, LogOut, Lock, Star, ShieldCheck, UserMinus, Globe, Unlock, AlertOctagon, CreditCard, Settings } from 'lucide-react';
import { useStripe } from '../hooks/useStripe';

interface ProjectHubProps {
  projects: Project[];
  onOpenProject: (id: string) => void;
  onCreateProject: (name: string, client: string, isTeamProject: boolean) => void | Promise<unknown>;
  onDeleteProject: (id: string) => void;
  onRenameProject: (id: string, newName: string) => void;
  onDuplicateProject: (project: Project) => void;
  onTogglePrivacy?: (project: Project) => void;
  isLoading?: boolean;
  onRefresh?: () => void;
  currentUser?: UserProfile | null;
  onJoinTeam?: (code: string) => void;
  onCreateTeam?: () => void;
  onLeaveTeam?: () => void;
  onDissolveTeam?: () => void;
  onRefreshTeamMembers?: () => void;
  teamMembers?: any[];
  onKickMember?: (id: string) => void;
  /** Funciones del plan (límite de proyectos en la nube). Sin ellas no se aplica límite en la UI. */
  features?: PlanFeatures;
  /** Proyectos propios actuales (los del equipo creados por otros no cuentan). */
  ownProjects?: number;
  onRequireUpgrade?: (reason: UpgradeReason) => void;
}

export const ProjectHub: React.FC<ProjectHubProps> = ({
  projects,
  onOpenProject,
  onCreateProject,
  onDeleteProject,
  onRenameProject,
  onDuplicateProject,
  onTogglePrivacy,
  isLoading = false,
  onRefresh,
  currentUser,
  onCreateTeam,
  onLeaveTeam,
  onDissolveTeam,
  onRefreshTeamMembers,
  onJoinTeam,
  teamMembers = [],
  onKickMember,
  features,
  ownProjects = 0,
  onRequireUpgrade
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
  const [newClientName, setNewClientName] = useState('');
  const [isTeamProject, setIsTeamProject] = useState(false); // Checkbox state
  const [renamingProject, setRenamingProject] = useState<Project | null>(null);
  const [renameName, setRenameName] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [showTeamManagement, setShowTeamManagement] = useState(false);

  const [showLeaveWarning, setShowLeaveWarning] = useState(false);
  const [showDissolveWarning, setShowDissolveWarning] = useState(false);

  // Stripe hook for upgrades
  const { createCheckout, openCustomerPortal, loading: stripeLoading, error: stripeError } = useStripe();
  const [corporateInterval, setCorporateInterval] = useState<BillingInterval>('month');

  // Handle corporate upgrade via Stripe
  const handleCorporateUpgrade = async () => {
    if (!currentUser) return;
    await createCheckout('corporate', corporateInterval);
  };

  // Handle opening Stripe portal for subscription management
  const handleManageSubscription = async () => {
    if (!currentUser) return;
    await openCustomerPortal();
  };

  // Límite de proyectos del plan Gratis: crear el 4.º abre el paywall antes de crear nada.
  const projectLimit = features?.cloud_projects_limit ?? null;
  const atProjectLimit = !!features && !canCreateProject(features, ownProjects);
  const startCreating = () => {
    if (atProjectLimit) {
      onRequireUpgrade?.('projects');
      return;
    }
    setIsCreating(true);
  };

  // Filter projects
  const filteredProjects = projects.filter(p => 
    p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    p.client?.toLowerCase().includes(searchTerm.toLowerCase())
  ).sort((a, b) => b.lastModified - a.lastModified);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (newProjectName.trim()) {
      onCreateProject(newProjectName, newClientName, isTeamProject);
      setIsCreating(false);
      setNewProjectName('');
      setNewClientName('');
      setIsTeamProject(false);
    }
  };

  const handleCreateTeamClick = () => {
      const tier = currentUser?.subscription_tier?.toLowerCase() || '';
      const isCorporate = tier === 'corporate';
      if (isCorporate) {
          if (onCreateTeam) onCreateTeam();
      } else {
          setShowUpgradeModal(true);
      }
  };

  const formatDate = (ts: number) => {
    return new Date(ts).toLocaleDateString(undefined, { 
      month: 'short', day: 'numeric', year: 'numeric' 
    });
  };

  const startRenaming = (project: Project) => {
    setRenamingProject(project);
    setRenameName(project.name);
  };

  const handleRenameSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (renamingProject && renameName.trim()) {
      onRenameProject(renamingProject.id, renameName.trim());
      setRenamingProject(null);
      setRenameName('');
    }
  };

  const handleDeleteConfirm = () => {
    if (deletingId) {
      onDeleteProject(deletingId);
      setDeletingId(null);
    }
  };

  const handleLeaveConfirm = () => {
      if (onLeaveTeam) {
          onLeaveTeam();
          setShowLeaveWarning(false);
          setShowTeamManagement(false);
      }
  };

  const handleDissolveConfirm = () => {
      if (onDissolveTeam) {
          onDissolveTeam();
          setShowDissolveWarning(false);
          setShowTeamManagement(false);
      }
  };

  return (
    <div className="min-h-screen pt-24 pb-12 px-4 md:px-8 max-w-7xl mx-auto animate-in fade-in duration-500">
       
       {/* HEADER & TEAM STATUS */}
       <div className="flex flex-col lg:flex-row justify-between items-start lg:items-end mb-10 gap-6">
          <div className="w-full lg:w-auto">
              <h1 className="text-4xl md:text-5xl font-bold text-white tracking-tight mb-2">
                Project <span className="text-cyan-400">Hub</span>
              </h1>

              {/* CUPO DE PROYECTOS (plan Gratis) */}
              {projectLimit !== null && (
                  <div className="mt-2 flex flex-wrap items-center gap-3" aria-live="polite">
                      <div className="flex items-center gap-2 bg-white/5 border border-white/10 rounded-lg px-3 py-1.5">
                          <span className={`text-xs font-bold font-mono ${atProjectLimit ? 'text-amber-300' : 'text-slate-200'}`}>
                              {ownProjects}/{projectLimit} proyectos
                          </span>
                          <div className="w-16 h-1.5 bg-black/50 rounded-full overflow-hidden" aria-hidden="true">
                              <div
                                  className={`h-full rounded-full ${atProjectLimit ? 'bg-amber-400' : 'bg-cyan-400'}`}
                                  style={{ width: `${Math.min(100, (ownProjects / Math.max(1, projectLimit)) * 100)}%` }}
                              />
                          </div>
                          <span className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">Plan Gratis</span>
                      </div>
                      {atProjectLimit && onRequireUpgrade && (
                          <button onClick={() => onRequireUpgrade('projects')} className="text-xs text-cyan-400 hover:text-cyan-300 hover:underline font-bold">
                              Proyectos ilimitados con Pro
                          </button>
                      )}
                  </div>
              )}
              
              {/* TEAM STATUS WIDGET */}
              {currentUser && (
                  <div className="mt-4 flex items-center gap-3">
                      {currentUser.team_id ? (
                          <div className="bg-purple-500/10 border border-purple-500/20 rounded-lg px-4 py-2 flex items-center gap-4">
                              <div className="flex items-center gap-2">
                                  {currentUser.role === 'owner' ? <Crown size={16} className="text-yellow-400"/> : <Users size={16} className="text-purple-400"/>}
                                  <span className="text-xs font-bold text-purple-300 uppercase tracking-wider">
                                      Equipo: <span className="text-white">{currentUser.team_name || 'Mi equipo'}</span>
                                  </span>
                              </div>
                              <div className="h-4 w-px bg-white/10"></div>
                              
                              {/* Manage Button for Owner, ID for Member */}
                              {currentUser.role === 'owner' ? (
                                  <button
                                    onClick={() => {
                                        onRefreshTeamMembers?.();
                                        setShowTeamManagement(true);
                                    }}
                                    className="text-[10px] font-bold uppercase text-purple-400 hover:text-white transition-colors flex items-center gap-2"
                                  >
                                      <Users size={14}/> Gestionar ({teamMembers.length}/{currentUser.team_max_members ?? 10})
                                  </button>
                              ) : (
                                  <span className="text-[10px] text-purple-300 font-bold uppercase">
                                      Miembro
                                  </span>
                              )}
                              
                              {onLeaveTeam && currentUser.role !== 'owner' && (
                                  <button
                                    onClick={() => setShowLeaveWarning(true)}
                                    className="text-slate-500 hover:text-red-400 transition-colors ml-2 border-l border-white/10 pl-3"
                                    title="Salir del Equipo"
                                  >
                                      <LogOut size={14}/>
                                  </button>
                              )}
                          </div>
                      ) : (
                          <div className="flex gap-2">
                              <button onClick={handleCreateTeamClick} className="bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 text-[10px] font-bold uppercase tracking-wider px-3 py-2 rounded-lg transition-all flex items-center gap-2 group">
                                  <Users size={14} className="group-hover:text-cyan-400 transition-colors"/> Crear Equipo
                              </button>
                              
                              {onJoinTeam && (
                                  <button 
                                    onClick={() => {
                                        const code = prompt("Introduce el código del equipo:");
                                        if (code) onJoinTeam(code);
                                    }}
                                    className="bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 text-[10px] font-bold uppercase tracking-wider px-3 py-2 rounded-lg transition-all"
                                  >
                                      Unirse
                                  </button>
                              )}
                          </div>
                      )}

                      {/* Subscription Management for Stripe Users */}
                      {!!currentUser.has_stripe_customer && (
                          <button
                            onClick={handleManageSubscription}
                            disabled={stripeLoading}
                            className="bg-emerald-500/10 border border-emerald-500/20 rounded-lg px-4 py-2 flex items-center gap-2 hover:bg-emerald-500/20 transition-all"
                          >
                            {stripeLoading ? (
                              <Loader2 size={14} className="animate-spin text-emerald-400" />
                            ) : (
                              <Settings size={14} className="text-emerald-400" />
                            )}
                            <span className="text-xs font-bold text-emerald-300 uppercase tracking-wider">
                              Gestionar Suscripción
                            </span>
                          </button>
                      )}
                  </div>
              )}
          </div>
          
          <div className="flex items-center gap-3 w-full lg:w-auto">
             <div className="relative flex-1 lg:w-64">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" size={16} />
                <input 
                  type="text" 
                  placeholder="Buscar proyecto..." 
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full bg-slate-900/50 border border-white/10 rounded-xl pl-10 pr-4 py-3 text-sm focus:border-cyan-500/50 outline-none text-white transition-all"
                />
             </div>
             
             {onRefresh && (
                 <button 
                    onClick={onRefresh}
                    disabled={isLoading}
                    className="bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 p-3 rounded-xl transition-all"
                    title="Sincronizar Nube"
                 >
                    <RefreshCw size={18} className={isLoading ? 'animate-spin' : ''} />
                 </button>
             )}

             <button 
                onClick={startCreating}
                className="bg-cyan-500 hover:bg-cyan-400 text-black font-bold px-6 py-3 rounded-xl flex items-center gap-2 transition-all shadow-lg shadow-cyan-500/20 hover:shadow-cyan-500/40"
                title={atProjectLimit ? `Límite de ${projectLimit} proyectos del plan Gratis` : 'Nuevo proyecto'}
                aria-label="Nuevo Proyecto"
             >
                {atProjectLimit ? <Lock size={18} /> : <Plus size={18} />} <span className="hidden md:inline">Nuevo Proyecto</span>
             </button>
          </div>
       </div>

       {/* TEAM MANAGEMENT MODAL */}
       {showTeamManagement && currentUser?.role === 'owner' && (
           <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
               <div className="bg-slate-900 border border-white/10 rounded-2xl p-8 w-full max-w-lg shadow-2xl relative animate-in zoom-in-95 duration-200">
                   <button onClick={() => setShowTeamManagement(false)} className="absolute top-4 right-4 text-slate-500 hover:text-white"><Plus size={24} className="rotate-45" /></button>
                   <h2 className="text-xl font-bold text-white mb-1">Gestión de Equipo</h2>
                   <p className="text-slate-400 text-xs mb-6">Código de invitación: <span className="text-purple-400 font-mono font-bold select-all">{currentUser.team_join_code || '—'}</span>
                     {currentUser.team_join_code && (
                       <button onClick={() => navigator.clipboard.writeText(currentUser.team_join_code || '')} className="ml-2 text-[10px] uppercase font-bold text-purple-300 hover:text-white">Copiar</button>
                     )}
                   </p>
                   
                   <div className="space-y-3 mb-6 max-h-60 overflow-y-auto pr-2 custom-scrollbar">
                       {teamMembers.map(member => (
                           <div key={member.id} className="flex justify-between items-center bg-white/5 p-3 rounded-xl border border-white/5">
                               <div className="flex items-center gap-3">
                                   <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs ${member.role === 'owner' ? 'bg-yellow-500/20 text-yellow-400' : 'bg-slate-700 text-slate-300'}`}>
                                       {member.email.charAt(0).toUpperCase()}
                                   </div>
                                   <div>
                                       <div className="text-sm font-bold text-white">{member.email}</div>
                                       <div className="text-[10px] text-slate-500 uppercase">{member.role}</div>
                                   </div>
                               </div>
                               
                               {/* CRITICAL FIX: Always show Kick button if I am Owner and target is NOT me */}
                               {currentUser.id !== member.id && (
                                   <button 
                                       onClick={() => onKickMember && onKickMember(member.id)}
                                       className="p-2 bg-red-500/10 hover:bg-red-500/20 text-red-400 hover:text-red-300 rounded-lg transition-all border border-red-500/20"
                                       title="Eliminar del equipo"
                                   >
                                       <UserMinus size={16}/>
                                   </button>
                               )}
                           </div>
                       ))}
                   </div>
                   
                   <div className="bg-purple-500/10 border border-purple-500/20 p-4 rounded-xl text-[10px] text-purple-200 flex gap-3 mb-4">
                       <Users size={16} className="shrink-0 text-purple-400"/>
                       <p>Comparte el código de invitación con tus técnicos. Tienes {Math.max(0, (currentUser.team_max_members ?? 10) - teamMembers.length)} licencias disponibles.</p>
                   </div>

                   {/* DISSOLVE TEAM BUTTON - Only for owners */}
                   {onDissolveTeam && (
                       <button
                           onClick={() => {
                               setShowTeamManagement(false);
                               setShowDissolveWarning(true);
                           }}
                           className="w-full py-3 bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-red-400 hover:text-red-300 rounded-xl transition-all flex items-center justify-center gap-2 font-bold text-sm"
                       >
                           <AlertOctagon size={18}/>
                           Disolver Equipo Permanentemente
                       </button>
                   )}
               </div>
           </div>
       )}

       {/* CREATE MODAL OVERLAY */}
       {isCreating && (
          <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
             <div className="bg-slate-900 border border-white/10 rounded-2xl p-8 w-full max-w-md shadow-2xl relative animate-in zoom-in-95 duration-200">
                 <button onClick={() => setIsCreating(false)} className="absolute top-4 right-4 text-slate-500 hover:text-white"><Plus size={24} className="rotate-45" /></button>
                 
                 <h2 className="text-2xl font-bold text-white mb-1">Crear Nuevo Proyecto</h2>
                 <p className="text-xs text-slate-500 mb-6">Solo necesitamos dos datos. Después elegirás cómo configurarlo: manualmente o con asistencia de IA.</p>
                 <form onSubmit={handleCreate} className="space-y-4">
                    <div>
                        <label htmlFor="new-project-client" className="text-xs uppercase font-bold text-slate-500 mb-2 block">Cliente (opcional)</label>
                        <input 
                           id="new-project-client"
                           autoFocus
                           type="text" 
                           value={newClientName}
                           onChange={e => setNewClientName(e.target.value)}
                           placeholder="Ej: Live Nation"
                           className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-white outline-none focus:border-cyan-500/50"
                        />
                    </div>
                    <div>
                        <label htmlFor="new-project-name" className="text-xs uppercase font-bold text-slate-500 mb-2 block">Nombre del proyecto</label>
                        <input 
                           id="new-project-name"
                           type="text" 
                           value={newProjectName}
                           onChange={e => setNewProjectName(e.target.value)}
                           placeholder="Ej: Festival Estéreo Picnic 2025"
                           className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-white outline-none focus:border-cyan-500/50"
                        />
                    </div>

                    {/* SHARED PROJECT TOGGLE (Only if in a team) */}
                    {currentUser?.team_id && (
                        <div className="flex items-center gap-3 bg-purple-500/10 border border-purple-500/20 p-3 rounded-xl cursor-pointer" onClick={() => setIsTeamProject(!isTeamProject)}>
                            <div className={`w-5 h-5 rounded border flex items-center justify-center transition-all ${isTeamProject ? 'bg-purple-500 border-purple-500' : 'border-slate-600'}`}>
                                {isTeamProject && <Users size={12} className="text-white"/>}
                            </div>
                            <div>
                                <span className="text-sm font-bold text-purple-200 block">Compartir con el Equipo</span>
                                <span className="text-[10px] text-purple-300/60 block">Visible para todos los miembros de {currentUser.team_name || 'tu equipo'}</span>
                            </div>
                        </div>
                    )}

                    <div className="pt-4 flex gap-3">
                        <button type="button" onClick={() => setIsCreating(false)} className="flex-1 py-3 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 font-bold transition-colors">Cancelar</button>
                        <button type="submit" disabled={!newProjectName.trim()} className="flex-1 py-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-black font-bold transition-colors disabled:opacity-50 disabled:cursor-not-allowed">Crear y continuar</button>
                    </div>
                 </form>
             </div>
          </div>
       )}

       {/* UPGRADE MODAL */}
       {showUpgradeModal && (
          <div className="fixed inset-0 z-[60] bg-black/90 backdrop-blur-md flex items-center justify-center p-4">
             <div className="bg-[#0f172a] border border-cyan-500/30 rounded-3xl p-8 w-full max-w-lg shadow-[0_0_50px_rgba(6,182,212,0.15)] relative animate-in zoom-in-95 duration-300">
                 <button onClick={() => setShowUpgradeModal(false)} className="absolute top-4 right-4 text-slate-500 hover:text-white p-2 hover:bg-white/10 rounded-full transition-colors"><Plus size={24} className="rotate-45" /></button>
                 
                 <div className="flex flex-col items-center text-center">
                     <div className="w-16 h-16 bg-cyan-500/10 rounded-2xl flex items-center justify-center mb-6 border border-cyan-500/20 shadow-lg">
                         <Lock size={32} className="text-cyan-400" />
                     </div>
                     
                     <h2 className="text-2xl md:text-3xl font-bold text-white mb-2 tracking-tight">Acceso Restringido</h2>
                     <p className="text-slate-400 text-sm mb-8 leading-relaxed max-w-sm">
                         La función de <strong>Crear Equipos</strong> es exclusiva del plan <span className="text-cyan-400 font-bold">Corporativo PRO</span>.
                     </p>

                     <div className="bg-slate-900/50 border border-white/5 rounded-xl p-6 w-full mb-8 text-left space-y-4">
                         <div className="flex items-start gap-4">
                             <div className="p-2 bg-purple-500/10 rounded-lg text-purple-400 mt-1"><Users size={18}/></div>
                             <div>
                                 <h4 className="text-white font-bold text-sm">Invita a tu Equipo</h4>
                                 <p className="text-[11px] text-slate-500 leading-snug">Hasta {CORPORATE_SEATS} personas (contigo incluido) para tus ingenieros y técnicos.</p>
                             </div>
                         </div>
                     </div>

                     <div className="w-full flex flex-col gap-3">
                         <IntervalToggle value={corporateInterval} onChange={setCorporateInterval} />
                         <div className="text-xs text-center text-cyan-400 font-bold uppercase tracking-widest mb-1 flex items-center justify-center gap-2">
                             <Star size={12} className="fill-cyan-400"/> {priceLabel('corporate', corporateInterval)}
                             {corporateInterval === 'year' && <span className="normal-case tracking-normal font-normal text-slate-400">(≈ {formatUsd(annualPerMonth('corporate'))} USD/mes)</span>}
                         </div>
                         {stripeError && (
                           <div className="bg-red-500/10 border border-red-500/20 rounded-lg p-2 mb-2">
                             <p className="text-xs text-red-400 text-center">{stripeError.message}</p>
                           </div>
                         )}
                         <button
                           onClick={handleCorporateUpgrade}
                           disabled={stripeLoading}
                           className="w-full py-3.5 bg-gradient-to-r from-purple-600 to-cyan-500 hover:from-purple-500 hover:to-cyan-400
                                      text-white font-bold text-sm rounded-xl transition-all duration-300
                                      shadow-[0_0_20px_rgba(168,85,247,0.3)] hover:shadow-[0_0_30px_rgba(168,85,247,0.5)]
                                      flex items-center justify-center gap-2 disabled:opacity-50"
                         >
                           {stripeLoading ? (
                             <Loader2 size={18} className="animate-spin" />
                           ) : (
                             <CreditCard size={18} />
                           )}
                           Upgrade a Corporativo PRO
                         </button>
                         <p className="text-[9px] text-slate-500 text-center">
                           Pago seguro con tarjeta vía Stripe
                         </p>

                         <button
                            onClick={() => setShowUpgradeModal(false)}
                            className="text-slate-500 hover:text-white text-xs font-bold uppercase tracking-widest py-2 mt-2"
                         >
                             Quizás después
                         </button>
                     </div>
                 </div>
             </div>
          </div>
       )}

       {/* RENAME MODAL OVERLAY */}
       {renamingProject && (
          <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
             <div className="bg-slate-900 border border-white/10 rounded-2xl p-8 w-full max-w-md shadow-2xl relative animate-in zoom-in-95 duration-200">
                 <button onClick={() => setRenamingProject(null)} className="absolute top-4 right-4 text-slate-500 hover:text-white"><Plus size={24} className="rotate-45" /></button>
                 
                 <h2 className="text-2xl font-bold text-white mb-6">Renombrar Proyecto</h2>
                 <form onSubmit={handleRenameSubmit} className="space-y-4">
                    <div>
                        <label className="text-xs uppercase font-bold text-slate-500 mb-2 block">Nuevo Nombre</label>
                        <input 
                           autoFocus
                           type="text" 
                           value={renameName}
                           onChange={e => setRenameName(e.target.value)}
                           placeholder="Nombre del proyecto"
                           className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-white outline-none focus:border-cyan-500/50"
                        />
                    </div>
                    <div className="pt-4 flex gap-3">
                        <button type="button" onClick={() => setRenamingProject(null)} className="flex-1 py-3 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 font-bold transition-colors">Cancelar</button>
                        <button type="submit" disabled={!renameName.trim()} className="flex-1 py-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-black font-bold transition-colors disabled:opacity-50 disabled:cursor-not-allowed">Guardar</button>
                    </div>
                 </form>
             </div>
          </div>
       )}

       {/* DELETE CONFIRMATION MODAL */}
       {deletingId && (
          <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
             <div className="bg-slate-900 border border-red-500/30 rounded-2xl p-8 w-full max-w-md shadow-2xl relative animate-in zoom-in-95 duration-200">
                 <div className="flex flex-col items-center text-center">
                     <div className="w-16 h-16 bg-red-500/10 rounded-full flex items-center justify-center mb-4 border border-red-500/20">
                         <AlertTriangle size={32} className="text-red-500" />
                     </div>
                     <h2 className="text-2xl font-bold text-white mb-2">¿Eliminar Proyecto?</h2>
                     <p className="text-slate-400 text-sm mb-6 leading-relaxed">
                         Esta acción eliminará permanentemente el proyecto y todos sus cálculos. <br/>
                         <span className="text-red-400 font-bold">Esta acción no se puede deshacer.</span>
                     </p>
                     
                     <div className="flex gap-3 w-full">
                        <button 
                            onClick={() => setDeletingId(null)} 
                            className="flex-1 py-3 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 font-bold transition-colors"
                        >
                            Cancelar
                        </button>
                        <button 
                            onClick={handleDeleteConfirm} 
                            className="flex-1 py-3 rounded-xl bg-red-500 hover:bg-red-600 text-white font-bold transition-colors shadow-lg shadow-red-900/20"
                        >
                            Eliminar Definitivamente
                        </button>
                    </div>
                 </div>
             </div>
          </div>
       )}

       {/* LEAVE TEAM WARNING MODAL (NEW) */}
       {showLeaveWarning && (
          <div className="fixed inset-0 z-[60] bg-black/90 backdrop-blur-md flex items-center justify-center p-4">
             <div className="bg-[#0f172a] border border-red-500/40 rounded-3xl p-8 w-full max-w-md shadow-[0_0_50px_rgba(239,68,68,0.2)] relative animate-in zoom-in-95 duration-300">
                 
                 <div className="flex flex-col items-center text-center">
                     <div className="w-16 h-16 bg-red-500/10 rounded-2xl flex items-center justify-center mb-6 border border-red-500/20 shadow-lg animate-pulse">
                         <AlertOctagon size={32} className="text-red-500" />
                     </div>
                     
                     <h2 className="text-2xl font-bold text-white mb-2 tracking-tight">¿Salir del Equipo?</h2>
                     <p className="text-slate-300 text-sm mb-6 leading-relaxed">
                         <strong className="text-red-400">ADVERTENCIA:</strong> Al salir del equipo, perderás inmediatamente el acceso a la licencia Corporativa.
                         <br/><br/>
                         Tu cuenta volverá al estado "Expirado" y tendrás que adquirir una licencia individual para usar la plataforma.
                     </p>

                     <div className="flex gap-3 w-full">
                         <button 
                            onClick={() => setShowLeaveWarning(false)}
                            className="flex-1 py-3 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 font-bold transition-colors"
                         >
                             Cancelar
                         </button>
                         <button 
                            onClick={handleLeaveConfirm}
                            className="flex-1 py-3 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold transition-colors shadow-lg shadow-red-900/40"
                         >
                             Sí, Salir y Perder Acceso
                         </button>
                     </div>
                 </div>
             </div>
          </div>
       )}

       {/* DISSOLVE TEAM WARNING MODAL */}
       {showDissolveWarning && (
          <div className="fixed inset-0 z-[60] bg-black/90 backdrop-blur-md flex items-center justify-center p-4">
             <div className="bg-[#0f172a] border border-red-500/40 rounded-3xl p-8 w-full max-w-md shadow-[0_0_50px_rgba(239,68,68,0.2)] relative animate-in zoom-in-95 duration-300">

                 <div className="flex flex-col items-center text-center">
                     <div className="w-16 h-16 bg-red-500/10 rounded-2xl flex items-center justify-center mb-6 border border-red-500/20 shadow-lg animate-pulse">
                         <AlertOctagon size={32} className="text-red-500" />
                     </div>

                     <h2 className="text-2xl font-bold text-white mb-2 tracking-tight">¿Disolver el Equipo?</h2>
                     <p className="text-slate-300 text-sm mb-6 leading-relaxed">
                         Esta acción es <strong className="text-red-400">irreversible</strong> y tendrá los siguientes efectos:
                     </p>

                     <ul className="text-left text-slate-300 text-sm mb-6 space-y-2 w-full">
                         <li className="flex items-start gap-2">
                             <AlertOctagon size={16} className="text-red-400 mt-0.5 flex-shrink-0" />
                             <span>Todos los miembros serán expulsados (perderán acceso)</span>
                         </li>
                         <li className="flex items-start gap-2">
                             <AlertOctagon size={16} className="text-red-400 mt-0.5 flex-shrink-0" />
                             <span>Los proyectos compartidos volverán a ser privados</span>
                         </li>
                         <li className="flex items-start gap-2">
                             <AlertOctagon size={16} className="text-red-400 mt-0.5 flex-shrink-0" />
                             <span>El equipo será eliminado permanentemente</span>
                         </li>
                         <li className="flex items-start gap-2">
                             <ShieldCheck size={16} className="text-green-400 mt-0.5 flex-shrink-0" />
                             <span className="text-green-300">TÚ mantendrás tu licencia corporativa activa</span>
                         </li>
                     </ul>

                     <div className="flex gap-3 w-full">
                         <button
                            onClick={() => setShowDissolveWarning(false)}
                            className="flex-1 py-3 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 font-bold transition-colors"
                         >
                             Cancelar
                         </button>
                         <button
                            onClick={handleDissolveConfirm}
                            className="flex-1 py-3 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold transition-colors shadow-lg shadow-red-900/40"
                         >
                             Sí, Disolver Equipo
                         </button>
                     </div>
                 </div>
             </div>
          </div>
       )}

       {/* PROJECTS GRID */}
       {isLoading && projects.length === 0 ? (
           <div className="flex flex-col items-center justify-center py-20 text-slate-500">
               <Loader2 size={40} className="animate-spin mb-4 text-cyan-500" />
               <p>Sincronizando con la nube...</p>
           </div>
       ) : projects.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 border-2 border-dashed border-white/5 rounded-3xl bg-white/[0.02]">
             <FolderOpen size={64} className="text-slate-700 mb-4" />
             <h3 className="text-xl font-bold text-slate-400 mb-2">No tienes proyectos aún</h3>
             <p className="text-slate-500 mb-6 max-w-md text-center">Crea tu primer cálculo para comenzar a diseñar sistemas de audio profesional.</p>
             <button onClick={startCreating} className="text-cyan-400 font-bold hover:underline">Crear Proyecto Ahora</button>
          </div>
       ) : filteredProjects.length === 0 ? (
          <div className="text-center py-20 text-slate-500">No se encontraron proyectos con ese nombre.</div>
       ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
             {filteredProjects.map(project => (
                 <ProjectCard 
                    key={project.id} 
                    project={project} 
                    onOpen={() => onOpenProject(project.id)}
                    onDelete={() => setDeletingId(project.id)}
                    onDuplicate={() => onDuplicateProject(project)}
                    onRename={() => startRenaming(project)}
                    onTogglePrivacy={onTogglePrivacy}
                    formatDate={formatDate}
                    currentUser={currentUser}
                 />
             ))}
          </div>
       )}
    </div>
  );
};

const ProjectCard: React.FC<{ 
    project: Project, 
    onOpen: () => void, 
    onDelete: () => void,
    onDuplicate: () => void,
    onRename: () => void,
    onTogglePrivacy?: (project: Project) => void;
    formatDate: (ts: number) => string,
    currentUser?: UserProfile | null
}> = ({ project, onOpen, onDelete, onDuplicate, onRename, onTogglePrivacy, formatDate, currentUser }) => {
    const [showMenu, setShowMenu] = useState(false);
    
    const isShared = !!project.team_id;
    // Only creator can change privacy
    const canTogglePrivacy = currentUser && project.user_id === currentUser.id && currentUser.team_id;
    
    return (
        <div 
            className={`group bg-slate-900/40 border ${isShared ? 'border-purple-500/20' : 'border-white/5'} hover:border-cyan-500/30 rounded-2xl p-6 transition-all hover:bg-slate-900/60 hover:shadow-[0_0_30px_rgba(6,182,212,0.1)] relative flex flex-col`}
            onClick={onOpen}
        >
            {/* Project Type Indicator */}
            <div className="absolute top-0 right-0 p-2 flex gap-1">
                {isShared ? (
                    <div className="bg-purple-500/20 text-purple-400 p-1.5 rounded-lg flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider" title="Compartido con Equipo">
                        <Users size={12} /> TEAM
                    </div>
                ) : (
                    <div className="bg-white/5 text-slate-500 p-1.5 rounded-lg flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider" title="Proyecto Personal">
                        <Lock size={12} /> PRIV
                    </div>
                )}
            </div>

            {/* Context Menu Trigger */}
            <button 
                onClick={(e) => { e.stopPropagation(); setShowMenu(!showMenu); }}
                className="absolute top-4 right-14 p-2 text-slate-500 hover:text-white rounded-lg hover:bg-white/10 z-20" 
            >
                <MoreVertical size={16} />
            </button>

            {/* Context Menu */}
            {showMenu && (
                <>
                    <div className="fixed inset-0 z-10" onClick={(e) => { e.stopPropagation(); setShowMenu(false); }} />
                    <div className="absolute top-12 right-4 bg-slate-900 border border-white/10 rounded-xl shadow-xl z-30 w-44 overflow-hidden py-1 animate-in fade-in zoom-in-95 duration-100">
                        <button 
                            onClick={(e) => { e.stopPropagation(); onRename(); setShowMenu(false); }}
                            className="w-full text-left px-4 py-3 text-xs font-bold text-slate-300 hover:bg-white/10 hover:text-white flex items-center gap-2"
                        >
                            <Edit2 size={14} /> Renombrar
                        </button>
                        
                        {/* TOGGLE PRIVACY */}
                        {canTogglePrivacy && onTogglePrivacy && (
                            <button 
                                onClick={(e) => { e.stopPropagation(); onTogglePrivacy(project); setShowMenu(false); }}
                                className="w-full text-left px-4 py-3 text-xs font-bold text-slate-300 hover:bg-white/10 hover:text-white flex items-center gap-2"
                            >
                                {isShared ? <Lock size={14}/> : <Users size={14}/>} 
                                {isShared ? "Hacer Privado" : "Compartir con Equipo"}
                            </button>
                        )}

                        <button 
                            onClick={(e) => { e.stopPropagation(); onDuplicate(); setShowMenu(false); }}
                            className="w-full text-left px-4 py-3 text-xs font-bold text-slate-300 hover:bg-white/10 hover:text-white flex items-center gap-2"
                        >
                            <Copy size={14} /> Duplicar
                        </button>
                        <button 
                            onClick={(e) => { e.stopPropagation(); onDelete(); setShowMenu(false); }}
                            className="w-full text-left px-4 py-3 text-xs font-bold text-red-400 hover:bg-red-500/10 flex items-center gap-2"
                        >
                            <Trash2 size={14} /> Eliminar
                        </button>
                    </div>
                </>
            )}

            <div className="mb-4 cursor-pointer mt-4">
                <h3 className="text-xl font-bold text-white mb-1 truncate pr-2 group-hover:text-cyan-400 transition-colors">{project.name}</h3>
                {project.client && <div className="text-xs font-bold text-slate-500 uppercase tracking-widest">{project.client}</div>}
            </div>

            {/* Quick Stats Grid */}
            <div className="grid grid-cols-2 gap-3 mb-6 cursor-pointer">
                <div className="bg-black/20 rounded-lg p-3 border border-white/5">
                    <div className="text-[10px] text-slate-500 uppercase font-bold mb-1 flex items-center gap-1"><Speaker size={10}/> Sistema</div>
                    <div className="text-xs text-slate-300 font-medium truncate" title={project.data.paModel}>{project.data.paModel}</div>
                </div>
                <div className="bg-black/20 rounded-lg p-3 border border-white/5">
                    <div className="text-[10px] text-slate-500 uppercase font-bold mb-1 flex items-center gap-1"><Layout size={10}/> Layout</div>
                    <div className="text-xs text-slate-300 font-medium truncate">
                        {project.data.stageLayout === 'proscenium' ? 'Frontal' : 
                         project.data.stageLayout === 'arena_360' ? 'Arena 360' : 
                         project.data.stageLayout.charAt(0).toUpperCase() + project.data.stageLayout.slice(1)}
                    </div>
                </div>
            </div>

            <div className="mt-auto pt-4 border-t border-white/5 flex justify-between items-center text-[10px] text-slate-600 font-medium uppercase tracking-wider cursor-pointer">
                <span className="flex items-center gap-1"><Calendar size={12}/> {formatDate(project.lastModified)}</span>
                <span className="group-hover:text-cyan-500 transition-colors">Abrir Proyecto &rarr;</span>
            </div>
        </div>
    );
};
