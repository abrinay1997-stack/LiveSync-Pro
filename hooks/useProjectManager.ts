
import { useState, useEffect, useRef, useCallback } from 'react';
import { supabase } from '../lib/supabaseClient';
import { AppState, Project, UserProfile } from '../types';

const DEFAULT_STATE: AppState = {
  temperature: 20, showtimeTemperature: 20, humidity: 50, altitude: 0, altitudeUnit: 'm', tempAtAltitude: false, windSpeed: 0, windDirection: 0, venueType: 'outdoor', stageLayout: 'proscenium', groundType: 'grass', roomDimensions: { length: 30, width: 20, height: 10, wallMaterial: 'concrete', ceilingMaterial: 'metal', floorMaterial: 'concrete' }, mainPASetup: 'stereo', paModel: 'L-Acoustics K2', paHeight: 6, stageWidth: 12, paBoxCount: 12, speakerCableGauge: 10, cableLengthMeters: 20, subModel: 'L-Acoustics KS28', subBoxCount: 12, subArrayMode: 'omni', subDistance: 0, crossoverFreq: 80, crossoverFilterType: 'LR24', splayAngles: "", frontFill: { enabled: false, model: 'L-Acoustics Kara II', count: 6, spacing: 2 }, outFill: { enabled: false, model: 'L-Acoustics Kara II', count: 8 }, monitorConfig: { wedges: { enabled: false, model: 'L-Acoustics X15 HiQ', count: 8, mixes: 8 }, sidefills: { enabled: false, model: 'L-Acoustics Kara II (Side)', count: 6 }, iems: { enabled: false, count: 4, type: 'stereo' } }, targetSPL: 105, targetDistance: 30, fohDistance: 40, precedenceMs: 15, riggingCapPerPoint: 1000, riggingPointsPerArray: 2, powerVoltage: 220, powerPhase: 'three', powerGroundCheck: false, ampTopology: 'modern_pfc', networkConfig: { protocol: 'dante', sampleRate: 48000, bitDepth: 24, channelCount: 64, redundancy: true }, fohConfig: { consoleModel: 'DiGiCo Quantum 338', consoleQuantity: 1, consoleMode: 'Main Only', driveProcessor: 'Lake LM44', snakeType: 'digital_fiber', fohInfrastructure: 'Riser 4m x 3m (Techada)', notes: '' }, towers: [{ id: 'Delay 1', distance: 20, distanceUnit: 'm', height: 0, model: 'L-Acoustics Kara II', boxCount: 8, count: 2, width: 10 }]
};

export type ViewMode = 'landing' | 'login' | 'checking' | 'locked' | 'app';

export const useProjectManager = () => {
    const [viewMode, setViewMode] = useState<ViewMode>('landing');
    const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
    const [teamMembers, setTeamMembers] = useState<any[]>([]); 
    const [projects, setProjects] = useState<Project[]>([]);
    const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
    const [isLoadingProjects, setIsLoadingProjects] = useState(false);
    
    const saveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const isCheckingRef = useRef(false); 
    const isLoggingOutRef = useRef(false);

    const activeProject = projects.find(p => p.id === activeProjectId);
    const state = activeProject ? activeProject.data : DEFAULT_STATE;

    const loadLocalProjects = () => {
        if (isLoggingOutRef.current) return;
        const saved = localStorage.getItem('livesync_projects');
        if (saved) {
            try { setProjects(JSON.parse(saved)); } catch(e) { console.error("Local load error", e); }
        }
    };

    const fetchTeamMembers = async (teamId: string) => {
        try {
            const { data, error } = await supabase
                .from('profiles')
                .select('id, email, role, subscription_status')
                .eq('team_id', teamId);
            if (!error && data) {
                setTeamMembers(data);
            }
        } catch (e) { console.error("Fetch members error", e); }
    };

    // FIX: Better Query Construction
    const fetchCloudProjects = async (user: UserProfile) => {
        try {
            let query = supabase
                .from('projects')
                .select('*')
                .order('updated_at', { ascending: false });

            // Ensure we handle the OR condition correctly
            if (user.team_id) {
                // Syntax: "user_id.eq.ID,team_id.eq.TEAM_ID" comma means OR in the .or() filter
                query = query.or(`user_id.eq.${user.id},team_id.eq.${user.team_id}`);
            } else {
                query = query.eq('user_id', user.id);
            }
            
            const { data, error } = await query;
            
            if (error) {
                console.error("Supabase Fetch Error:", error.message);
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
                // Only replace projects if we successfully fetched data
                setProjects(mappedProjects);
                
                // Clear local backup only if sync successful to avoid old data conflict
                localStorage.removeItem('livesync_projects');
            }
        } catch (err) {
            console.error("Error fetching cloud projects:", err);
            // Fallback to local if cloud fails
            loadLocalProjects();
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
            } else {
                const { data: newProfile } = await supabase
                    .from('profiles')
                    .insert({ id: userId, email: email, subscription_status: 'trial', role: 'member' })
                    .select().single();
                profile = newProfile;
            }

            let finalStatus = profile?.subscription_status || 'expired';
            
            // Check expiry date locally first
            if (profile?.subscription_end_date) {
                const expiry = new Date(profile.subscription_end_date).getTime();
                if (expiry < Date.now() && finalStatus !== 'partner') {
                    finalStatus = 'expired';
                }
            }

            // Team inheritance logic via RPC
            if (profile?.team_id && profile?.role === 'member') {
                const { data: ownerStatus, error: rpcError } = await supabase
                    .rpc('get_team_owner_status', { check_team_id: profile.team_id });
                
                if (!rpcError && (ownerStatus === 'active' || ownerStatus === 'partner')) {
                    finalStatus = 'active';
                }
            }

            const tierLower = profile?.subscription_tier ? profile.subscription_tier.toLowerCase() : 'standard';

            const userProfile: UserProfile = {
                id: userId,
                email: email,
                subscription_status: finalStatus,
                subscription_tier: tierLower as any,
                team_id: profile?.team_id, 
                role: profile?.role
            };

            setCurrentUser(userProfile);

            if (finalStatus === 'active' || finalStatus === 'partner') {
                setViewMode('app');
                // Initiate Cloud Sync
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

    const loginWithPin = (pinUsed: string) => {
        localStorage.setItem('livesync_auth_token', pinUsed);
        loadLocalProjects();
        setViewMode('app');
    };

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
        const payloadData = { ...project.data, _meta_client: project.client };
        
        // IMPORTANT FIX: Ensure user_id is explicitly set for the INSERT policy to work
        // RLS policy: CHECK (auth.uid() = user_id)
        
        const payload = {
            id: project.id,
            user_id: userId, // Explicitly match authorized user
            team_id: project.team_id || null, 
            name: project.name,
            data: payloadData,
            updated_at: new Date().toISOString()
        };

        const { error } = await supabase.from('projects').upsert(payload);
        
        if (error) console.error("Cloud Auto-Save Error:", error.message);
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
            const payloadData = { ...newProject.data, _meta_client: client };
            const { error } = await supabase.from('projects').insert({
                id: newProject.id,
                user_id: currentUser.id,
                team_id: newProject.team_id || null, 
                name: newProject.name,
                data: payloadData
            });
            if (error) {
                console.error("Cloud Create Error", error.message);
                alert("Error al guardar en la nube. Verifique su conexión o intente nuevamente.");
            }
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
        if (currentUser) {
            await supabase.from('projects').update({ name: newName, updated_at: new Date().toISOString() }).eq('id', id);
        }
    };

    const toggleProjectVisibility = async (project: Project) => {
        if (!currentUser) return;
        if (currentUser.id !== project.user_id && project.user_id !== undefined) {
            alert("Solo el creador del proyecto puede cambiar su visibilidad.");
            return;
        }

        const newTeamId = project.team_id ? null : currentUser.team_id;
        if (!newTeamId && !project.team_id) {
             alert("No perteneces a un equipo para compartir este proyecto.");
             return;
        }

        setProjects(prev => prev.map(p => p.id === project.id ? { ...p, team_id: newTeamId || undefined } : p));
        await supabase.from('projects').update({ team_id: newTeamId }).eq('id', project.id);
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
            const payloadData = { ...newProject.data, _meta_client: newProject.client };
            await supabase.from('projects').insert({
                id: newId,
                user_id: currentUser.id,
                team_id: newProject.team_id || null, 
                name: newProject.name,
                data: payloadData
            });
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
                    }, 1500); 
                }
                return updatedProject;
            }
            return p;
        }));
    };

    const manualSync = async () => {
        if (!currentUser) return;
        setIsLoadingProjects(true);
        
        // 1. Attempt to save unsaved work first
        if (projects.length > 0) {
            // Filter projects that I own
            const myProjects = projects.filter(p => p.user_id === currentUser.id);
            if (myProjects.length > 0) {
                const upserts = myProjects.map(p => ({
                    id: p.id,
                    user_id: currentUser.id,
                    team_id: p.team_id || null,
                    name: p.name,
                    data: { ...p.data, _meta_client: p.client },
                    updated_at: new Date(p.lastModified).toISOString()
                }));
                
                const { error } = await supabase.from('projects').upsert(upserts);
                if (error) console.error("Sync Upload Error", error);
            }
        }

        // 2. Fetch latest from cloud
        await fetchCloudProjects(currentUser);
        setIsLoadingProjects(false);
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
        // Logic moved to ProjectHub modal, this function executes the final action
        try {
            if (currentUser.role === 'owner') {
                alert("El dueño no puede abandonar el equipo. Contacte a soporte para disolver el equipo.");
                return;
            }
            await supabase.from('profiles').update({ team_id: null, role: 'member', subscription_status: 'expired' }).eq('id', currentUser.id);
            // Refresh to lock the app
            refreshUser();
        } catch (e) {
            console.error("Leave error", e);
        }
    };

    const kickMember = async (memberId: string) => {
        if (!currentUser || currentUser.role !== 'owner') return;
        
        // Optimistic UI update
        const backupMembers = [...teamMembers];
        setTeamMembers(prev => prev.filter(m => m.id !== memberId));

        try {
            const { data, error } = await supabase.rpc('remove_team_member', { target_user_id: memberId });
            
            if (error) throw error;
            
            if (!data || !data.success) {
                // Revert on failure
                setTeamMembers(backupMembers);
                alert(data?.message || "Error al eliminar miembro.");
            }
        } catch (e: any) {
            setTeamMembers(backupMembers);
            console.error("Kick Error:", e);
            alert("Error al eliminar: " + e.message);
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
        actions: {
            loginWithPin,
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
            createTeam,
            leaveTeam,
            kickMember,
            refreshUser
        }
    };
};
