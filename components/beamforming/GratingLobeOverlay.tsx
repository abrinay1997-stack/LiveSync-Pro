import React from 'react';
import { BeamformingPoint, BeamformingGrid } from '../../types';

interface GratingLobeOverlayProps {
  gratingLobes: BeamformingPoint[];
  severity: 'none' | 'minor' | 'moderate' | 'severe';
  canvasWidth: number;
  canvasHeight: number;
  grid: BeamformingGrid;
}

const getSeverityColor = (severity: 'none' | 'minor' | 'moderate' | 'severe'): string => {
  switch (severity) {
    case 'severe':
      return '#ef4444'; // red-500
    case 'moderate':
      return '#f97316'; // orange-500
    case 'minor':
      return '#eab308'; // yellow-500
    default:
      return 'transparent';
  }
};

export const GratingLobeOverlay: React.FC<GratingLobeOverlayProps> = ({
  gratingLobes,
  severity,
  canvasWidth,
  canvasHeight,
  grid
}) => {
  if (!gratingLobes || gratingLobes.length === 0 || severity === 'none') {
    return null;
  }

  const color = getSeverityColor(severity);

  return (
    <svg
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        pointerEvents: 'none',
        width: canvasWidth,
        height: canvasHeight
      }}
      width={canvasWidth}
      height={canvasHeight}
    >
      {gratingLobes.map((lobe, idx) => {
        // Convert 3D coordinates to 2D canvas position
        const normalizedX = (lobe.x - grid.xMin) / (grid.xMax - grid.xMin);
        const normalizedY = (lobe.y - grid.yMin) / (grid.yMax - grid.yMin);

        const x = normalizedX * canvasWidth;
        // Invert Y because canvas origin is top-left, but our Y increases upward
        const y = (1 - normalizedY) * canvasHeight;

        // Only render if within bounds
        if (x < 0 || x > canvasWidth || y < 0 || y > canvasHeight) {
          return null;
        }

        return (
          <g key={idx}>
            {/* Outer glow */}
            <circle
              cx={x}
              cy={y}
              r={12}
              fill={color}
              opacity={0.2}
            />
            {/* Main marker */}
            <circle
              cx={x}
              cy={y}
              r={8}
              fill={color}
              opacity={0.8}
              stroke="white"
              strokeWidth={2}
            />
            {/* Center dot */}
            <circle
              cx={x}
              cy={y}
              r={3}
              fill="white"
              opacity={1}
            />
          </g>
        );
      })}
    </svg>
  );
};
