/**
 * LIVESYNC PRO - TECHNICAL ARCHITECTURE DOCUMENTATION
 * ===================================================
 * 
 * Este archivo sirve como la fuente de verdad técnica para la arquitectura,
 * algoritmos y flujo de datos de LiveSync Pro.
 */

export interface SystemArchitecture {
  stack: {
    frontend: string;
    stateManagement: string;
    rendering: string;
    backend: string;
    utils: string[];
  };
  coreModules: Record<string, string>;
  dataFlow: string;
  security: string[];
  performanceOptimizations: string[];
}

export const TECHNICAL_DOCS: SystemArchitecture = {
  stack: {
    frontend: "React 18 + TypeScript + Vite (Build Tool)",
    stateManagement: "Custom Hook (useProjectManager) + React Context pattern + LocalStorage Fallback",
    rendering: "Three.js (R3F agnostic vanilla implem) para visualización 3D + HTML5 Canvas para Heatmaps 2D",
    backend: "Supabase (PostgreSQL + Auth + Edge Functions/RPC)",
    utils: [
      "jspdf / jspdf-autotable (Generación de Reportes)",
      "recharts (Visualización de Datos)",
      "lucide-react (Iconografía)",
      "tailwindcss (Estilizado Atomic)"
    ]
  },

  coreModules: {
    "Physics Engine (utils/physics/*)": `
      El corazón de la aplicación. Refactorizado en arquitectura modular:
      - acoustics.ts: Implementa fórmulas de Sabine/Eyring para RT60, ISO 9613-1 para absorción atmosférica y análisis de modos propios (Room Modes) hasta orden 4.
      - alignment.ts: Maneja la coherencia de fase compleja. Calcula suma vectorial para crossovers y 'Gain Shading' logarítmico para arreglos lineales.
      - electrical.ts: Modelo exponencial para simulación de compresión térmica (Power Compression) y cálculo de carga trifásica con factor de potencia.
      - rigging.ts: Cálculo vectorial 3D para cargas dinámicas y estáticas, incluyendo fuerzas de cizalladura por viento (Bernoulli).
    `,
    "Heatmap Engine (utils/heatmapEngine.ts)": `
      Motor de renderizado acústico basado en Canvas API (CPU).
      - Genera una textura de mapa de calor en tiempo real calculando la propagación inversa del cuadrado de la distancia + directividad.
      - Se exporta como Base64 para ser usada como textura en el plano de suelo de Three.js.
      - Calibrado para representar SPL relativo (A-Weighted).
    `,
    "System Engine (utils/systemEngine.ts)": `
      Orquestador principal.
      - Inyecta el estado global (AppState) en los módulos físicos.
      - Normaliza datos de entrada (unidades imperiales/métricas).
      - Ejecuta la simulación síncrona y devuelve un objeto 'CalculationResult' inmutable.
    `,
    "Cloud Sync (hooks/useProjectManager.ts)": `
      Implementa una estrategia 'Optimistic UI' con 'Lazy Sync'.
      - Los cambios se reflejan inmediatamente en el estado local.
      - Un debounce de 2000ms activa la sincronización con Supabase.
      - Maneja conflictos de permisos (Row Level Security) clonando proyectos si el usuario pierde acceso de escritura (Auto-Recovery).
    `
  },

  dataFlow: `
    [User Input] -> [AppState (React State)] 
         |
         v
    [Debounce 500ms] -> [Calculation Trigger]
         |
         +--> [Physics Engine] -> [CalculationResult] -> [ResultsVisualizer UI]
         |
         +--> [Heatmap Engine] -> [Canvas Blob] -> [Three.js Texture]
         |
         v
    [Debounce 2000ms] -> [Supabase Client] -> [PostgreSQL JSONB Column]
  `,

  security: [
    "RLS (Row Level Security): Políticas estrictas en Supabase. Los usuarios solo pueden leer/escribir sus propios proyectos o los de su 'team_id'.",
    "RPC Licensing: La validación de licencias y unión a equipos se realiza mediante Stored Procedures (PL/pgSQL) con privilegios elevados, nunca desde el cliente.",
    "Input Sanitization: Tipado estricto con TypeScript en todas las entradas de usuario para prevenir inyección de datos corruptos en el JSONB."
  ],

  performanceOptimizations: [
    "Three.js Pixel Ratio Cap: Limitado a Math.min(window.devicePixelRatio, 2) para evitar sobrecarga en pantallas Retina/4K móviles.",
    "Canvas Heatmap: Cálculo desacoplado del render loop principal para no bloquear la interfaz.",
    "Modular Imports: Code-splitting implícito gracias a la arquitectura de Vite.",
    "CSS Containment: Uso de 'contain: strict' en el contenedor del fondo animado SVG para evitar recalculations de layout.",
    "Memoization: Uso extensivo de useMemo en componentes de gráficos (Recharts) y listas filtradas."
  ]
};

// Helper para imprimir documentación en consola durante desarrollo
export const printTechDocs = () => {
  console.group("🛠️ LiveSync Pro - Architecture");
  console.log("Stack:", TECHNICAL_DOCS.stack);
  console.table(TECHNICAL_DOCS.coreModules);
  console.log("Data Flow:", TECHNICAL_DOCS.dataFlow);
  console.groupEnd();
};
