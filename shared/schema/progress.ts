/**
 * Etiquetas de los estados de progreso del asistente. Una sola fuente para el Worker y el cliente.
 *
 * REGLA: un paso solo se emite si la operación se ejecutó de verdad (el Worker la ejecuta o el cliente la ejecuta
 * y la mide). Si una operación no se hace (p. ej. no hay resultados del motor que comparar), no se emite ni se
 * simula su estado. El texto en curso ('start') describe la operación; el final ('ok'/'warn'/'fail') su resultado.
 */
import type { ProgressEvent, ProgressStatus, ProgressStepId } from './types';

type Labels = Partial<Record<ProgressStatus, string>> & { start: string; ok: string };

export const PROGRESS_LABELS: Record<ProgressStepId, Labels> = {
  request: { start: 'Analizando la solicitud', ok: 'Solicitud analizada', fail: 'No se pudo leer la solicitud' },
  knowledge: {
    start: 'Consultando la documentación técnica',
    ok: 'Documentación consultada',
    warn: 'Sin documentación pertinente',
    fail: 'No se pudo consultar la documentación',
  },
  inventory: {
    start: 'Consultando el inventario de parámetros',
    ok: 'Parámetros y reglas identificados',
    warn: 'Parámetros no identificados',
  },
  context: {
    start: 'Inspeccionando la configuración del proyecto',
    ok: 'Configuración inspeccionada',
    warn: 'Configuración incompleta',
    fail: 'No se pudo leer la configuración',
  },
  model: {
    start: 'Preparando recomendaciones',
    ok: 'Recomendaciones recibidas',
    fail: 'El asistente no pudo completar el análisis',
  },
  validate: {
    start: 'Ejecutando validaciones',
    ok: 'Validaciones superadas',
    warn: 'Algunas propuestas no superaron la validación',
    fail: 'Ninguna propuesta superó la validación',
  },
  rules: {
    start: 'Evaluando parámetros y dependencias',
    ok: 'Parámetros y dependencias evaluados',
    warn: 'Se detectaron incoherencias',
  },
  engine: {
    start: 'Calculando con el motor del sistema',
    ok: 'Cálculo completado',
    fail: 'El motor de cálculo no pudo evaluar la configuración',
  },
  compare: {
    start: 'Comparando los resultados actuales y los propuestos',
    ok: 'Resultados comparados',
    warn: 'Los resultados empeoran en algún aspecto',
  },
  limits: {
    start: 'Identificando posibles limitaciones',
    ok: 'Limitaciones revisadas',
    warn: 'Se identificaron limitaciones',
  },
  done: { start: 'Finalizando', ok: 'Análisis completado', fail: 'El análisis no se completó' },
};

/** Texto para el usuario de un estado. Si el paso no define el texto del estado, usa el de 'ok' (o 'start'). */
export function progressLabel(step: ProgressStepId, status: ProgressStatus): string {
  const l = PROGRESS_LABELS[step];
  return l[status] ?? (status === 'start' ? l.start : l.ok);
}

/** Construye un evento de progreso con su etiqueta oficial. */
export function progressEvent(step: ProgressStepId, status: ProgressStatus, extra: { detail?: string; ms?: number } = {}): ProgressEvent {
  return { type: 'progress', step, status, label: progressLabel(step, status), ...extra };
}
