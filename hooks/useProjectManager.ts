
import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { api, ApiError, type ApiProject, type TeamMember } from '../lib/api';
import { AppState, Project, UserProfile } from '../types';
import { afterAiAnswer, canCreateProject, featuresFor, ownProjectCount, planFor, type UpgradeReason } from '../lib/plan';
// Nombres de modelo por defecto desde el catálogo (ids estables): antes eran
// literales ('L-Acoustics K2') que no coincidían con ninguna entrada y el motor
// caía al genérico de 140 dB (auditoría física 2026-10).
import { DEFAULT_SPEAKER_MODELS } from '../constants';
// Torres en ft → m al cargar (la UI etiqueta las distancias en metros). Módulo
// pequeño sin dependencias del motor: no arrastra el motor al bundle de la landing.
import { normalizeTowerDistances } from '../utils/physics/units';

const DEFAULT_STATE: AppState = {
    temperature: 20, showtimeTemperature: 20, distanceUnit: 'm', humidity: 50, altitude: 0, altitudeUnit: 'm', tempAtAltitude: false, windSpeed: 0, windDirection: 0, venueType: 'outdoor', stageLayout: 'proscenium', groundType: 'grass', roomDimensions: { length: 30, width: 20, height: 10, wallMaterial: 'concrete', ceilingMaterial: 'metal', floorMaterial: 'concrete' }, venueOccupancy: 0, mainPASetup: 'stereo', paModel: DEFAULT_SPEAKER_MODELS.pa, paHeight: 6, stageWidth: 12, paBoxCount: 12, speakerCableGauge: 10, cableLengthMeters: 20, subModel: DEFAULT_SPEAKER_MODELS.sub, subBoxCount: 12, subArrayMode: 'omni', subDistance: 0, crossoverFreq: 80, crossoverFilterType: 'LR24', splayAngles: "", frontFill: { enabled: false, model: DEFAULT_SPEAKER_MODELS.frontFill, count: 6, spacing: 2 }, outFill: { enabled: false, model: DEFAULT_SPEAKER_MODELS.outFill, count: 8 }, monitorConfig: { wedges: { enabled: false, model: DEFAULT_SPEAKER_MODELS.wedge, count: 8, mixes: 8 }, sidefills: { enabled: false, model: DEFAULT_SPEAKER_MODELS.sidefill, count: 6 }, iems: { enabled: false, count: 4, type: 'stereo' } }, targetSPL: 105, targetDistance: 30, fohDistance: 40, precedenceMs: 15, riggingCapPerPoint: 1000, riggingPointsPerArray: 2, powerVoltage: 220, powerPhase: 'three', powerGroundCheck: false, ampTopology: 'modern_pfc', amplifierBrand: null, amplifierModel: null, amplifierMode: 'legacy_pfc', networkConfig: { protocol: 'dante', sampleRate: 48000, bitDepth: 24, channelCount: 64, redundancy: true }, fohConfig: { consoleModel: 'DiGiCo Quantum 338', consoleQuantity: 1, consoleMode: 'Main Only', driveProcessor: 'Lake LM44', snakeType: 'digital_fiber', fohInfrastructure: 'Riser 4m x 3m (Techada)', notes: '' }, towers: [{ id: 'Delay 1', distance: 20, distanceUnit: 'm', height: 0, model: DEFAULT_SPEAKER_MODELS.tower, boxCount: 8, count: 2, width: 16 }], beamformingConfig: { enabled: true, gridResolution: 'medium', frequencies: [1000, 2000, 4000, 8000, 16000], includeGratingLobes: true, useWebWorker: false }
};

/** 'error': no se pudo verificar la sesión (red/servidor). Sin licencia ya no se bloquea: entra al plan Gratis. */
export type ViewMode = 'landing' | 'login' | 'checking' | 'error' | 'app';
export type SyncStatus = 'idle' | 'saving' | 'saved' | 'error';

const LOCAL_CACHE_KEY = 'livesync_projects';

function fromApi(p: ApiProject): Project {
    const data = (p.data || {}) as Partial<AppState> & { _meta_client?: string };
    return {
        id: p.id,
        name: p.name,
        client: data._meta_client || '',
        createdAt: new Date(p.created_at).getTime(),
        lastModified: new Date(p.updated_at).getTime(),
        team_id: p.team_id || undefined,
        user_id: p.user_id,
        data: normalizeTowerDistances({ ...DEFAULT_STATE, ...data } as AppState),
    };
}

function errorMessage(e: unknown, fallback: string): string {
    if (e instanceof ApiError) return e.message;
    return fallback;
}

interface ProjectManagerOptions {
    /** Abre el paywall cuando una acción requiere Pro (límite de proyectos, etc.). */
    onUpgradeRequired?: (reason: UpgradeReason) => void;
}

/**
 * Estado de sesión, licencia, proyectos y equipo. Toda decisión de acceso la toma
 * el servidor (Cloudflare Worker); este hook solo refleja su respuesta.
 */
export const useProjectManager = (options: ProjectManagerOptions = {}) => {
    const onUpgradeRequiredRef = useRef(options.onUpgradeRequired);
    onUpgradeRequiredRef.current = options.onUpgradeRequired;
    const requireUpgrade = (reason: UpgradeReason) => onUpgradeRequiredRef.current?.(reason);

    const [viewMode, setViewMode] = useState<ViewMode>('landing');
    const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
    const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
    const [projects, setProjects] = useState<Project[]>([]);
    const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
    const [isLoadingProjects, setIsLoadingProjects] = useState(false);

    // Cloud Sync States
    const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
    const [syncMessage, setSyncMessage] = useState<string>('');

    const saveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    /** Último guardado que falló (p. ej. sin conexión): se reintenta al volver la red. */
    const failedSaveRef = useRef<Project | null>(null);
    const isCheckingRef = useRef(false);

    const activeProject = projects.find(p => p.id === activeProjectId);
    const state = activeProject ? activeProject.data : DEFAULT_STATE;

    // Plan y funciones efectivas (servidor = fuente de verdad; sin `features`, se deduce de has_access).
    const plan = planFor(currentUser);
    const features = useMemo(() => featuresFor(currentUser), [currentUser]);
    const ownProjects = ownProjectCount(projects, currentUser?.id);

    const loadLocalProjects = () => {
        try {
            const saved = localStorage.getItem(LOCAL_CACHE_KEY);
            if (saved) setProjects((JSON.parse(saved) as Project[]).map(p => ({ ...p, data: normalizeTowerDistances(p.data) })));
        } catch (e) {
            console.error('Local load error', e);
        }
    };

    const cacheProjectsLocally = (list: Project[]) => {
        try {
            localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(list));
        } catch {
            /* almacenamiento lleno o bloqueado: la nube es la fuente de verdad */
        }
    };

    const fetchCloudProjects = async () => {
        try {
            const list = (await api.listProjects()).map(fromApi);
            setProjects(list);
            cacheProjectsLocally(list);
            setSyncStatus('saved');
            setSyncMessage('Sincronizado');
        } catch (err) {
            console.error('Error fetching cloud projects:', err);
            loadLocalProjects();
            setSyncStatus('error');
            setSyncMessage(errorMessage(err, 'Error de conexión'));
        }
    };

    /** Carga equipo (nombre, código de invitación y miembros si es dueño) y lo fusiona en el perfil. */
    const fetchTeam = async (profile: UserProfile): Promise<UserProfile> => {
        if (!profile.team_id) {
            setTeamMembers([]);
            return profile;
        }
        try {
            const team = await api.myTeam();
            setTeamMembers(team?.members ?? []);
            return {
                ...profile,
                team_name: team?.name ?? null,
                team_join_code: team?.join_code ?? null,
                team_max_members: team?.max_members,
            };
        } catch (e) {
            console.error('Fetch team error', e);
            return profile;
        }
    };

    const checkSubscription = useCallback(async (isSilentRefresh = false) => {
        if (isCheckingRef.current) return;
        isCheckingRef.current = true;
        if (!isSilentRefresh) setViewMode('checking');
        try {
            let profile = await api.me();
            profile = await fetchTeam(profile);
            setCurrentUser(profile);
            // Con sesión se entra siempre: sin plan de pago es el plan Gratis (docs/ESTRATEGIA_CRECIMIENTO.md).
            setViewMode('app');
            fetchCloudProjects();
        } catch (err) {
            if (err instanceof ApiError && err.status === 401) {
                setCurrentUser(null);
                setViewMode('landing');
            } else {
                console.error('Auth check error:', err);
                setViewMode('error');
            }
        } finally {
            isCheckingRef.current = false;
        }
    }, []);

    const refreshUser = async () => {
        isCheckingRef.current = false;
        await checkSubscription(false);
    };

    /** Relee solo el plan y las funciones (sin recargar proyectos ni cambiar de vista). */
    const refreshPlan = async () => {
        try {
            const me = await api.me();
            if (!me.features) return; // servidor anterior al contrato de planes: se conserva lo local
            setCurrentUser(prev => (prev && prev.id === me.id
                ? { ...prev, plan: me.plan, features: me.features, has_access: me.has_access, subscription_status: me.subscription_status }
                : prev));
        } catch {
            /* sin red: se conserva el contador local */
        }
    };

    /** Tras una respuesta del Ingeniero IA: resta una pregunta de bienvenida (o usa el valor del servidor). */
    const consumeAiTrial = (remaining?: number | null) => {
        setCurrentUser(prev => {
            if (!prev) return prev;
            const current = featuresFor(prev);
            if (current.ai !== 'trial') return prev;
            return { ...prev, features: afterAiAnswer(current, remaining) };
        });
    };

    /** El servidor respondió AI_TRIAL_USED: no quedan preguntas de bienvenida. */
    const markAiTrialUsed = () => consumeAiTrial(0);

    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        const authError = params.get('auth_error');
        if (authError) {
            // Limpia el parámetro y muestra el login con el error.
            params.delete('auth_error');
            const qs = params.toString();
            window.history.replaceState(null, '', window.location.pathname + (qs ? `?${qs}` : '') + window.location.hash);
            try { sessionStorage.setItem('livesync_auth_error', authError); } catch { /* noop */ }
        }
        if (authError) {
            setViewMode('login');
            return;
        }
        // El servidor decide: si hay cookie de sesión válida, /api/auth/me responde 200.
        checkSubscription(false);
    }, [checkSubscription]);

    const logout = async () => {
        try {
            await api.logout();
        } catch (e) {
            console.error('Logout error', e);
        }
        try { localStorage.removeItem(LOCAL_CACHE_KEY); } catch { /* noop */ }
        setCurrentUser(null);
        setProjects([]);
        setTeamMembers([]);
        setActiveProjectId(null);
        setViewMode('landing');
    };

    const saveProjectToCloud = async (project: Project) => {
        setSyncStatus('saving');
        setSyncMessage('Guardando...');
        try {
            const saved = await api.saveProject(project.id, {
                name: project.name,
                data: { ...project.data, _meta_client: project.client },
                team_id: project.team_id || null,
            });
            setProjects(prev => prev.map(p => (p.id === saved.id ? { ...p, user_id: saved.user_id, team_id: saved.team_id || undefined } : p)));
            if (failedSaveRef.current?.id === project.id) failedSaveRef.current = null;
            setSyncStatus('saved');
            setSyncMessage('Guardado en Nube');
            setTimeout(() => setSyncMessage(''), 3000);
        } catch (error) {
            if (error instanceof ApiError && error.code === 'FREE_PROJECT_LIMIT') {
                // El servidor no creó el proyecto (4.º propio en Gratis): se revierte la copia local.
                setProjects(prev => prev.filter(p => p.id !== project.id));
                setActiveProjectId(prev => (prev === project.id ? null : prev));
                if (failedSaveRef.current?.id === project.id) failedSaveRef.current = null;
                setSyncStatus('idle');
                setSyncMessage('');
                requireUpgrade('projects');
                return;
            }
            console.error('Cloud Save Error:', error);
            failedSaveRef.current = project;
            setSyncStatus('error');
            setSyncMessage(errorMessage(error, 'Error al guardar'));
        }
    };

    /** Límite de proyectos propios del plan: si no cabe otro, abre el paywall y no crea nada. */
    const ensureProjectSlot = (): boolean => {
        if (canCreateProject(features, ownProjects)) return true;
        requireUpgrade('projects');
        return false;
    };

    const createProject = async (name: string, client: string, isTeamProject: boolean): Promise<boolean> => {
        if (!ensureProjectSlot()) return false;
        const newProject: Project = {
            id: crypto.randomUUID(),
            name,
            client,
            createdAt: Date.now(),
            lastModified: Date.now(),
            data: DEFAULT_STATE,
            team_id: (isTeamProject && currentUser?.team_id) ? currentUser.team_id : undefined,
            user_id: currentUser?.id
        };
        setProjects(prev => [newProject, ...prev]);
        setActiveProjectId(newProject.id);
        if (currentUser) saveProjectToCloud(newProject);
        return true;
    };

    const deleteProject = async (id: string) => {
        setProjects(prev => prev.filter(p => p.id !== id));
        if (activeProjectId === id) setActiveProjectId(null);
        if (currentUser) {
            try {
                await api.deleteProject(id);
            } catch (error) {
                console.error('Delete Error', error);
                setSyncStatus('error');
                setSyncMessage(errorMessage(error, 'No se pudo eliminar'));
            }
        }
    };

    const renameProject = async (id: string, newName: string) => {
        setProjects(prev => prev.map(p => p.id === id ? { ...p, name: newName, lastModified: Date.now() } : p));
        const project = projects.find(p => p.id === id);
        if (project && currentUser) saveProjectToCloud({ ...project, name: newName });
    };

    const toggleProjectVisibility = async (project: Project) => {
        if (!currentUser) return;
        const newTeamId = project.team_id ? null : currentUser.team_id;
        if (!newTeamId && !project.team_id) {
            alert('No perteneces a un equipo para compartir este proyecto.');
            return;
        }
        const updatedProject = { ...project, team_id: newTeamId || undefined };
        setProjects(prev => prev.map(p => p.id === project.id ? updatedProject : p));
        saveProjectToCloud(updatedProject);
    };

    const duplicateProject = async (project: Project) => {
        if (!ensureProjectSlot()) return;
        const newProject: Project = {
            ...project,
            id: crypto.randomUUID(),
            name: `${project.name} (Copia)`,
            createdAt: Date.now(),
            lastModified: Date.now(),
            user_id: currentUser?.id
        };
        setProjects(prev => [newProject, ...prev]);
        if (currentUser) saveProjectToCloud(newProject);
    };

    // Sin conexión los cálculos siguen funcionando (corren en el navegador); al volver la red se
    // sube automáticamente el último estado que no se pudo guardar.
    useEffect(() => {
        const onOnline = () => {
            const pending = failedSaveRef.current;
            if (!pending || !currentUser) return;
            const latest = projects.find(p => p.id === pending.id) ?? pending;
            void saveProjectToCloud(latest);
        };
        window.addEventListener('online', onOnline);
        return () => window.removeEventListener('online', onOnline);
    });

    const updateProjectData = (updates: Partial<AppState>) => {
        if (!activeProjectId) return;
        setProjects(prev => prev.map(p => {
            if (p.id === activeProjectId) {
                const updatedProject = { ...p, lastModified: Date.now(), data: { ...p.data, ...updates } };
                if (currentUser) {
                    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
                    saveTimeoutRef.current = setTimeout(() => saveProjectToCloud(updatedProject), 2000);
                }
                return updatedProject;
            }
            return p;
        }));
    };

    // Sincronización manual: sube todo lo local; si un proyecto ya no es editable
    // (p. ej. de otro usuario), se recupera como copia propia para no perder trabajo.
    const manualSync = async () => {
        if (!currentUser) return;
        setIsLoadingProjects(true);
        setSyncStatus('saving');
        setSyncMessage('Sincronizando...');
        let successCount = 0;
        for (const p of projects) {
            const payload = { name: p.name, data: { ...p.data, _meta_client: p.client }, team_id: p.team_id || null };
            try {
                await api.saveProject(p.id, payload);
                successCount++;
            } catch (err) {
                if (err instanceof ApiError && (err.status === 404 || err.status === 403) && err.code !== 'LICENSE_REQUIRED' && err.code !== 'FREE_PROJECT_LIMIT') {
                    try {
                        const newId = crypto.randomUUID();
                        await api.saveProject(newId, { ...payload, name: `${p.name} (Recuperado)`, team_id: null });
                        successCount++;
                    } catch (inner) {
                        console.warn(`Failed to recover project ${p.name}`, inner);
                    }
                } else {
                    console.warn(`Failed to sync project ${p.name}`, err);
                }
            }
        }
        await fetchCloudProjects();
        setSyncStatus('saved');
        setSyncMessage(`Sincronizado (${successCount})`);
        setTimeout(() => setSyncMessage(''), 3000);
        setIsLoadingProjects(false);
    };

    const joinTeam = async (code: string) => {
        if (!currentUser) return;
        try {
            await api.joinTeam(code);
            alert('Te has unido al equipo correctamente.');
            await refreshUser();
        } catch (e) {
            console.error('Join Team Error', e);
            alert('Error al unirse: ' + errorMessage(e, 'Código inválido'));
        }
    };

    const redeemLicense = async (code: string): Promise<boolean> => {
        if (!currentUser || !code.trim()) return false;
        try {
            const res = await api.redeemLicense(code.trim().toUpperCase());
            alert(res.message || 'Licencia activada con éxito.');
            await refreshUser();
            return true;
        } catch (e) {
            console.error('Redeem Error', e);
            alert('Error: ' + errorMessage(e, 'Código inválido o expirado.'));
            return false;
        }
    };

    const createTeam = async () => {
        if (!currentUser) return;
        try {
            const res = await api.createTeam();
            alert(`Equipo listo. Código de invitación: ${res.team.join_code}`);
            await refreshUser();
        } catch (e) {
            console.error('Create Team Error', e);
            alert('Error: ' + errorMessage(e, 'No se pudo crear el equipo.'));
        }
    };

    const leaveTeam = async () => {
        if (!currentUser) return;
        if (currentUser.role === 'owner') {
            alert("El dueño no puede abandonar el equipo. Usa la opción 'Disolver Equipo' en su lugar.");
            return;
        }
        try {
            await api.leaveTeam();
            setProjects(prev => prev.map(p => (p.user_id === currentUser.id && p.team_id ? { ...p, team_id: undefined } : p)));
            await refreshUser();
        } catch (e) {
            console.error('Leave error', e);
            alert('Error al abandonar el equipo: ' + errorMessage(e, ''));
        }
    };

    const kickMember = async (memberId: string) => {
        if (!currentUser || currentUser.role !== 'owner') return;
        const backupMembers = [...teamMembers];
        setTeamMembers(prev => prev.filter(m => m.id !== memberId));
        try {
            await api.kickMember(memberId);
        } catch (e) {
            setTeamMembers(backupMembers);
            console.error('Kick Error:', e);
            alert('Error al eliminar: ' + errorMessage(e, ''));
        }
    };

    const dissolveTeam = async () => {
        if (!currentUser || currentUser.role !== 'owner') {
            alert('Solo el owner puede disolver el equipo.');
            return;
        }
        const confirmed = confirm(
            '¿Estás seguro de que deseas disolver el equipo?\n\n' +
            'Esta acción:\n' +
            '- Expulsará a todos los miembros (perderán acceso)\n' +
            '- Convertirá todos los proyectos compartidos en privados\n' +
            '- TÚ mantendrás tu licencia corporativa activa\n' +
            '- NO se puede deshacer\n\n' +
            '¿Continuar?'
        );
        if (!confirmed) return;
        try {
            const res = await api.dissolveTeam();
            alert(`Equipo disuelto exitosamente.\n\n${res.members_affected} miembro(s) afectado(s).\nTu licencia corporativa sigue activa.`);
            setTeamMembers([]);
            setProjects(prev => prev.map(p => ({ ...p, team_id: undefined })));
            await refreshUser();
        } catch (e) {
            console.error('Dissolve Team Error:', e);
            alert('Error al disolver el equipo: ' + errorMessage(e, ''));
        }
    };

    const refreshTeamMembers = async () => {
        if (currentUser?.team_id && currentUser.role === 'owner') {
            setCurrentUser(await fetchTeam(currentUser));
        }
    };

    return {
        viewMode,
        setViewMode,
        currentUser,
        teamMembers,
        projects,
        activeProject,
        activeProjectId,
        state,
        isLoadingProjects,
        plan,
        features,
        ownProjects,
        syncStatus, // Export for UI
        syncMessage, // Export for UI
        actions: {
            logout,
            createProject,
            deleteProject,
            renameProject,
            duplicateProject,
            toggleProjectVisibility,
            updateProjectData,
            manualSync,
            openProject: setActiveProjectId,
            closeProject: () => setActiveProjectId(null),
            resetProject: () => updateProjectData(DEFAULT_STATE),
            joinTeam,
            redeemLicense,
            createTeam,
            leaveTeam,
            kickMember,
            dissolveTeam,
            refreshUser,
            refreshPlan,
            consumeAiTrial,
            markAiTrialUsed,
            refreshTeamMembers
        }
    };
};
