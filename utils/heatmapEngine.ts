import { AppState } from '../types';

// Color Gradient Logic (Standard Acoustic Mapping)
export const generateHeatmapTexture = (state: AppState): Promise<string> => {
    return new Promise((resolve) => {
        // 1. Setup Canvas
        const canvas = document.createElement('canvas');
        const RES = 128; 
        canvas.width = RES;
        canvas.height = RES;
        const ctx = canvas.getContext('2d');

        if (!ctx) {
            resolve('');
            return;
        }

        // 2. Define World Bounds 
        const WORLD_SIZE = 120; // Meters
        const SCALE = WORLD_SIZE / RES; 

        // 3. Define Sources 
        const sources: { x: number, z: number, power: number, type: 'pa'|'sub'|'delay' }[] = [];
        const stageHalf = state.stageWidth / 2;

        // --- CALIBRATION FIX: Use RMS/Continuous estimates instead of Peak Max ---
        // Previous 140dB base was causing the "All Red" issue.
        const paSPL = 70 + (20 * Math.log10(Math.max(1, state.paBoxCount))); 
        
        if (state.stageLayout === 'arena_360' || state.stageLayout === 'circular') {
            const off = stageHalf + 1;
            sources.push({ x: 0, z: -off, power: paSPL, type: 'pa' }); // North (Faces Z-)
            sources.push({ x: 0, z: off, power: paSPL, type: 'pa' });  // South (Faces Z+)
            sources.push({ x: -off, z: 0, power: paSPL, type: 'pa' }); // West (Faces X-)
            sources.push({ x: off, z: 0, power: paSPL, type: 'pa' });  // East (Faces X+)
        } else if (state.stageLayout === 'proscenium') {
            if (state.mainPASetup === 'stereo') {
                sources.push({ x: -stageHalf, z: 0, power: paSPL, type: 'pa' });
                sources.push({ x: stageHalf, z: 0, power: paSPL, type: 'pa' });
            } else {
                sources.push({ x: 0, z: 0, power: paSPL, type: 'pa' });
            }
        } else if (state.stageLayout === 'traverse') {
             sources.push({ x: -stageHalf, z: 0, power: paSPL, type: 'pa' });
             sources.push({ x: stageHalf, z: 0, power: paSPL, type: 'pa' });
        } else if (state.stageLayout === 'thrust') {
             sources.push({ x: -stageHalf, z: -2, power: paSPL, type: 'pa' });
             sources.push({ x: stageHalf, z: -2, power: paSPL, type: 'pa' });
             sources.push({ x: 0, z: -4, power: paSPL, type: 'pa' });
        }

        // Add Subs (Calibrated: Base 115dB)
        const subSPL = 115 + (18 * Math.log10(Math.max(1, state.subBoxCount)));
        sources.push({ x: 0, z: state.subDistance, power: subSPL, type: 'sub' });

        // --- NEW: Frontfills Contribution ---
        if (state.frontFill?.enabled) {
            // Lower power per box (~120dB peak, calibrated to ~105dB base for map)
            const ffSPL = 105; 
            const spread = state.frontFill.spacing * (state.frontFill.count - 1);
            const startX = -spread / 2;
            for(let i=0; i<state.frontFill.count; i++) {
                sources.push({ 
                    x: startX + (i * state.frontFill.spacing), 
                    z: 0.5, // Stage lip
                    power: ffSPL, 
                    type: 'delay' // Treat as generic point source
                });
            }
        }

        // --- NEW: Outfills Contribution ---
        if (state.outFill?.enabled) {
            // Similar to Main PA but usually fewer boxes/power
            const ofSPL = paSPL - 6; // -6dB relative to main
            const xOff = (state.stageWidth / 2) + 2;
            sources.push({ x: -xOff, z: 0, power: ofSPL, type: 'pa' });
            sources.push({ x: xOff, z: 0, power: ofSPL, type: 'pa' });
        }

        // Add Towers (Calibrated to 126dB base)
        state.towers.forEach(t => {
            const towerSPL = 126 + (20 * Math.log10(Math.max(1, t.boxCount)));
            const dist = t.distance;
            
            if (state.stageLayout === 'arena_360' || state.stageLayout === 'circular') {
                const zones = 4;
                for(let i=0; i<zones; i++) {
                    const angle = (i/zones) * Math.PI * 2;
                    sources.push({ x: Math.sin(angle)*dist, z: Math.cos(angle)*dist, power: towerSPL, type: 'delay' });
                }
            } else {
                if (t.count > 1) {
                    sources.push({ x: -10, z: dist, power: towerSPL, type: 'delay' });
                    sources.push({ x: 10, z: dist, power: towerSPL, type: 'delay' });
                } else {
                    sources.push({ x: 0, z: dist, power: towerSPL, type: 'delay' });
                }
            }
        });

        // 4. Calculate Grid
        const imgData = ctx.createImageData(RES, RES);
        const data = imgData.data;

        for (let py = 0; py < RES; py++) {
            for (let px = 0; px < RES; px++) {
                
                const worldX = (px * SCALE) - (WORLD_SIZE / 2);
                const worldZ = (py * SCALE) - (WORLD_SIZE / 2);

                let totalEnergy = 0;

                for (const src of sources) {
                    const dx = worldX - src.x;
                    const dz = worldZ - src.z;
                    const dist = Math.sqrt(dx*dx + dz*dz);
                    const effDist = Math.max(1, dist); 
                    
                    let attenuation = 0;

                    // --- IMPROVED DIRECTIVITY LOGIC ---
                    
                    // 1. Proscenium Main PA
                    if (state.stageLayout === 'proscenium' && src.type === 'pa') {
                        // Rear Rejection (Behind PA)
                        if (worldZ < -1) attenuation += 20; 
                        
                        // Horizontal Coverage Simulation (Approx 90-100 degrees)
                        // If lateral offset (dx) is larger than forward throw (dz), we are off-axis
                        if (Math.abs(dx) > Math.abs(dz) * 0.9 && worldZ > 0) {
                            attenuation += 12; // Side attenuation
                        }
                    }

                    // 2. Sub Rejection (Cardioid)
                    if (src.type === 'sub' && state.subArrayMode === 'cardioid') {
                        if (worldZ < src.z) attenuation += 15;
                    }

                    // 3. Delay Towers (Simple forward throw)
                    if (src.type === 'delay') {
                         // Simple rear rejection for towers
                         // Assuming towers fire "forward" relative to origin in proscenium
                         if (state.stageLayout === 'proscenium' && worldZ < src.z) {
                             attenuation += 10;
                         }
                    }
                    
                    const splAtPoint = src.power - (20 * Math.log10(effDist)) - attenuation;
                    
                    if (splAtPoint > 0) {
                        totalEnergy += Math.pow(10, splAtPoint / 10);
                    }
                }

                const totalSPL = totalEnergy > 0 ? 10 * Math.log10(totalEnergy) : 0;

                // Adjusted Color Mapping for new Lower Levels
                let r=0, g=0, b=0, a=0;

                if (totalSPL > 112) { r=228; g=0; b=0; a=100; } // Purple (Danger > 112dB)
                else if (totalSPL > 106) { r=239; g=68; b=68; a=180; } // Red (Loud 106-112dB)
                else if (totalSPL > 100) { r=249; g=115; b=22; a=160; } // Orange (Target 100-106dB)
                else if (totalSPL > 94) { r=234; g=179; b=8; a=140; } // Yellow (Good 94-100dB)
                else if (totalSPL > 88) { r=34; g=197; b=94; a=120; } // Green (Fair 88-94dB)
                else if (totalSPL > 82) { r=6; g=182; b=212; a=80; } // Cyan (Low 82-88dB)
                else if (totalSPL > 75) { r=59; g=130; b=246; a=40; } // Blue (Quiet)
                else { r=30; g=41; b=59; a=0; } // Transparent

                const index = (py * RES + px) * 4;
                data[index] = r;
                data[index + 1] = g;
                data[index + 2] = b;
                data[index + 3] = a;
            }
        }

        ctx.putImageData(imgData, 0, 0);
        resolve(canvas.toDataURL());
    });
};