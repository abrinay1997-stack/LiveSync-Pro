
import React, { useState, useEffect } from 'react';
import { Project, AppState, UserProfile } from '../types';
import { FolderOpen, Plus, Trash2, Calendar, MapPin, Speaker, Mic2, Search, Edit2, Copy, MoreVertical, Layout, Box, AlertTriangle, RefreshCw, Loader2, Users, Crown, LogOut, Lock, Star, ShieldCheck } from 'lucide-react';

interface ProjectHubProps {
  projects: Project[];
  onOpenProject: (id: string) => void;
  onCreateProject: (name: string, client: string) => void;
  onDeleteProject: (id: string) => void;
  onRenameProject: (id: string, newName: string) => void;
  onDuplicateProject: (project: Project) => void;
  isLoading?: boolean;
  onRefresh?: () => void;
  currentUser?: UserProfile | null;
  onJoinTeam?: (code: string) => void;
  onCreateTeam?: () => void;
  onLeaveTeam?: () => void;
}

export const ProjectHub: React.FC<ProjectHubProps> = ({ 
  projects, 
  onOpenProject, 
  onCreateProject, 
  onDeleteProject,
  onRenameProject,
  onDuplicateProject,
  isLoading = false,
  onRefresh,
  currentUser,
  onCreateTeam,
  onLeaveTeam,
  onJoinTeam
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
  const [newClientName, setNewClientName] = useState('');
  const [renamingProject, setRenamingProject] = useState<Project | null>(null);
  const [renameName, setRenameName] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);

  // Filter projects
  const filteredProjects = projects.filter(p => 
    p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    p.client?.toLowerCase().includes(searchTerm.toLowerCase())
  ).sort((a, b) => b.lastModified - a.lastModified);

  // Safe PayPal Loading
  useEffect(() => {
    if (showUpgradeModal) {
        const scriptId = 'paypal-sdk-script';
        const containerId = 'paypal-button-container-upgrade-corporate';
        
        const loadScript = () => {
            const existing = document.getElementById(scriptId);
            if (!existing) {
                const script = document.createElement('script');
                script.id = scriptId;
                script.src = "https://www.paypal.com/sdk/js?client-id=AcIjfVo6DT8GJ5m1KR2yD_GUrrWdNR5oIkWHgBcY1Id1e6b16vy2hgbClB4nu_NMKUPoYxUsOYOmyRw_&vault=true&intent=subscription";
                script.setAttribute('data-sdk-integration-source', 'button-factory');
                script.async = true;
                script.onload = renderButton;
                document.body.appendChild(script);
            } else {
                renderButton();
            }
        };

        const renderButton = () => {
            // Small delay to ensure modal DOM is ready
            setTimeout(() => {
                const container = document.getElementById(containerId);
                if (container && (window as any).paypal) {
                    container.innerHTML = '';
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
                            setShowUpgradeModal(false);
                            if(onRefresh) onRefresh();
                        }
                    }).render(`#${containerId}`).catch((err: any) => console.warn("PayPal Render Error", err));
                }
            }, 300);
        };

        loadScript();
    }
  }, [showUpgradeModal, onRefresh]);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (newProjectName.trim()) {
      onCreateProject(newProjectName, newClientName);
      setIsCreating(false);
      setNewProjectName('');
      setNewClientName('');
    }
  };

  const handleRenameSubmit = (e: React.FormEvent) => {
      e.preventDefault();
      if (renamingProject && renameName.trim()) {
          onRenameProject(renamingProject.id, renameName);
          setRenamingProject(null);
          setRenameName('');
      }
  };

  const startRenaming = (project: Project) => {
      setRenamingProject(project);
      setRenameName(project.name);
  };

  const handleDeleteConfirm = () => {
    if (deletingId) {
        onDeleteProject(deletingId);
        setDeletingId(null);
    }
  };

  const handleCreateTeamClick = () => {
      // Robust check: case insensitive and handle nulls
      const isCorporate = currentUser?.subscription_tier?.toLowerCase() === 'corporate';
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

  return (
    <div className="min-h-screen pt-24 pb-12 px-4 md:px-8 max-w-7xl mx-auto animate-in fade-in duration-500">
       
       {/* HEADER & TEAM STATUS */}
       <div className="flex flex-col lg:flex-row justify-between items-start lg:items-end mb-10 gap-6">
          <div className="w-full lg:w-auto">
              <h1 className="text-4xl md:text-5xl font-bold text-white tracking-tight mb-2">
                Project <span className="text-cyan-400">Hub</span>
              </h1>
              
              {/* TEAM STATUS WIDGET */}
              {currentUser && (
                  <div className="mt-4 flex items-center gap-3">
                      {currentUser.team_id ? (
                          <div className="bg-purple-500/10 border border-purple-500/20 rounded-lg px-4 py-2 flex items-center gap-4">
                              <div className="flex items-center gap-2">
                                  {currentUser.role === 'owner' ? <Crown size={16} className="text-yellow-400"/> : <Users size={16} className="text-purple-400"/>}
                                  <span className="text-xs font-bold text-purple-300 uppercase tracking-wider">
                                      Equipo: <span className="text-white font-mono">{currentUser.team_id}</span>
                                  </span>
                              </div>
                              <div className="h-4 w-px bg-white/10"></div>
                              <button 
                                  onClick={() => navigator.clipboard.writeText(currentUser.team_id || '')}
                                  className="text-[10px] text-purple-300 hover:text-white font-bold uppercase transition-colors"
                              >
                                  Copiar ID
                              </button>
                              
                              {onLeaveTeam && currentUser.role !== 'owner' && (
                                  <button onClick={onLeaveTeam} className="text-slate-500 hover:text-red-400 transition-colors ml-2 border-l border-white/10 pl-3" title="Salir del Equipo">
                                      <LogOut size={14}/>
                                  </button>
                              )}
                          </div>
                      ) : (
                          <div className="flex gap-2">
                              {onCreateTeam && (
                                  <button onClick={handleCreateTeamClick} className="bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 text-[10px] font-bold uppercase tracking-wider px-3 py-2 rounded-lg transition-all flex items-center gap-2 group">
                                      <Users size={14} className="group-hover:text-cyan-400 transition-colors"/> Crear Equipo
                                  </button>
                              )}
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
                onClick={() => setIsCreating(true)}
                className="bg-cyan-500 hover:bg-cyan-400 text-black font-bold px-6 py-3 rounded-xl flex items-center gap-2 transition-all shadow-lg shadow-cyan-500/20 hover:shadow-cyan-500/40"
             >
                <Plus size={18} /> <span className="hidden md:inline">Nuevo Proyecto</span>
             </button>
          </div>
       </div>

       {/* CREATE MODAL OVERLAY */}
       {isCreating && (
          <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
             <div className="bg-slate-900 border border-white/10 rounded-2xl p-8 w-full max-w-md shadow-2xl relative animate-in zoom-in-95 duration-200">
                 <button onClick={() => setIsCreating(false)} className="absolute top-4 right-4 text-slate-500 hover:text-white"><Plus size={24} className="rotate-45" /></button>
                 
                 <h2 className="text-2xl font-bold text-white mb-6">Crear Nuevo Proyecto</h2>
                 <form onSubmit={handleCreate} className="space-y-4">
                    <div>
                        <label className="text-xs uppercase font-bold text-slate-500 mb-2 block">Nombre del Evento / Proyecto</label>
                        <input 
                           autoFocus
                           type="text" 
                           value={newProjectName}
                           onChange={e => setNewProjectName(e.target.value)}
                           placeholder="Ej: Festival Estéreo Picnic 2025"
                           className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-white outline-none focus:border-cyan-500/50"
                        />
                    </div>
                    <div>
                        <label className="text-xs uppercase font-bold text-slate-500 mb-2 block">Cliente (Opcional)</label>
                        <input 
                           type="text" 
                           value={newClientName}
                           onChange={e => setNewClientName(e.target.value)}
                           placeholder="Ej: Live Nation"
                           className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-white outline-none focus:border-cyan-500/50"
                        />
                    </div>
                    <div className="pt-4 flex gap-3">
                        <button type="button" onClick={() => setIsCreating(false)} className="flex-1 py-3 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 font-bold transition-colors">Cancelar</button>
                        <button type="submit" disabled={!newProjectName.trim()} className="flex-1 py-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-black font-bold transition-colors disabled:opacity-50 disabled:cursor-not-allowed">Crear Proyecto</button>
                    </div>
                 </form>
             </div>
          </div>
       )}

       {/* UPGRADE MODAL OVERLAY */}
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
                                 <p className="text-[11px] text-slate-500 leading-snug">5 Licencias incluidas para tus ingenieros y técnicos.</p>
                             </div>
                         </div>
                         <div className="flex items-start gap-4">
                             <div className="p-2 bg-emerald-500/10 rounded-lg text-emerald-400 mt-1"><ShieldCheck size={18}/></div>
                             <div>
                                 <h4 className="text-white font-bold text-sm">Control Centralizado</h4>
                                 <p className="text-[11px] text-slate-500 leading-snug">Gestiona proyectos compartidos y permisos de acceso.</p>
                             </div>
                         </div>
                     </div>

                     <div className="w-full flex flex-col gap-3">
                         <div className="text-xs text-center text-cyan-400 font-bold uppercase tracking-widest mb-1 flex items-center justify-center gap-2">
                             <Star size={12} className="fill-cyan-400"/> Suscripción Anual ($499)
                         </div>
                         {/* PayPal Container */}
                         <div id="paypal-button-container-upgrade-corporate" className="w-full min-h-[50px] relative z-10"></div>
                         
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
             <button onClick={() => setIsCreating(true)} className="text-cyan-400 font-bold hover:underline">Crear Proyecto Ahora</button>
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
    formatDate: (ts: number) => string,
    currentUser?: UserProfile | null
}> = ({ project, onOpen, onDelete, onDuplicate, onRename, formatDate, currentUser }) => {
    const [showMenu, setShowMenu] = useState(false);
    
    // Derived metrics for preview
    const boxCount = (project.data.paBoxCount || 0) * (project.data.stageLayout === 'arena_360' ? 4 : project.data.stageLayout === 'thrust' ? 3 : project.data.stageLayout === 'traverse' ? 2 : project.data.mainPASetup === 'stereo' ? 2 : 1);
    
    return (
        <div 
            className={`group bg-slate-900/40 border border-white/5 hover:border-cyan-500/30 rounded-2xl p-6 transition-all hover:bg-slate-900/60 hover:shadow-[0_0_30px_rgba(6,182,212,0.1)] relative flex flex-col ${project.team_id ? 'border-purple-500/20' : ''}`}
            onClick={onOpen}
        >
            {/* Team Indicator */}
            {project.team_id && (
                <div className="absolute top-0 right-0 p-2">
                    <div className="bg-purple-500/20 text-purple-400 p-1.5 rounded-bl-xl rounded-tr-lg" title={`Equipo: ${project.team_id}`}>
                        <Users size={12} />
                    </div>
                </div>
            )}

            {/* Context Menu Trigger */}
            <button 
                onClick={(e) => { e.stopPropagation(); setShowMenu(!showMenu); }}
                className="absolute top-4 right-4 p-2 text-slate-500 hover:text-white rounded-lg hover:bg-white/10 z-20 mr-6" 
            >
                <MoreVertical size={16} />
            </button>

            {/* Context Menu */}
            {showMenu && (
                <>
                    <div className="fixed inset-0 z-10" onClick={(e) => { e.stopPropagation(); setShowMenu(false); }} />
                    <div className="absolute top-12 right-4 bg-slate-900 border border-white/10 rounded-xl shadow-xl z-30 w-40 overflow-hidden py-1 animate-in fade-in zoom-in-95 duration-100">
                        <button 
                            onClick={(e) => { e.stopPropagation(); onRename(); setShowMenu(false); }}
                            className="w-full text-left px-4 py-3 text-xs font-bold text-slate-300 hover:bg-white/10 hover:text-white flex items-center gap-2"
                        >
                            <Edit2 size={14} /> Renombrar
                        </button>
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

            <div className="mb-4 cursor-pointer">
                <h3 className="text-xl font-bold text-white mb-1 truncate pr-8 group-hover:text-cyan-400 transition-colors">{project.name}</h3>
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
                <div className="bg-black/20 rounded-lg p-3 border border-white/5">
                    <div className="text-[10px] text-slate-500 uppercase font-bold mb-1 flex items-center gap-1"><Box size={10}/> Cajas Totales</div>
                    <div className="text-xs text-slate-300 font-medium">{boxCount + (project.data.subBoxCount || 0)} Unidades</div>
                </div>
                <div className="bg-black/20 rounded-lg p-3 border border-white/5">
                     <div className="text-[10px] text-slate-500 uppercase font-bold mb-1 flex items-center gap-1"><MapPin size={10}/> Recinto</div>
                     <div className="text-xs text-slate-300 font-medium">{project.data.venueType === 'outdoor' ? 'Open Air' : 'Indoor'}</div>
                </div>
            </div>

            <div className="mt-auto pt-4 border-t border-white/5 flex justify-between items-center text-[10px] text-slate-600 font-medium uppercase tracking-wider cursor-pointer">
                <span className="flex items-center gap-1"><Calendar size={12}/> {formatDate(project.lastModified)}</span>
                <span className="group-hover:text-cyan-500 transition-colors">Abrir Proyecto &rarr;</span>
            </div>
        </div>
    );
};
