

import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { AppState } from '../types';
import { MousePointer2, Lock, Unlock } from 'lucide-react';
import { getLayoutMultiplier } from '../utils/physics';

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
    renderer.setPixelRatio(window.devicePixelRatio);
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
        // Main rectangle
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
        meshThrust.position.set(0, stageH/2, 4); // Stick out forward
        meshThrust.name = 'dynamic_mesh';
        scene.add(meshThrust);
    } else if (state.stageLayout === 'traverse') {
        // RUNWAY STAGE (Long and narrow)
        const geoStage = new THREE.BoxGeometry(stageW * 2, stageH, 6); // Longer
        const meshStage = new THREE.Mesh(geoStage, matStage);
        meshStage.position.set(0, stageH/2, 0);
        meshStage.name = 'dynamic_mesh';
        scene.add(meshStage);
    } else {
        // STANDARD PROSCENIUM (Box)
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

    // 3. MAIN PA ARRAYS (Positioning Logic)
    const boxH = 0.3; 
    const boxW = 1.0; 
    const boxD = 0.5;
    const geoBox = new THREE.BoxGeometry(boxW, boxH, boxD);
    const geoBumper = new THREE.BoxGeometry(boxW, 0.2, boxD * 1.5);

    const createArray = (x: number, y: number, z: number, rotationY: number) => {
        const splays = state.splayAngles.split(',').map(s => parseFloat(s) || 0);
        let currentAngle = 0;
        const startY = state.paHeight;

        // Bumper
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
        // 4 Arrays: N, S, E, W
        const offset = halfW + 1; 
        createArray(0, 0, -offset, 0);    // North (Front)
        createArray(0, 0, offset, 180);   // South (Back)
        createArray(-offset, 0, 0, -90);  // West (Left)
        createArray(offset, 0, 0, 90);    // East (Right)

    } else if (state.stageLayout === 'traverse') {
        createArray(-2, 0, -halfW, -90); // Facing Left Audience
        createArray(2, 0, -halfW, 90);  // Facing Right Audience
        // Mirrored at other end
        createArray(-2, 0, halfW, -90);
        createArray(2, 0, halfW, 90);

    } else if (state.stageLayout === 'thrust') {
        // L/C/R around the thrust
        createArray(-halfW, 0, -2, -15); // L slight toe-in
        createArray(halfW, 0, -2, 15);   // R slight toe-in
        createArray(0, 0, -4, 0);        // Center (further back)
    } else {
        // PROSCENIUM (Standard)
        if (state.mainPASetup === 'stereo') {
            createArray(-halfW, 0, 0, 0);
            createArray(halfW, 0, 0, 0);
        } else {
            createArray(0, 0, 0, 0);
        }
    }

    // 4. SUBS (Simplified Visualization)
    const subSize = 0.8;
    const geoSub = new THREE.BoxGeometry(subSize, subSize, subSize);
    const subZ = state.subDistance || 0;
    
    if (state.stageLayout === 'arena_360' || state.stageLayout === 'circular') {
        // Circle of subs
        const radius = (stageW / 2) + 2;
        const count = state.subBoxCount;
        for(let i=0; i<count; i++) {
             const angle = (i / count) * Math.PI * 2;
             const x = Math.cos(angle) * radius;
             const z = Math.sin(angle) * radius;
             const mesh = new THREE.Mesh(geoSub, matSub);
             mesh.position.set(x, subSize/2, z);
             mesh.lookAt(0, subSize/2, 0); 
             mesh.rotation.y += Math.PI; // Face out
             mesh.name = 'dynamic_mesh';
             scene.add(mesh);
        }
    } else {
         if (state.subArrayMode === 'omni') {
            const width = stageW * 0.8;
            const spacing = width / (state.subBoxCount - 1 || 1);
            const startX = -width / 2;
            for(let i=0; i<state.subBoxCount; i++) {
                const mesh = new THREE.Mesh(geoSub, matSub);
                mesh.position.set(startX + (i * spacing), subSize/2, subZ);
                mesh.name = 'dynamic_mesh';
                scene.add(mesh);
            }
        } else {
            // Cardioid/Endfire simplified line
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
    }

    // 5. TOWERS (UPDATED: Spatial distribution logic WITH CORRECT MULTIPLIER)
    state.towers.forEach((t) => {
        const tZ = t.distance;
        const tY = t.height || 0;
        const geoTruss = new THREE.BoxGeometry(0.5, tY + 5, 0.5); 
        const geoDelayBox = new THREE.BoxGeometry(0.6, 0.4, 0.4);
        
        const createTowerVisual = (x: number, z: number, rotationY: number) => {
            const truss = new THREE.Mesh(geoTruss, new THREE.MeshStandardMaterial({color: 0x334155}));
            truss.position.set(x, (tY + 5)/2, z); 
            truss.name = 'dynamic_mesh';
            scene.add(truss);
            for(let i=0; i<t.boxCount; i++) {
                 const mesh = new THREE.Mesh(geoDelayBox, matTower);
                 const yPos = tY + 5 - (i * 0.45); 
                 mesh.position.set(x, yPos, z); 
                 
                 // ORIENTATION LOGIC FIX:
                 // 1. Reset Rotation
                 mesh.rotation.set(0,0,0);
                 // 2. Rotate Y to match logical direction
                 mesh.rotation.y = rotationY;
                 // 3. Tilt Down (X axis local)
                 mesh.rotateX(0.1); 

                 mesh.name = 'dynamic_mesh';
                 scene.add(mesh);
            }
        };

        // SPATIAL DISTRIBUTION LOGIC WITH MULTIPLIER
        // We simulate "multiplier * t.count" towers visually to show full deployment.
        const multiplier = getLayoutMultiplier(state.stageLayout);

        if (state.stageLayout === 'arena_360' || state.stageLayout === 'circular') {
            const towersPerZone = t.count; 
            const radius = t.distance;
            // Total towers = 4 zones * count
            const totalTowers = multiplier * towersPerZone;

            for (let i = 0; i < totalTowers; i++) {
                const angle = (i / totalTowers) * Math.PI * 2;
                const tx = Math.sin(angle) * radius;
                const tz = Math.cos(angle) * radius;
                const rot = Math.atan2(tx, tz);
                createTowerVisual(tx, tz, rot);
            }
        } else if (state.stageLayout === 'thrust') {
            // Thrust multiplier is 3.
            const towersPerZone = t.count;
            const totalTowers = multiplier * towersPerZone;
            const radius = t.distance;
            
            const angleSpan = Math.PI * 1.2; // 216 deg
            const startAngle = -angleSpan/2;
            
            for(let i=0; i<totalTowers; i++) {
                const angle = startAngle + ((i / Math.max(1, totalTowers-1)) * angleSpan);
                const tx = Math.sin(angle) * radius;
                const tz = Math.cos(angle) * radius; 
                const rot = Math.atan2(tx, tz);
                createTowerVisual(tx, Math.abs(tz), rot); 
            }
        } else if (state.stageLayout === 'traverse') {
             // Linear along sides - Face OUT (Left and Right)
            const towersPerSide = t.count; // Assuming t.count is per side
            const sideDist = stageW + 4;
            const zSpan = t.distance * 2; 
            const startZ = -zSpan/2;
            
            for(let i=0; i<towersPerSide; i++) {
                 const zPos = startZ + ((i / Math.max(1, towersPerSide-1)) * zSpan);
                 // Left Side (-X) faces Left (-90 deg or -PI/2)
                 createTowerVisual(-sideDist, zPos, -Math.PI/2);
                 // Right Side (+X) faces Right (+90 deg or +PI/2)
                 createTowerVisual(sideDist, zPos, Math.PI/2);
            }
        } else {
             // PROSCENIUM STANDARD (Multiplier 1)
            const tXBase = t.width ? t.width / 2 : 10; 
            if (t.count > 1) {
                createTowerVisual(-tXBase, tZ, 0); // Face Audience (Z+) (Rot 0 is default Z+)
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

       <button 
        onClick={toggleInteraction}
        className={`absolute bottom-4 right-4 px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-lg ${isInteracting ? 'bg-cyan-500 text-black hover:bg-cyan-400' : 'bg-white/10 text-white backdrop-blur-md border border-white/20 hover:bg-white/20'}`}
       >
          {isInteracting ? <Unlock size={14} /> : <Lock size={14} />}
          {isInteracting ? 'Desbloquear Scroll' : 'Activar 3D'}
       </button>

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