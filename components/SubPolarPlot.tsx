
import React, { useEffect, useRef } from 'react';

interface Props {
  mode: 'omni' | 'cardioid' | 'end-fire';
  count: number; // Number of boxes
}

export const SubPolarPlot: React.FC<Props> = ({ mode, count }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;
    const centerX = width / 2;
    const centerY = height / 2;
    const maxRadius = (Math.min(width, height) / 2) - 10;

    // Clear canvas
    ctx.clearRect(0, 0, width, height);

    // Background fill for PDF visibility (transparent canvas can be tricky in PDF)
    ctx.fillStyle = '#0f172a'; // Slate-900 background matching app theme
    ctx.fillRect(0, 0, width, height);

    // Draw Grid (Polar Coordinates)
    ctx.strokeStyle = '#334155'; // Slate-700
    ctx.lineWidth = 1;
    ctx.beginPath();
    
    // Concentric circles (-6dB, -12dB, -18dB, -24dB) -> Normalized 1, 0.5, 0.25, 0.125
    // We'll draw just 3 rings: 0dB (outer), -6dB (mid), -12dB (inner)
    [1, 0.5, 0.25].forEach(scale => {
        ctx.beginPath();
        ctx.arc(centerX, centerY, maxRadius * scale, 0, 2 * Math.PI);
        ctx.stroke();
    });

    // Spokes (0, 90, 180, 270 deg)
    [0, 45, 90, 135, 180, 225, 270, 315].forEach(deg => {
        const rad = (deg * Math.PI) / 180;
        ctx.beginPath();
        ctx.moveTo(centerX, centerY);
        ctx.lineTo(centerX + Math.cos(rad) * maxRadius, centerY + Math.sin(rad) * maxRadius);
        ctx.stroke();
    });

    // --- PHYSICS SIMULATION ---
    // Frequency: 63Hz (Standard Sub Center)
    // Speed of Sound: 343 m/s
    // Wavelength (lambda): ~5.44m
    const lambda = 5.44;
    const k = (2 * Math.PI) / lambda; // Wave number

    // Define Sources based on Mode
    // Each source: { z: position_meters, amp: polarity, delay: seconds }
    let sources: { z: number, amp: number, delay: number }[] = [];

    if (mode === 'omni') {
        sources.push({ z: 0, amp: 1, delay: 0 });
    } else if (mode === 'cardioid') {
        // CSA: Front (z=0), Rear (z=-spacing). Spacing = lambda/4.
        // Rear is inverted and delayed.
        const spacing = lambda / 4;
        const delayTime = spacing / 343;
        
        // 2 Front sources (simulating 2:1 ratio usually used, or simplified 1:1 for gradient visualization)
        // Let's use standard Gradient (1 front, 1 rear inverted) for clearest visualization of the pattern concept
        sources.push({ z: 0, amp: 1, delay: 0 });
        sources.push({ z: -spacing, amp: -1, delay: delayTime });
    } else if (mode === 'end-fire') {
        // End Fire: Row of N sources. Spacing lambda/4.
        // Source i delayed by i * time.
        const spacing = lambda / 4;
        const delayPerBox = spacing / 343;
        // Limit viz to 4 boxes max to keep pattern readable, or use actual count
        const vizCount = Math.min(count, 8); 
        
        for(let i=0; i<vizCount; i++) {
            sources.push({ z: -i * spacing, amp: 1, delay: i * delayPerBox });
        }
    }

    // Calculate Polar Pattern
    // P(theta) = Sum [ A_n * exp( j * (omega*t - k*r_n + phi_n) ) ]
    // We care about Magnitude relative to angle theta.
    // Far field approximation: path diff = z_n * cos(theta)
    // Phase diff = -k * z_n * cos(theta) + omega * delay_n
    // omega * delay_n = (2*pi*c/lambda) * delay_n = k * c * delay_n
    
    // We calculate magnitude for 360 degrees
    const plotPoints: { theta: number; magnitude: number }[] = [];
    let maxMag = 0;

    for (let deg = 0; deg <= 360; deg+=2) {
        const theta = (deg * Math.PI) / 180;
        // Angle 0 is "Right" in Canvas (X+), but "Front" in Audio is usually Top (Y- in canvas) or Right.
        // Let's assume 0 degrees (Right) is FRONT of Stage. 180 (Left) is REAR.
        
        let realSum = 0;
        let imagSum = 0;

        sources.forEach(src => {
            // Path difference relative to origin (z=0) projected on angle vector
            // Sources are along Z axis (Left-Right on canvas? No, Front-Back).
            // Let's map Audio Z axis to Canvas X axis. 
            // Front (Z+) -> Canvas X+ (0 deg). Rear (Z-) -> Canvas X- (180 deg).
            // src.z is negative for rear sources.
            
            const pathPhase = k * src.z * Math.cos(theta); // k * d
            const electronicPhase = k * 343 * src.delay; // omega * t
            
            const totalPhase = pathPhase - electronicPhase; 
            // Note: Polarity (amp) flips the vector
            
            realSum += src.amp * Math.cos(totalPhase);
            imagSum += src.amp * Math.sin(totalPhase);
        });

        const magnitude = Math.sqrt(realSum*realSum + imagSum*imagSum);
        if (magnitude > maxMag) maxMag = magnitude;
        
        plotPoints.push({ theta, magnitude });
    }

    // Draw Plot
    ctx.strokeStyle = '#22d3ee'; // Cyan-400
    ctx.lineWidth = 3;
    ctx.shadowBlur = 10;
    ctx.shadowColor = '#06b6d4';
    ctx.beginPath();

    plotPoints.forEach((p, i) => {
        // Normalize magnitude
        const normMag = maxMag > 0 ? p.magnitude / maxMag : 0;
        const r = normMag * maxRadius;
        
        const x = centerX + r * Math.cos(p.theta);
        const y = centerY + r * Math.sin(p.theta);
        
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
    });

    ctx.closePath();
    ctx.stroke();
    ctx.shadowBlur = 0; // Reset

    // Labels
    ctx.fillStyle = '#94a3b8'; // Slate-400
    ctx.font = '10px monospace';
    ctx.fillText('FRONT (0°)', width - 60, centerY + 4);
    ctx.fillText('REAR (180°)', 10, centerY + 4);
    
  }, [mode, count]);

  return (
    <div className="flex flex-col items-center justify-center bg-black/20 rounded-xl p-2 border border-white/5">
        <canvas 
            id="sub-polar-canvas"
            ref={canvasRef} 
            width={200} 
            height={200} 
            className="w-full max-w-[200px] aspect-square rounded-lg"
        />
        <div className="mt-2 text-[10px] text-slate-500 font-bold uppercase tracking-wider">
            Patrón Polar @ 63Hz
        </div>
    </div>
  );
};
