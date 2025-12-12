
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
                .select('*') 
                .order('updated_at', { ascending: false });

            if (user.team_id && (user.subscription_tier === 'corporate' || user.role === 'member')) {
                // Corporate/Team Logic
                query = query.or(`owner_id.eq.${user.id},team_id.eq.${user.team_id}`);
            } else {
                // Standard Logic
                query = query.eq('owner_id', user.id);
            }
            
            const { data, error } = await query;
            
            if (error) throw error;

            if (data) {
                const mappedProjects: Project[] = data.map(p => ({
                    id: p.id,
                    name: p.project_name, 
                    client: p.project_data?._meta_client || '', 
                    createdAt: new Date(p.created_at).getTime(),
                    lastModified: new Date(p.updated_at).getTime(),
                    team_id: p.team_id, 
                    data: p.project_data || DEFAULT_STATE 
                }));
                setProjects(mappedProjects);
                localStorage.removeItem('livesync_projects');
            }
        } catch (err) {
            console.error("Error fetching cloud projects:", err);
        }
    };

    const checkSubscription = async (userId: string, email: string) => {
        // Prevent race conditions / double checks
        if (isCheckingRef.current) return;
        isCheckingRef.current = true;
        isLoggingOutRef.current = false;
        
        // Only set checking view if we are not already in app/locked to avoid flicker
        if (viewMode === 'landing' || viewMode === 'login') {
            setViewMode('checking');
        }

        try {
            // Add a small delay to ensure Trigger has time to run on first login
            // This mitigates the "User created but Profile missing" race condition
            await new Promise(r => setTimeout(r, 500));

            const timeoutPromise = new Promise<{ timeout: true }>((resolve) => {
                setTimeout(() => resolve({ timeout: true }), 5000); // Increased timeout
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
                // Don't block completely on timeout, assume trial expired for safety but let them into locked screen
                profile = { id: userId, email: email, subscription_status: 'expired', subscription_tier: 'standard', user_role: 'member' };
            } else if (result.error || !result.data) {
                console.warn("Profile missing/error, using fallback:", result.error);
                // This usually happens on first login if trigger is slow. 
                // We fallback to expired/trial so they hit the Locked screen and can click "Refresh"
                accessError = result.error?.message || "Profile not found";
                profile = { id: userId, email: email, subscription_status: 'expired', subscription_tier: 'standard', user_role: 'member' };
            } else {
                profile = result.data;
            }

            let calculatedStatus = profile.subscription_status;

            // TEAM LOGIC CHECK
            if (profile.team_id && profile.user_role === 'member') {
                try {
                    const { data: ownerProfile } = await supabase
                        .from('profiles')
                        .select('subscription_status')
                        .eq('team_id', profile.team_id)
                        .eq('user_role', 'owner')
                        .single();
                    
                    if (ownerProfile) {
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
        let mounted = true;

        // 1. Initial State Check
        const initAuth = async () => {
            // DETECT OAUTH CALLBACK (CRITICAL FIX)
            // Supabase PKCE uses 'code', Implicit uses '#access_token' or '#error'
            const params = new URLSearchParams(window.location.search);
            const hash = window.location.hash;
            const isRedirect = params.has('code') || params.has('error') || hash.includes('access_token') || hash.includes('type=recovery');
            
            // Legacy Token Check
            const localToken = localStorage.getItem('livesync_auth_token');

            if (isRedirect) {
                // IMPORTANT: If we are in a redirect, we MUST wait for Supabase to process it.
                // We set 'checking' to show the spinner and prevent falling back to 'landing'.
                console.log("🔄 Detected OAuth Redirect. Waiting for session processing...");
                if (mounted) setViewMode('checking');
                // We do NOT call getSession here, we let the onAuthStateChange listener handle the result.
                return;
            }

            // Standard Session Check (No Redirect)
            const { data: { session }, error } = await supabase.auth.getSession();
            
            if (mounted) {
                if (session) {
                    console.log("✅ Found existing session for:", session.user.email);
                    checkSubscription(session.user.id, session.user.email || '');
                } else if (localToken) {
                    console.log("🔑 Found local PIN token");
                    setViewMode('app');
                    loadLocalProjects();
                } else {
                    // Only go to landing if we are SURE there is no session AND no redirect happening
                    console.log("⚪ No session, no redirect. Show Landing.");
                    setViewMode('landing');
                }
            }
        };

        initAuth();

        // 2. Auth State Listener
        const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
            console.log(`🔔 Auth Event: ${event}`);
            
            if (!mounted) return;

            if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
                if (session) {
                    console.log("✅ User Signed In via Listener:", session.user.email);
                    // Clear legacy token to avoid confusion
                    localStorage.removeItem('livesync_auth_token'); 
                    await checkSubscription(session.user.id, session.user.email || '');
                }
            } else if (event === 'SIGNED_OUT') {
                console.log("👋 User Signed Out");
                if (mounted) {
                    setViewMode('landing');
                    setCurrentUser(null);
                }
            }
            // Note: We ignore other events like 'INITIAL_SESSION' here to rely on our robust initAuth() logic
        });

        return () => {
            mounted = false;
            subscription.unsubscribe();
        };
    }, []);

    // 2. Local Persistence (Prevent Saving Cloud Data to LocalStorage)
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
        isLoggingOutRef.current = true; // Set flag to prevent auto-save effects
        
        // 1. Clear Local Auth & Data
        localStorage.removeItem('livesync_auth_token');
        localStorage.removeItem('livesync_projects'); 
        
        // 2. Clear Supabase Auth
        await supabase.auth.signOut();
        
        // 3. Reset State
        setCurrentUser(null);
        setProjects([]); 
        setActiveProjectId(null);
        
        // 4. Reset UI
        setViewMode('landing');
        isCheckingRef.current = false;
        
        setTimeout(() => {
            isLoggingOutRef.current = false;
        }, 1000);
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

    const joinTeam = async (teamCode: string) => {
        if (!currentUser) return;
        try {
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
            leaveTeam
        }
    };
};
