
import { AppState } from '../types';

export const generateSystemDXF = (state: AppState, projectName: string) => {
    let dxf = "0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\nAC1009\n0\nENDSEC\n";
    const layers = [{name: "STAGE", color: 3}, {name: "PA", color: 4}, {name: "SUBS", color: 6}, {name: "DELAYS", color: 2}, {name: "FOH", color: 1}, {name: "TEXT", color: 7}];
    dxf += `0\nSECTION\n2\nTABLES\n0\nTABLE\n2\nLAYER\n70\n${layers.length}\n`;
    layers.forEach(l => { dxf += `0\nLAYER\n2\n${l.name}\n70\n0\n62\n${l.color}\n6\nCONTINUOUS\n0\n`; });
    dxf += "0\nENDTAB\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n";
    
    const v = (num: number | undefined | null): string => { if (num === undefined || num === null || !isFinite(num) || isNaN(num)) return "0.0000"; return num.toFixed(4); };
    const face = (x1: number, y1: number, z1: number, x2: number, y2: number, z2: number, x3: number, y3: number, z3: number, x4: number, y4: number, z4: number, layer: string) => {
        dxf += `0\n3DFACE\n8\n${layer}\n10\n${v(x1)}\n20\n${v(z1)}\n30\n${v(y1)}\n11\n${v(x2)}\n21\n${v(z2)}\n31\n${v(y2)}\n12\n${v(x3)}\n22\n${v(z3)}\n32\n${v(y3)}\n13\n${v(x4)}\n23\n${v(z4)}\n33\n${v(y4)}\n`;
    };
    const text = (x: number, y: number, z: number, h: number, str: string, layer: string) => {
        dxf += `0\nTEXT\n8\n${layer}\n10\n${v(x)}\n20\n${v(z)}\n30\n${v(y)}\n40\n${v(h)}\n1\n${str}\n`;
    };
    const drawBox = (x: number, y: number, z: number, w: number, h: number, d: number, layer: string) => {
         const xMin = x - w/2; const xMax = x + w/2; const yMin = y; const yMax = y + h; const zMin = z - d/2; const zMax = z + d/2;
         face(xMin, yMin, zMin, xMax, yMin, zMin, xMax, yMin, zMax, xMin, yMin, zMax, layer);
         face(xMin, yMax, zMin, xMin, yMax, zMax, xMax, yMax, zMax, xMax, yMax, zMin, layer);
         face(xMin, yMin, zMin, xMin, yMax, zMin, xMax, yMax, zMin, xMax, yMin, zMin, layer);
         face(xMax, yMin, zMax, xMax, yMax, zMax, xMin, yMax, zMax, xMin, yMin, zMax, layer);
         face(xMin, yMin, zMax, xMin, yMax, zMax, xMin, yMax, zMin, xMin, yMin, zMin, layer);
         face(xMax, yMin, zMin, xMax, yMax, zMin, xMax, yMax, zMax, xMax, yMin, zMax, layer);
    };
    const rotatePoint = (x: number, z: number, angleRad: number): {x: number, z: number} => {
        const cos = Math.cos(angleRad); const sin = Math.sin(angleRad); return { x: x * cos - z * sin, z: x * sin + z * cos };
    };
    const drawRotatedBox = (centerX: number, y: number, centerZ: number, w: number, h: number, d: number, rotationY: number, layer: string) => {
        const corners = [{x: -w/2, z: -d/2}, {x: w/2, z: -d/2}, {x: w/2, z: d/2}, {x: -w/2, z: d/2}];
        const rCorners = corners.map(p => { const rot = rotatePoint(p.x, p.z, rotationY); return { x: rot.x + centerX, z: rot.z + centerZ }; });
        const yMin = y; const yMax = y + h;
        face(rCorners[0].x, yMin, rCorners[0].z, rCorners[1].x, yMin, rCorners[1].z, rCorners[2].x, yMin, rCorners[2].z, rCorners[3].x, yMin, rCorners[3].z, layer);
        face(rCorners[0].x, yMax, rCorners[0].z, rCorners[3].x, yMax, rCorners[3].z, rCorners[2].x, yMax, rCorners[2].z, rCorners[1].x, yMax, rCorners[1].z, layer);
        for(let i=0; i<4; i++) { const next = (i+1)%4; face(rCorners[i].x, yMin, rCorners[i].z, rCorners[i].x, yMax, rCorners[i].z, rCorners[next].x, yMax, rCorners[next].z, rCorners[next].x, yMin, rCorners[next].z, layer); }
    };

    if (state.stageLayout === 'thrust') { drawBox(0, 0, -5, state.stageWidth, 1.5, 8, "STAGE"); drawBox(0, 0, 4, state.stageWidth * 0.4, 1.5, 8, "STAGE"); } 
    else if (state.stageLayout === 'arena_360' || state.stageLayout === 'circular') { drawBox(0, 0, 0, state.stageWidth, 1.5, state.stageWidth, "STAGE"); } 
    else if (state.stageLayout === 'traverse') { drawBox(0, 0, 0, state.stageWidth * 2, 1.5, 6, "STAGE"); } 
    else { drawBox(0, 0, -5, state.stageWidth, 1.5, 10, "STAGE"); }
    text(0, 1.6, -5, 0.5, `STAGE (${state.stageLayout.toUpperCase()})`, "TEXT");

    const boxH = 0.35; 
    const createArray = (x: number, z: number, label: string) => {
        const startY = state.paHeight;
        for(let i=0; i<state.paBoxCount; i++) { drawBox(x, startY - (i*boxH), z, 1, boxH, 0.5, "PA"); }
        drawBox(x, startY + 0.2, z, 1, 0.2, 0.8, "PA"); text(x, startY + 0.6, z, 0.5, label, "TEXT");
    };
    if (state.stageLayout === 'arena_360' || state.stageLayout === 'circular') { const off = state.stageWidth/2 + 1; createArray(0, -off, "PA NORTH"); createArray(0, off, "PA SOUTH"); createArray(-off, 0, "PA WEST"); createArray(off, 0, "PA EAST"); } 
    else if (state.stageLayout === 'thrust') { createArray(-state.stageWidth/2, -2, "PA LEFT"); createArray(state.stageWidth/2, -2, "PA RIGHT"); createArray(0, -4, "PA CENTER"); } 
    else if (state.stageLayout === 'traverse') { createArray(-2, -state.stageWidth/2, "PA SIDE L"); createArray(2, -state.stageWidth/2, "PA SIDE R"); createArray(-2, state.stageWidth/2, "PA SIDE L2"); createArray(2, state.stageWidth/2, "PA SIDE R2"); } 
    else { if (state.mainPASetup === 'stereo') { createArray(-state.stageWidth/2, 0, "MAIN L"); createArray(state.stageWidth/2, 0, "MAIN R"); } else { createArray(0, 0, "MAIN MONO"); } }

    const subSize = 0.8; const subY = 0; const subZ = state.subDistance; const width = state.stageWidth * 0.8; const spacing = width / (state.subBoxCount - 1 || 1); const startX = -width / 2;
    if (state.subArrayMode === 'cardioid') { const stacks = Math.floor(state.subBoxCount / 3); const stackSpacing = 2.0; const stackStartX = -((stacks - 1) * stackSpacing) / 2; for(let i=0; i<stacks; i++) { const x = stackStartX + (i * stackSpacing); drawBox(x, 0, subZ, subSize, subSize, subSize, "SUBS"); drawBox(x, subSize, subZ, subSize, subSize, subSize, "SUBS"); drawBox(x, subSize/2, subZ - subSize, subSize, subSize, subSize, "SUBS"); } text(0, subSize * 2.2, subZ, 0.5, `SUBS (${state.subArrayMode.toUpperCase()})`, "TEXT"); } 
    else { for(let i=0; i<state.subBoxCount; i++) { drawBox(startX + (i * spacing), subY, subZ, subSize, subSize, subSize, "SUBS"); } text(0, subSize + 0.5, subZ, 0.5, `SUBS (${state.subArrayMode.toUpperCase()})`, "TEXT"); }

    state.towers.forEach(t => {
        const tZ = t.distance; const tY = t.height || 0; const h = tY + 0.5; /* `height` = cota ABSOLUTA de la caja superior (como el motor y como el PA con paHeight): el mástil la supera 0,5 m */ 
        const drawTower = (x: number, z: number, id: string, rotY: number = 0) => { drawRotatedBox(x, 0, z, 0.5, h, 0.5, rotY, "DELAYS"); const topY = tY; for(let i=0; i<t.boxCount; i++) { drawRotatedBox(x, topY - (i*0.3), z, 0.6, 0.3, 0.4, rotY, "DELAYS"); } text(x, h + 0.5, z, 0.5, id, "TEXT"); };
        if (state.stageLayout === 'arena_360' || state.stageLayout === 'circular') { const zones = 4; const towersPerZone = t.count; const radius = t.distance; const totalTowers = zones * towersPerZone; for (let i = 0; i < totalTowers; i++) { const angle = (i / totalTowers) * Math.PI * 2; const tx = Math.sin(angle) * radius; const tz = Math.cos(angle) * radius; const rot = Math.atan2(tx, tz); drawTower(tx, tz, `${t.id} #${i+1}`, rot); } } 
        else if (state.stageLayout === 'thrust') { const zones = 3; const towersPerZone = t.count; const totalTowers = zones * towersPerZone; const radius = t.distance; const angleSpan = Math.PI * 1.2; const startAngle = -angleSpan/2; for(let i=0; i<totalTowers; i++) { const angle = startAngle + ((i / Math.max(1, totalTowers-1)) * angleSpan); const tx = Math.sin(angle) * radius; const tz = Math.cos(angle) * radius; const rot = Math.atan2(tx, tz); drawTower(tx, Math.abs(tz), `${t.id} #${i+1}`, rot); } } 
        else if (state.stageLayout === 'traverse') { const towersPerSide = t.count; const sideDist = state.stageWidth + 4; const zSpan = t.distance * 2; const startZ = -zSpan/2; for(let i=0; i<towersPerSide; i++) { const zPos = startZ + ((i / Math.max(1, towersPerSide-1)) * zSpan); drawTower(-sideDist, zPos, `${t.id} L${i+1}`, -Math.PI/2); drawTower(sideDist, zPos, `${t.id} R${i+1}`, Math.PI/2); } } 
        else { const width = t.width || state.stageWidth * 1.3; if (t.count > 1) { drawTower(-width/2, tZ, `${t.id} L`, 0); drawTower(width/2, tZ, `${t.id} R`, 0); } else { drawTower(0, tZ, t.id, 0); } }
    });
    drawBox(0, 0, state.fohDistance, 4, 1, 2, "FOH"); text(0, 1.2, state.fohDistance, 0.5, "FOH CONTROL", "TEXT");
    dxf += "0\nENDSEC\n0\nEOF\n";
    
    // Trigger Download
    const blob = new Blob([dxf], { type: 'application/dxf' }); 
    const url = URL.createObjectURL(blob); 
    const a = document.createElement('a'); 
    a.href = url; 
    a.download = `LiveSync_${projectName.replace(/\s+/g, '_')}_${state.stageLayout.toUpperCase()}.dxf`; 
    document.body.appendChild(a); 
    a.click(); 
    document.body.removeChild(a); 
    URL.revokeObjectURL(url);
};