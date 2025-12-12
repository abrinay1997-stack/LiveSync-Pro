
import { useState, useEffect, useRef, useCallback } from 'react';
import { supabase } from '../lib/supabaseClient';
import { AppState, Project, UserProfile } from '../types';

const DEFAULT_STATE: AppState = {
  temperature: 20,
  showtimeTemperature: 20, 
  humidity: 50,
  altitude: 0,
  altitudeUnit: 'm',
  tempAtAltitude: false,
  windSpeed: 0,
  windDirection: 0,
  venueType: 'outdoor',
  stageLayout: 'proscenium', 
  groundType: 'grass',
  roomDimensions: { length: 30, width: 20, height: 10, wallMaterial: 'concrete', ceilingMaterial: 'metal', floorMaterial: 'concrete' },
  
  mainPASetup: 'stereo',
  paModel: 'L-Acoustics K2',
  paHeight: 6,
  stageWidth: 12,
  paBoxCount: 12,
  speakerCableGauge: 10, 
  cableLengthMeters: 20, 
  subModel: 'L-Acoustics KS28', 
  subBoxCount: 12,
  subArrayMode: 'omni', 
  subDistance: 0,
  crossoverFreq: 80,
  crossoverFilterType: 'LR24',
  splayAngles: "", 
  
  // FILLS
  frontFill: { enabled: false, model: 'L-Acoustics Kara II', count: 6, spacing: 2 },
  outFill: { enabled: false, model: 'L-Acoustics Kara II', count: 8 },

  // MONITORS
  monitorConfig: {
      wedges: { enabled: false, model: 'L-Acoustics X15 HiQ', count: 8, mixes: 8 },
      sidefills: { enabled: false, model: 'L-Acoustics Kara II (Side)', count: 6 },
      iems: { enabled: false, count: 4, type: 'stereo' }
  },

  targetSPL: 105,
  targetDistance: 30,
  fohDistance: 40,
  precedenceMs: 15, 
  
  riggingCapPerPoint: 1000,
  riggingPointsPerArray: 2,
  powerVoltage: 220,
  powerPhase: 'three',
  powerGroundCheck: false,
  ampTopology: 'modern_pfc',
  networkConfig: { protocol: 'dante', sampleRate: 48000, bitDepth: 24, channelCount: 64, redundancy: true },
  
  fohConfig: {
      consoleModel: 'DiGiCo Quantum 338',
      consoleQuantity: 1,
      consoleMode: 'Main Only',
      driveProcessor: 'Lake LM44',
      snakeType: 'digital_fiber',
      fohInfrastructure: 'Riser 4m x 3m (Techada)',
      notes: ''
  },

  towers: [
    { id: 'Delay 1', distance: 20, distanceUnit: 'm', height: 0, model: 'L-Acoustics Kara II', boxCount: 8, count: 2, width: 10 }
  ]
};

export type ViewMode = 'landing' | 'login' | 'checking' | 'locked' | 'app';

export const useProjectManager = () => {
    // --- STATE ---
    const [viewMode, setViewMode] = useState<ViewMode>('landing');
    const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
    const [projects, setProjects] = useState<Project[]>([]);
    const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
    const [isLoadingProjects, setIsLoadingProjects] = useState(false);
    
    // Auto-save ref
    const saveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const isCheckingRef = useRef(false); // Prevent double checking
    const isLoggingOutRef = useRef(false); // Flag to prevent saving during logout

    // Derived State
    const activeProject = projects.find(p => p.id === activeProjectId);
    const state = activeProject ? activeProject.data : DEFAULT_STATE;

    // --- HELPERS ---

    const loadLocalProjects = () => {
        // SECURITY FIX: Do not load local projects if we are in a transition or logging out
        if (isLoggingOutRef.current) return;
        
        const saved = localStorage.getItem('livesync_projects');
        if (saved) {
            try { setProjects(JSON.parse(saved)); } catch(e) { console.error("Local load error", e); }
        }
    };

    const fetchCloudProjects = async (user: UserProfile) => {
        try {
            // SECURITY FIX: Wipe any previous state immediately
            setProjects([]); 
            
            // STRICT QUERY CONSTRUCTION
            let query = supabase
                .from('projects')
                .select('*') // Select all columns 
                .order('updated_at', { ascending: false });

            if (user.team_id && (user.subscription_tier === 'corporate' || user.role === 'member')) {
                // Corporate/Team Logic: Show MY projects (owner_id) OR projects from MY TEAM (team_id)
                query = query.or(`owner_id.eq.${user.id},team_id.eq.${user.team_id}`);
            } else {
                // Standard Logic: STRICTLY show only projects where owner_id matches MY ID.
                query = query.eq('owner_id', user.id);
            }
            
            const { data, error } = await query;
            
            if (error) throw error;

            if (data) {
                const mappedProjects: Project[] = data.map(p => ({
                    id: p.id,
                    name: p.project_name, // MAP SQL 'project_name' to App 'name'
                    client: p.project_data?._meta_client || '', 
                    createdAt: new Date(p.created_at).getTime(),
                    lastModified: new Date(p.updated_at).getTime(),
                    team_id: p.team_id, 
                    data: p.project_data || DEFAULT_STATE // MAP SQL 'project_data' to App 'data'
                }));
                setProjects(mappedProjects);
                
                // Cleanup local storage to prevent confusion
                localStorage.removeItem('livesync_projects');
            }
        } catch (err) {
            console.error("Error fetching cloud projects:", err);
        }
    };

    const checkSubscription = async (userId: string, email: string) => {
        if (isCheckingRef.current) return;
        isCheckingRef.current = true;
        isLoggingOutRef.current = false; // Reset logout flag
        
        setViewMode('checking');

        try {
            const timeoutPromise = new Promise<{ timeout: true }>((resolve) => {
                setTimeout(() => resolve({ timeout: true }), 3000); 
            });

            const dbPromise = supabase
                .from('profiles')
                .select('id, email, subscription_status, team_id, user_role, subscription_tier')
                .eq('id', userId)
                .single();

            const result: any = await Promise.race([dbPromise, timeoutPromise]);

            let profile: any = null;
            let accessError = null;

            if (result.timeout) {
                console.warn("DB Timeout: Using fallback profile");
                accessError = "Connection Timeout";
                profile = { id: userId, email: email, subscription_status: 'expired', subscription_tier: 'standard', user_role: 'member' };
            } else if (result.error || !result.data) {
                console.warn("Profile missing/error, using fallback:", result.error);
                accessError = result.error?.message || "Profile not found";
                // NOTE: We don't auto-heal here to avoid slowing down startup, 
                // but we do it in redeemLicense/joinTeam actions where critical.
                profile = { id: userId, email: email, subscription_status: 'expired', subscription_tier: 'standard', user_role: 'member' };
            } else {
                profile = result.data;
            }

            let calculatedStatus = profile.subscription_status;

            // TEAM LOGIC CHECK
            // Only check owner if I am a member AND I have a team_id
            if (profile.team_id && profile.user_role === 'member') {
                try {
                    const { data: ownerProfile, error: ownerError } = await supabase
                        .from('profiles')
                        .select('subscription_status')
                        .eq('team_id', profile.team_id)
                        .eq('user_role', 'owner')
                        .single();
                    
                    if (ownerError || !ownerProfile) {
                        // If owner not found, we don't block immediately
                    } else {
                        if (ownerProfile.subscription_status === 'active' || ownerProfile.subscription_status === 'partner') {
                            calculatedStatus = 'active';
                        } else {
                            calculatedStatus = 'expired';
                            if (!accessError) accessError = "Owner License Expired";
                        }
                    }
                } catch (e) {
                    console.error("Team check exception", e);
                }
            }

            const userProfile: UserProfile = {
                id: profile.id,
                email: profile.email,
                subscription_status: calculatedStatus,
                subscription_tier: profile.subscription_tier || 'standard',
                team_id: profile.team_id, 
                role: profile.user_role
            };

            (userProfile as any)._debug_error = accessError;
            setCurrentUser(userProfile);

            if (calculatedStatus === 'active' || calculatedStatus === 'partner') {
                setViewMode('app');
                fetchCloudProjects(userProfile); 
            } else {
                setViewMode('locked');
            }

        } catch (err: any) {
            console.error("Critical Auth Error:", err);
            setCurrentUser({ id: userId, email: email, subscription_status: 'expired', subscription_tier: 'standard', role: 'member' });
            setViewMode('locked'); 
        } finally {
            isCheckingRef.current = false;
        }
    };

    // --- EFFECTS ---

    useEffect(() => {
        const token = localStorage.getItem('livesync_auth_token');
        
        if (token) {
            setViewMode('app');
            loadLocalProjects(); 
        }

        supabase.auth.getSession().then(({ data: { session } }) => {
            if (session) {
                checkSubscription(session.user.id, session.user.email || '');
            } else {
                if (!token) setViewMode('landing');
            }
        });

        const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
            if (session) {
                checkSubscription(session.user.id, session.user.email || '');
            } else if (!localStorage.getItem('livesync_auth_token')) {
                setViewMode('landing');
            }
        });

        return () => subscription.unsubscribe();
    }, []);

    // 2. Local Persistence
    useEffect(() => {
        if (!currentUser && !isLoggingOutRef.current) {
            localStorage.setItem('livesync_projects', JSON.stringify(projects));
        }
    }, [projects, currentUser]);

    // --- ACTIONS ---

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
        isCheckingRef.current = false;
        setTimeout(() => { isLoggingOutRef.current = false; }, 1000);
    };

    const saveProjectToCloud = async (project: Project, userId: string) => {
        const payloadData = { ...project.data, _meta_client: project.client };
        const { error } = await supabase.from('projects').upsert({
            id: project.id,
            owner_id: userId, 
            team_id: project.team_id, 
            project_name: project.name, 
            project_data: payloadData, 
            updated_at: new Date().toISOString()
        });
        if (error) console.error("Cloud Auto-Save Error:", error);
    };

    const createProject = async (name: string, client: string) => {
        const newProject: Project = {
            id: crypto.randomUUID(),
            name,
            client,
            createdAt: Date.now(),
            lastModified: Date.now(),
            data: DEFAULT_STATE,
            team_id: currentUser?.team_id || undefined
        };

        setProjects(prev => [newProject, ...prev]);
        setActiveProjectId(newProject.id);

        if (currentUser) {
            const payloadData = { ...newProject.data, _meta_client: client };
            const { error } = await supabase.from('projects').insert({
                id: newProject.id,
                owner_id: currentUser.id,
                team_id: currentUser.team_id || null, 
                project_name: newProject.name,
                project_data: payloadData
            });
            if (error) {
                console.error("Cloud Create Error", error);
                alert("Error al guardar en la nube: " + (error.message || "Error desconocido"));
            }
        }
    };

    const deleteProject = async (id: string) => {
        setProjects(prev => prev.filter(p => p.id !== id));
        if (activeProjectId === id) setActiveProjectId(null);
        if (currentUser) {
            await supabase.from('projects').delete().eq('id', id);
        }
    };

    const renameProject = async (id: string, newName: string) => {
        setProjects(prev => prev.map(p => p.id === id ? { ...p, name: newName, lastModified: Date.now() } : p));
        if (currentUser) {
            await supabase.from('projects').update({ project_name: newName, updated_at: new Date().toISOString() }).eq('id', id);
        }
    };

    const duplicateProject = async (project: Project) => {
        const newId = crypto.randomUUID();
        const newProject: Project = {
            ...project,
            id: newId,
            name: `${project.name} (Copia)`,
            createdAt: Date.now(),
            lastModified: Date.now()
        };
        setProjects(prev => [newProject, ...prev]);

        if (currentUser) {
            const payloadData = { ...newProject.data, _meta_client: newProject.client };
            await supabase.from('projects').insert({
                id: newId,
                owner_id: currentUser.id,
                team_id: currentUser.team_id || null, 
                project_name: newProject.name,
                project_data: payloadData
            });
        }
    };

    const updateProjectData = (updates: Partial<AppState>) => {
        if (!activeProjectId) return;
        setProjects(prev => prev.map(p => {
            if (p.id === activeProjectId) {
                const updatedProject = {
                    ...p,
                    lastModified: Date.now(),
                    data: { ...p.data, ...updates }
                };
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
        try {
            const pushPromises = projects.map(async (p) => {
                const payloadData = { ...p.data, _meta_client: p.client };
                const { error } = await supabase.from('projects').upsert({
                    id: p.id,
                    owner_id: currentUser.id,
                    team_id: p.team_id,
                    project_name: p.name,
                    project_data: payloadData,
                    updated_at: new Date(p.lastModified).toISOString()
                });
                if (error) throw error;
                return true;
            });
            await Promise.all(pushPromises);
            await fetchCloudProjects(currentUser);
        } catch (err: any) {
            console.error("Manual Sync Failed:", err);
            let msg = "Error al sincronizar.";
            if (err.code === '42501') msg = "Permiso Denegado (RLS).";
            else if (err.code === '23503') msg = "Error de Usuario (Foreign Key).";
            alert(msg);
        } finally {
            setIsLoadingProjects(false);
        }
    };

    // --- NEW: REDEEM LICENSE ACTION (With Auto-Heal) ---
    const redeemLicense = async (code: string) => {
        if (!currentUser) return;
        try {
            // STEP 1: Auto-heal Profile if missing (Fixes FK Constraint Error)
            // If the user was deleted from 'profiles' but exists in 'auth.users', this restores them.
            const { data: profileCheck } = await supabase.from('profiles').select('id').eq('id', currentUser.id).single();
            if (!profileCheck) {
                console.log("Auto-healing missing profile...");
                await supabase.from('profiles').insert({
                    id: currentUser.id,
                    email: currentUser.email,
                    subscription_tier: 'standard',
                    subscription_status: 'trial',
                    subscription_started_at: new Date().toISOString()
                });
            }

            // STEP 2: Execute RPC
            const { data, error } = await supabase.rpc('redeem_license_key', { p_license_code: code.trim().toUpperCase() });
            
            if (error) throw error;
            if (!data.success) throw new Error(data.message);
            
            alert("¡Licencia activada con éxito!");
            // Reset checking flag to force refresh
            isCheckingRef.current = false;
            checkSubscription(currentUser.id, currentUser.email);
        } catch (e: any) {
            console.error("Redeem Error", e);
            let msg = e.message;
            if (e.message.includes('foreign key constraint')) msg = "Error de Integridad: Perfil no encontrado (Auto-fix falló). Intente cerrar sesión.";
            alert("Error al canjear: " + msg);
        }
    };

    const joinTeam = async (teamCode: string) => {
        if (!currentUser) return;
        try {
            // Auto-heal Profile for Join Team as well
            const { data: profileCheck } = await supabase.from('profiles').select('id').eq('id', currentUser.id).single();
            if (!profileCheck) {
                await supabase.from('profiles').insert({
                    id: currentUser.id,
                    email: currentUser.email,
                    subscription_tier: 'standard',
                    subscription_status: 'trial',
                    subscription_started_at: new Date().toISOString()
                });
            }

            const cleanCode = teamCode.trim();
            const { error } = await supabase.rpc('join_team_secure', { p_team_code: cleanCode });
            
            if (error) {
                if (error.message.includes("lleno")) throw new Error("El equipo ha alcanzado el límite máximo de 5 miembros.");
                if (error.message.includes("vencido")) throw new Error("La licencia del dueño del equipo ha expirado.");
                if (error.message.includes("no existe")) throw new Error("Código de equipo inválido.");
                throw error;
            }

            alert("¡Te has unido al equipo exitosamente!");
            isCheckingRef.current = false;
            checkSubscription(currentUser.id, currentUser.email);
        } catch (e: any) {
            console.error("Join Team Error", e);
            alert(e.message);
        }
    };

    const createTeam = async () => {
        if (!currentUser) return;
        try {
            const teamName = `Team ${currentUser.email.split('@')[0]}`;
            const teamCode = Math.floor(100000 + Math.random() * 900000).toString();
            
            const { data: newTeam, error } = await supabase
                .from('teams')
                .insert({
                    team_name: teamName,
                    team_code: teamCode,
                    owner_id: currentUser.id
                })
                .select()
                .single();
            
            if (error) throw error;
            
            // Trigger profile update to reflect new role
            await supabase.from('profiles').update({ team_id: newTeam.id, user_role: 'owner' }).eq('id', currentUser.id);

            setCurrentUser(prev => prev ? { ...prev, team_id: newTeam.id, role: 'owner' } : null);
            alert(`Equipo creado. Código de acceso: ${teamCode}`);
        } catch (e: any) {
            console.error("Create Team Error", e);
            alert("Error al crear equipo: " + e.message);
        }
    };

    const leaveTeam = async () => {
        if (!currentUser) return;
        if (!confirm("¿Seguro que deseas salir del equipo? Dejarás de ver los proyectos compartidos.")) return;
        
        try {
            const { error } = await supabase
                .from('profiles')
                .update({ team_id: null, user_role: 'member' })
                .eq('id', currentUser.id);
            
            if (error) throw error;
            const updatedUser = { ...currentUser, team_id: null, role: 'member' } as UserProfile;
            setCurrentUser(updatedUser);
            setProjects([]);
            await fetchCloudProjects(updatedUser);
        } catch (e: any) {
            console.error("Leave Team Error", e);
            alert("Error al salir del equipo: " + e.message);
        }
    };

    return {
        viewMode,
        setViewMode,
        currentUser,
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
            updateProjectData,
            manualSync,
            openProject: setActiveProjectId,
            closeProject: () => setActiveProjectId(null),
            resetProject: () => updateProjectData(DEFAULT_STATE),
            joinTeam,
            createTeam,
            leaveTeam,
            redeemLicense // Export new action
        }
    };
};
