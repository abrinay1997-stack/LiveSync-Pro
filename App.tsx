import React, { useState, useCallback, useEffect, lazy, Suspense } from 'react';
import { Lock, ClipboardCopy, CheckSquare, Zap, Users, RefreshCw, Mail, LogOut, Database, ShoppingCart, CreditCard, Crown, Loader2 } from 'lucide-react';
import { useStripe } from './hooks/useStripe';
import { AppState, Tab, DelayTower, CalculationResult, MonitorConfig } from './types';
import { DEFAULT_SPEAKER_MODELS } from './constants';
import { HelpModal, HelpTopicKey } from './components/HelpSystem';
import { AccessGate } from './components/AccessGate';
import { LandingPage } from './components/LandingPage';
import { useProjectManager } from './hooks/useProjectManager';
import { AppHeader } from './components/app/AppHeader';
import { ChunkErrorBoundary } from './components/ChunkErrorBoundary';
import { MobileMenu } from './components/app/MobileMenu';
import { CloudSyncIndicator } from './components/app/CloudSyncIndicator';

// Vistas pesadas en chunks aparte (Three.js, Recharts, motor físico, jsPDF): la landing no las descarga.
const named = <K extends string, M extends Record<K, React.ComponentType<any>>>(load: () => Promise<M>, key: K) =>
  lazy(() => load().then((m) => ({ default: m[key] })));
const DirectoryView = named(() => import('./components/DirectoryView'), 'DirectoryView');
const ScientificReferenceModal = named(() => import('./components/ScientificReference'), 'ScientificReferenceModal');
const ProjectHub = named(() => import('./components/ProjectHub'), 'ProjectHub');
const ConfigurationView = named(() => import('./components/app/ConfigurationView'), 'ConfigurationView');
const ResultsView = named(() => import('./components/app/ResultsView'), 'ResultsView');
const AssistantPanel = named(() => import('./components/ai/AssistantPanel'), 'AssistantPanel');

const ViewLoading: React.FC = () => (
  <div className="flex justify-center py-24 text-cyan-400" role="status" aria-label="Cargando">
    <Loader2 className="animate-spin" size={28} />
  </div>
);

// --- Main Application ---

const App: React.FC = () => {
  // Use Custom Hook for all Logic
  const {
    projects,
    activeProject,
    activeProjectId,
    state,
    currentUser,
    teamMembers,
    viewMode,
    isLoadingProjects,
    actions,
    setViewMode
  } = useProjectManager();

  const [activeTab, setActiveTab] = useState<Tab>(Tab.BASIC);
  const [result, setResult] = useState<CalculationResult | null>(null);
  const [view, setView] = useState<'input' | 'results'>('input');
  const [openSections, setOpenSections] = useState<string[]>(['env', 'main']);
  const [show3D, setShow3D] = useState(false);
  const [copied, setCopied] = useState(false);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [showDirectory, setShowDirectory] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [activeHelpTopic, setActiveHelpTopic] = useState<HelpTopicKey | null>(null);
  const [scientificRefOpen, setScientificRefOpen] = useState(false);

  // State for License Redemption
  const [licenseKey, setLicenseKey] = useState('');
  const [isRedeeming, setIsRedeeming] = useState(false);

  // State to handle auto-opening the pricing modal on landing page
  const [landingAction, setLandingAction] = useState<'pricing' | null>(null);

  // Stripe checkout hook
  const { createCheckout, loading: stripeLoading, error: stripeError, clearError: clearStripeError } = useStripe();

  // Check for pending plan selection from landing page
  const [pendingPlan, setPendingPlan] = useState<'core' | 'partner' | 'corporate' | null>(null);

  useEffect(() => {
    const savedPlan = sessionStorage.getItem('livesync_selected_plan') as 'core' | 'partner' | 'corporate' | null;
    if (savedPlan) {
      setPendingPlan(savedPlan);
      sessionStorage.removeItem('livesync_selected_plan');
    }
  }, [viewMode]);

  // Handle Stripe checkout
  const handleStripeCheckout = async (plan: 'core' | 'partner' | 'corporate') => {
    if (!currentUser) return;
    clearStripeError();
    // createCheckout redirige a Stripe; el servidor identifica al usuario por su sesión.
    await createCheckout(plan);
  };

  // --- UI Helpers ---

  const handleOpenProject = (id: string) => {
    actions.openProject(id);
    setView('input');
    setResult(null);
    window.scrollTo(0, 0);
  };

  const handleBackToHub = () => {
    actions.closeProject();
    setResult(null);
  };

  const handleLogout = () => {
    actions.logout();
    setResult(null);
    setView('input');
  };

  const openHelp = (topic: HelpTopicKey) => {
    setActiveHelpTopic(topic);
    setHelpOpen(true);
  };

  const resetConfig = () => {
    if (confirm("¿Estás seguro de reiniciar la configuración de ESTE proyecto a los valores por defecto?")) {
      actions.resetProject();
    }
  };

  const toggleSection = (section: string) => {
    setOpenSections(prev => {
      if (prev.includes(section)) return prev.filter(s => s !== section);
      const newSections = [...prev, section];
      if (newSections.length > 2) newSections.shift();
      return newSections;
    });
  };

  // Handler for License Redemption
  const handleRedeem = async () => {
    if (!licenseKey) return;
    setIsRedeeming(true);
    await actions.redeemLicense(licenseKey);
    setIsRedeeming(false);
    setLicenseKey('');
  };

  // State update wrappers
  const updateRoom = (updates: Partial<AppState['roomDimensions']>) =>
    actions.updateProjectData({ roomDimensions: { ...state.roomDimensions!, ...updates } });
  const updateNetwork = (updates: Partial<AppState['networkConfig']>) =>
    actions.updateProjectData({ networkConfig: { ...state.networkConfig!, ...updates } });
  const updateFoh = (updates: Partial<AppState['fohConfig']>) =>
    actions.updateProjectData({ fohConfig: { ...state.fohConfig!, ...updates } });
  const updateFrontFill = (updates: Partial<AppState['frontFill']>) =>
    actions.updateProjectData({ frontFill: { ...state.frontFill!, ...updates } });
  const updateOutFill = (updates: Partial<AppState['outFill']>) =>
    actions.updateProjectData({ outFill: { ...state.outFill!, ...updates } });
  const updateMonitors = (updates: Partial<MonitorConfig>) =>
    actions.updateProjectData({ monitorConfig: { ...state.monitorConfig, ...updates } });

  // Specialized State Updaters
  const splayCount = state.splayAngles ? state.splayAngles.split(',').filter(s => s.trim() !== '').length : 0;
  const splayMismatch = state.splayAngles !== "" && splayCount !== state.paBoxCount;

  const applySplayPreset = (type: 'J' | 'Arc' | 'Linear') => {
    let angles: number[] = [];
    const n = state.paBoxCount;
    if (type === 'Linear') {
      angles = Array(n).fill(0);
    } else if (type === 'Arc') {
      angles = Array(n).fill(2.5);
    } else if (type === 'J') {
      const third = Math.floor(n / 3);
      for (let i = 0; i < n; i++) {
        if (i < third) angles.push(0);
        else if (i < third * 2) angles.push(3);
        else angles.push(8);
      }
    }
    actions.updateProjectData({ splayAngles: angles.join(', ') });
  };

  const applyTargetPreset = (type: 'corp' | 'concert' | 'festival') => {
    if (type === 'corp') {
      actions.updateProjectData({ targetSPL: 95, fohDistance: 25, precedenceMs: 5 });
    } else if (type === 'concert') {
      actions.updateProjectData({ targetSPL: 102, fohDistance: 35, precedenceMs: 12 });
    } else if (type === 'festival') {
      actions.updateProjectData({ targetSPL: 105, fohDistance: 50, precedenceMs: 15 });
    }
  };

  const addTower = (e: React.MouseEvent) => {
    e.stopPropagation();
    // Calculate default width based on stage width (130% of stage width)
    const defaultWidth = Math.round((state.stageWidth || 12) * 1.3);

    const newTowers = [
      ...state.towers,
      {
        id: `Delay ${state.towers.length + 1}`,
        distance: 40,
        height: 0,
        model: DEFAULT_SPEAKER_MODELS.tower, // antes 'L-Acoustics Kara': no existe en el catálogo
        boxCount: 4,
        count: 1,
        width: defaultWidth,
        // La UI pide la distancia en metros ('Dist. (m)'): la torre nueva siempre es 'm'.
        // Antes heredaba state.distanceUnit y, en un proyecto en 'ft', los metros tecleados
        // se interpretaban como pies en unos módulos y como metros en otros.
        distanceUnit: 'm'
      } as DelayTower
    ];
    actions.updateProjectData({ towers: newTowers });
  };

  const removeTower = (index: number) => {
    actions.updateProjectData({ towers: state.towers.filter((_, i) => i !== index) });
  };

  const updateTower = (index: number, updates: Partial<DelayTower>) => {
    const newTowers = [...state.towers];
    newTowers[index] = { ...newTowers[index], ...updates };
    actions.updateProjectData({ towers: newTowers });
  };

  const calculate = useCallback(async () => {
    const { runSystemSimulation } = await import('./utils/systemEngine');
    const result = runSystemSimulation(state);
    setResult(result);
    setView('results');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [state]);

  const handleCopyReport = async () => {
    if (!result) return;
    const report = `
=== LIVESYNC PRO - SYSTEM REPORT ===
Project: ${activeProject?.name}
Generated: ${new Date().toLocaleString()}

${JSON.stringify(result, null, 2)}
    `;
    await navigator.clipboard.writeText(report);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadPDF = async () => {
    if (!result) return;
    setGeneratingPdf(true);
    try {
      const { generateSystemReportPDF } = await import('./utils/pdfGenerator');
      await generateSystemReportPDF(state, activeProject, result);
    } catch (error) {
      console.error('PDF generation failed:', error);
    }
    setGeneratingPdf(false);
  };

  const handleDownloadDXF = async () => {
    if (!result) return;
    const { generateSystemDXF } = await import('./utils/dxfGenerator');
    generateSystemDXF(state, activeProject?.name || 'Project');
  };

  if (viewMode === 'landing') {
    return (
      <>
        {showDirectory && (
          <Suspense fallback={null}>
            <DirectoryView
              onClose={() => setShowDirectory(false)}
              onLoginRequired={() => { setShowDirectory(false); setViewMode('login'); }}
            />
          </Suspense>
        )}
        <LandingPage
          onLoginClick={() => setViewMode('login')}
          onOpenDirectory={() => setShowDirectory(true)}
          initialAction={landingAction}
          onClearAction={() => setLandingAction(null)}
        />
      </>
    );
  }

  if (viewMode === 'login') {
    return (
      <AccessGate
        onBack={() => setViewMode('landing')}
        onPurchase={() => {
          setViewMode('landing');
          setLandingAction('pricing');
        }}
      />
    );
  }

  if (viewMode === 'checking') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-950">
        <div className="text-center">
          <div className="w-12 h-12 border-4 border-cyan-500/30 border-t-cyan-500 rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-slate-400 text-sm animate-pulse">Verificando Licencia...</p>
        </div>
      </div>
    );
  }

  if (viewMode === 'locked') {
    const hasError = (currentUser as any)?._debug_error;
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-950 p-6 relative overflow-hidden">
        {/* Background Glow */}
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] bg-red-900/10 rounded-full blur-[100px] pointer-events-none"></div>

        <div className="relative z-10 w-full max-w-md bg-slate-900 border border-white/10 rounded-2xl p-8 shadow-2xl animate-in zoom-in-95 duration-300">
          <div className="flex flex-col items-center text-center">
            <div className="w-20 h-20 bg-red-500/10 rounded-full flex items-center justify-center mb-6 border border-red-500/20">
              <Lock size={40} className="text-red-500" />
            </div>
            <h2 className="text-2xl font-bold text-white mb-2">Suscripción Inactiva</h2>
            <p className="text-slate-400 text-sm mb-6 leading-relaxed">
              Hola <strong>{currentUser?.email || 'Usuario'}</strong>,<br />
              Tu cuenta está registrada pero no tienes una licencia activa en este momento.
            </p>

            <div className="bg-black/30 w-full p-4 rounded-xl border border-white/5 mb-6 text-left">
              <p className="text-[10px] text-slate-500 uppercase font-bold mb-1">ID DE USUARIO (PARA SOPORTE)</p>
              <div className="flex items-center justify-between gap-2">
                <code className="text-xs text-cyan-400 font-mono truncate">{currentUser?.id || 'ID no disponible'}</code>
                <button onClick={() => navigator.clipboard.writeText(currentUser?.id || '')} className="text-slate-500 hover:text-white">
                  <ClipboardCopy size={14} />
                </button>
              </div>
            </div>

            {/* REDEEM LICENSE SECTION */}
            <div className="bg-slate-800/50 p-4 rounded-xl border border-white/10 w-full mb-4 text-left">
              <p className="text-[10px] text-emerald-400 uppercase font-bold mb-2 flex items-center gap-1">
                <Zap size={12} /> Tengo una Licencia
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={licenseKey}
                  onChange={(e) => setLicenseKey(e.target.value)}
                  placeholder="XXXX-YYYY-ZZZZ"
                  className="bg-black/40 border border-white/10 rounded-lg px-3 py-2 text-xs text-white w-full outline-none focus:border-emerald-500 font-mono uppercase"
                />
                <button
                  onClick={handleRedeem}
                  disabled={isRedeeming}
                  className="bg-emerald-500 hover:bg-emerald-400 text-black px-3 py-2 rounded-lg font-bold text-xs transition-colors disabled:opacity-50 min-w-[70px]"
                >
                  {isRedeeming ? '...' : 'Canjear'}
                </button>
              </div>
            </div>

            {/* JOIN TEAM OPTION */}
            <div className="bg-slate-800/50 p-4 rounded-xl border border-white/10 w-full mb-4 text-left">
              <p className="text-[10px] text-cyan-400 uppercase font-bold mb-2 flex items-center gap-1">
                <Users size={12} /> Tengo un Código de Equipo
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Ingresar Código"
                  className="bg-black/40 border border-white/10 rounded-lg px-3 py-2 text-xs text-white w-full outline-none focus:border-cyan-500"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') actions.joinTeam((e.target as HTMLInputElement).value);
                  }}
                />
                <button
                  onClick={(e) => {
                    const input = e.currentTarget.previousElementSibling as HTMLInputElement;
                    actions.joinTeam(input.value);
                  }}
                  className="bg-cyan-500 hover:bg-cyan-400 text-black px-3 py-2 rounded-lg font-bold text-xs transition-colors min-w-[70px]"
                >
                  Unirse
                </button>
              </div>
            </div>

            {/* STRIPE CHECKOUT SECTION */}
            <div className="bg-gradient-to-br from-purple-900/20 to-cyan-900/20 p-4 rounded-xl border border-purple-500/20 w-full mb-6">
              <p className="text-[10px] text-purple-400 uppercase font-bold mb-3 flex items-center gap-1">
                <CreditCard size={12} /> Obtener Nueva Licencia
              </p>
              {stripeError && (
                <div className="bg-red-500/10 border border-red-500/20 rounded-lg p-2 mb-3">
                  <p className="text-xs text-red-400">{stripeError?.message}</p>
                </div>
              )}
              {pendingPlan && (
                <div className="bg-cyan-500/10 border border-cyan-500/20 rounded-lg p-2 mb-3">
                  <p className="text-xs text-cyan-400">
                    Plan seleccionado: <strong>{pendingPlan === 'core' ? 'Core Annual' : pendingPlan === 'partner' ? 'Partner Estándar' : 'Corporativo PRO'}</strong>
                  </p>
                </div>
              )}
              <div className="grid grid-cols-1 gap-2">
                <button
                  onClick={() => handleStripeCheckout('core')}
                  disabled={stripeLoading}
                  className={`py-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-all
                    ${pendingPlan === 'core'
                      ? 'bg-gradient-to-r from-cyan-500 to-purple-500 text-white shadow-[0_0_15px_rgba(6,182,212,0.3)]'
                      : 'bg-white/10 hover:bg-white/20 text-white border border-white/10'}`}
                >
                  {stripeLoading ? <Loader2 size={14} className="animate-spin" /> : <ShoppingCart size={14} />}
                  Core Annual - $97/año
                </button>
                <button
                  onClick={() => handleStripeCheckout('partner')}
                  disabled={stripeLoading}
                  className={`py-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-all
                    ${pendingPlan === 'partner'
                      ? 'bg-gradient-to-r from-cyan-500 to-purple-500 text-white shadow-[0_0_15px_rgba(6,182,212,0.3)]'
                      : 'bg-white/10 hover:bg-white/20 text-white border border-white/10'}`}
                >
                  {stripeLoading ? <Loader2 size={14} className="animate-spin" /> : <ShoppingCart size={14} />}
                  Partner Estándar - $199/año
                </button>
                <button
                  onClick={() => handleStripeCheckout('corporate')}
                  disabled={stripeLoading}
                  className={`py-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-all
                    ${pendingPlan === 'corporate'
                      ? 'bg-gradient-to-r from-purple-600 to-purple-500 text-white shadow-[0_0_15px_rgba(168,85,247,0.3)]'
                      : 'bg-white/10 hover:bg-white/20 text-white border border-white/10'}`}
                >
                  {stripeLoading ? <Loader2 size={14} className="animate-spin" /> : <Crown size={14} />}
                  Corporativo PRO - $499/año
                </button>
              </div>
              <p className="text-[9px] text-slate-500 text-center mt-2">
                Pago seguro con tarjeta vía Stripe
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 w-full">
              <button
                onClick={() => window.location.reload()}
                className="py-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-white font-bold text-xs flex items-center justify-center gap-2 transition-all"
              >
                <RefreshCw size={14} /> Verificar Pago
              </button>
              <a
                href="mailto:support@livesync.pro?subject=Activación de Cuenta"
                className="py-3 rounded-xl bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/20 text-cyan-400 font-bold text-xs flex items-center justify-center gap-2 transition-all"
              >
                <Mail size={14} /> Contactar Soporte
              </a>
            </div>

            <button onClick={handleLogout} className="mt-6 text-xs text-slate-500 hover:text-red-400 flex items-center gap-2 transition-colors">
              <LogOut size={12} /> Cerrar Sesión
            </button>

            {/* ESTADO DE CUENTA */}
            <div className="mt-8 pt-4 border-t border-white/5 w-full text-[9px] text-slate-600 font-mono text-center">
              Estado: {currentUser?.subscription_status} | Rol: {currentUser?.role}{currentUser?.team_name ? ` | Equipo: ${currentUser.team_name}` : ''}
              {hasError && (
                <div className="text-red-900 mt-1 font-bold">
                  Err: {hasError}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // --- APP VIEW ---
  return (
    <div className="min-h-screen pb-20 selection:bg-cyan-500/30 selection:text-white flex flex-col">
      <HelpModal
        isOpen={helpOpen}
        onClose={() => setHelpOpen(false)}
        topicKey={activeHelpTopic}
        onOpenScientificRef={() => setScientificRefOpen(true)}
      />
      <Suspense fallback={null}>
        {scientificRefOpen && <ScientificReferenceModal isOpen onClose={() => setScientificRefOpen(false)} />}
        {showDirectory && <DirectoryView onClose={() => setShowDirectory(false)} />}
      </Suspense>

      <AppHeader
        activeProjectId={activeProjectId}
        activeProject={activeProject}
        currentUser={currentUser}
        view={view}
        mobileMenuOpen={mobileMenuOpen}
        onBackToHub={handleBackToHub}
        onShowDirectory={() => setShowDirectory(true)}
        onOpenHelp={openHelp}
        onResetConfig={resetConfig}
        onBackToInput={() => setView('input')}
        onLogout={handleLogout}
        onToggleMobileMenu={() => setMobileMenuOpen(!mobileMenuOpen)}
      />

      <MobileMenu
        isOpen={mobileMenuOpen}
        onBackToHub={handleBackToHub}
        onShowDirectory={() => setShowDirectory(true)}
        onOpenHelp={() => openHelp('ENV_BASIC')}
        onLogout={handleLogout}
        onClose={() => setMobileMenuOpen(false)}
      />

      <main className="flex-1 w-full max-w-7xl mx-auto md:px-6 z-10">
        <ChunkErrorBoundary>
        <Suspense fallback={<ViewLoading />}>
        {!activeProjectId ? (
          <ProjectHub
            projects={projects}
            onOpenProject={handleOpenProject}
            onCreateProject={actions.createProject}
            onDeleteProject={actions.deleteProject}
            onRenameProject={actions.renameProject}
            onDuplicateProject={actions.duplicateProject}
            isLoading={isLoadingProjects}
            onRefresh={actions.manualSync}
            currentUser={currentUser}
            teamMembers={teamMembers}
            onCreateTeam={actions.createTeam}
            onLeaveTeam={actions.leaveTeam}
            onJoinTeam={actions.joinTeam}
            onKickMember={actions.kickMember}
            onDissolveTeam={actions.dissolveTeam}
            onRefreshTeamMembers={actions.refreshTeamMembers}
          />
        ) : (
          <div className="py-8 md:py-12">
            <CloudSyncIndicator currentUser={currentUser} />

            {view === 'input' && (
              <ConfigurationView
                activeProject={activeProject}
                state={state}
                activeTab={activeTab}
                openSections={openSections}
                splayCount={splayCount}
                splayMismatch={splayMismatch}
                onSetActiveTab={setActiveTab}
                onToggleSection={toggleSection}
                onOpenHelp={openHelp}
                onUpdateState={actions.updateProjectData}
                onUpdateRoom={updateRoom}
                onUpdateNetwork={updateNetwork}
                onUpdateFoh={updateFoh}
                onUpdateFrontFill={updateFrontFill}
                onUpdateOutFill={updateOutFill}
                onUpdateMonitors={updateMonitors}
                onApplySplayPreset={applySplayPreset}
                onApplyTargetPreset={applyTargetPreset}
                onAddTower={addTower}
                onRemoveTower={removeTower}
                onUpdateTower={updateTower}
                onCalculate={calculate}
              />
            )}

            {view === 'results' && (
              <ResultsView
                result={result}
                state={state}
                show3D={show3D}
                copied={copied}
                generatingPdf={generatingPdf}
                onToggle3D={() => setShow3D(!show3D)}
                onCopyReport={handleCopyReport}
                onDownloadPDF={handleDownloadPDF}
                onDownloadDXF={handleDownloadDXF}
                onBackToInput={() => setView('input')}
                onOpenHelp={openHelp}
              />
            )}
          </div>
        )}
        </Suspense>
        </ChunkErrorBoundary>
      </main>

      {activeProjectId && currentUser?.has_access && (
        <Suspense fallback={null}>
          <AssistantPanel projectName={activeProject?.name} state={state} result={result} />
        </Suspense>
      )}

      {/* Barra de estado de la cuenta */}
      {currentUser && (
        <footer className="fixed bottom-0 left-0 w-full bg-black/80 backdrop-blur-md border-t border-white/10 px-4 py-2 text-[9px] text-slate-500 flex justify-between items-center z-[100] font-mono">
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></div>
            <span>CONNECTED AS: <span className="text-white font-bold">{currentUser.email}</span></span>
          </div>
          <div className="flex items-center gap-4">
            <span title="ID de usuario">UID: {currentUser.id.substring(0, 8)}...</span>
            <span className="text-cyan-500 font-bold border-l border-white/10 pl-4 flex items-center gap-1">
              <Database size={10} /> CLOUD SYNC ACTIVE
            </span>
          </div>
        </footer>
      )}
    </div>
  );
};

export default App;