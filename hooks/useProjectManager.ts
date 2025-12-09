
import { useState, useEffect, useRef, useCallback } from 'react';
import { supabase } from '../lib/supabaseClient';
import { AppState, Project, UserProfile } from '../types';
import { ACCESS_DB } from '../constants';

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

    // Derived State
    const activeProject = projects.find(p => p.id === activeProjectId);
    const state = activeProject ? activeProject.data : DEFAULT_STATE;

    // --- HELPERS ---

    const loadLocalProjects = () => {
        const saved = localStorage.getItem('livesync_projects');
        if (saved) {
            try { setProjects(JSON.parse(saved)); } catch(e) { console.error("Local load error", e); }
        }
    };

    const fetchCloudProjects = async (user: UserProfile) => {
        try {
            // Note: RLS on Supabase handles security.
            const { data, error } = await supabase
                .from('projects')
                .select('*')
                .order('updated_at', { ascending: false });
            
            if (error) throw error;

            if (data) {
                const mappedProjects: Project[] = data.map(p => ({
                    id: p.id,
                    name: p.name,
                    client: p.data._meta_client || '', 
                    createdAt: new Date(p.created_at).getTime(),
                    lastModified: new Date(p.updated_at).getTime(),
                    team_id: p.team_id, // Important: Map team ID
                    data: p.data
                }));
                setProjects(mappedProjects);
            }
        } catch (err) {
            console.error("Error fetching cloud projects:", err);
        }
    };

    const checkSubscription = async (userId: string, email: string) => {
        setViewMode('checking');
        try {
            // Explicitly select fields including subscription_tier
            let { data: profile, error } = await supabase
                .from('profiles')
                .select('id, email, subscription_status, team_id, role, subscription_tier')
                .eq('id', userId)
                .single();

            if (!profile) {
                // Auto-create profile if missing
                const { data: newProfile, error: insertError } = await supabase
                    .from('profiles')
                    .insert([{ id: userId, email: email, subscription_status: 'expired', subscription_tier: 'standard' }])
                    .select().single();
                
                if (insertError) throw insertError;
                profile = newProfile;
            }

            // --- CORPORATE SECURITY CHECK ---
            // If user is a MEMBER of a team, their access depends on the OWNER'S subscription.
            if (profile.team_id && profile.role === 'member') {
                const { data: ownerProfile, error: ownerError } = await supabase
                    .from('profiles')
                    .select('subscription_status')
                    .eq('team_id', profile.team_id)
                    .eq('role', 'owner')
                    .single();
                
                if (ownerError) {
                    console.error("Critical: Could not fetch Team Owner status.", ownerError);
                    // Usually implies RLS blocked the read or Owner ID mismatch (0 vs O)
                }

                // If owner is expired or doesn't exist/cant be read, Lock the member out.
                if (!ownerProfile || (ownerProfile.subscription_status !== 'active' && ownerProfile.subscription_status !== 'partner')) {
                    console.warn(`Blocking access for member ${email}. Team Owner status check failed or expired.`);
                    // Update local object to reflect lock, but don't change DB yet (optional)
                    profile.subscription_status = 'expired'; 
                } else {
                    // Owner is active, so member is active regardless of their individual status
                    profile.subscription_status = 'active';
                }
            }

            const userProfile: UserProfile = {
                id: profile.id,
                email: profile.email,
                subscription_status: profile.subscription_status,
                subscription_tier: profile.subscription_tier || 'standard',
                team_id: profile.team_id, 
                role: profile.role
            };

            if (profile.subscription_status === 'active' || profile.subscription_status === 'partner') {
                setCurrentUser(userProfile);
                setViewMode('app');
                fetchCloudProjects(userProfile); 
            } else {
                setCurrentUser(userProfile);
                setViewMode('locked');
            }
        } catch (err: any) {
            console.error("Profile check failed:", err);
            
            // IMPORTANT FIX: 
            // Even if the database call fails (e.g. RLS error, network error), 
            // we populate the currentUser state so the Locked UI can show the ID and Email.
            setCurrentUser({
                id: userId,
                email: email,
                subscription_status: 'expired',
                subscription_tier: 'standard'
            });
            
            setViewMode('locked'); 
        }
    };

    // --- EFFECTS ---

    // 1. Init Auth
    useEffect(() => {
        const token = localStorage.getItem('livesync_auth_token');
        
        // Legacy PIN Logic
        if (token) {
            const expiryDateStr = ACCESS_DB[token];
            const expiryDate = expiryDateStr ? new Date(expiryDateStr) : null;
            const today = new Date(); today.setHours(0,0,0,0);
            
            if (expiryDate && today <= expiryDate) {
                setViewMode('app');
                loadLocalProjects(); 
                return;
            } else {
                localStorage.removeItem('livesync_auth_token');
            }
        }

        // Supabase Logic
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

    // 2. Local Persistence (only if NOT cloud user)
    useEffect(() => {
        if (!currentUser) {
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
        localStorage.removeItem('livesync_auth_token');
        await supabase.auth.signOut();
        setCurrentUser(null);
        setActiveProjectId(null);
        setViewMode('landing');
    };

    const saveProjectToCloud = async (project: Project, userId: string) => {
        const payloadData = { ...project.data, _meta_client: project.client };
        const { error } = await supabase.from('projects').upsert({
            id: project.id,
            user_id: userId,
            team_id: project.team_id, // Persist Team ID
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
            // CORPORATE FEATURE: Inherit Team ID if user belongs to one
            team_id: currentUser?.team_id || undefined
        };

        setProjects(prev => [newProject, ...prev]);
        setActiveProjectId(newProject.id);

        if (currentUser) {
            const payloadData = { ...newProject.data, _meta_client: client };
            const { error } = await supabase.from('projects').insert({
                id: newProject.id,
                user_id: currentUser.id,
                team_id: currentUser.team_id || null, // EXPLICITLY set team_id to current user's team or null
                name: newProject.name,
                data: payloadData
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
                team_id: currentUser.team_id || null, // Inherit team or null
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
                
                // Debounced Cloud Save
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
            // Push local changes first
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
                return true;
            });
            await Promise.all(pushPromises);

            // Then fetch updates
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

    // --- CORPORATE TEAM FEATURES ---

    const joinTeam = async (teamCode: string) => {
        if (!currentUser) return;
        try {
            // Trim whitespace to prevent copy-paste errors
            const cleanCode = teamCode.trim();

            const { error } = await supabase.rpc('join_team_secure', { team_code: cleanCode });
            
            if (error) {
                // Friendly error mapping
                if (error.message.includes("lleno")) throw new Error("El equipo ha alcanzado el límite máximo de 5 miembros.");
                if (error.message.includes("vencido")) throw new Error("La licencia del dueño del equipo ha expirado.");
                if (error.message.includes("no existe")) throw new Error("Código de equipo inválido.");
                throw error;
            }

            alert("¡Te has unido al equipo exitosamente!");
            checkSubscription(currentUser.id, currentUser.email);
        } catch (e: any) {
            console.error("Join Team Error", e);
            alert(e.message);
        }
    };

    const createTeam = async () => {
        if (!currentUser) return;
        try {
            // Generate a secure numeric code (6 digits) to avoid 0/O ambiguity
            const teamCode = Math.floor(100000 + Math.random() * 900000).toString();
            
            const { error } = await supabase
                .from('profiles')
                .update({ team_id: teamCode, role: 'owner' })
                .eq('id', currentUser.id);
            
            if (error) throw error;
            
            // Update local state immediately
            setCurrentUser(prev => prev ? { ...prev, team_id: teamCode, role: 'owner' } : null);
            alert(`Equipo creado. Código: ${teamCode}`);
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
                .update({ team_id: null, role: 'member' })
                .eq('id', currentUser.id);
            
            if (error) throw error;
            
            // 1. Update Profile in Memory
            const updatedUser = { ...currentUser, team_id: null, role: 'member' } as UserProfile;
            setCurrentUser(updatedUser);
            
            // 2. CLEAR PROJECTS from memory to avoid caching issues
            setProjects([]);
            
            // 3. Re-fetch fresh projects based on new (null) team_id
            await fetchCloudProjects(updatedUser);
            
        } catch (e: any) {
            console.error("Leave Team Error", e);
            alert("Error al salir del equipo: " + e.message);
        }
    };

    return {
        // State
        viewMode,
        setViewMode,
        currentUser,
        projects,
        activeProject,
        activeProjectId,
        state,
        isLoadingProjects,
        
        // Actions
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
