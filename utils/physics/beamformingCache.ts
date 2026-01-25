/**
 * C3: Sistema de Cache para Heatmaps
 *
 * Almacena heatmaps calculados previamente para evitar recálculos costosos.
 * Usa una key basada en los parámetros de entrada.
 */

import { HeatmapData, ArrayElement, BeamformingGrid } from '../../types';

interface CacheEntry {
  data: HeatmapData;
  timestamp: number;
  hits: number;
}

interface CacheConfig {
  maxEntries: number;
  ttlMs: number; // Time to live en milisegundos
}

// Configuración por defecto
const DEFAULT_CONFIG: CacheConfig = {
  maxEntries: 50, // Máximo 50 heatmaps en cache
  ttlMs: 5 * 60 * 1000 // 5 minutos TTL
};

class BeamformingCache {
  private cache: Map<string, CacheEntry> = new Map();
  private config: CacheConfig;

  constructor(config: Partial<CacheConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /**
   * Genera una key única basada en los parámetros del cálculo
   */
  private generateKey(
    elements: ArrayElement[],
    grid: BeamformingGrid,
    frequency: number,
    targetSPL: number
  ): string {
    // Hash simplificado basado en parámetros clave
    const elementHash = elements.map(e =>
      `${e.index}:${e.position.x.toFixed(1)},${e.position.y.toFixed(1)},${e.position.z.toFixed(1)}:${e.delay.toFixed(1)}:${e.gain.toFixed(1)}`
    ).join('|');

    const gridHash = `${grid.xMin}-${grid.xMax}-${grid.yMin}-${grid.yMax}-${grid.zMin}-${grid.zMax}-${grid.xResolution}x${grid.yResolution}`;

    return `${frequency}Hz:${targetSPL}dB:${gridHash}:${this.simpleHash(elementHash)}`;
  }

  /**
   * Hash simple para strings largos
   */
  private simpleHash(str: string): string {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Convertir a 32bit integer
    }
    return hash.toString(16);
  }

  /**
   * Obtiene un heatmap del cache si existe y es válido
   */
  get(
    elements: ArrayElement[],
    grid: BeamformingGrid,
    frequency: number,
    targetSPL: number
  ): HeatmapData | null {
    const key = this.generateKey(elements, grid, frequency, targetSPL);
    const entry = this.cache.get(key);

    if (!entry) {
      return null;
    }

    // Verificar TTL
    const now = Date.now();
    if (now - entry.timestamp > this.config.ttlMs) {
      this.cache.delete(key);
      return null;
    }

    // Actualizar hits
    entry.hits++;
    return entry.data;
  }

  /**
   * Almacena un heatmap en el cache
   */
  set(
    elements: ArrayElement[],
    grid: BeamformingGrid,
    frequency: number,
    targetSPL: number,
    data: HeatmapData
  ): void {
    const key = this.generateKey(elements, grid, frequency, targetSPL);

    // Si el cache está lleno, eliminar la entrada más antigua/menos usada
    if (this.cache.size >= this.config.maxEntries) {
      this.evictLRU();
    }

    this.cache.set(key, {
      data,
      timestamp: Date.now(),
      hits: 0
    });
  }

  /**
   * Elimina la entrada menos usada (LRU)
   */
  private evictLRU(): void {
    let lruKey: string | null = null;
    let lruScore = Infinity;

    this.cache.forEach((entry, key) => {
      // Score = hits / age (mayor age = menor score)
      const age = Date.now() - entry.timestamp;
      const score = entry.hits / (age / 1000 + 1);

      if (score < lruScore) {
        lruScore = score;
        lruKey = key;
      }
    });

    if (lruKey) {
      this.cache.delete(lruKey);
    }
  }

  /**
   * Limpia todo el cache
   */
  clear(): void {
    this.cache.clear();
  }

  /**
   * Estadísticas del cache
   */
  getStats(): { size: number; maxSize: number; entries: string[] } {
    return {
      size: this.cache.size,
      maxSize: this.config.maxEntries,
      entries: Array.from(this.cache.keys())
    };
  }
}

// Instancia singleton del cache
export const beamformingCache = new BeamformingCache();

// Función auxiliar para usar el cache
export const getCachedHeatmap = (
  elements: ArrayElement[],
  grid: BeamformingGrid,
  frequency: number,
  targetSPL: number
): HeatmapData | null => {
  return beamformingCache.get(elements, grid, frequency, targetSPL);
};

export const setCachedHeatmap = (
  elements: ArrayElement[],
  grid: BeamformingGrid,
  frequency: number,
  targetSPL: number,
  data: HeatmapData
): void => {
  beamformingCache.set(elements, grid, frequency, targetSPL, data);
};

export const clearBeamformingCache = (): void => {
  beamformingCache.clear();
};
