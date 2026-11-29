import React, { useState, useCallback, useEffect, useMemo, lazy, Suspense } from 'react';
import { RefreshCw, LogOut, Database, Loader2, AlertTriangle } from 'lucide-react';
import { AppState, Tab, DelayTower, CalculationResult, MonitorConfig } from './types';
import type { UpgradeReason } from './lib/plan';
import type { BillingInterval, PlanKey } from './lib/api';
import { PlanProvider, type PlanContextValue } from './components/billing/PlanContext';
import { DEFAULT_SPEAKER_MODELS } from './constants';
import { HelpModal, HelpTopicKey } from './components/HelpSystem';
import { AccessGate } from './components/AccessGate';
import { LandingPage } from './components/LandingPage';
import { useProjectManager } from './hooks/useProjectManager';
import { AppHeader } from './components/app/AppHeader';
import { ChunkErrorBoundary } from './components/ChunkErrorBoundary';
import { MobileMenu } from './components/app/MobileMenu';
import { CloudSyncIndicator } from './components/app/CloudSyncIndicator';
import { SetupMethodChooser } from './components/wizard/SetupMethodChooser';
import { splayPresetText, type SplayPreset } from './lib/splayPresets';

// Vistas pesadas en chunks aparte (Three.js, Recharts, motor físico, jsPDF): la landing no las descarga.
const named = <K extends string, M extends Record<K, React.ComponentType<any>>>(load: () => Promise<M>, key: K) =>
  lazy(() => load().then((m) => ({ default: m[key] })));
const DirectoryView = named(() => import('./components/DirectoryView'), 'DirectoryView');
const ScientificReferenceModal = named(() => import('./components/ScientificReference'), 'ScientificReferenceModal');
const ProjectHub = named(() => import('./components/ProjectHub'), 'ProjectHub');
const ConfigurationView = named(() => import('./components/app/ConfigurationView'), 'ConfigurationView');
const ResultsView = named(() => import('./components/app/ResultsView'), 'ResultsView');
const AssistantPanel = named(() => import('./components/ai/AssistantPanel'), 'AssistantPanel');
const ConfigWizardHost = named(() => import('./components/wizard/ConfigWizardHost'), 'ConfigWizardHost');
const UpgradeModal = named(() => import('./components/billing/UpgradeModal'), 'UpgradeModal');
const DeleteAccountDialog = named(() => import('./components/account/DeleteAccountDialog'), 'DeleteAccountDialog');
const PlansView = named(() => import('./components/billing/PlansView'), 'PlansView');

const ViewLoading: React.FC = () => (
  <div className="flex justify-center py-24 text-cyan-400" role="status" aria-label="Cargando">
    <Loader2 className="animate-spin" size={28} />
  </div>
);

// --- Main Application ---

const App: React.FC = () => {
  // Paywall (docs/ESTRATEGIA_CRECIMIENTO.md §4): motivo abierto o null.
  const [upgradeReason, setUpgradeReason] = useState<UpgradeReason | null>(null);
  const requireUpgrade = useCallback((reason: UpgradeReason) => setUpgradeReason(reason), []);
  const [showPlans, setShowPlans] = useState(false);
  const [showDeleteAccount, setShowDeleteAccount] = useState(false);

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
    plan,
    features,
    ownProjects,
    actions,
    setViewMode
  } = useProjectManager({ onUpgradeRequired: requireUpgrade });
  const isFree = plan === 'free';
  const planValue = useMemo<PlanContextValue>(() => ({ plan, features, requireUpgrade }), [plan, features, requireUpgrade]);

  const [activeTab, setActiveTab] = useState<Tab>(Tab.BASIC);
  const [result, setResult] = useState<CalculationResult | null>(null);
  const [view, setView] = useState<'input' | 'results'>('input');
  const [openSections, setOpenSections] = useState<string[]>(['env', 'main']);
  const [show3D, setShow3D] = useState(false);
  const [copied, setCopied] = useState(false);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [calculating, setCalculating] = useState(false);
  const [showDirectory, setShowDirectory] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [activeHelpTopic, setActiveHelpTopic] = useState<HelpTopicKey | null>(null);
  const [scientificRefOpen, setScientificRefOpen] = useState(false);

  // State to handle auto-opening the pricing modal on landing page
  const [landingAction, setLandingAction] = useState<'pricing' | null>(null);

  // Plan elegido en la landing antes de iniciar sesión: se retoma al entrar a la app (tras el
  // redirect de Google), no antes, para que no se pierda en la recarga.
  const [pendingPlan, setPendingPlan] = useState<PlanKey | null>(null);
  const [pendingInterval, setPendingInterval] = useState<BillingInterval | undefined>(undefined);

  // Creación de proyectos en dos pasos: tras crear, se ofrece configurarlo a mano o con el asistente guiado.
  const [setupProjectId, setSetupProjectId] = useState<string | null>(null);
  const [wizardOpen, setWizardOpen] = useState(false);
  /** 'analyze' = el asistente se abre directo en el análisis con IA de los hallazgos del motor (sin las preguntas). */
  const [wizardEntry, setWizardEntry] = useState<'analyze' | undefined>(undefined);
  useEffect(() => {
    // Salir del proyecto (o abrir otro) descarta la oferta pendiente.
    if (setupProjectId && setupProjectId !== activeProjectId) setSetupProjectId(null);
    if (!activeProjectId) setWizardOpen(false);
  }, [activeProjectId, setupProjectId]);

  useEffect(() => {
    if (viewMode !== 'app') return;
    let savedPlan: PlanKey | null = null;
    let savedInterval: string | null = null;
    try {
      savedPlan = sessionStorage.getItem('livesync_selected_plan') as PlanKey | null;
      savedInterval = sessionStorage.getItem('livesync_selected_interval');
      sessionStorage.removeItem('livesync_selected_plan');
      sessionStorage.removeItem('livesync_selected_interval');
    } catch {
      /* sessionStorage no disponible */
    }
    if (!savedPlan || !['core', 'partner', 'corporate'].includes(savedPlan)) return;
    setPendingPlan(savedPlan);
    if (savedInterval === 'month' || savedInterval === 'year') setPendingInterval(savedInterval);
    if (isFree) {
      if (savedPlan === 'core') setUpgradeReason('generic');
      else setShowPlans(true);
    }
  }, [viewMode, isFree]);

  // Si el usuario pasa a un plan de pago (licencia canjeada, pago verificado), el paywall sobra.
  useEffect(() => {
    if (!isFree) setUpgradeReason(null);
  }, [isFree]);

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

  const applySplayPreset = (type: SplayPreset) => {
    actions.updateProjectData({ splayAngles: splayPresetText(type, state.paBoxCount) });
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
        height: Math.min(30, state.paHeight || 6), // altura de la caja superior sobre el suelo (H-02): por defecto, la del PA (máx. 30 m, el rango del campo)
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

  // La simulación (~0.3 s) corre en el Web Worker del motor (utils/physicsClient.ts).
  const calculate = useCallback(async () => {
    if (calculating) return;
    setCalculating(true);
    try {
      const { simulateSystem } = await import('./utils/physicsClient');
      const result = await simulateSystem(state);
      setResult(result);
      setView('results');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (error) {
      console.error('System simulation failed:', error);
      alert('No se pudo calcular el sistema. Revisa los datos e inténtalo de nuevo.');
    } finally {
      setCalculating(false);
    }
  }, [state, calculating]);

  // El asistente de IA no calcula: si aún no hay resultados, los calcula el motor (sin cambiar de vista) y se los entrega.
  const ensureResult = useCallback(async (): Promise<CalculationResult | null> => {
    if (result) return result;
    try {
      const { simulateSystem } = await import('./utils/physicsClient');
      const r = await simulateSystem(state);
      setResult(r);
      return r;
    } catch (error) {
      console.error('System simulation failed:', error);
      return null;
    }
  }, [result, state]);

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
      // Plan Gratis: pie "Calculado con LiveSync Pro" en cada página (docs/ESTRATEGIA_CRECIMIENTO.md §5).
      await generateSystemReportPDF(state, activeProject, result, { watermark: !features.export_clean_pdf });
    } catch (error) {
      console.error('PDF generation failed:', error);
    }
    setGeneratingPdf(false);
  };

  const handleDownloadDXF = async () => {
    if (!result) return;
    if (!features.export_cad) {
      requireUpgrade('export_cad');
      return;
    }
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

  if (viewMode === 'error') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-950 p-6">
        <div className="w-full max-w-sm bg-slate-900 border border-white/10 rounded-2xl p-8 text-center shadow-2xl">
          <div className="w-14 h-14 bg-amber-500/10 rounded-full flex items-center justify-center mx-auto mb-4 border border-amber-500/20">
            <AlertTriangle size={28} className="text-amber-400" />
          </div>
          <h2 className="text-xl font-bold text-white mb-2">No se pudo verificar tu sesión</h2>
          <p className="text-slate-400 text-sm mb-6">Revisa tu conexión e inténtalo de nuevo.</p>
          <button
            onClick={() => actions.refreshUser()}
            className="w-full py-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-black font-bold text-sm flex items-center justify-center gap-2 mb-3"
          >
            <RefreshCw size={16} /> Reintentar
          </button>
          <button onClick={handleLogout} className="text-xs text-slate-500 hover:text-red-400 inline-flex items-center gap-2">
            <LogOut size={12} /> Cerrar sesión
          </button>
        </div>
      </div>
    );
  }

  // --- APP VIEW ---
  return (
    <PlanProvider value={planValue}>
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
        {showPlans && (
          <PlansView
            currentUser={currentUser}
            pendingPlan={pendingPlan}
            initialInterval={pendingInterval}
            onClose={() => setShowPlans(false)}
            onLogout={() => { setShowPlans(false); handleLogout(); }}
            onDeleteAccount={() => setShowDeleteAccount(true)}
            onRedeemLicense={actions.redeemLicense}
            onJoinTeam={actions.joinTeam}
          />
        )}
        {showDeleteAccount && currentUser && (
          <DeleteAccountDialog
            email={currentUser.email}
            onClose={() => setShowDeleteAccount(false)}
            onDeleted={() => { setShowDeleteAccount(false); setShowPlans(false); handleLogout(); }}
          />
        )}
        {upgradeReason && (
          <UpgradeModal
            reason={upgradeReason}
            initialInterval={pendingInterval}
            onClose={() => setUpgradeReason(null)}
            onRedeemLicense={actions.redeemLicense}
            onShowPlans={() => { setUpgradeReason(null); setShowPlans(true); }}
          />
        )}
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
        isFree={isFree}
        onUpgrade={() => requireUpgrade('generic')}
      />

      <MobileMenu
        isOpen={mobileMenuOpen}
        onBackToHub={handleBackToHub}
        onShowDirectory={() => setShowDirectory(true)}
        onOpenHelp={() => openHelp('ENV_BASIC')}
        onLogout={handleLogout}
        onClose={() => setMobileMenuOpen(false)}
        onShowPlans={() => setShowPlans(true)}
        isFree={isFree}
      />

      <main className="flex-1 w-full max-w-7xl mx-auto md:px-6 z-10">
        <ChunkErrorBoundary>
        <Suspense fallback={<ViewLoading />}>
        {!activeProjectId ? (
          <ProjectHub
            projects={projects}
            onOpenProject={handleOpenProject}
            onCreateProject={(name, client, isTeam) => actions.createProject(name, client, isTeam, (id) => setSetupProjectId(id))}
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
            features={features}
            ownProjects={ownProjects}
            onRequireUpgrade={requireUpgrade}
          />
        ) : (
          <div className="py-8 md:py-12">
            <CloudSyncIndicator currentUser={currentUser} />

            {setupProjectId && setupProjectId === activeProjectId && view === 'input' && !wizardOpen && (
              <SetupMethodChooser
                projectName={activeProject?.name ?? ''}
                freePlan={isFree}
                onManual={() => setSetupProjectId(null)}
                onAssisted={() => { setSetupProjectId(null); setWizardEntry(undefined); setWizardOpen(true); }}
              />
            )}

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
                calculating={calculating}
                onOpenWizard={() => { setWizardEntry(undefined); setWizardOpen(true); }}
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
                cleanPdf={features.export_clean_pdf}
                canExportCad={features.export_cad}
                onRequireUpgrade={requireUpgrade}
                onUpdateState={actions.updateProjectData}
              />
            )}
          </div>
        )}
        </Suspense>
        </ChunkErrorBoundary>
      </main>

      {/* Asistente guiado de configuración (carga el inventario y el motor solo al abrirse). */}
      {wizardOpen && activeProjectId && currentUser && (
        <Suspense fallback={null}>
          <ConfigWizardHost
            projectId={activeProjectId}
            projectName={activeProject?.name ?? ''}
            state={state}
            features={features}
            entry={wizardEntry}
            onApply={(next) => actions.updateProjectData(next)}
            onClose={() => { setWizardOpen(false); setWizardEntry(undefined); }}
            onCalculate={() => { setWizardOpen(false); setWizardEntry(undefined); calculate(); }}
            onTrialSync={actions.consumeAiTrial}
          />
        </Suspense>
      )}

      {/* Ingeniero IA para todo usuario con sesión y proyecto abierto: en Gratis, 3 preguntas de bienvenida. */}
      {activeProjectId && currentUser && (
        <Suspense fallback={null}>
          <AssistantPanel
            projectName={activeProject?.name}
            state={state}
            result={result}
            features={features}
            onUpgrade={requireUpgrade}
            onAnswered={actions.consumeAiTrial}
            onTrialSync={actions.consumeAiTrial}
            onEnsureResult={ensureResult}
            onAnalyze={() => { setWizardEntry('analyze'); setWizardOpen(true); }}
          />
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
            <button
              onClick={() => setShowPlans(true)}
              className={`uppercase font-bold tracking-wider whitespace-nowrap hover:text-white ${isFree ? 'text-slate-300' : 'text-cyan-500'}`}
              title="Planes y licencia"
            >
              Plan: {isFree ? 'Gratis' : plan === 'core' ? 'Pro' : plan === 'partner' ? 'Partner' : 'Corporativo'}
            </button>
            <span title="ID de usuario" className="hidden sm:inline">UID: {currentUser.id.substring(0, 8)}...</span>
            <span className="text-cyan-500 font-bold border-l border-white/10 pl-4 flex items-center gap-1">
              <Database size={10} /> CLOUD SYNC ACTIVE
            </span>
          </div>
        </footer>
      )}
    </div>
    </PlanProvider>
  );
};

export default App;