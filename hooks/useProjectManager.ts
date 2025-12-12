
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
  
  frontFill: { enabled: false, model: 'L-Acoustics Kara II', count: 6, spacing: 2 },
  outFill: { enabled: false, model: 'L-Acoustics Kara II', count: 8 },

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
    const isCheckingRef = useRef(false);
    const isLoggingOutRef = useRef(false);

    // Derived State
    const activeProject = projects.find(p => p.id === activeProjectId);
    const state = activeProject ? activeProject.data : DEFAULT_STATE;

    // --- HELPERS ---

    const loadLocalProjects = () => {
        if (isLoggingOutRef.current) return;
        const saved = localStorage.getItem('livesync_projects');
        if (saved) {
            try { setProjects(JSON.parse(saved)); } catch(e) { console.error("Local load error", e); }
        }
    };

    const fetchCloudProjects = async (user: UserProfile) => {
        try {
            // No limpiamos el estado inmediatamente para evitar parpadeos visuales
            let query = supabase
                .from('projects')
                .select('*')
                .order('updated_at', { ascending: false });

            if (user.team_id && (user.subscription_tier === 'corporate' || user.role === 'member')) {
                query = query.or(`owner_id.eq.${user.id},team_id.eq.${user.team_id}`);
            } else {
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

    // Helper to manually insert a profile if it's missing (The "Self-Heal")
    const createProfileIfMissing = async (user: any) => {
        const { error } = await supabase.from('profiles').insert({
            id: user.id,
            email: user.email,
            full_name: user.user_metadata?.full_name || user.user_metadata?.name || 'Usuario',
            avatar_url: user.user_metadata?.avatar_url || user.user_metadata?.picture,
            subscription_tier: 'standard',
            subscription_status: 'trial',
            subscription_started_at: new Date().toISOString(),
            user_role: 'member'
        });
        
        if (error) {
            console.error("Failed to create missing profile via Frontend:", error);
            // Even if insert fails (maybe it exists?), we continue to try fetching
        }
        return true;
    };

    const checkSubscription = async (userId: string, email: string) => {
        if (isCheckingRef.current) return;
        isCheckingRef.current = true;
        isLoggingOutRef.current = false;
        
        setViewMode('checking');

        try {
            // 1. TRY TO GET PROFILE
            let profile: any = null;
            let attempts = 0;
            
            // Fast loop to wait for trigger
            while (!profile && attempts < 3) {
                const { data, error } = await supabase
                    .from('profiles')
                    .select('id, email, subscription_status, team_id, user_role, subscription_tier, full_name, avatar_url')
                    .eq('id', userId)
                    .single();
                
                if (data) {
                    profile = data;
                } else {
                    await new Promise(r => setTimeout(r, 500));
                    attempts++;
                }
            }

            // 2. SELF-HEALING (Aggressive)
            // If profile is STILL missing after 1.5s, the trigger probably failed.
            // We force an insert from the frontend.
            if (!profile) {
                console.warn("Profile missing after wait. Executing Frontend Self-Heal...");
                
                // Get fresh user metadata for the insert
                const { data: { user } } = await supabase.auth.getUser();
                if (user) {
                    await createProfileIfMissing(user);
                    
                    // Try fetch one last time
                    const { data: retryData } = await supabase
                        .from('profiles')
                        .select('*')
                        .eq('id', userId)
                        .single();
                        
                    if (retryData) {
                        profile = retryData;
                    } else {
                        // Critical Failure Fallback (Memory Mode)
                        console.error("Self-healing failed (RLS or DB Error). Using In-Memory Fallback.");
                        profile = { 
                            id: userId, 
                            email: email, 
                            subscription_status: 'trial', 
                            subscription_tier: 'standard', 
                            user_role: 'member',
                            full_name: user.user_metadata?.full_name 
                        };
                    }
                }
            }

            let calculatedStatus = profile.subscription_status;

            // 3. TEAM LOGIC CHECK
            if (profile.team_id && profile.user_role === 'member') {
                try {
                    const { data: ownerProfile, error: ownerError } = await supabase
                        .from('profiles')
                        .select('subscription_status')
                        .eq('team_id', profile.team_id)
                        .eq('user_role', 'owner')
                        .single();
                    
                    if (!ownerError && ownerProfile) {
                        if (ownerProfile.subscription_status === 'active') {
                            calculatedStatus = 'active';
                        } else {
                            calculatedStatus = 'expired';
                        }
                    }
                } catch (e) { console.error(e); }
            }

            const userProfile: UserProfile = {
                id: profile.id,
                email: profile.email,
                subscription_status: calculatedStatus,
                subscription_tier: profile.subscription_tier || 'standard',
                team_id: profile.team_id, 
                role: profile.user_role,
                full_name: profile.full_name,
                avatar_url: profile.avatar_url
            };

            setCurrentUser(userProfile);

            if (calculatedStatus === 'active' || calculatedStatus === 'trial') {
                setViewMode('app');
                fetchCloudProjects(userProfile); 
            } else {
                setViewMode('locked');
            }

        } catch (err: any) {
            console.error("Critical Auth Error:", err);
            // If completely failed, go to landing, but user might be logged in on Supabase side
            // Ideally we logout to clean state
            await supabase.auth.signOut();
            setViewMode('landing'); 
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

        // Handle OAuth Redirect & Session Restore
        supabase.auth.getSession().then(({ data: { session } }) => {
            if (session) {
                checkSubscription(session.user.id, session.user.email || '');
            } else if (!token) {
                setViewMode('landing');
            }
        });

        const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
            if (event === 'SIGNED_IN' && session) {
                checkSubscription(session.user.id, session.user.email || '');
            } else if (event === 'SIGNED_OUT') {
                setViewMode('landing');
                setCurrentUser(null);
            }
        });

        return () => subscription.unsubscribe();
    }, []);

    // Realtime Sync
    useEffect(() => {
        if (!currentUser) return;
        const channel = supabase
            .channel('public:projects')
            .on(
                'postgres_changes',
                { event: '*', schema: 'public', table: 'projects' },
                (payload) => {
                    console.log('Sync Update:', payload);
                    fetchCloudProjects(currentUser);
                }
            )
            .subscribe();

        return () => { supabase.removeChannel(channel); };
    }, [currentUser]);

    // Local Persistence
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
            if (error) console.error("Cloud Create Error", error);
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
            await fetchCloudProjects(currentUser);
        } catch (err: any) {
            console.error("Sync Failed:", err);
        } finally {
            setIsLoadingProjects(false);
        }
    };

    const redeemLicense = async (code: string) => {
        if (!currentUser) return;
        try {
            // Pre-Redeem Self-Heal: Ensure profile exists before calling RPC
            let profileExists = false;
            const { data } = await supabase.from('profiles').select('id').eq('id', currentUser.id).single();
            if (data) profileExists = true;
            
            if (!profileExists) {
                const { error } = await supabase.from('profiles').insert({
                    id: currentUser.id,
                    email: currentUser.email,
                    subscription_tier: 'standard',
                    subscription_status: 'trial',
                    subscription_started_at: new Date().toISOString()
                });
                if (error) throw error;
            }

            const { data: rpcData, error } = await supabase.rpc('redeem_license_key', { p_license_code: code.trim().toUpperCase() });
            if (error) throw error;
            if (!rpcData.success) throw new Error(rpcData.message);
            alert("¡Licencia activada con éxito!");
            isCheckingRef.current = false;
            checkSubscription(currentUser.id, currentUser.email);
        } catch (e: any) {
            alert("Error al canjear: " + e.message);
        }
    };

    const joinTeam = async (teamCode: string) => {
        if (!currentUser) return;
        try {
            const cleanCode = teamCode.trim();
            const { data, error } = await supabase.rpc('join_team_secure', { p_team_code: cleanCode });
            if (error) throw error;
            if (!data.success) throw new Error(data.message);

            alert("¡Te has unido al equipo exitosamente!");
            isCheckingRef.current = false;
            checkSubscription(currentUser.id, currentUser.email);
        } catch (e: any) {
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
            checkSubscription(currentUser.id, currentUser.email);
            alert(`Equipo creado. Código de acceso: ${teamCode}`);
        } catch (e: any) {
            alert("Error al crear equipo: " + e.message);
        }
    };

    const leaveTeam = async () => {
        if (!currentUser) return;
        if (!confirm("¿Seguro que deseas salir del equipo?")) return;
        try {
            await supabase.from('profiles').update({ team_id: null, user_role: 'member' }).eq('id', currentUser.id);
            const updatedUser = { ...currentUser, team_id: null, role: 'member' } as UserProfile;
            setCurrentUser(updatedUser);
            setProjects([]);
            await fetchCloudProjects(updatedUser);
        } catch (e: any) {
            alert("Error: " + e.message);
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
            redeemLicense
        }
    };
};
