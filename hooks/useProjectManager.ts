
import { useState, useEffect, useRef, useCallback } from 'react';
import { supabase } from '../lib/supabaseClient';
import { AppState, Project, UserProfile } from '../types';

const DEFAULT_STATE: AppState = {
    temperature: 20, showtimeTemperature: 20, distanceUnit: 'm', humidity: 50, altitude: 0, altitudeUnit: 'm', tempAtAltitude: false, windSpeed: 0, windDirection: 0, venueType: 'outdoor', stageLayout: 'proscenium', groundType: 'grass', roomDimensions: { length: 30, width: 20, height: 10, wallMaterial: 'concrete', ceilingMaterial: 'metal', floorMaterial: 'concrete' }, venueOccupancy: 0, mainPASetup: 'stereo', paModel: 'L-Acoustics K2', paHeight: 6, stageWidth: 12, paBoxCount: 12, speakerCableGauge: 10, cableLengthMeters: 20, subModel: 'L-Acoustics KS28', subBoxCount: 12, subArrayMode: 'omni', subDistance: 0, crossoverFreq: 80, crossoverFilterType: 'LR24', splayAngles: "", frontFill: { enabled: false, model: 'L-Acoustics Kara II', count: 6, spacing: 2 }, outFill: { enabled: false, model: 'L-Acoustics Kara II', count: 8 }, monitorConfig: { wedges: { enabled: false, model: 'L-Acoustics X15 HiQ', count: 8, mixes: 8 }, sidefills: { enabled: false, model: 'L-Acoustics Kara II (Side)', count: 6 }, iems: { enabled: false, count: 4, type: 'stereo' } }, targetSPL: 105, targetDistance: 30, fohDistance: 40, precedenceMs: 15, riggingCapPerPoint: 1000, riggingPointsPerArray: 2, powerVoltage: 220, powerPhase: 'three', powerGroundCheck: false, ampTopology: 'modern_pfc', amplifierBrand: null, amplifierModel: null, amplifierMode: 'legacy_pfc', networkConfig: { protocol: 'dante', sampleRate: 48000, bitDepth: 24, channelCount: 64, redundancy: true }, fohConfig: { consoleModel: 'DiGiCo Quantum 338', consoleQuantity: 1, consoleMode: 'Main Only', driveProcessor: 'Lake LM44', snakeType: 'digital_fiber', fohInfrastructure: 'Riser 4m x 3m (Techada)', notes: '' }, towers: [{ id: 'Delay 1', distance: 20, distanceUnit: 'm', height: 0, model: 'L-Acoustics Kara II', boxCount: 8, count: 2, width: 16 }], beamformingConfig: { enabled: true, gridResolution: 'medium', frequencies: [1000, 2000, 4000, 8000, 16000], includeGratingLobes: true, useWebWorker: false }
};

export type ViewMode = 'landing' | 'login' | 'checking' | 'locked' | 'app';
export type SyncStatus = 'idle' | 'saving' | 'saved' | 'error';

export const useProjectManager = () => {
    const [viewMode, setViewMode] = useState<ViewMode>('landing');
    const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
    const [teamMembers, setTeamMembers] = useState<any[]>([]);
    const [projects, setProjects] = useState<Project[]>([]);
    const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
    const [isLoadingProjects, setIsLoadingProjects] = useState(false);

    // Cloud Sync States
    const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
    const [syncMessage, setSyncMessage] = useState<string>('');

    const saveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const isCheckingRef = useRef(false);
    const isLoggingOutRef = useRef(false);

    const activeProject = projects.find(p => p.id === activeProjectId);
    const state = activeProject ? activeProject.data : DEFAULT_STATE;

    const loadLocalProjects = () => {
        if (isLoggingOutRef.current) return;
        const saved = localStorage.getItem('livesync_projects');
        if (saved) {
            try { setProjects(JSON.parse(saved)); } catch (e) { console.error("Local load error", e); }
        }
    };

    const fetchTeamMembers = async (teamId: string) => {
        console.log('[DEBUG] fetchTeamMembers llamado con teamId:', teamId);
        try {
            const { data, error } = await supabase
                .from('profiles')
                .select('id, email, role, subscription_status')
                .eq('team_id', teamId);

            console.log('[DEBUG] fetchTeamMembers resultado:', { data, error });

            if (error) {
                console.error('[ERROR] fetchTeamMembers error:', error);
                return;
            }

            if (data) {
                console.log('[DEBUG] fetchTeamMembers - miembros encontrados:', data.length);
                setTeamMembers(data);
            } else {
                console.warn('[WARN] fetchTeamMembers - sin datos');
            }
        } catch (e) {
            console.error("Fetch members error", e);
        }
    };

    const fetchCloudProjects = async (user: UserProfile) => {
        try {
            let query = supabase
                .from('projects')
                .select('*')
                .order('updated_at', { ascending: false });

            if (user.team_id) {
                query = query.or(`user_id.eq.${user.id},team_id.eq.${user.team_id}`);
            } else {
                query = query.eq('user_id', user.id);
            }

            const { data, error } = await query;

            if (error) {
                console.error("Supabase Fetch Error:", error);
                throw error;
            }

            if (data) {
                const mappedProjects: Project[] = data.map(p => ({
                    id: p.id,
                    name: p.name,
                    client: p.data?._meta_client || '',
                    createdAt: new Date(p.created_at).getTime(),
                    lastModified: new Date(p.updated_at).getTime(),
                    team_id: p.team_id,
                    user_id: p.user_id,
                    data: p.data || DEFAULT_STATE
                }));
                setProjects(mappedProjects);
                localStorage.removeItem('livesync_projects');
                setSyncStatus('saved');
                setSyncMessage('Sincronizado');
            }
        } catch (err: any) {
            console.error("Error fetching cloud projects:", err);
            loadLocalProjects();
            setSyncStatus('error');
            setSyncMessage(err.message || 'Error de conexión');
        }
    };

    const checkSubscription = async (userId: string, email: string, isSilentRefresh = false) => {
        if (isCheckingRef.current) return;
        isCheckingRef.current = true;
        isLoggingOutRef.current = false;

        if (!isSilentRefresh) setViewMode('checking');

        const safetyTimer = setTimeout(() => {
            if (isCheckingRef.current) {
                isCheckingRef.current = false;
                if (!isSilentRefresh) setViewMode('locked');
            }
        }, 5000);

        try {
            let profile: any = null;

            const { data, error } = await supabase
                .from('profiles')
                .select('*')
                .eq('id', userId)
                .maybeSingle();

            if (data) {
                profile = data;
                console.log('[AUTH] Perfil encontrado en Supabase:', profile);
            } else {
                console.log('[AUTH] Perfil NO encontrado, creando nuevo...');
                const { data: newProfile } = await supabase
                    .from('profiles')
                    .insert({ id: userId, email: email, subscription_status: 'trial', role: 'member' })
                    .select().single();
                profile = newProfile;
                console.log('[AUTH] Nuevo perfil creado:', profile);
            }

            let finalStatus = profile?.subscription_status || 'expired';
            console.log('[AUTH] Status inicial:', finalStatus);

            if (profile?.subscription_end_date) {
                const expiry = new Date(profile.subscription_end_date).getTime();
                const now = Date.now();
                console.log('[AUTH] Verificando expiración:', {
                    subscription_end_date: profile.subscription_end_date,
                    expiry_timestamp: expiry,
                    now_timestamp: now,
                    expiry_date: new Date(expiry).toISOString(),
                    now_date: new Date(now).toISOString(),
                    is_expired: expiry < now,
                    finalStatus: finalStatus
                });

                if (expiry < Date.now() && finalStatus !== 'partner') {
                    console.log('[AUTH] ⚠️ Licencia EXPIRADA, cambiando a expired');
                    finalStatus = 'expired';
                } else {
                    console.log('[AUTH] ✓ Licencia VIGENTE');
                }
            } else {
                console.log('[AUTH] Sin fecha de expiración');
            }

            console.log('[AUTH] Status después de validar fecha:', finalStatus);

            if (profile?.team_id && profile?.role === 'member') {
                console.log('[AUTH] Usuario es MEMBER de equipo, verificando owner...');
                const { data: ownerStatus, error: rpcError } = await supabase
                    .rpc('get_team_owner_status', { check_team_id: profile.team_id });

                console.log('[AUTH] Owner status:', { ownerStatus, rpcError });

                if (!rpcError && (ownerStatus === 'active' || ownerStatus === 'partner')) {
                    console.log('[AUTH] Owner activo, heredando status active');
                    finalStatus = 'active';
                }
            } else {
                console.log('[AUTH] Usuario NO es member (role:', profile?.role, '), saltando verificación de owner');
            }

            const tierLower = profile?.subscription_tier ? profile.subscription_tier.toLowerCase() : 'standard';

            const userProfile: UserProfile = {
                id: userId,
                email: email,
                subscription_status: finalStatus,
                subscription_tier: tierLower as any,
                subscription_end_date: profile?.subscription_end_date,
                // Stripe fields
                stripe_customer_id: profile?.stripe_customer_id,
                stripe_subscription_id: profile?.stripe_subscription_id,
                stripe_price_id: profile?.stripe_price_id,
                payment_method: profile?.payment_method || 'none',
                cancel_at_period_end: profile?.cancel_at_period_end || false,
                // Team fields
                team_id: profile?.team_id,
                role: profile?.role
            };

            setCurrentUser(userProfile);

            if (finalStatus === 'active' || finalStatus === 'partner') {
                setViewMode('app');
                fetchCloudProjects(userProfile);
                if (userProfile.team_id && userProfile.role === 'owner') {
                    fetchTeamMembers(userProfile.team_id);
                }
            } else {
                setViewMode('locked');
            }

        } catch (err: any) {
            console.error("Auth Logic Error:", err);
            setViewMode('locked');
        } finally {
            clearTimeout(safetyTimer);
            isCheckingRef.current = false;
        }
    };

    const refreshUser = async () => {
        const { data: { session } } = await supabase.auth.getSession();
        if (session) {
            isCheckingRef.current = false;
            await checkSubscription(session.user.id, session.user.email || '', false);
        } else {
            setViewMode('landing');
        }
    };

    useEffect(() => {
        let mounted = true;
        const initAuth = async () => {
            const { data: { session } } = await supabase.auth.getSession();
            const localToken = localStorage.getItem('livesync_auth_token');
            if (!mounted) return;
            if (session) {
                checkSubscription(session.user.id, session.user.email || '');
            } else if (localToken) {
                setViewMode('app');
                loadLocalProjects();
            } else {
                const params = new URLSearchParams(window.location.search);
                if (!params.has('code') && !window.location.hash) setViewMode('landing');
                else setViewMode('checking');
            }
        };
        initAuth();
        const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
            if (!mounted) return;
            if (event === 'SIGNED_IN' && session) {
                localStorage.removeItem('livesync_auth_token');
                checkSubscription(session.user.id, session.user.email || '');
            } else if (event === 'TOKEN_REFRESHED' && session) {
                checkSubscription(session.user.id, session.user.email || '', true);
            } else if (event === 'SIGNED_OUT') {
                setViewMode('landing');
                setCurrentUser(null);
            }
        });
        return () => { mounted = false; subscription.unsubscribe(); };
    }, []);

    const logout = async () => {
        isLoggingOutRef.current = true;
        localStorage.removeItem('livesync_auth_token');
        localStorage.removeItem('livesync_projects');
        await supabase.auth.signOut();
        setCurrentUser(null);
        setProjects([]);
        setActiveProjectId(null);
        setViewMode('landing');
        setTimeout(() => { isLoggingOutRef.current = false; }, 1000);
    };

    const saveProjectToCloud = async (project: Project, userId: string) => {
        if (!userId) return;
        setSyncStatus('saving');
        setSyncMessage('Guardando...');

        const payloadData = { ...project.data, _meta_client: project.client };

        try {
            // Check existence
            const { data: existing, error: checkError } = await supabase
                .from('projects')
                .select('id')
                .eq('id', project.id)
                .maybeSingle();

            if (existing) {
                // UPDATE
                const { error: updateError } = await supabase.from('projects').update({
                    name: project.name,
                    data: payloadData,
                    updated_at: new Date().toISOString(),
                    team_id: project.team_id || null
                }).eq('id', project.id);

                if (updateError) throw updateError;

            } else {
                // INSERT
                const { error: insertError } = await supabase.from('projects').insert({
                    id: project.id,
                    user_id: userId,
                    name: project.name,
                    data: payloadData,
                    updated_at: new Date().toISOString(),
                    team_id: project.team_id || null
                });

                if (insertError) throw insertError;
            }

            setSyncStatus('saved');
            setSyncMessage('Guardado en Nube');
            setTimeout(() => {
                if (syncStatus === 'saved') setSyncMessage('');
            }, 3000);

        } catch (error: any) {
            console.error("Cloud Save Error:", error);
            setSyncStatus('error');

            if (error.code === '42501') setSyncMessage('Permisos DB: Ejecuta Script SQL');
            else if (error.message && error.message.includes('network')) setSyncMessage('Sin conexión');
            else setSyncMessage(error.message ? error.message.substring(0, 25) + '...' : 'Error al guardar');
        }
    };

    const createProject = async (name: string, client: string, isTeamProject: boolean) => {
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

        if (currentUser) {
            saveProjectToCloud(newProject, currentUser.id);
        }
    };

    const deleteProject = async (id: string) => {
        setProjects(prev => prev.filter(p => p.id !== id));
        if (activeProjectId === id) setActiveProjectId(null);
        if (currentUser) {
            const { error } = await supabase.from('projects').delete().eq('id', id);
            if (error) console.error("Delete Error", error);
        }
    };

    const renameProject = async (id: string, newName: string) => {
        setProjects(prev => prev.map(p => p.id === id ? { ...p, name: newName, lastModified: Date.now() } : p));
        const project = projects.find(p => p.id === id);
        if (project && currentUser) {
            saveProjectToCloud({ ...project, name: newName }, currentUser.id);
        }
    };

    const toggleProjectVisibility = async (project: Project) => {
        if (!currentUser) return;
        if (currentUser.id !== project.user_id && project.user_id !== undefined) {
            // Allow
        }

        const newTeamId = project.team_id ? null : currentUser.team_id;
        if (!newTeamId && !project.team_id) {
            alert("No perteneces a un equipo para compartir este proyecto.");
            return;
        }

        const updatedProject = { ...project, team_id: newTeamId || undefined };
        setProjects(prev => prev.map(p => p.id === project.id ? updatedProject : p));
        saveProjectToCloud(updatedProject, currentUser.id);
    };

    const duplicateProject = async (project: Project) => {
        const newId = crypto.randomUUID();
        const newProject: Project = {
            ...project,
            id: newId,
            name: `${project.name} (Copia)`,
            createdAt: Date.now(),
            lastModified: Date.now(),
            user_id: currentUser?.id
        };
        setProjects(prev => [newProject, ...prev]);

        if (currentUser) {
            saveProjectToCloud(newProject, currentUser.id);
        }
    };

    const updateProjectData = (updates: Partial<AppState>) => {
        if (!activeProjectId) return;
        setProjects(prev => prev.map(p => {
            if (p.id === activeProjectId) {
                const updatedProject = { ...p, lastModified: Date.now(), data: { ...p.data, ...updates } };
                if (currentUser) {
                    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
                    saveTimeoutRef.current = setTimeout(() => {
                        saveProjectToCloud(updatedProject, currentUser.id);
                    }, 2000);
                }
                return updatedProject;
            }
            return p;
        }));
    };

    // --- ENHANCED SYNC with AUTO-RECOVERY ---
    const manualSync = async () => {
        if (!currentUser) return;
        setIsLoadingProjects(true);
        setSyncStatus('saving');
        setSyncMessage('Sincronizando...');

        try {
            // 1. Fetch cloud IDs to see what exists
            const { data: cloudRefs, error: fetchError } = await supabase
                .from('projects')
                .select('id');

            if (fetchError) throw fetchError;

            const cloudIds = new Set(cloudRefs?.map(r => r.id));
            let successCount = 0;

            // 2. Iterate local projects
            for (const p of projects) {
                const payloadData = { ...p.data, _meta_client: p.client };

                try {
                    if (cloudIds.has(p.id)) {
                        // Attempt Update
                        const { error: upError } = await supabase.from('projects').update({
                            name: p.name,
                            data: payloadData,
                            team_id: p.team_id || null,
                            updated_at: new Date(p.lastModified).toISOString()
                        }).eq('id', p.id);

                        // AUTO-RECOVERY: If update fails due to permissions (e.g., zombie project from old user),
                        // clone it as a new project so user doesn't lose work.
                        if (upError) {
                            if (upError.code === '42501') {
                                console.warn(`Access denied for project ${p.id}. Auto-recovering as new copy...`);
                                const newId = crypto.randomUUID();
                                await supabase.from('projects').insert({
                                    id: newId,
                                    user_id: currentUser.id,
                                    name: `${p.name} (Recuperado)`,
                                    data: payloadData,
                                    updated_at: new Date().toISOString(),
                                    team_id: p.team_id || null
                                });
                                // Update local ref to new ID
                                setProjects(curr => curr.map(proj => proj.id === p.id ? { ...proj, id: newId, name: `${proj.name} (Recuperado)` } : proj));
                            } else {
                                throw upError;
                            }
                        }
                    } else {
                        // Insert New
                        const { error: inError } = await supabase.from('projects').insert({
                            id: p.id,
                            user_id: currentUser.id,
                            name: p.name,
                            data: payloadData,
                            team_id: p.team_id || null,
                            updated_at: new Date(p.lastModified).toISOString()
                        });

                        if (inError) throw inError;
                    }
                    successCount++;
                } catch (innerErr) {
                    console.warn(`Failed to sync project ${p.name}`, innerErr);
                }
            }

            // 3. Refresh View from Cloud
            await fetchCloudProjects(currentUser);

            setSyncStatus('saved');
            setSyncMessage(`Sincronizado (${successCount})`);
            setTimeout(() => { if (syncStatus === 'saved') setSyncMessage(''); }, 3000);

        } catch (e: any) {
            console.error(e);
            setSyncStatus('error');
            if (e.code === '42501' || e.message?.includes('permission')) {
                setSyncMessage('Permisos DB: Ejecuta Script SQL');
            } else {
                setSyncMessage(e.message || 'Error de Sincronización');
            }
        } finally {
            setIsLoadingProjects(false);
        }
    };

    const joinTeam = async (code: string) => {
        if (!currentUser) return;
        try {
            const { error } = await supabase.rpc('join_team_secure', { team_code: code });
            if (error) throw error;
            alert("Te has unido al equipo correctamente.");
            await checkSubscription(currentUser.id, currentUser.email, false);
        } catch (e: any) {
            console.error("Join Team Error", e);
            alert("Error al unirse: " + (e.message || "Código inválido"));
        }
    };

    // --- NEW: REDEEM LICENSE (For Authenticated Users) ---
    const redeemLicense = async (code: string) => {
        if (!currentUser) return;
        try {
            const { data, error } = await supabase.rpc('redeem_license_key', { input_code: code.trim().toUpperCase() });
            if (error) throw error;

            if (data && data.success) {
                alert("Licencia activada con éxito.");
                await checkSubscription(currentUser.id, currentUser.email, false);
            } else {
                alert(data?.message || "Código inválido o expirado.");
            }
        } catch (e: any) {
            console.error("Redeem Error", e);
            alert("Error: " + e.message);
        }
    };

    const createTeam = async () => {
        if (!currentUser) return;
        try {
            const { data, error } = await supabase.rpc('create_corporate_team_action');
            if (error) throw error;
            if (data && data.success) {
                alert(`Equipo creado con éxito. Código: ${data.team_code}`);
                await checkSubscription(currentUser.id, currentUser.email, false);
            } else {
                alert(data?.message || "No se pudo crear el equipo.");
            }
        } catch (e: any) {
            console.error("Create Team Error", e);
            alert("Error: " + e.message);
        }
    };

    const leaveTeam = async () => {
        if (!currentUser) return;
        try {
            if (currentUser.role === 'owner') {
                alert("El dueño no puede abandonar el equipo. Usa la opción 'Disolver Equipo' en su lugar.");
                return;
            }

            // 1. Limpiar proyectos compartidos (volver a privados)
            await supabase
                .from('projects')
                .update({ team_id: null })
                .eq('user_id', currentUser.id)
                .not('team_id', 'is', null);

            // 2. Salir del equipo
            await supabase
                .from('profiles')
                .update({
                    team_id: null,
                    role: 'member',
                    subscription_status: 'expired'
                })
                .eq('id', currentUser.id);

            // 3. Actualizar estado local
            setProjects(prev => prev.map(p =>
                p.user_id === currentUser.id && p.team_id
                    ? { ...p, team_id: undefined }
                    : p
            ));

            refreshUser();
        } catch (e) {
            console.error("Leave error", e);
            alert("Error al abandonar el equipo.");
        }
    };

    const kickMember = async (memberId: string) => {
        if (!currentUser || currentUser.role !== 'owner') return;

        const backupMembers = [...teamMembers];
        setTeamMembers(prev => prev.filter(m => m.id !== memberId));

        try {
            const { data, error } = await supabase.rpc('remove_team_member', { target_user_id: memberId });
            if (error) throw error;

            if (!data || !data.success) {
                setTeamMembers(backupMembers);
                alert(data?.message || "Error al eliminar miembro.");
            }
        } catch (e: any) {
            setTeamMembers(backupMembers);
            console.error("Kick Error:", e);
            alert("Error al eliminar: " + e.message);
        }
    };

    const dissolveTeam = async () => {
        if (!currentUser || currentUser.role !== 'owner') {
            alert("Solo el owner puede disolver el equipo.");
            return;
        }

        const confirmed = confirm(
            "¿Estás seguro de que deseas disolver el equipo?\n\n" +
            "Esta acción:\n" +
            "- Expulsará a todos los miembros (perderán acceso)\n" +
            "- Convertirá todos los proyectos compartidos en privados\n" +
            "- TÚ mantendrás tu licencia corporativa activa\n" +
            "- NO se puede deshacer\n\n" +
            "¿Continuar?"
        );

        if (!confirmed) return;

        try {
            const { data, error } = await supabase.rpc('dissolve_team');
            if (error) throw error;

            if (data && data.success) {
                alert(
                    `Equipo disuelto exitosamente.\n\n` +
                    `${data.members_affected} miembro(s) afectado(s).\n` +
                    `Tu licencia corporativa sigue activa.`
                );

                // Limpiar estado local
                setTeamMembers([]);
                setProjects(prev => prev.map(p => ({ ...p, team_id: undefined })));

                // Refrescar usuario (mantiene licencia corporativa)
                await refreshUser();
            } else {
                alert(data?.message || "Error al disolver el equipo.");
            }
        } catch (e: any) {
            console.error("Dissolve Team Error:", e);
            alert("Error al disolver el equipo: " + e.message);
        }
    };

    const refreshTeamMembers = async () => {
        console.log('[DEBUG] refreshTeamMembers llamado', {
            hasTeamId: !!currentUser?.team_id,
            isOwner: currentUser?.role === 'owner',
            teamId: currentUser?.team_id
        });

        if (currentUser?.team_id && currentUser?.role === 'owner') {
            await fetchTeamMembers(currentUser.team_id);
        } else {
            console.warn('[WARN] refreshTeamMembers - condiciones no cumplidas');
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
            refreshTeamMembers
        }
    };
};