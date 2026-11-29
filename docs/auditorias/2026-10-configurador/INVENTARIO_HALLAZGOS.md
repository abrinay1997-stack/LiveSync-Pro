# Hallazgos al construir el inventario técnico (2026-10-21)

Origen: la construcción de `shared/schema/{params,rules,inventory}.ts` obligó a leer qué hace de verdad cada parámetro de
`AppState` (motor `utils/systemEngine.ts` y `utils/physics/**`), qué ofrece la interfaz (`ConfigurationView.tsx`,
`EnvironmentalControls.tsx`, `App.tsx`) y qué dice el manual (`Manual-LiveSync-PRO/data/part2.ts`).

**Método.** Todo lo de este informe se verificó leyendo el código con su número de línea y, cuando se indica
«Reproducido», ejecutando `runSystemSimulation` (o la función citada) con `DEFAULT_STATE` y la modificación descrita. Los
barridos de valores extremos (≈ 380 ejecuciones del motor completo: cada campo numérico con 0, negativos, valores enormes,
`NaN` y `null`, y cada enum con todos sus valores) se hicieron con scripts temporales que no se versionan; lo que importa
de ellos está reflejado en `min`/`max`/`limitations` del registro y en este informe. No se ha cambiado ningún
comportamiento del motor ni de la interfaz.

**Clasificación.** `defect` = la aplicación hace algo incorrecto o inconsistente; `ux` = la interfaz o el manual inducen
a error o no informan; `engine_limit` = el motor no puede representar lo pedido. Gravedad: A (afecta a resultados o a
seguridad), M (resultado confuso o incoherente), B (cosmético o documental).

## Estado (actualizado el 2026-11-29)

Este informe describe el estado del 21-oct. **Corregidos después:** H-01, H-03, H-04, H-07 y H-10 (21-oct, ver `INFORME.md` §5.1) y
**H-02, H-05, H-06 y H-09 (2026-11-29, decisiones técnicas con su referencia y prueba, ver `INFORME.md` §5.1)**. H-11 queda en 3 avisos
propios del proyecto por defecto (la torre por defecto ya no está bajo el suelo). El resto sigue abierto tal como se describe abajo.

## Resumen

| Id | Clase | Gravedad | Título |
|---|---|---|---|
| H-01 | defect | A | `targetDistance` (donde se evalúa SPL, STI, headroom) no tiene control; los presets rotulan «@ 25 m» pero solo cambian la distancia FOH |
| H-02 | defect | A | «Alt. Rel.» de las torres es relativa en la interfaz y absoluta en el motor: la torre por defecto queda bajo el suelo |
| H-03 | defect | A | Un campo numérico vacío guarda `NaN`; el motor lo propaga a casi todo el resultado o lanza una excepción |
| H-04 | defect | M | La opción «Split A/B» guarda el texto `Split (A/B` (sin paréntesis de cierre) |
| H-05 | defect | A | Umbrales de rigging del manual (60 %/80 %) distintos de los del motor (75 %/90 %) |
| H-06 | defect | M | El amplificador «Genérico (Estimación Conservadora)» usa FP 0.95, no 0.70 |
| H-07 | defect | M | La lista de materiales cuenta motores con «estéreo ? 2 : 1» aunque el layout tenga 3 o 4 zonas |
| H-08 | defect | M | «Carpa / Cubierto»: el viento se aplica pero sin avisos, y sin acústica de sala |
| H-09 | defect | A | «Detectar Clima» escribe el viento medio de 10 min como si fuera la ráfaga de diseño del rigging |
| H-10 | defect | B | Al pasar a interior con los valores por defecto, la reflexión trasera da frecuencia de peine `Infinity` |
| H-11 | ux | M | El proyecto por defecto dispara 4 avisos de la propia aplicación |
| H-12 | ux | M | «Altura Array»: el manual dice centro del array; el motor la usa para la caja superior |
| H-13 | ux | M | Splay: el manual pide una cifra menos que cajas; interfaz y motor, una por caja |
| H-14 | ux | M | Longitud del cable: el manual dice «ida + vuelta»; el motor ya duplica; tres valores de respaldo distintos |
| H-15 | ux | M | Cable «recomendado» por el manual (12 AWG, 20 m) sale con factor de amortiguamiento CRÍTICO; carga fija de 4 Ω |
| H-16 | ux | M | «208V (Pro Audio 3P)»: el motor lo usa como tensión de fase |
| H-17 | ux | B | El manual da otros coeficientes de absorción y de ocupación que el motor |
| H-18 | ux | B | El manual atribuye a la consola un cálculo de I/O que el motor no hace |
| H-19 | ux | B | «Ancho L/R» de la torre: el manual dice que solo cuenta en estéreo; el motor lo aplica siempre |
| H-20 | ux | M | Parámetros que la interfaz expone pero el motor ignora o usa solo en parte |
| H-21 | ux | M | Parámetros con efecto en el motor que la interfaz no deja tocar |
| H-22 | ux | B | Valores del tipo que la interfaz no ofrece (suelo, filtro, protocolo) |
| H-23 | ux | B | Controles visibles que no tienen efecto con la configuración actual |
| H-24 | engine_limit | B | `BW12`/`BW18` se tratan como `LR24` en las opciones del análisis unificado |
| H-25 | engine_limit | M | CSA: 60/40 en la suma del sistema, 2/3–1/3 en las estadísticas de rechazo |
| H-26 | engine_limit | M | Lo que el motor no puede representar (un modelo de PA, subs en un bloque, fills sin posición…) |
| H-27 | ux | M | El validador de propuestas no puede tocar hojas de objetos opcionales ausentes ni rutas que empiezan por número |
| H-28 | ux | B | Dos supuestos del plan no coinciden con el motor (`roomDimensions` en semi-outdoor; los presets cambian `targetDistance`) |
| H-29 | defect | M | `predictedCoherence`: heurística sin fuente (25 m fijos) que usa el viento también en interior y dispara un aviso del análisis unificado |
| H-30 | ux | B | Con 0 subs el motor sigue calculando retardo, polaridad y SPL máximo de subs |
| H-31 | ux | B | Dos «sin efecto» que no lo son del todo: 3.er armónico en monofásico y `mainPASetup` fuera de proscenio |

---

## Defectos

### H-01 · `targetDistance` no tiene control y los presets no lo cambian — defect (A)
**Evidencia.**
- `targetDistance` (30 m por defecto) es donde el motor evalúa el SPL, el headroom, el STI, el efecto suelo, el ángulo de tiro
  y la capacidad (`utils/physics/index.ts` 334–336, 415, 434, 442, 693–694). Ninguna pantalla lo edita:
  `grep targetDistance components App.tsx hooks` solo encuentra lecturas (`ResultsVisualizer.tsx`).
- Los presets del acordeón «Objetivos» se rotulan «95dB @ 25m / 102dB @ 35m / 105dB @ 50m»
  (`ConfigurationView.tsx:344`), pero `applyTargetPreset` solo escribe `targetSPL`, `fohDistance` y `precedenceMs`
  (`App.tsx:186-194`). El manual (§9.1) dice que ajustan «Target SPL, Distancia FOH, Distancia objetivo».
- La ayuda de «SPL Objetivo» dice «Nivel promedio deseado (LEQ) en la consola» y el manual (§9.6) que la distancia FOH sirve
  para «calcular el SPL esperado en FOH»: el motor no lo hace. `fohDistance` solo fija el oyente de referencia del retardo
  sub↔main (`alignment.ts` `calculateSubMainAlignment`), el largo del snake, el cableado y el área del mapa.
- Reproducido (`DEFAULT_STATE`): `fohDistance` 25 / 40 / 50 → `paRequiredSPLAt1m` 134.5 dB y `coverageDepth` 30 m en los tres
  casos; el retardo de los subs sí cambia (3.02 / 1.91 / 1.53 ms). Con `targetDistance` 50 → `paRequiredSPLAt1m` 139.0 dB y
  headroom 11.9 dB (12.9 dB con 30 m).

**Corrección propuesta.** Añadir el control «Distancia al punto objetivo (m)» junto a «SPL Objetivo» y hacer que los presets
fijen `targetDistance` (25 / 35 / 50 m) como dicen sus rótulos y el manual, o rotular los presets como «FOH a 25 m». Corregir
el texto de ayuda y el manual §9.6. Mientras tanto, la regla `foh-beyond-target` avisa del desajuste.

### H-02 · «Alt. Rel.» de la torre: relativa en la interfaz, absoluta en el motor — defect (A)
**Evidencia.**
- La interfaz y el manual (§10.2.3) la definen como diferencia respecto al PA («Altura Torre − Altura PA», 0 m = misma altura
  que el PA): `ConfigurationView.tsx` (etiquetas «Alt. Rel. (m)» y `title`).
- El motor usa el mismo número como altura ABSOLUTA sobre el suelo: en el retardo, con el PA en z = `paHeight` y la torre en
  z = `towerHeight` (`delays.ts`, `travelTimeMs`), y en la posición de la caja superior (`splEngine.ts:301`,
  `makeLineArray(…, t.height || 0, …)`). La tabla de torres calcula la distancia oblicua con √(d² + h²) (`systemEngine.ts:135-137`),
  la fórmula del manual para una h relativa: el mismo campo se interpreta de dos maneras.
- Reproducido (`DEFAULT_STATE`: torre de 8 × Kara II, `height` 0, PA a 6 m): centros acústicos a z = 0.00, −0.25, …, −1.75 m
  (la columna cuelga bajo el suelo); retardo 73.48 ms y trim +6.3 dB. Con `height` 6 m (la misma altura que el PA, que es lo
  que significa «0» en la interfaz): retardo 70.15 ms y trim +8.3 dB; con 10 m: 61.84 ms y +13.5 dB.

**Corrección propuesta.** Decidir una semántica. Si es relativa: `topZ = paHeight + height` en `splEngine.ts`,
`arrayElements.ts` y `delays.ts`. Si es absoluta: rotular «Altura de la caja superior (m)», cambiar el valor por defecto y la
fórmula de la distancia oblicua. La regla `tower-underground` avisa mientras tanto.

### H-03 · Los campos numéricos vacíos guardan `NaN` — defect (A)
**Evidencia.** Los `onChange` hacen `parseFloat(e.target.value)` o `parseInt(...)` sin valor de respaldo
(`ConfigurationView.tsx:199, 200, 393, 395, 400, 401, 463, 513`; `EnvironmentalControls.tsx:161-165, 177, 186, 221, 292, 316`).
Vaciar el campo guarda `NaN`, que `JSON.stringify` convierte en `null` al sincronizar con la nube.
- Reproducido (`runSystemSimulation`, un campo cada vez): `temperature` = NaN → 8 696 valores NaN en el resultado;
  `humidity` 8 689; `altitude` 8 689; `paHeight` 8 683; `stageWidth` 8 854; `targetDistance` 8 894; `fohDistance` 8 822;
  `towers[0].distance` 8 662; `paBoxCount` 30; `subBoxCount` 22; `crossoverFreq` 2; `towers[0].count` 28;
  `monitorConfig.wedges.count` 19.
- `towers[0].boxCount` = NaN (el campo «Cajas» de la torre, `parseInt` sin respaldo) **lanza una excepción**
  («Invalid array length», `splEngine.ts:302`, `new Array(t.boxCount)`); igual con un valor negativo. `App.tsx` la captura y
  muestra «No se pudo calcular el sistema».
- Tras el viaje por la nube `NaN` pasa a `null`: `speakerCableGauge` null → resistencia NaN; `riggingPointsPerArray` null →
  carga por punto `Infinity` (NaN si el valor es NaN); `targetDistance` null → `paRequiredSPLAt1m = −Infinity`; el resto se coacciona a 0 en silencio.

**Corrección propuesta.** Normalizar en la interfaz (`Number.isFinite(v) ? v : valorAnterior` o `|| 0` con mínimos) y validar en
`runSystemSimulation` con un único chequeo de entrada (la regla `invalid-number` ya lo detecta sin ejecutar el motor).

### H-04 · «Split A/B» guarda un valor que no existe en el tipo — defect (M)
`ConfigurationView.tsx:333`: `<option value="Split (A/B" …>`. El tipo `FohConfig.consoleMode` es `'Split (A/B)'`. Al elegirla se
guarda `Split (A/B` (también se imprime así en el PDF) y, si el proyecto trae `Split (A/B)` (p. ej. de un asistente), ninguna
opción coincide y el selector muestra «Main Only». **Corrección:** `value="Split (A/B)"`.

### H-05 · Umbrales de rigging: manual ≠ motor — defect (A, seguridad)
Manual §11.3.1: verde < 60 %, amarillo 60–80 %, rojo > 80 % («NO VOLAR»). Motor (`index.ts:1019-1020`): `warning` > 75 %,
`critical` > 90 %. Entre el 80 % y el 90 % de la capacidad el manual dice «no volar» y la aplicación muestra advertencia.
**Corrección:** decidir el criterio de seguridad y alinear ambos (el registro y la regla `rigging-capacity-estimate` usan los
del motor y lo declaran).

### H-06 · «Genérico (Estimación Conservadora)» no es conservador — defect (M)
`ConfigurationView.tsx:541`: `ampTopology: brand ? 'modern_d' : 'modern_d'` (las dos ramas son iguales; `legacy_ab` no se puede
elegir). `index.ts:1075`: `pf = ampTopology === 'legacy_ab' ? 0.7 : 0.95`. El manual (§11.1.3) dice «Genérico: FP conservador
de 0.70». Reproducido: sin marca ni modelo y `modern_d` → `powerFactorUsed` 0.95; con `legacy_ab` → 0.70. Consecuencia: corriente
y breaker menores que los que anuncia la etiqueta. **Corrección:** con «Genérico» fijar `legacy_ab` (0.70) o cambiar la
etiqueta y el manual.

### H-07 · BOM de rigging con el multiplicador equivocado — defect (M)
`index.ts:1635`: `multiplier = mainPASetup === 'stereo' ? 2 : 1` (BOM), mientras que la logística y el personal usan el
multiplicador del layout (`getLayoutMultiplier`, 4/3/2). Reproducido: `arena_360` con el proyecto por defecto → motores en la
lista de materiales 12 (igual que en proscenio), mientras el personal se dimensiona con `totalMotors = totalArrays × 2 = 24`
(«4x Up Riggers»). Lo mismo afecta a los grilletes y a los bridles. **Corrección:** reutilizar `totalArrays` de
`generateLogisticsReport` en `generateBillOfMaterials`.

### H-08 · «Carpa / Cubierto» a medias — defect (M)
- La acústica de sala exige `venueType === 'indoor'` (`acoustics.ts:763`, `roomEQ.ts:53`): en carpa, RT60 = 0, sin modos ni
  reflexiones; la interfaz solo muestra las dimensiones en interior (`ConfigurationView.tsx:117`).
- El viento sí se aplica en carpa (`atmospheric.ts:192` solo anula el interior; `index.ts:998` idem) pero los avisos
  «PELIGRO ESTRUCTURAL / CRÍTICO» son solo de exterior (`index.ts:547`). Reproducido a 12 m/s: avisos de viento 1 en
  exterior, 0 en carpa; `windLoadKg` 93.9 kg en ambos.
**Corrección:** emitir los avisos de viento también en `semi-outdoor` (una carpa es lo más sensible al viento) y declarar en la
interfaz que no hay modelo acústico de carpa. La regla `wind-structural` los emite en ambos.

### H-09 · El viento de la API es la media, el rigging necesita la ráfaga — defect (A)
`EnvironmentalControls.tsx:58,67` consulta `wind_speed_10m` (velocidad media a 10 m, no una ráfaga) y la escribe dividida entre
3.6 en `windSpeed`. `rigging.ts` (cabecera de `calculateWindForce`) exige la ráfaga de diseño a la altura del array y avisa de
que la media de una API meteorológica subestima la presión 1.7–2.4 veces. La interfaz no lo advierte. Reproducido (carga de viento sobre un array principal,
`DEFAULT_STATE`): 8 m/s → 41.7 kg; 12 m/s → 93.9 kg; 15 m/s → 146.7 kg (crece con v²). **Corrección:** rotular el campo «Viento
(ráfaga a la altura del array)» y no rellenarlo con la media sin advertencia (o aplicar el factor de ráfaga al importar). La
regla `wind-api-mean-underestimates` avisa cuando existe `windFromBearingDeg`.

### H-10 · Frecuencia de peine `Infinity` con la sala por defecto — defect (B)
Reproducido: `DEFAULT_STATE` con `venueType = 'indoor'` (sala 30 × 20 × 10 m, `targetDistance` 30 m) →
`reflections[0] = { surface: 'Rear Wall', delayMs: 0, combFilterFreq: Infinity }`: el oyente está en la pared trasera.
Con `targetDistance` 25 m: 28.78 ms y 17 Hz. `combFilterFreq` no se muestra en ninguna pantalla, pero sí viaja (como `null`) en «Copiar
reporte». Más en general, con `roomDimensions.length/width/height ≤ 0`, `criticalDistance` sale NaN. **Corrección:** acotar
`delayMs ≥ ε` en `calculateImageSourceReflections` y validar las dimensiones; la regla `listener-beyond-room` avisa.

### H-11 · El proyecto nuevo ya trae incoherencias — ux (M)
`runRules(DEFAULT_STATE)` devuelve (reproducido): `tower-underground` (H-02), `foh-beyond-target` (FOH 40 m, objetivo 30 m,
−2.5 dB en la consola), `cable-damping-factor` (10 AWG a 20 m: factor 30, «poor»), `power-ground-unverified`, y notas
(`splay-empty`, `generic-amp-estimate`, `console-redundancy-ignored`, `fixed-geometry-assumptions`). Ningún error. **Corrección:**
ajustar `lib/defaultState.ts` (torre con altura coherente, `targetDistance` = FOH, calibre/longitud con DF ≥ 50, splay J).

---

## Interfaz y manual frente al motor (ux)

### H-12 · «Altura Array (m)» — ux (M)
Manual §6.1 D: «altura desde el suelo hasta el centro acústico del arreglo». El motor coloca la caja SUPERIOR a `paHeight` y
las demás por debajo (`arrayGeometry.ts` cabecera; `splEngine.ts` `makeLineArray(…, paZ, …)`). Reproducido: 12 × K2 con
`paHeight` 10 m → caja superior 10.00 m, inferior 6.15 m, centro del array 8.08 m. Un usuario que introduzca la altura del
centro del array (10 m) obtiene un array cuyo centro real queda ≈ 1.9 m más abajo. **Corrección:** rotular «Altura de la caja superior (m)» (y corregir el manual).

### H-13 · Splay: «una menos que cajas» frente a «una por caja» — ux (M)
Manual §6.4: «el número de ángulos debe ser 1 menos que el número de cajas (10 cajas → 9 ángulos)». Interfaz (`App.tsx:166`)
y motor exigen una por caja: el primer valor es el ángulo de sitio (`arrayGeometry.ts`; `acoustics.ts:814`
`angles.slice(1, boxCount)`), y los presets generan N valores. Seguir el manual provoca el aviso de desajuste. Además, con la
lista vacía el array se calcula recto pero la cobertura vertical usa 1.5° por caja (`acoustics.ts:819`). **Corrección:**
corregir el manual §6.4; unificar el caso vacío.

### H-14 · Longitud del cable — ux (M)
Manual §11.1.6: «longitud total del recorrido… (ida + vuelta)»; el motor ya multiplica por 2 (`index.ts:1168`), así que quien
siga el manual duplica la resistencia. Tres valores de respaldo distintos cuando el campo es 0: motor 25 m (`index.ts:1166`),
etiqueta de la interfaz 20 m (`ConfigurationView.tsx:565`) y BOM 20 m. El control (slider) admite 5–100 m; el motor, 1–5 000 m.
**Corrección:** una definición («un sentido»), un solo respaldo.

### H-15 · El cable «recomendado» por el manual sale crítico — ux / engine_limit (M)
El manual (§11.1.5) recomienda 12 AWG para 15–30 m («✅ Recomendado»). Reproducido: 12 AWG a 20 m → factor de amortiguamiento
18.8, estado `critical` («Sube a cable 8AWG»); 14 AWG a 12 m → 19.7 crítico; 8 AWG a 50 m → 19.0 crítico; 4 AWG a 100 m →
23.8 «poor»; el proyecto por defecto (10 AWG, 20 m) → 29.6 «poor». Causa: carga fija de 4 Ω para todas las cajas
(`index.ts:1165`) y DF del amplificador 1000; los tops son de 8 Ω en el catálogo. **Corrección:** usar la impedancia del
modelo (catálogo) y alinear la tabla del manual; la regla `cable-damping-factor` sigue el criterio del motor.

### H-16 · «208V (Pro Audio 3P)» — ux (M)
208 V es la tensión entre fases de un sistema 208Y/120. El motor usa el valor como tensión de cada fase (`index.ts:1069, 1118`:
`I = P_fase/(V·cos φ)`; `electrical.ts` documenta U0 = fase-neutro). Reproducido (proyecto por defecto): 120 V → 185 A por fase,
breaker 250 A; 208 V → 107 A, 160 A; 230 V → 97 A, 125 A. Si el usuario quiere decir 208 V entre fases, la corriente por fase
sale subestimada en un factor 208/120 = 1.73 respecto a conectar a 120 V fase-neutro. **Corrección:** rotular «Tensión
fase-neutro (V)» o separar tensión de línea y de fase. La regla `voltage-208-ambiguous` lo avisa.

### H-17 · Coeficientes del manual ≠ motor — ux (B)
- Absorción a 1 kHz (manual §5.4 J: concreto 0.02, ladrillo 0.03, drywall 0.05, madera 0.10, cortinaje 0.40) frente a
  `MATERIAL_ABSORPTION_BY_FREQ` (0.03, 0.04, 0.05, 0.10, 0.60).
- Ocupación (manual §5.2 E: exterior +1 °C por cada 20 %, +5 % de humedad; interior +5 °C y +20 %) frente a
  `calculateOccupancyCorrection` (`acoustics.ts:1048-1073`): exterior +1 °C al 100 %, +2 % de humedad; interior +5 °C y +15 %.
  El panel «Impacto Acústico» de la interfaz (`EnvironmentalControls.tsx` 468-501) sí coincide con el motor.

### H-18 · Consola: lo que el manual promete — ux (B)
Manual §8.1: la consola sirve para «cálculo de I/O requeridos» y «validación de outputs». El motor solo valida las salidas del
Drive Processor (`index.ts:1213-1219`); la consola solo aparece en el BOM (cantidad fija 1, `index.ts:1511-1517`), en los equipos
del breaker de FOH (`electrical.ts:666`) y en el PDF.

### H-19 · «Ancho L/R» de la torre — ux (B)
Manual §10.2.4: «solo aplica en configuración Stereo; si es Mono no afecta». El motor separa las posiciones con `t.width`
siempre que `count > 1` (`splEngine.ts:299`), sin mirar `mainPASetup`.

### H-20 · Parámetros que la interfaz expone pero el motor ignora o usa a medias — ux (M)
Verificado leyendo el código (`grep` en `utils/`, `components/`):
| Parámetro | Qué hace realmente |
|---|---|
| `fohConfig.consoleMode`, `consoleQuantity`, `fohInfrastructure` | Solo PDF (`pdfGenerator.ts:410-413`); el BOM siempre cuenta 1 consola |
| `monitorConfig.wedges.mixes`, `iems.enabled/count/type` | Solo PDF (`pdfGenerator.ts:389-393`) |
| `monitorConfig.wedges/sidefills` | Peso, amplificadores, patch y BOM; nunca entran en la suma de nivel |
| `expectedAttendees` | Solo sustituye la cifra de capacidad (`index.ts:760`) |
| `stageAzimuthDeg` | Solo la interfaz (convierte el viento de la API); el motor no lo lee |
| `fohConfig.driveProcessor` | Un nombre fuera de `DRIVE_PROCESSOR_CAPS` se trata como 4×4 sin avisar (`index.ts:1214`) |
| `fieldRT60Bands` | Sin control; solo `roomEQ.ts` y, en 125 Hz, `acoustics.ts:160` |
| `powerGroundCheck` | Solo activa `groundWarning`; no cambia el dimensionado |
| `ampDutyProfile` | Solo con modelo de amplificador (la etiqueta lo dice) |
| `thirdHarmonicPct` | Solo dimensiona neutro y cable en trifásico; en monofásico únicamente cambian campos informativos (H-31) |
| `mainPASetup` | Solo decide el número de arrays en «Proscenium»; en los demás layouts solo cambia la lista de materiales (H-31) |
Sin efecto alguno: `tempAtAltitude`, `amplifierMode`, `networkConfig.redundancy`, `beamformingConfig.includeGratingLobes`,
`beamformingConfig.useWebWorker`, `fohConfig.notes`. **Corrección:** o se conectan al motor o se quitan del tipo.

### H-21 · Parámetros con efecto en el motor que no se pueden cambiar en la interfaz — ux (M)
`targetDistance` (H-01), `roomDimensions.floorMaterial`, `roomDimensions.fieldRT60Bands`, `towers[].level` (solo se muestra
el trim recomendado, `ResultsVisualizer.tsx:1356`), `bridleConfig.*` (afecta al estado del rigging y al BOM, `index.ts:1023`),
`beamformingConfig.enabled/gridResolution/frequencies`. Todo proyecto nuevo los trae con su valor por defecto.

### H-22 · Valores del tipo que la interfaz no ofrece — ux (B)
`groundType`: `wood` y `carpet` (el motor los trata, `groundReflection.ts:160-161`); `crossoverFilterType`: `LR48` y `BW18`
(la interfaz ofrece 3 de 5); `networkConfig.protocol`: `milan` y `analog` (el motor los trata como AVB, ×1.1);
`DRIVE_PROCESSOR_CAPS` tiene más de 40 procesadores y la interfaz 5.

### H-23 · Controles visibles sin efecto en la configuración actual — ux (B)
«Dirección hacia la que sopla» y «Azimut» se ven con viento 0 o en interior (el texto lo aclara, no el control);
«Configuración» estéreo/mono se ve con layouts que la ignoran (en ellos solo cambia la lista de materiales, H-31); «Topología/Modo»
y «Offset Físico Subs» con 0 subs (el motor igualmente calcula sus resultados, H-30); «Ancho L/R» con `count` 1; «Perfil de Carga»
sin modelo. Sugerencia: atenuar con `appliesWhen` del registro (ya declarado; `appliesWhenText` dice «tiene sentido», no «el motor
lo ignora»). `tests/unit/schema/effects.test.ts` comprueba con el motor cada uno de estos casos.

---

## Limitaciones del motor (engine_limit)

### H-24 · `BW12` y `BW18` se tratan como `LR24` en las opciones del análisis unificado
`appStateAdapter.ts:406-414` (`mapFilterTypeForOptions` solo admite LR24/LR48/BW24; el resto → `LR24`), mientras que en las
fuentes sí se respetan. El panel unificado y el resto del motor pueden dar fases de cruce distintas para `BW12`.

### H-25 · Reparto del CSA
`splEngine`/`subArrayLayout.ts:43,111`: fila frontal `⌈0.6·N⌉`; `index.ts:602`: fila trasera `⌊N/3⌋`. Reproducido: 10 subs →
estadísticas 7 + 3, suma del sistema 6 + 4; 12 subs → 8 + 4 en ambos; 9 → 6 + 3 en ambos. Ya figuraba como abierto en
`CLAUDE.md` §4.1; ahora con el caso reproducible. El manual (§6.2) describe el 60/40.

### H-26 · Lo que no se puede representar (verificado en el código)
Un único `paModel` y `subModel`; subs en un bloque centrado con paso 1.5 m (`SUB_ARRAY_SPACING_M`); torres rectas sin
inclinación (`splEngine.ts:301`); frontfill fijo en y = 1 m, z = 0.5 m (`splEngine.ts:315`); outfills a ±(ancho/2 + 2 m) y
0.8·`paHeight` sin retardo ni trim (`systemEngine.ts:125-129`); layouts multizona con todos los hangs hacia +y
(`splEngine.ts` cabecera); un único tipo de suelo y un único punto de evaluación; monitores fuera del cálculo acústico; red solo
por ancho de banda; carga de altavoz fija de 4 Ω. Están en `inventory.limitations` y, por parámetro, en `ParamSpec.limitations`.

---

## Para el equipo del asistente

### H-27 · El validador y el registro — ux (M)
Reproducido con `validateProposal(buildInventory(), DEFAULT_STATE, …)`:
- `bridleConfig.enabled`, `bumperPickPointsM.front` → **rechazadas** `not_applicable` («el elemento indicado no existe en el
  proyecto»): `validateProposal` exige que exista el contenedor de cualquier ruta con más de un tramo, no solo los elementos de
  lista (`validate.ts:243-245`), así que la IA no puede crear objetos opcionales ausentes. Es conservador (son parámetros
  estructurales y no tienen control en la interfaz), pero conviene saberlo: no se cambió `validate.ts`.
- `roomDimensions.fieldRT60Bands.125Hz` → `malformed`: `parsePath` no admite nombres que empiezan por número (y el test de forma
  del inventario del Worker, `worker/test/inventory.test.ts`, exige rutas con identificadores). Por eso las 7 claves
  (`125Hz` … `8kHz`) se registran como UN grupo `roomDimensions.fieldRT60Bands` (`kind: 'object'`, `readonly`); la IA no puede proponerlas.
- `towers[3].distance` con 1 torre → `not_applicable` (comportamiento buscado); `towers[0].distance`,
  `beamformingConfig.enabled` → aceptadas.
- Los ids de catálogo son el valor exacto que guarda el proyecto («L-Acoustics K2 (SPL 147)»). `validateValue` acepta el id
  exacto o, sin distinguir mayúsculas ni espacios, el id o el `name` de la entrada. Reproducido contra `paModel`: «L-Acoustics K2
  (SPL 147)», «l-acoustics k2 (spl 147)» → aceptados; «L-Acoustics K2», «K2» y «l-acoustics.k2» → `invalid_option`, aunque
  `findSpeakerModel` (el motor) sí los resuelve. Por eso el inventario pone en `name` «Marca Modelo» sin «(SPL nnn)»: con eso
  «L-Acoustics K2» se normaliza al id exacto. «K2» a secas y los ids estables siguen sin aceptarse; si el Worker quiere admitirlos
  debe pasar por un resolvedor antes de validar.
- `altitude` se valida en metros aunque `altitudeUnit` sea `ft`; por eso `altitudeUnit` es `readonly` para la IA.

### H-28 · Supuestos del plan que no coinciden con el motor — ux (B)
`tests/unit/schema/validate.test.ts` modela `roomDimensions.length` con `appliesWhen: venueType in ['indoor','semi-outdoor']`;
el motor solo lo usa en `indoor` (H-08), y así quedó en el registro. El plan describe «presets del asistente de objetivos»
como si fijaran la distancia objetivo (H-01).

---

## Hallazgos añadidos al comprobar los «sin efecto» con el motor

`tests/unit/schema/effects.test.ts` (49 pruebas) ejecuta `runSystemSimulation` para cada parámetro declarado inerte o
condicionado. Al escribirlo salieron tres matices que cambiaron el registro y las reglas.

### H-29 · `predictedCoherence`: heurística sin fuente que ignora el recinto — defect (M)
**Evidencia.** `utils/physics/index.ts:582-585`: `distanceRatio = min(1, 25 / targetDistance)`, `windFactor = max(0, 1 − windSpeed/20)`,
`predictedCoherence = distanceRatio × windFactor`. El 25 m es una constante sin fuente y el viento se aplica aunque el recinto
sea interior (donde el resto del motor lo anula). `resultIntegrator.ts:334-344` añade el aviso `LOW_PREDICTED_COHERENCE`
(«Coherencia predicha baja… Verificar alineación y condiciones ambientales») cuando el índice baja de 0.7.
- Reproducido (`DEFAULT_STATE`, `venueType = 'indoor'`, mapa desactivado): `windSpeed` 0 → 0.83; `windSpeed` 12 → 0.33, con la
  velocidad del sonido idéntica y `windLoadKg` = 0.
- Sin viento, `targetDistance` ≥ 36 m basta para bajar de 0.7 (25/36 = 0.69): un recinto grande recibe el aviso por la distancia, no por la alineación.

**Corrección propuesta.** Quitar el índice o derivarlo de la coherencia de fase que ya calcula el mapa por bandas
(`phaseCoherence`), no usar el viento en interior y declarar la fuente. Mientras tanto, el inventario lo describe como
heurística (`results` y `limitations`) y la limitación de `windSpeed` lo advierte.

### H-30 · Con 0 subs el motor sigue calculando la alineación de subs — ux (B)
**Evidencia y reproducción** (`DEFAULT_STATE`, `subBoxCount = 0`, `subDistance = 5`): `subAlignmentDelay` 16.44 ms,
`acousticAnalysis.maxSubSPL` 145 (el del modelo elegido) y `phaseAlignment.summationDB` 4.5 dB. Cambiar `subDistance`,
`crossoverFilterType`, `crossoverFreq`, `subModel` o `subArrayMode` sigue alterando esos campos
(`subMainAlignment.*`, `subPolarityInvert`, `subArrayStats`, `phaseAlignment.phaseDelta`). Por eso `appliesWhen: subBoxCount > 0`
en el registro expresa «tiene sentido», no «el motor lo ignora».
**Corrección propuesta.** En el cálculo de la alineación sub↔main (`calculateSubMainAlignment`) y en el análisis acústico,
devolver ceros o `null` cuando no hay subs, y que la interfaz no los muestre. La regla `sub-mode-without-subs` avisa con el texto corregido.

### H-31 · Dos «sin efecto» que sí tocan algo — ux (B)
- **`thirdHarmonicPct` en monofásico.** El neutro y la sección del cable no cambian, pero sí cuatro campos informativos de
  `logistics.powerAnalysis`: `thirdHarmonicPct` 31.2 → 40, `thirdHarmonicSource` `estimated` → `measured`, `neutralFundamentalA`
  15.9 → 15.3 y `neutralTriplenA` 83.7 → 107.2. En trifásico, 40 % mueve `phaseLoad.neutral` de 86 a 109 A y `harmonics.band`
  de «15-33» a «33-45» (la corriente de diseño del feeder pasa de 116.8 a 140.2 A). Reproducido con `powerPhase` `single` y `three`.
- **`mainPASetup` fuera de proscenio.** No cambia la simulación (headroom, amplificadores) pero sí la lista de materiales
  (`billOfMaterials.audio[0]` y las cantidades de rigging), por el multiplicador «estéreo ? 2 : 1» de H-07. Reproducido con `stageLayout = 'thrust'`.

---

## Rangos de los barridos (referencia para `min`/`max`)

| Entrada | Resultado con el motor completo |
|---|---|
| `temperature` / `showtimeTemperature` | −60 … 60 °C sin NaN; 100 °C → NaN en la caída de tensión del feeder; −300 °C o NaN → ≈ 8 650 NaN |
| `altitude` | −500 … 44 307 m sin NaN; 50 000 m → presión negativa y ≈ 8 688 NaN |
| `humidity`, `windSpeed`, `venueOccupancy`, `backgroundNoiseDbA` | cualquier valor (incluso 1000 o negativo) sin NaN, pero sin sentido físico |
| `targetDistance` | ≤ 0 → NaN/Infinity en 25 valores |
| `riggingPointsPerArray` | 0 → carga por punto `Infinity` |
| `speakerCableGauge` | 2, 6, 0, 18 (fuera de la tabla) → resistencia NaN |
| `towers[].boxCount` | −1 o NaN → **excepción** |
| `beamformingConfig.gridResolution` | valor fuera de low/medium/high/ultra → mapas con Infinity/NaN |
| `roomDimensions.length/width/height` | ≤ 0 → `criticalDistance` NaN y reflexiones `Infinity` |
| carga eléctrica muy alta (`paBoxCount` ≥ 100, `subBoxCount` ≥ 200, `towers[].count` 20…) | `mainFeeder.voltageDropPct = NaN` con aviso en `electricalDistribution.errors` (diseñado: ningún conductor único ≤ 240 mm² basta) |
| tiempo de cálculo | 12 torres ≈ 1.6 s; 30 frecuencias del mapa ≈ 1.9 s; el resto ≈ 0.3–0.5 s |

Con estos datos y los rangos del manual/motor, el registro fija `min`/`max` por criterio físico y de interfaz, y declara en
`limitations` cuándo el motor «tolera» más de lo razonable.
