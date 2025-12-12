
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
        if (isLoggingOutRef.current) return;
        const saved = localStorage.getItem('livesync_projects');
        if (saved) {
            try { setProjects(JSON.parse(saved)); } catch(e) { console.error("Local load error", e); }
        }
    };

    const fetchCloudProjects = async (user: UserProfile) => {
        try {
            setProjects([]); 
            let query = supabase
                .from('projects')
                .select('*')
                .order('updated_at', { ascending: false });

            if (user.team_id && (user.subscription_tier === 'corporate' || user.role === 'member')) {
                query = query.or(`user_id.eq.${user.id},team_id.eq.${user.team_id}`);
            } else {
                query = query.eq('user_id', user.id);
            }
            
            const { data, error } = await query;
            if (error) throw error;

            if (data) {
                const mappedProjects: Project[] = data.map(p => ({
                    id: p.id,
                    name: p.name,
                    client: p.data?._meta_client || '', 
                    createdAt: new Date(p.created_at).getTime(),
                    lastModified: new Date(p.updated_at).getTime(),
                    team_id: p.team_id, 
                    data: p.data || DEFAULT_STATE
                }));
                setProjects(mappedProjects);
                localStorage.removeItem('livesync_projects');
            }
        } catch (err) {
            console.error("Error fetching cloud projects:", err);
        }
    };

    // SELF-HEALING AUTH CHECK
    const checkSubscription = async (userId: string, email: string) => {
        // Prevent stacking checks, but allow re-check if called explicitly via refreshUser
        if (isCheckingRef.current) return;
        isCheckingRef.current = true;
        isLoggingOutRef.current = false;
        
        setViewMode('checking');

        // Safety Timeout: If check takes > 10s, unlock UI to locked state to prevent infinite spin
        const safetyTimeout = setTimeout(() => {
            if (isCheckingRef.current) {
                console.warn("Auth check timeout - forcing lock state");
                isCheckingRef.current = false;
                setViewMode('locked');
            }
        }, 10000);

        try {
            let profile: any = null;
            
            // 1. Try Fetch Profile
            const { data, error } = await supabase
                .from('profiles')
                .select('id, email, subscription_status, team_id, role, subscription_tier')
                .eq('id', userId)
                .maybeSingle(); // Use maybeSingle to avoid 406 error if 0 rows

            if (data) {
                profile = data;
            } else {
                // 2. SELF-HEALING: Create if missing
                console.warn("Profile not found in DB. Attempting manual creation...");
                
                const { data: newProfile, error: insertError } = await supabase
                    .from('profiles')
                    .insert({
                        id: userId,
                        email: email,
                        subscription_status: 'trial',
                        subscription_tier: 'standard',
                        role: 'member',
                        full_name: email?.split('@')[0] || 'Usuario'
                    })
                    .select()
                    .single();
                
                if (insertError) {
                    console.error("Manual profile creation failed:", insertError);
                    // Critical failure, fallback to minimal object to prevent app crash
                    profile = { id: userId, email: email, subscription_status: 'expired', role: 'member' };
                } else {
                    profile = newProfile;
                }
            }

            let calculatedStatus = profile.subscription_status;
            let accessError = null;

            // 3. Team Check Logic
            if (profile.team_id && profile.role === 'member') {
                try {
                    const { data: ownerProfile } = await supabase
                        .from('profiles')
                        .select('subscription_status')
                        .eq('team_id', profile.team_id)
                        .eq('role', 'owner')
                        .single();
                    
                    if (ownerProfile) {
                        if (ownerProfile.subscription_status === 'active' || ownerProfile.subscription_status === 'partner') {
                            calculatedStatus = 'active';
                        } else {
                            calculatedStatus = 'expired';
                            accessError = "Owner License Expired";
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
                role: profile.role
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
            clearTimeout(safetyTimeout);
            isCheckingRef.current = false;
        }
    };

    // Force Refresh Action
    const refreshUser = async () => {
        const { data: { session } } = await supabase.auth.getSession();
        if (session) {
            isCheckingRef.current = false; // Reset lock to allow force refresh
            await checkSubscription(session.user.id, session.user.email || '');
        } else {
            setViewMode('landing');
        }
    };

    // --- EFFECTS ---

    useEffect(() => {
        let mounted = true;

        const initAuth = async () => {
            const params = new URLSearchParams(window.location.search);
            const hash = window.location.hash;
            const isRedirect = params.has('code') || params.has('error') || hash.includes('access_token') || hash.includes('type=recovery');
            const localToken = localStorage.getItem('livesync_auth_token');

            const { data: { session } } = await supabase.auth.getSession();
            
            if (!mounted) return;

            if (session) {
                checkSubscription(session.user.id, session.user.email || '');
            } else if (localToken) {
                setViewMode('app');
                loadLocalProjects();
            } else if (isRedirect) {
                // Wait for redirect to settle
                setTimeout(() => {
                    if (mounted && viewMode === 'checking') {
                        supabase.auth.getSession().then(({data}) => {
                            if (data.session) {
                                checkSubscription(data.session.user.id, data.session.user.email || '');
                            } else {
                                setViewMode('landing');
                            }
                        });
                    }
                }, 3000); 
            } else {
                setViewMode('landing');
            }
        };

        initAuth();

        const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
            if (!mounted) return;
            if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
                if (session) {
                    localStorage.removeItem('livesync_auth_token'); 
                    await checkSubscription(session.user.id, session.user.email || '');
                }
            } else if (event === 'SIGNED_OUT') {
                if (mounted) {
                    setViewMode('landing');
                    setCurrentUser(null);
                }
            }
        });

        return () => {
            mounted = false;
            subscription.unsubscribe();
        };
    }, []);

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
            user_id: userId,
            team_id: project.team_id, 
            name: project.name,
            data: payloadData,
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
            team_id: currentUser?.team_id
        };

        setProjects(prev => [newProject, ...prev]);
        setActiveProjectId(newProject.id);

        if (currentUser) {
            const payloadData = { ...newProject.data, _meta_client: client };
            const { error } = await supabase.from('projects').insert({
                id: newProject.id,
                user_id: currentUser.id,
                team_id: currentUser.team_id, 
                name: newProject.name,
                data: payloadData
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
            await supabase.from('projects').update({ name: newName, updated_at: new Date().toISOString() }).eq('id', id);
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
                user_id: currentUser.id,
                team_id: currentUser.team_id, 
                name: newProject.name,
                data: payloadData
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
                    user_id: currentUser.id,
                    team_id: p.team_id,
                    name: p.name,
                    data: payloadData,
                    updated_at: new Date(p.lastModified).toISOString()
                });
                if (error) throw error;
            });
            await Promise.all(pushPromises);
            await fetchCloudProjects(currentUser);
        } catch (err) {
            console.error("Manual Sync Failed:", err);
            alert("Error al sincronizar con la nube.");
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
            checkSubscription(currentUser.id, currentUser.email);
        } catch (e: any) {
            console.error("Join Team Error", e);
            alert("Error al unirse: " + (e.message || "Código inválido"));
        }
    };

    const createTeam = async () => {
        // Only corporate users or manual implementation
        // This is simplified as the SQL handles most logic
        alert("Contacte a soporte para crear un equipo corporativo.");
    };

    const leaveTeam = async () => {
        if (!currentUser) return;
        if (!confirm("¿Seguro que deseas salir del equipo?")) return;
        
        try {
            await supabase.from('profiles').update({ team_id: null, role: 'member' }).eq('id', currentUser.id);
            const updatedUser = { ...currentUser, team_id: null, role: 'member' } as UserProfile;
            setCurrentUser(updatedUser);
            setProjects([]); // Clear team projects
            fetchCloudProjects(updatedUser); // Fetch only personal
        } catch (e) {
            console.error("Leave error", e);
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
            refreshUser // EXPOSED FOR UI
        }
    };
};
