# Plan de implementación: IA centralizada, configurador asistido y auditoría técnica

Fecha: 2026-10-21. Estado: **implementado y verificado** (ver §6 y `docs/auditorias/2026-10-configurador/INFORME.md`). Este documento es el plan acordado entre las partes que trabajan en paralelo
(proveedor de IA, inventario, asistente de configuración, auditoría). Las interfaces compartidas están en
`shared/schema/` y no se cambian sin actualizar este documento.

## 1. Auditoría de la arquitectura actual (paso 1 del plan)

| Pieza | Dónde está | Qué hace hoy | Decisión |
|---|---|---|---|
| Proveedores de IA | `worker/src/ai/providers.ts` | 4 proveedores (Claude, OpenAI, Muse Spark, Llama) elegibles por el usuario | **Modificar**: un solo proveedor activo (Muse Spark contributor); los demás quedan **desactivados por configuración** (`AI_PROVIDERS`), sin borrar código |
| Ruta de chat | `worker/src/routes/ai.ts` | Chat SSE, presupuesto, plan Gratis, conocimiento BM25 | **Reutilizar** y extender (progreso, identidad propia) |
| Prompt | `worker/src/ai/systemPrompt.ts` | Prompt de ingeniería estable | **Modificar**: identidad propia sin afirmaciones falsas, límites de lo que puede hacer |
| Conocimiento | `worker/src/ai/knowledge.ts` + `knowledge/corpus.json` | BM25 sobre manual + ciencia | **Reutilizar**; añadir el inventario como segunda fuente |
| Panel de IA | `components/ai/AssistantPanel.tsx` | Chat con selector de modelo | **Modificar**: sin selector ni nombres de proveedor; progreso real |
| Contexto del proyecto | `components/ai/projectContext.ts` | `compact(state)` + resultados | **Reutilizar**; excluir el historial de cambios |
| Estado del proyecto | `types.ts` (`AppState`, ~60 campos, 8 anidados) | Entrada del motor | **Reutilizar**; añadir `configHistory?` (solo historial) |
| Valores por defecto | `hooks/useProjectManager.ts` (`DEFAULT_STATE`) | Estado inicial | **Extraer** a `lib/defaultState.ts` (una sola fuente para la app y el generador) |
| Creación de proyectos | `components/ProjectHub.tsx` + `useProjectManager.createProject` | Modal con nombre y cliente | **Modificar**: paso 2 (manual o con IA) |
| Configuración manual | `components/app/ConfigurationView.tsx` | 7 acordeones | **Conservar sin cambios** funcionales |
| Motor | `utils/systemEngine.ts`, `utils/physics/**`, `utils/physicsClient.ts` | Cálculo en Web Worker | **Reutilizar** (el asistente valida ejecutándolo) |
| Diagnósticos | `utils/physics/unifiedAnalysis` | Avisos y recomendaciones | **Reutilizar** como fuente de hallazgos |
| Inventario | — | No existe | **Nuevo**: `shared/schema/*` + generador → `worker/knowledge/app-inventory.json` |
| Reglas deterministas | dispersas (`collectSpeakerModelWarnings`, `splayMismatch`…) | Avisos sueltos | **Nuevo** `shared/schema/rules.ts` (las reúne y amplía) |
| Asistente guiado | — | No existe | **Nuevo** `components/wizard/*` |
| Registro de pruebas | — | No existe | **Nuevo**: tabla D1 `config_runs`, endpoints y exportación JSON |
| Panel de hallazgos | — | No existe | **Nuevo** `components/audit/*` |
| Auditoría técnica | `tests/` (física) | Pruebas de fórmulas | **Nuevo** banco de escenarios `scripts/run-config-audit.ts` |

Riesgos de regresión identificados: (1) los tests de IA del Worker asumen varios proveedores y `provider` en la
petición; (2) `AppState` se serializa en la nube con un límite de 64 kB en Gratis, por eso el historial guarda
diferencias, no copias; (3) `compact(state)` enviaría el historial a la IA si no se excluye.

## 2. Decisiones de diseño

1. **La IA propone, el código valida, el usuario decide.** La IA nunca escribe en el proyecto. Devuelve
   propuestas estructuradas (`ConfigProposal`); el Worker las valida contra el inventario (ruta existente, tipo,
   opciones, rango, `aiAccess`), y el cliente las vuelve a validar, ejecuta el motor con la configuración
   propuesta y muestra "valor actual → propuesto". Solo se aplican las que el usuario acepta.
2. **Proveedor único detrás de una capa interna.** La interfaz solo conoce "el asistente"; no hay selector ni nombres
   de proveedor. `AI_PROVIDERS` (por defecto `muse`) decide qué proveedores pueden usarse; sin `META_API_KEY`
   el asistente responde "no disponible", **nunca** recurre a otro proveedor en silencio.
3. **Aviso de privacidad honesto.** El modelo configurado (contributor) permite al proveedor usar las conversaciones
   para mejorar sus modelos. No se nombra el modelo en la interfaz, pero sí se avisa de ese uso (y la política de
   privacidad sigue nombrando al proveedor). El asistente no afirma haber sido desarrollado ni entrenado por LiveSync Pro.
4. **Inventario generado del código.** El registro de parámetros (`shared/schema/params.ts`) aporta la semántica
   (unidades, rangos, dependencias, permisos); el generador lo cruza con el texto real de `AppState` y con el catálogo
   de equipos; un test falla si `AppState` gana un campo sin entrada en el registro, o si el JSON generado está
   desactualizado. Así el inventario no puede quedar obsoleto sin que la integración continua lo detecte.
5. **Progreso verificable.** Cada paso mostrado corresponde a una operación ejecutada y medida (`shared/schema/progress.ts`):
   el Worker emite los suyos (solicitud, documentación, inventario, contexto, modelo, validación) y el cliente los
   suyos (reglas, motor, comparación, limitaciones). Si una operación no se ejecuta, no se muestra.
6. **Resultados parciales.** El modelo responde en líneas JSON (una por propuesta); el Worker valida y envía cada
   propuesta en cuanto llega, sin esperar al final. Si el modelo no respeta el formato, se acepta un único objeto JSON.
7. **Asistente útil sin IA.** Los pasos del asistente son formularios deterministas con valores recomendados por
   reglas documentadas; la IA es opcional y se invoca con un botón (cuenta como pregunta del plan).
8. **Deshacer.** Cada aplicación guarda un `ConfigChangeSet` (ruta, antes, después) en `AppState.configHistory`
   (últimos 20): ligero, sincroniza con el proyecto y permite revertir en cualquier dispositivo.
9. **Registro reproducible.** Cada ejecución produce un `ConfigRunRecord` (solicitud, configuración inicial, reglas,
   motor, propuestas, decisiones, cambios, hallazgos, tiempos). Se guarda en D1 (`config_runs`, solo el propietario,
   tope de tamaño y de antigüedad) y se puede exportar como JSON. Sin secretos ni datos personales.
10. **Auditoría con el motor real.** `scripts/run-config-audit.ts` ejecuta un banco de escenarios profesionales
    contra el motor real y el validador; compara con referencias independientes cuando existen y marca "no
    concluyente" cuando no. Clasifica cada hallazgo (config, ux, defect, engine_limit, ai_context).

## 3. Contratos compartidos (`shared/schema/`)

- `types.ts`: inventario (`ParamSpec`, `RuleSpec`, `ActionSpec`, `ModuleSpec`, `AppInventory`), propuestas
  (`ConfigProposal`, `ValidatedProposal`, `RejectedProposal`, `ConfigureRequest`), progreso (`ProgressEvent`),
  historial (`ConfigChangeSet`), hallazgos (`Finding`, `Comparison`) y registro (`ConfigRunRecord`).
- `progress.ts`: etiquetas oficiales de los pasos de progreso.
- `validate.ts` (hecho: validador, rutas, propuestas, diferencias y deshacer; con tests). `params.ts`, `rules.ts`, `inventory.ts`: registro, reglas deterministas y constructor del
  inventario (responsable: parte "inventario").
- Sin importar React, el motor ni tipos de Workers: el mismo código corre en el navegador, en el Worker y en scripts.

### API del Worker (responsable: parte "proveedor de IA")

| Endpoint | Cuerpo / respuesta |
|---|---|
| `GET /api/ai/status` | `{ plan, ai, trial_remaining?, available: boolean, shares_data: boolean, spent_today_usd, daily_budget_usd }` (sin lista de proveedores) |
| `POST /api/ai/chat` | Como hoy, sin `provider`; SSE con `progress`, `sources`, `delta`, `done`, `error` |
| `POST /api/ai/configure` | `ConfigureRequest`; SSE con `progress`, `sources`, `summary {text}`, `proposal {proposal: ValidatedProposal}`, `rejected {rejected: RejectedProposal}`, `question {text}`, `done`, `error` |
| `POST /api/config-runs` | `ConfigRunRecord` (≤ 120 kB) → `{ id }`; solo con sesión; límite de frecuencia |
| `GET /api/config-runs?project_id=` | Lista de resúmenes del propietario |
| `GET /api/config-runs/:id` · `DELETE /api/config-runs/:id` | Registro completo / borrado (solo propietario) |

### Cliente (`lib/api.ts`, mismo responsable)

```ts
streamAiChat(params: { messages; context? }, handlers: { onDelta; onDone?; onSources?; onProgress? }, signal?)
streamConfigure(req: ConfigureRequest, handlers: {
  onProgress?(e: ProgressEvent); onSources?(items: ChatSource[]); onSummary?(text: string);
  onProposal?(p: ValidatedProposal); onRejected?(r: RejectedProposal); onQuestion?(q: string);
  onDone?(info: { ms: number; trial_remaining?: number });
}, signal?)
api.saveConfigRun(record) · api.listConfigRuns(projectId) · api.getConfigRun(id) · api.deleteConfigRun(id)
```

**Detalles implementados (Worker, 2026-10-21)** — lo que la interfaz debe saber:

- **Proveedor:** nada de `provider`/`model` en la petición ni en las respuestas; `AiStatus = {plan, ai, trial_remaining?, available,
  shares_data, spent_today_usd, daily_budget_usd}`. Si `available` es false, `/chat` y `/configure` dan 503 `AI_NOT_CONFIGURED`.
  Si `shares_data` es true hay que avisar al usuario de que sus preguntas pueden usarse para mejorar el modelo del proveedor.
- **Orden de eventos SSE:** `progress request` → `progress knowledge` → `sources` (si hubo fuentes) → `progress inventory` →
  `progress context` (solo si hay configuración) → `progress model` start → `progress model` ok (al primer fragmento) →
  `delta`/`summary`/`proposal`/`rejected`/`question` → `progress validate` (solo /configure; `start` al evaluar la primera
  propuesta y estado final con `detail` "k de n propuestas válidas": ok / warn / fail) → `done {ms, stop_reason, cost_usd,
  trial_remaining?}`. Los pasos previos al modelo llegan juntos al abrirse el flujo, ya medidos (`ms`); en Workers el reloj solo
  avanza con E/S, así que los de solo CPU miden ~0. Si el modelo falla o no responde: `progress model` fail y `error`.
- **`rejected` con `reason: 'duplicate'`** lleva `proposalId`: la propuesta ya enviada con ese id queda sustituida por otra
  posterior con la misma ruta ("la última gana", que llega en su propio evento `proposal`). Una posterior inválida NO retira la
  anterior válida. Los ids `p1, p2…` se asignan solo a las propuestas aceptadas.
- **Errores del flujo:** `AI_BAD_FORMAT` (el modelo no devolvió nada utilizable; no gasta pregunta de bienvenida),
  `AI_PROVIDER_ERROR`, `AI_TIMEOUT` (60 s). Antes del flujo, HTTP: 400 `VALIDATION`/`REQUEST_TOO_LONG` (solicitud > 2.000
  caracteres)/`CONTEXT_TOO_LARGE` (config > 40.000; Gratis 12.000), 403 `AI_TRIAL_USED`, 429 `AI_BUDGET_EXCEEDED`/`AI_BUSY`/
  `AI_FREE_CAPACITY`/`RATE_LIMITED`, 503 `AI_NOT_CONFIGURED`. /chat y /configure comparten límites y cupo (una pregunta de
  bienvenida es una pregunta, venga de donde venga).
- **Registro:** `POST /api/config-runs` devuelve `{id}` DEFINITIVO (usarlo siempre: difiere del enviado solo si ese id ya era de
  otro usuario); guardar dos veces el mismo id actualiza. El servidor redacta claves sospechosas de secretos y correos, recorta
  textos de más de 5.000 caracteres y conserva 200 registros por usuario durante 180 días. `GET ?project_id=` →
  `{runs: ConfigRunSummary[]}`; `GET /:id` → `{run, saved_at}`; borrar un proyecto borra sus registros.

### Registro y validación (`shared/schema`, responsable: parte "inventario")

```ts
getParamSpec(inv, path) · normalizePath('towers[0].distance') → 'towers[].distance'
getByPath(state, path) · setByPath(state, path, value)            // inmutable
validateValue(spec, value) → { ok, value, reason?, message?, warnings[] }
validateProposal(inv, state, p) → { accepted: ValidatedProposal } | { rejected: RejectedProposal }
runRules(state) → Issue[]                                          // reglas deterministas
applyChanges(state, changes) · diffStates(a, b) → ConfigChange[]
buildInventory() → AppInventory                                    // desde el código (cliente, tests y generador)
```

## 4. Reparto y orden de ejecución

1. **Contratos y plan** (este documento + `shared/schema/types.ts`, `progress.ts`): hecho antes de repartir.
2. En paralelo, con propiedad de archivos separada:
   - **Inventario**: `shared/schema/{params,rules,validate,inventory}.ts`, `lib/defaultState.ts`,
     `scripts/generate-app-inventory.ts`, `worker/knowledge/app-inventory.json`, `tests/unit/schema/*`.
   - **Proveedor de IA y backend**: `worker/src/**`, `worker/test/**`, `worker/migrations/0005_*`,
     `worker/wrangler.jsonc`, `lib/api.ts` (cliente de IA y de registros).
   - **Asistente y panel (UI)**: `components/**`, `App.tsx`, `hooks/useProjectManager.ts`.
3. Integración: fusionar, ejecutar `tsc` + `vitest` (raíz y `worker/`), pruebas E2E en navegador.
4. Auditoría técnica: banco de escenarios, informe, correcciones.
5. Documentación, manual y política de privacidad.

## 5. Criterios de aceptación (trazabilidad)

| Criterio | Dónde se cumple / cómo se verifica |
|---|---|
| Proveedor previsto sin selector | `AssistantPanel` sin selector; test de UI; `/api/ai/status` sin lista |
| Sin dependencias activas de Anthropic | Test del Worker: con `ANTHROPIC_API_KEY` definida y configuración por defecto no hay llamadas a Anthropic |
| La IA consulta información estructurada y actual | Inventario generado + test de deriva + recuperación en `/chat` y `/configure` |
| Crear proyecto manual o asistido | Modal de dos pasos; prueba en navegador |
| Asistente paso a paso con respuestas conservadas y revisión | Pruebas de componente y de navegador |
| Recomendaciones basadas en reglas reales | Validación determinista + motor; las propuestas inválidas se descartan y se registran |
| Progreso verificable | Pasos definidos en `progress.ts`; pruebas que comprueban que solo se emiten tras ejecutarse |
| Registros que permiten reproducir | `ConfigRunRecord` + exportación; prueba de reejecución |
| Errores y limitaciones clasificados | `FindingClass`; informe de auditoría |
| Regresión | Suites existentes (546 física + 127 Worker) más las nuevas |
| Informe final | `docs/auditorias/2026-10-configurador/INFORME.md` |

## 6. Estado de la implementación (2026-10-21)

| Línea del plan | Estado | Dónde |
|---|---|---|
| 1.1 IA centralizada (solo Muse Spark contributor, sin selector ni nombres de proveedor, capa interna, errores y timeouts controlados) | ✅ | `worker/src/ai/gateway.ts`, `providers.ts`, `AI_PROVIDERS`; `components/ai/AssistantPanel.tsx` |
| 1.2 Inventario técnico generado desde el código (106 parámetros, 60 reglas, 22 módulos, 67 resultados, 291 equipos, 19 limitaciones) y permisos de la IA (`propose` / `confirm` / `readonly`) | ✅ | `shared/schema/{params,rules,inventory}.ts` → `worker/knowledge/app-inventory.json` (`npm run inventory:check` en CI) |
| 1.3 Estados de progreso reales con resultados parciales y reintento | ✅ | `shared/schema/progress.ts`, SSE de `/api/ai/chat` y `/configure`, `components/ai/ProgressTimeline.tsx` |
| 2.1 Creación simplificada: cliente + nombre, luego método (manual o con IA) | ✅ | `components/ProjectHub.tsx`, `components/wizard/SetupMethodChooser.tsx` |
| 2.2 Asistente guiado | ✅ **rediseñado el 2026-10-21 a petición del dueño**: una pregunta por pantalla, fondo limpio, barra de porcentaje, Enter para continuar, secuencia adaptativa (básicas → «¿quieres afinar?» → detalle → revisión) | `components/wizard/*`, `lib/wizard/steps.ts` |
| 2.3 IA integrada con el motor real (validación de propuestas con el registro, dimensionado y comprobación con `runSystemSimulation`) | ✅ | `lib/wizard/sizing.ts`, `ConfigWizard.runReview`, `validateProposal` en el Worker |
| 2.4 Recomendaciones separadas de cambios aplicados; actual → propuesto; aceptar / rechazar / ajustar; validar; aplicar; registrar; deshacer | ✅ | `Suggestions.tsx`, `ReviewScreen.tsx`, `lib/wizard/history.ts`, `/api/config-runs` |
| 3 Auditoría técnica reproducible | ✅ | `scripts/run-config-audit.ts` → `docs/auditorias/2026-10-configurador/RESULTADOS.{json,md}` |
| 4 Panel de hallazgos minimalista | ✅ | `components/audit/FindingsPanel.tsx`, `ResultsFindings.tsx` |
| 5 Verificación de punta a punta | ✅ en navegador real con IA **simulada** | `worker/scripts/e2e-server.ts` + `scripts/e2e/configurator.mjs` (53 comprobaciones) |
| 6 **El motor calcula, la IA lee y recomienda** (decisión del dueño, 21-oct): la IA no recalcula; lee el resumen del motor (métricas + hallazgos), calcula si falta y propone cambios de parámetros | ✅ | `lib/audit/digest.ts`, `components/ai/projectContext.ts`, `AssistantPanel.onEnsureResult/onAnalyze`, `ConfigWizard entry='analyze'`, prompts de `worker/src/ai/{systemPrompt,configurePrompt}.ts`; manual 12.6 |
| 7 Respuesta vacía del modelo real (staging 21-oct) | ✅ error explícito, diagnóstico y salvaguardas; **causa exacta pendiente** de la captura de staging (`AI_DEBUG=1`) | `worker/src/ai/{providers,gateway}.ts`, `worker/test/ai-empty-response.test.ts` |

**Lo que NO se pudo verificar desde el entorno de desarrollo:** el comportamiento del modelo real (formato NDJSON, latencia,
`stream_options`, tamaño del prompt con el inventario completo, límites y errores de la API de Meta, identidad). Lista exacta
y cómo probarlo en staging: `docs/auditorias/2026-10-configurador/INFORME.md` §7.
