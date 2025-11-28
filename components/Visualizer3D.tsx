

import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { AppState } from '../types';
import { MousePointer2, Lock, Unlock } from 'lucide-react';

interface Props {
  state: AppState;
}

export const Visualizer3D: React.FC<Props> = ({ state }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const reqIdRef = useRef<number>(0);
  const [isInteracting, setIsInteracting] = useState(false); // UX Fix: Prevent scroll trap

  useEffect(() => {
    if (!containerRef.current) return;

    // 1. Init Scene
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x080112); // Dark background matching app
    // REDUCED FOG DENSITY: Was 0.005, now 0.002 to prevent "darkness" when zooming out
    scene.fog = new THREE.FogExp2(0x080112, 0.002); 
    sceneRef.current = scene;

    // 2. Camera
    const width = containerRef.current.clientWidth;
    const height = containerRef.current.clientHeight;
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 2000);
    camera.position.set(0, 30, 80); // Start position higher and further back
    cameraRef.current = camera;

    // 3. Renderer
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.shadowMap.enabled = true;
    
    // CRITICAL FIX: Prevent browser scaling on mobile when pinching the canvas
    renderer.domElement.style.touchAction = 'none';
    
    containerRef.current.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // 4. Controls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.maxPolarAngle = Math.PI / 2 - 0.05; // Don't go below ground
    controls.enableZoom = true;
    controls.zoomSpeed = 0.5; // Slower, smoother zoom
    
    // CRITICAL FIX: Set limits to prevent Infinite Zoom (Singularity errors) AND prevent zooming out into darkness
    controls.minDistance = 5;
    controls.maxDistance = 200; // Limit zoom out to keep scene visible within fog
    
    // Set target slightly above ground (stage level) for better rotation feel
    controls.target.set(0, 5, 0);

    controls.enabled = false; // DISABLED INITIALLY to prevent scroll trap
    controlsRef.current = controls;

    // 5. Lights
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.3);
    scene.add(ambientLight);

    const dirLight = new THREE.DirectionalLight(0xffffff, 1);
    dirLight.position.set(50, 100, 50);
    dirLight.castShadow = true;
    scene.add(dirLight);
    
    // Stage Light (Cyan Glow)
    const stageLight = new THREE.PointLight(0x06b6d4, 2, 50);
    stageLight.position.set(0, 10, 0);
    scene.add(stageLight);

    // 6. Grid
    const gridSize = 200;
    const gridDivisions = 40; // 5 meters per square
    const gridHelper = new THREE.GridHelper(gridSize, gridDivisions, 0x334155, 0x1e293b);
    scene.add(gridHelper);

    // 7. Animation Loop
    const animate = () => {
      reqIdRef.current = requestAnimationFrame(animate);
      if (controls && controls.enabled) controls.update();
      renderer.render(scene, camera);
    };
    animate();

    // Resize Handler
    const handleResize = () => {
      if (containerRef.current && cameraRef.current && rendererRef.current) {
        const w = containerRef.current.clientWidth;
        const h = containerRef.current.clientHeight;
        cameraRef.current.aspect = w / h;
        cameraRef.current.updateProjectionMatrix();
        rendererRef.current.setSize(w, h);
      }
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      cancelAnimationFrame(reqIdRef.current);
      
      // CRITICAL FIX: Dispose controls to remove event listeners (wheel/touch)
      // This prevents the "Zoom Error" where old listeners try to access disposed objects
      if (controls) controls.dispose(); 
      
      if (containerRef.current && renderer.domElement) {
        containerRef.current.removeChild(renderer.domElement);
      }
      renderer.dispose();
    };
  }, []);

  // Toggle Interaction to prevent Scroll Trap
  const toggleInteraction = () => {
      setIsInteracting(prev => {
          const newVal = !prev;
          if (controlsRef.current) {
              controlsRef.current.enabled = newVal;
          }
          return newVal;
      });
  };

  // --- REACTIVE UPDATES: Redraw Scene when state changes ---
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    // Clear existing meshes (except lights/helpers which are usually static or we check type)
    // Strategy: Remove everything named "dynamic_mesh"
    const toRemove: THREE.Object3D[] = [];
    scene.traverse((obj) => {
      if (obj.name === 'dynamic_mesh') toRemove.push(obj);
    });
    toRemove.forEach(obj => scene.remove(obj));

    // --- MATERIALS ---
    const matStage = new THREE.MeshLambertMaterial({ color: 0xbcbcbc }); // Light Gray
    const matPA = new THREE.MeshStandardMaterial({ color: 0x06b6d4, roughness: 0.4, metalness: 0.6 }); // Cyan
    const matSub = new THREE.MeshStandardMaterial({ color: 0xa855f7, roughness: 0.5, metalness: 0.4 }); // Purple
    const matTower = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2 }); // White
    const matWire = new THREE.LineBasicMaterial({ color: 0x64748b });
    const matFOH = new THREE.MeshLambertMaterial({ color: 0xf44336, transparent: true, opacity: 0.8 }); // Red/Orange
    const matWind = new THREE.MeshBasicMaterial({ color: 0xef4444 }); // Red arrow

    // 1. VENUE (Indoor/Outdoor)
    if (state.venueType === 'indoor' && state.roomDimensions) {
      const { length, width, height } = state.roomDimensions;
      const geoVenue = new THREE.BoxGeometry(width, height, length);
      const edges = new THREE.EdgesGeometry(geoVenue);
      const line = new THREE.LineSegments(edges, matWire);
      // Center room. Assuming origin (0,0,0) is stage center edge.
      // Room usually extends forward.
      line.position.set(0, height / 2, length / 2 - 5); // Slight offset
      line.name = 'dynamic_mesh';
      scene.add(line);
    }

    // 2. STAGE
    const stageW = state.stageWidth || 12;
    const stageD = 10; 
    const stageH = 1.5;
    const geoStage = new THREE.BoxGeometry(stageW, stageH, stageD);
    const meshStage = new THREE.Mesh(geoStage, matStage);
    meshStage.position.set(0, stageH / 2, -stageD / 2);
    meshStage.name = 'dynamic_mesh';
    scene.add(meshStage);

    // 3. MAIN PA (Arrays)
    const boxH = 0.3; // Approx height per box
    const boxW = 1.0; 
    const boxD = 0.5;
    const geoBox = new THREE.BoxGeometry(boxW, boxH, boxD);

    const createArray = (xPos: number) => {
        const splays = state.splayAngles.split(',').map(s => parseFloat(s) || 0);
        let currentAngle = 0;
        const startY = state.paHeight;

        // Bumper visual
        const geoBumper = new THREE.BoxGeometry(boxW, 0.2, boxD * 1.5);
        const bumper = new THREE.Mesh(geoBumper, matStage);
        bumper.position.set(xPos, startY + 0.2, 0);
        bumper.name = 'dynamic_mesh';
        scene.add(bumper);

        for (let i = 0; i < state.paBoxCount; i++) {
            const splay = splays[i] || 0;
            currentAngle += splay; // Accumulate angle (very simplified physics)
            
            const mesh = new THREE.Mesh(geoBox, matPA);
            
            const yOffset = startY - (i * (boxH + 0.05)); // 0.05 gap
            
            // Simple Rotation (This doesn't physically curve the spine but visualizes the aim)
            mesh.position.set(xPos, yOffset, 0);
            mesh.rotation.x = THREE.MathUtils.degToRad(currentAngle);
            
            mesh.name = 'dynamic_mesh';
            scene.add(mesh);
        }
    };

    if (state.mainPASetup === 'stereo') {
        createArray(-(stageW/2)); // Left
        createArray((stageW/2));  // Right
    } else {
        createArray(0); // Center
    }

    // 4. SUBS
    const subSize = 0.8;
    const geoSub = new THREE.BoxGeometry(subSize, subSize, subSize);
    
    const subY = subSize / 2;
    const subZOffset = state.subDistance || 0;

    if (state.subArrayMode === 'omni') {
        // Evenly spaced line
        const width = stageW * 0.8;
        const spacing = width / (state.subBoxCount - 1 || 1);
        const startX = -width / 2;
        
        for(let i=0; i<state.subBoxCount; i++) {
            const mesh = new THREE.Mesh(geoSub, matSub);
            mesh.position.set(startX + (i * spacing), subY, subZOffset);
            mesh.name = 'dynamic_mesh';
            scene.add(mesh);
        }
    } else if (state.subArrayMode === 'cardioid') {
        // Stacks of 3 (CSA)
        const stacks = Math.floor(state.subBoxCount / 3);
        const spacing = 2.0;
        const startX = -((stacks - 1) * spacing) / 2;
        
        for(let i=0; i<stacks; i++) {
            const x = startX + (i * spacing);
            // Bottom Front
            const s1 = new THREE.Mesh(geoSub, matSub);
            s1.position.set(x, subY, subZOffset);
            s1.name = 'dynamic_mesh';
            scene.add(s1);
            // Top Front
            const s2 = new THREE.Mesh(geoSub, matSub);
            s2.position.set(x, subY + subSize, subZOffset);
            s2.name = 'dynamic_mesh';
            scene.add(s2);
            // Middle Back (Inverted) - Make it darker
            const s3 = new THREE.Mesh(geoSub, new THREE.MeshStandardMaterial({ color: 0x6b21a8 })); 
            s3.position.set(x, subY + (subSize/2), subZOffset - subSize); // Behind
            s3.rotation.y = Math.PI; // Visual flip
            s3.name = 'dynamic_mesh';
            scene.add(s3);
        }
    } else {
         // End Fire (Deep lines)
         const columns = 4; // Assume 4 deep
         const rows = Math.ceil(state.subBoxCount / columns);
         const rowSpacing = 2.0; // X
         const colSpacing = 1.0; // Z (1/4 wavelength approx)
         
         const startX = -((rows - 1) * rowSpacing) / 2;
         
         for(let r=0; r<rows; r++) {
             for(let c=0; c<columns; c++) {
                 if ((r * columns) + c >= state.subBoxCount) break;
                 const mesh = new THREE.Mesh(geoSub, matSub);
                 mesh.position.set(startX + (r * rowSpacing), subY, subZOffset - (c * colSpacing));
                 mesh.name = 'dynamic_mesh';
                 scene.add(mesh);
             }
         }
    }

    // 5. TOWERS
    state.towers.forEach((t) => {
        const tZ = t.distance;
        const tY = t.height || 0; // Relative height
        const tXBase = t.width ? t.width / 2 : 10; // Separation

        const geoTruss = new THREE.BoxGeometry(0.5, tY + 5, 0.5); // Truss pillar
        const geoDelayBox = new THREE.BoxGeometry(0.6, 0.4, 0.4);
        
        const createTowerVisual = (x: number) => {
            // Truss
            const truss = new THREE.Mesh(geoTruss, new THREE.MeshStandardMaterial({color: 0x334155}));
            truss.position.set(x, (tY + 5)/2, tZ); // Centered Y
            truss.name = 'dynamic_mesh';
            scene.add(truss);
            
            // Boxes
            for(let i=0; i<t.boxCount; i++) {
                 const mesh = new THREE.Mesh(geoDelayBox, matTower);
                 const yPos = tY + 5 - (i * 0.45); // Hang from top of truss
                 mesh.position.set(x, yPos, tZ + 0.5); // Slightly forward
                 mesh.rotation.x = 0.1; // Slight downtilt
                 mesh.name = 'dynamic_mesh';
                 scene.add(mesh);
            }
        };

        // Assuming L/R towers if count > 1
        if (t.count > 1) {
            createTowerVisual(-tXBase);
            createTowerVisual(tXBase);
        } else {
            createTowerVisual(0);
        }
    });

    // 6. FOH
    const geoFOH = new THREE.BoxGeometry(4, 2, 3);
    const meshFOH = new THREE.Mesh(geoFOH, matFOH);
    meshFOH.position.set(0, 1, state.fohDistance);
    meshFOH.name = 'dynamic_mesh';
    scene.add(meshFOH);

    // 7. WIND INDICATOR
    if (state.venueType === 'outdoor' && state.windSpeed > 0) {
         const dirRad = THREE.MathUtils.degToRad(state.windDirection);
         const arrowLen = 10 + (state.windSpeed / 2);
         const arrowDir = new THREE.Vector3(0, 0, 1); // Default Z
         // Rotate vector
         arrowDir.applyAxisAngle(new THREE.Vector3(0,1,0), dirRad);
         
         const arrow = new THREE.ArrowHelper(arrowDir, new THREE.Vector3(0, 30, 0), arrowLen, 0xef4444, 2, 1);
         arrow.name = 'dynamic_mesh';
         scene.add(arrow);
    }

  }, [state]);

  return (
    <div 
        className="w-full h-[350px] md:h-[500px] bg-black/50 rounded-3xl overflow-hidden border border-white/10 relative group"
        style={{ touchAction: 'none' }} // Ensure browser doesn't steal touch events for zooming the page
    >
       <div ref={containerRef} className={`w-full h-full ${isInteracting ? 'cursor-move' : 'cursor-default'}`} />
       
       {/* UI OVERLAYS */}
       <div className="absolute top-4 left-6 pointer-events-none text-slate-400 text-[10px] font-mono space-y-1">
           <div className="flex items-center gap-2">
                <div className={`w-2 h-2 rounded-full ${isInteracting ? 'bg-emerald-500' : 'bg-slate-600'}`}></div>
                {isInteracting ? 'CONTROLES ACTIVOS' : 'VISTA FIJA (SCROLL SEGURO)'}
           </div>
       </div>

       {/* INTERACTION TOGGLE */}
       <button 
        onClick={toggleInteraction}
        className={`absolute bottom-4 right-4 px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-lg ${isInteracting ? 'bg-cyan-500 text-black hover:bg-cyan-400' : 'bg-white/10 text-white backdrop-blur-md border border-white/20 hover:bg-white/20'}`}
       >
          {isInteracting ? <Unlock size={14} /> : <Lock size={14} />}
          {isInteracting ? 'Desbloquear Scroll' : 'Activar 3D'}
       </button>

       {/* HELP TEXT */}
       {isInteracting && (
           <div className="absolute bottom-4 left-6 pointer-events-none text-slate-500 text-[10px] font-mono space-y-1 hidden md:block">
               <div>L-Click + Drag: Rotate</div>
               <div>R-Click + Drag: Pan</div>
               <div>Scroll: Zoom</div>
           </div>
       )}

       {state.venueType === 'outdoor' && state.windSpeed > 0 && (
           <div className="absolute top-4 right-6 pointer-events-none flex items-center gap-2 text-red-400 font-bold text-xs uppercase">
               <div className="w-3 h-3 bg-red-500 rounded-full animate-pulse"></div> Viento Activo
           </div>
       )}
    </div>
  );
};
