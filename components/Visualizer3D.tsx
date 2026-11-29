import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { AppState } from '../types';
import { MousePointer2, Lock, Unlock, Waves, Loader2 } from 'lucide-react';
import { getLayoutMultiplier } from '../utils/physics';
import { generateHeatmapTexture } from '../utils/heatmapEngine';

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
  const [isInteracting, setIsInteracting] = useState(false);
  const [showHeatmap, setShowHeatmap] = useState(false);
  const [loadingHeatmap, setLoadingHeatmap] = useState(false);

  useEffect(() => {
    if (!containerRef.current) return;

    // 1. Init Scene
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x080112); 
    scene.fog = new THREE.FogExp2(0x080112, 0.002); 
    sceneRef.current = scene;

    // 2. Camera
    const width = containerRef.current.clientWidth;
    const height = containerRef.current.clientHeight;
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 2000);
    camera.position.set(0, 60, 120); 
    cameraRef.current = camera;

    // 3. Renderer
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(width, height);
    
    // OPTIMIZATION: Cap Pixel Ratio to 2.0. 
    // iPhones have ratio 3.0 which renders at internal 4K+, killing performance on WebGL.
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    
    renderer.shadowMap.enabled = true;
    renderer.domElement.style.touchAction = 'none';
    
    containerRef.current.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // 4. Controls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.maxPolarAngle = Math.PI / 2 - 0.05; 
    controls.enableZoom = true;
    controls.zoomSpeed = 0.5; 
    controls.minDistance = 5;
    controls.maxDistance = 300; 
    controls.target.set(0, 0, 0);
    controls.enabled = false; 
    controlsRef.current = controls;

    // 5. Lights
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.3);
    scene.add(ambientLight);

    const dirLight = new THREE.DirectionalLight(0xffffff, 1);
    dirLight.position.set(50, 100, 50);
    dirLight.castShadow = true;
    scene.add(dirLight);
    
    const stageLight = new THREE.PointLight(0x06b6d4, 2, 50);
    stageLight.position.set(0, 10, 0);
    scene.add(stageLight);

    // 6. Grid
    const gridSize = 200;
    const gridDivisions = 40; 
    const gridHelper = new THREE.GridHelper(gridSize, gridDivisions, 0x334155, 0x1e293b);
    scene.add(gridHelper);

    // 7. Animation Loop
    const animate = () => {
      reqIdRef.current = requestAnimationFrame(animate);
      if (controls && controls.enabled) controls.update();
      renderer.render(scene, camera);
    };
    animate();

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
      if (controls) controls.dispose(); 
      if (containerRef.current && renderer.domElement) {
        containerRef.current.removeChild(renderer.domElement);
      }
      renderer.dispose();
    };
  }, []);

  const toggleInteraction = () => {
      setIsInteracting(prev => {
          const newVal = !prev;
          if (controlsRef.current) {
              controlsRef.current.enabled = newVal;
          }
          return newVal;
      });
  };

  // HEATMAP GENERATION EFFECT
  useEffect(() => {
      const scene = sceneRef.current;
      if (!scene) return;

      // Remove existing heatmap
      const existingHeatmap = scene.getObjectByName('heatmap_plane');
      if (existingHeatmap) scene.remove(existingHeatmap);

      let cancelled = false;
      if (showHeatmap) {
          setLoadingHeatmap(true);
          // La malla se calcula en el Web Worker del motor (utils/physicsClient.ts): la vista no se congela.
          generateHeatmapTexture(state).then(dataUrl => {
              // Si el estado cambió mientras se calculaba, este resultado ya no corresponde.
              if (cancelled || !dataUrl) {
                  if (!cancelled) setLoadingHeatmap(false);
                  return;
              }
              const textureLoader = new THREE.TextureLoader();
              textureLoader.load(dataUrl, (texture) => {
                  texture.minFilter = THREE.LinearFilter;
                  texture.magFilter = THREE.LinearFilter; 
                  texture.colorSpace = THREE.SRGBColorSpace; // Correct color rendering
                  texture.needsUpdate = true;

                  const geometry = new THREE.PlaneGeometry(120, 120);
                  const material = new THREE.MeshBasicMaterial({ 
                      map: texture, 
                      color: 0xffffff, // Ensure white base so map colors show true
                      transparent: true, 
                      opacity: 0.8, // Increased opacity for better visibility
                      side: THREE.DoubleSide,
                      depthWrite: false 
                  });
                  
                  const plane = new THREE.Mesh(geometry, material);
                  plane.rotation.x = -Math.PI / 2;
                  plane.position.y = 0.3; // Raise slightly above grid (y=0) to prevent fighting
                  plane.name = 'heatmap_plane';
                  if (cancelled) return;
                  scene.getObjectByName('heatmap_plane')?.removeFromParent();
                  scene.add(plane);
                  setLoadingHeatmap(false);
              });
          }).catch(error => {
              console.error('Heatmap failed:', error);
              if (!cancelled) setLoadingHeatmap(false);
          });
      } else {
          setLoadingHeatmap(false);
      }
      return () => {
          cancelled = true;
      };
  }, [showHeatmap, state]);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    const toRemove: THREE.Object3D[] = [];
    scene.traverse((obj) => {
      if (obj.name === 'dynamic_mesh') toRemove.push(obj);
    });
    toRemove.forEach(obj => scene.remove(obj));

    // MATERIALS
    const matStage = new THREE.MeshLambertMaterial({ color: 0xbcbcbc }); 
    const matPA = new THREE.MeshStandardMaterial({ color: 0x06b6d4, roughness: 0.4, metalness: 0.6 });
    const matSub = new THREE.MeshStandardMaterial({ color: 0xa855f7, roughness: 0.5, metalness: 0.4 });
    const matTower = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2 });
    const matFill = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.3 }); // Orange for fills
    const matWire = new THREE.LineBasicMaterial({ color: 0x64748b });
    const matFOH = new THREE.MeshLambertMaterial({ color: 0xf44336, transparent: true, opacity: 0.8 });
    const matBumper = new THREE.MeshLambertMaterial({ color: 0x1e293b });

    // 1. STAGE GEOMETRY BASED ON LAYOUT
    const stageW = state.stageWidth || 12;
    const stageH = 1.5;
    
    if (state.stageLayout === 'arena_360' || state.stageLayout === 'circular') {
        // CYLINDER STAGE
        const radius = stageW / 2;
        const geoStage = new THREE.CylinderGeometry(radius, radius, stageH, 32);
        const meshStage = new THREE.Mesh(geoStage, matStage);
        meshStage.position.set(0, stageH/2, 0);
        meshStage.name = 'dynamic_mesh';
        scene.add(meshStage);
    } else if (state.stageLayout === 'thrust') {
        // T-SHAPE STAGE
        const geoMain = new THREE.BoxGeometry(stageW, stageH, 8);
        const meshMain = new THREE.Mesh(geoMain, matStage);
        meshMain.position.set(0, stageH/2, -4);
        meshMain.name = 'dynamic_mesh';
        scene.add(meshMain);
        // Thrust part
        const thrustW = stageW * 0.4;
        const thrustD = 8;
        const geoThrust = new THREE.BoxGeometry(thrustW, stageH, thrustD);
        const meshThrust = new THREE.Mesh(geoThrust, matStage);
        meshThrust.position.set(0, stageH/2, 4); 
        meshThrust.name = 'dynamic_mesh';
        scene.add(meshThrust);
    } else if (state.stageLayout === 'traverse') {
        // RUNWAY STAGE
        const geoStage = new THREE.BoxGeometry(stageW * 2, stageH, 6); 
        const meshStage = new THREE.Mesh(geoStage, matStage);
        meshStage.position.set(0, stageH/2, 0);
        meshStage.name = 'dynamic_mesh';
        scene.add(meshStage);
    } else {
        // STANDARD PROSCENIUM
        const stageD = 10;
        const geoStage = new THREE.BoxGeometry(stageW, stageH, stageD);
        const meshStage = new THREE.Mesh(geoStage, matStage);
        meshStage.position.set(0, stageH / 2, -stageD / 2);
        meshStage.name = 'dynamic_mesh';
        scene.add(meshStage);
    }

    // 2. VENUE LINES (Indoor)
    if (state.venueType === 'indoor' && state.roomDimensions) {
      const { length, width, height } = state.roomDimensions;
      const geoVenue = new THREE.BoxGeometry(width, height, length);
      const edges = new THREE.EdgesGeometry(geoVenue);
      const line = new THREE.LineSegments(edges, matWire);
      line.position.set(0, height / 2, length / 2 - 5);
      line.name = 'dynamic_mesh';
      scene.add(line);
    }

    // 3. MAIN PA ARRAYS
    const boxH = 0.3; 
    const boxW = 1.0; 
    const boxD = 0.5;
    const geoBox = new THREE.BoxGeometry(boxW, boxH, boxD);
    const geoBumper = new THREE.BoxGeometry(boxW, 0.2, boxD * 1.5);

    const createArray = (x: number, y: number, z: number, rotationY: number) => {
        const splays = state.splayAngles.split(',').map(s => parseFloat(s) || 0);
        let currentAngle = 0;
        const startY = state.paHeight;

        const bumper = new THREE.Mesh(geoBumper, matBumper);
        bumper.position.set(x, startY + 0.2, z);
        bumper.rotation.y = THREE.MathUtils.degToRad(rotationY);
        bumper.name = 'dynamic_mesh';
        scene.add(bumper);

        for (let i = 0; i < state.paBoxCount; i++) {
            const splay = splays[i] || 0;
            currentAngle += splay; 
            
            const mesh = new THREE.Mesh(geoBox, matPA);
            const yOffset = startY - (i * (boxH + 0.05)); 
            
            mesh.position.set(x, yOffset, z);
            mesh.rotation.order = 'YXZ';
            mesh.rotation.y = THREE.MathUtils.degToRad(rotationY);
            mesh.rotation.x = THREE.MathUtils.degToRad(currentAngle);
            mesh.name = 'dynamic_mesh';
            scene.add(mesh);
        }
    };

    const halfW = stageW / 2;

    if (state.stageLayout === 'arena_360' || state.stageLayout === 'circular') {
        const offset = halfW + 1; 
        createArray(0, 0, -offset, 0);    
        createArray(0, 0, offset, 180);   
        createArray(-offset, 0, 0, -90);  
        createArray(offset, 0, 0, 90);    
    } else if (state.stageLayout === 'traverse') {
        createArray(-2, 0, -halfW, -90); 
        createArray(2, 0, -halfW, 90);  
        createArray(-2, 0, halfW, -90);
        createArray(2, 0, halfW, 90);
    } else if (state.stageLayout === 'thrust') {
        createArray(-halfW, 0, -2, -15); 
        createArray(halfW, 0, -2, 15);   
        createArray(0, 0, -4, 0);        
    } else {
        if (state.mainPASetup === 'stereo') {
            createArray(-halfW, 0, 0, 0);
            createArray(halfW, 0, 0, 0);
        } else {
            createArray(0, 0, 0, 0);
        }
    }

    // 4. SUBS
    const subSize = 0.8;
    const geoSub = new THREE.BoxGeometry(subSize, subSize, subSize);
    const subZ = state.subDistance || 0;
    
    if (state.stageLayout === 'arena_360' || state.stageLayout === 'circular') {
        const radius = (stageW / 2) + 2;
        const count = state.subBoxCount;
        for(let i=0; i<count; i++) {
             const angle = (i / count) * Math.PI * 2;
             const x = Math.cos(angle) * radius;
             const z = Math.sin(angle) * radius;
             const mesh = new THREE.Mesh(geoSub, matSub);
             mesh.position.set(x, subSize/2, z);
             mesh.lookAt(0, subSize/2, 0); 
             mesh.rotation.y += Math.PI; 
             mesh.name = 'dynamic_mesh';
             scene.add(mesh);
        }
    } else {
         const width = stageW * 0.8;
         const spacing = width / (state.subBoxCount - 1 || 1);
         const startX = -width / 2;
         for(let i=0; i<state.subBoxCount; i++) {
             const mesh = new THREE.Mesh(geoSub, matSub);
             mesh.position.set(startX + (i * spacing), subSize/2, subZ);
             mesh.name = 'dynamic_mesh';
             scene.add(mesh);
         }
    }

    // --- NEW: FILLS VISUALIZATION ---
    // FRONTFILLS
    if (state.frontFill && state.frontFill.enabled) {
        const ffW = 0.4; const ffH = 0.25; const ffD = 0.3;
        const geoFF = new THREE.BoxGeometry(ffW, ffH, ffD);
        const count = state.frontFill.count;
        const spread = state.frontFill.spacing * (count - 1);
        const startX = -spread / 2;
        
        for(let i=0; i<count; i++) {
             const mesh = new THREE.Mesh(geoFF, matFill);
             // Place on edge of stage (height 1.5)
             mesh.position.set(startX + (i * state.frontFill.spacing), 1.5 + (ffH/2), 0.2); 
             mesh.name = 'dynamic_mesh';
             scene.add(mesh);
        }
    }

    // OUTFILLS
    if (state.outFill && state.outFill.enabled) {
        // Outfills usually hang slightly outside/behind main PA, angled out 45 deg
        const boxH = 0.3; 
        const count = state.outFill.count;
        const outfillX = (stageW / 2) + 1.5;
        const outfillY = state.paHeight - 1; 
        const outfillZ = -1;

        const createOutfillSide = (x: number, angleY: number) => {
            for(let i=0; i<count; i++) {
                const mesh = new THREE.Mesh(geoBox, matFill);
                mesh.position.set(x, outfillY - (i * (boxH + 0.05)), outfillZ);
                mesh.rotation.order = 'YXZ';
                mesh.rotation.y = THREE.MathUtils.degToRad(angleY);
                mesh.rotation.x = THREE.MathUtils.degToRad(5 + i*2); // Progressive tilt
                mesh.name = 'dynamic_mesh';
                scene.add(mesh);
            }
        };

        createOutfillSide(-outfillX, -45); // Left Outfill
        createOutfillSide(outfillX, 45);   // Right Outfill
    }

    // --- NEW: MONITORS VISUALIZATION ---
    if (state.monitorConfig?.wedges?.enabled) {
        const wGeo = new THREE.BoxGeometry(0.5, 0.3, 0.4); // Small wedge shape
        const wMat = new THREE.MeshStandardMaterial({ color: 0x333333, roughness: 0.7 }); 
        const count = state.monitorConfig.wedges.count;
        
        // Distribute along stage front
        const width = stageW - 2;
        const spacing = width / count;
        const startX = -width / 2 + (spacing/2);
        
        for(let i=0; i<count; i++) {
            const mesh = new THREE.Mesh(wGeo, wMat);
            // Place on stage floor (y = 1.5), slightly back from edge
            mesh.position.set(startX + (i*spacing), 1.5 + 0.15, -0.5); 
            mesh.rotation.x = -Math.PI / 6; // Angle up towards performer
            mesh.name = 'dynamic_mesh';
            scene.add(mesh);
        }
    }

    if (state.monitorConfig?.sidefills?.enabled) {
        const sfGeo = new THREE.BoxGeometry(0.6, 1.2, 0.6); // Stacked boxes
        const sfMat = new THREE.MeshStandardMaterial({ color: 0x1e1e1e });
        
        // Place at stage wings
        const xPos = (stageW / 2) - 0.5;
        
        const left = new THREE.Mesh(sfGeo, sfMat);
        left.position.set(-xPos, 1.5 + 0.6, -2);
        left.lookAt(0, 3, -2); // Look at center stage
        left.name = 'dynamic_mesh';
        scene.add(left);

        const right = new THREE.Mesh(sfGeo, sfMat);
        right.position.set(xPos, 1.5 + 0.6, -2);
        right.lookAt(0, 3, -2);
        right.name = 'dynamic_mesh';
        scene.add(right);
    }

    // 5. TOWERS
    state.towers.forEach((t) => {
        const tZ = t.distance;
        // `height` = altura ABSOLUTA de la caja superior sobre el suelo (la misma z que usa el motor, H-02): el mástil termina medio metro
        // por encima y las cajas cuelgan hacia abajo desde esa cota.
        const tY = t.height || 0;
        const mastH = tY + 0.5;
        const geoTruss = new THREE.BoxGeometry(0.5, mastH, 0.5); 
        const geoDelayBox = new THREE.BoxGeometry(0.6, 0.4, 0.4);
        
        const createTowerVisual = (x: number, z: number, rotationY: number) => {
            const truss = new THREE.Mesh(geoTruss, new THREE.MeshStandardMaterial({color: 0x334155}));
            truss.position.set(x, mastH/2, z); 
            truss.name = 'dynamic_mesh';
            scene.add(truss);
            for(let i=0; i<t.boxCount; i++) {
                 const mesh = new THREE.Mesh(geoDelayBox, matTower);
                 const yPos = tY - (i * 0.45); 
                 mesh.position.set(x, yPos, z); 
                 mesh.rotation.set(0,0,0);
                 mesh.rotation.y = rotationY;
                 mesh.rotateX(0.1); 
                 mesh.name = 'dynamic_mesh';
                 scene.add(mesh);
            }
        };

        const multiplier = getLayoutMultiplier(state.stageLayout);

        if (state.stageLayout === 'arena_360' || state.stageLayout === 'circular') {
            const towersPerZone = t.count; 
            const radius = t.distance;
            const totalTowers = multiplier * towersPerZone;
            for (let i = 0; i < totalTowers; i++) {
                const angle = (i / totalTowers) * Math.PI * 2;
                const tx = Math.sin(angle) * radius;
                const tz = Math.cos(angle) * radius;
                const rot = Math.atan2(tx, tz);
                createTowerVisual(tx, tz, rot);
            }
        } else if (state.stageLayout === 'thrust') {
            const towersPerZone = t.count;
            const totalTowers = multiplier * towersPerZone;
            const radius = t.distance;
            const angleSpan = Math.PI * 1.2; 
            const startAngle = -angleSpan/2;
            for(let i=0; i<totalTowers; i++) {
                const angle = startAngle + ((i / Math.max(1, totalTowers-1)) * angleSpan);
                const tx = Math.sin(angle) * radius;
                const tz = Math.cos(angle) * radius; 
                const rot = Math.atan2(tx, tz);
                createTowerVisual(tx, Math.abs(tz), rot); 
            }
        } else if (state.stageLayout === 'traverse') {
            const towersPerSide = t.count; 
            const sideDist = stageW + 4;
            const zSpan = t.distance * 2; 
            const startZ = -zSpan/2;
            for(let i=0; i<towersPerSide; i++) {
                 const zPos = startZ + ((i / Math.max(1, towersPerSide-1)) * zSpan);
                 createTowerVisual(-sideDist, zPos, -Math.PI/2);
                 createTowerVisual(sideDist, zPos, Math.PI/2);
            }
        } else {
            // Use configured width, fallback to 130% of stage width
            const tXBase = (t.width || stageW * 1.3) / 2;
            if (t.count > 1) {
                createTowerVisual(-tXBase, tZ, 0);
                createTowerVisual(tXBase, tZ, 0);
            } else {
                createTowerVisual(0, tZ, 0);
            }
        }
    });

    // 6. FOH
    const geoFOH = new THREE.BoxGeometry(4, 2, 3);
    const meshFOH = new THREE.Mesh(geoFOH, matFOH);
    meshFOH.position.set(0, 1, state.fohDistance);
    meshFOH.name = 'dynamic_mesh';
    scene.add(meshFOH);

    if (state.venueType === 'outdoor' && state.windSpeed > 0) {
         const dirRad = THREE.MathUtils.degToRad(state.windDirection);
         const arrowLen = 10 + (state.windSpeed / 2);
         const arrowDir = new THREE.Vector3(0, 0, 1);
         arrowDir.applyAxisAngle(new THREE.Vector3(0,1,0), dirRad);
         
         const arrow = new THREE.ArrowHelper(arrowDir, new THREE.Vector3(0, 30, 0), arrowLen, 0xef4444, 2, 1);
         arrow.name = 'dynamic_mesh';
         scene.add(arrow);
    }

  }, [state]);

  return (
    <div 
        className="w-full h-[350px] md:h-[500px] bg-black/50 rounded-3xl overflow-hidden border border-white/10 relative group"
        style={{ touchAction: 'none' }} 
    >
       <div ref={containerRef} className={`w-full h-full ${isInteracting ? 'cursor-move' : 'cursor-default'}`} />
       
       <div className="absolute top-4 left-6 pointer-events-none text-slate-400 text-[10px] font-mono space-y-1">
           <div className="flex items-center gap-2">
                <div className={`w-2 h-2 rounded-full ${isInteracting ? 'bg-emerald-500' : 'bg-slate-600'}`}></div>
                {isInteracting ? 'CONTROLES ACTIVOS' : 'VISTA FIJA (SCROLL SEGURO)'}
           </div>
       </div>

       {/* CONTROLS BAR */}
       <div className="absolute bottom-4 right-4 flex gap-2">
           <button 
                onClick={() => setShowHeatmap(!showHeatmap)}
                className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-lg ${showHeatmap ? 'bg-orange-500 text-black' : 'bg-white/10 text-white backdrop-blur-md border border-white/20 hover:bg-white/20'}`}
                title="Predicción SPL (Aproximación)"
           >
                {loadingHeatmap ? <Loader2 size={14} className="animate-spin" /> : <Waves size={14} />}
                {showHeatmap ? 'Ocultar Heatmap' : 'Ver Cobertura (Beta)'}
           </button>

           <button 
                onClick={toggleInteraction}
                className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-lg ${isInteracting ? 'bg-cyan-500 text-black hover:bg-cyan-400' : 'bg-white/10 text-white backdrop-blur-md border border-white/20 hover:bg-white/20'}`}
           >
                {isInteracting ? <Unlock size={14} /> : <Lock size={14} />}
                {isInteracting ? 'Desbloquear Scroll' : 'Activar 3D'}
           </button>
       </div>

       {showHeatmap && (
           <div className="absolute top-4 left-1/2 -translate-x-1/2 flex items-center gap-3 bg-black/60 backdrop-blur-md px-4 py-2 rounded-full border border-white/10 text-[10px] font-bold text-white pointer-events-none">
               <span
                 className="text-slate-400 normal-case font-normal"
                 title="Estimación del motor: LAeq por bandas (ponderación A, programa − factor de cresta 12 dB) de todas las agrupaciones, con el sistema en operación: trim global para dar el objetivo en el punto objetivo (igual que el panel de análisis). Sin reflexión de suelo ni cardioide de subs."
               >
                 LAeq en operación vs objetivo {state.targetSPL} dB(A):
               </span>
               <div className="flex items-center gap-1"><div className="w-2 h-2 rounded-full bg-red-500"></div> ≥+6</div>
               <div className="flex items-center gap-1"><div className="w-2 h-2 rounded-full bg-orange-500"></div> +3…+6</div>
               <div className="flex items-center gap-1"><div className="w-2 h-2 rounded-full bg-yellow-500"></div> 0…+3</div>
               <div className="flex items-center gap-1"><div className="w-2 h-2 rounded-full bg-green-500"></div> −6…0</div>
               <div className="flex items-center gap-1"><div className="w-2 h-2 rounded-full bg-cyan-500"></div> −12…−6</div>
               <div className="flex items-center gap-1"><div className="w-2 h-2 rounded-full bg-blue-500"></div> −24…−12 dB</div>
           </div>
       )}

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