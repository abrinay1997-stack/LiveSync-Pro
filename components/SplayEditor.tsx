
import React, { useEffect, useState } from 'react';
import { AlignVerticalDistributeCenter, RefreshCcw } from 'lucide-react';

interface SplayEditorProps {
  boxCount: number;
  value: string;
  onChange: (value: string) => void;
  maxAngle?: number;
}

export const SplayEditor: React.FC<SplayEditorProps> = ({ boxCount, value, onChange, maxAngle = 10 }) => {
  const [angles, setAngles] = useState<number[]>([]);

  // Parse initial string to array
  useEffect(() => {
    const parsed = value.split(',').map(s => parseFloat(s.trim())).filter(n => !isNaN(n));
    // Pad or trim to match boxCount - 1 (inter-box angles)
    // For N boxes, there are N-1 splay angles usually, OR N if we count top bumper.
    // LiveSync logic seems to map 1:1 index for simplicity in physics loop, let's maintain boxCount length
    // treating index 0 as bumper-to-box1 or box1-to-box2 depending on physics engine. 
    // Based on physics.ts, it iterates boxCount. Let's stick to boxCount.
    
    const newAngles = Array(boxCount).fill(0).map((_, i) => parsed[i] || 0);
    setAngles(newAngles);
  }, [boxCount, value]);

  const updateAngle = (index: number, val: number) => {
    const newAngles = [...angles];
    // Clamp values
    newAngles[index] = Math.min(Math.max(val, 0), maxAngle);
    setAngles(newAngles);
    onChange(newAngles.join(', '));
  };

  const setAll = (val: number) => {
    const newAngles = Array(boxCount).fill(val);
    setAngles(newAngles);
    onChange(newAngles.join(', '));
  };

  return (
    <div className="bg-slate-900/50 border border-white/10 rounded-xl p-4">
      <div className="flex justify-between items-center mb-4">
        <label className="text-[10px] text-slate-500 uppercase font-bold tracking-widest flex items-center gap-2">
          <AlignVerticalDistributeCenter size={14} /> Editor Visual de Splay
        </label>
        <button 
          onClick={() => setAll(0)}
          className="text-[9px] flex items-center gap-1 text-slate-500 hover:text-white bg-white/5 px-2 py-1 rounded transition-colors"
        >
          <RefreshCcw size={10}/> Reset (0°)
        </button>
      </div>

      <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 gap-2">
        {angles.map((angle, i) => (
          <div key={i} className="flex flex-col gap-1 relative group">
            <div className="text-[9px] text-slate-600 text-center font-mono">#{i + 1}</div>
            <input
              type="number"
              min="0"
              max={maxAngle}
              step="0.5"
              value={angle}
              onChange={(e) => updateAngle(i, parseFloat(e.target.value) || 0)}
              className={`w-full text-center bg-black/40 border rounded-lg py-2 text-xs font-bold focus:outline-none transition-all
                ${angle > 0 ? 'text-cyan-400 border-cyan-500/30' : 'text-slate-500 border-white/5'}
                focus:border-cyan-500 focus:bg-slate-900
              `}
            />
            {/* Visual Bar Indicator */}
            <div className="h-1 w-full bg-slate-800 rounded-full overflow-hidden mt-1">
                <div 
                    className={`h-full transition-all ${angle > 5 ? 'bg-orange-500' : 'bg-cyan-500'}`} 
                    style={{ width: `${(angle / maxAngle) * 100}%` }}
                />
            </div>
          </div>
        ))}
      </div>
      
      <div className="mt-3 text-[9px] text-slate-500 flex justify-between">
          <span>0° = Tiro Largo (Coherente)</span>
          <span>{maxAngle}° = Tiro Corto (Downfill)</span>
      </div>
    </div>
  );
};
