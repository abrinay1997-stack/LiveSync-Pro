# Resultados de la auditoría técnica del configurador

Generado por `scripts/run-config-audit.ts` · motor 1.0.0 · commit 55e7656 · 2026-10-21T03:11:41.636Z

**123 superadas · 1 falladas · 4 no concluyentes** de 128 comprobaciones. Duración: 207 s.

## Escenarios profesionales

| Escenario | ms | Margen (dB) | STI | Rigging | Comprobaciones |
|---|---:|---:|---:|---|---|
| Festival al aire libre, tiro largo | 767 | 9.429 | 0.72 | safe | 10 ✅  |
| Teatro interior de 800 localidades | 166 | 19.325 | 0.66 | safe | 10 ✅  |
| Arena central en 360° | 145 | 13.982 | 0.58 | safe | 10 ✅  |
| Evento corporativo en salón, mono | 49 | 21.459 | 0.79 | safe | 9 ✅  |
| Gran altitud y frío (3.500 m, −5 °C) | 274 | 9.527 | 0.72 | safe | 9 ✅  |
| Viento fuerte (16 m/s) con arreglo colgado | 318 | 12.913 | 0.72 | critical | 10 ✅  |
| Sistema mínimo de fuente puntual, sin subgraves | 20 | 18.707 | 0.58 | warning | 8 ✅  |
| Configuración máxima (estrés) | 1840 | 17.669 | 0.72 | critical | 16 ✅  |

## Pruebas metamórficas (cómo debe cambiar el resultado)

| | Prueba | Criterio | Esperado | Obtenido | Referencia |
|---|---|---|---|---|---|
| ✅ | El margen baja exactamente lo que sube el nivel objetivo (+10 dB) | Δ margen = −10 dB (±0,05) | Δ = −10 dB | 12.913 → 2.913 (Δ -10) dB | definición de margen = capacidad − objetivo |
| ✅ | Una caja sola: al duplicar la distancia (30 → 60 m) el nivel cae entre 3 y 8 dB | −8 ≤ Δ ≤ −3 dB | −8 … −3 dB | -2.089 → -6.806 (Δ -4.717) dB | ley inversa: −6 dB por duplicación (fuente puntual) más absorción del aire y efecto suelo |
| ✅ | Arreglo de 12 cajas apuntado: al duplicar la distancia (30 → 60 m) el nivel cae entre 3 y 8 dB | −8 ≤ Δ ≤ −3 dB | −8 … −3 dB | 10.15 → 6.583 (Δ -3.567) dB | fuente lineal: −3 dB (campo cercano) a −6 dB (campo lejano) por duplicación, más absorción del aire |
| ✅ | Más cajas no reducen el margen (8 → 16) | Δ margen ≥ 0 | ≥ 0 dB | 10.078 → 17.068 (Δ 6.99) dB | suma de fuentes: más cajas, más capacidad |
| ❌ | El SPL máximo teórico no baja al pasar de 12 a 14 cajas | Δ ≥ −0,5 dB | ≥ −0,5 dB | 151.479 → 145.778 (Δ -5.701) dB | una caja más no puede reducir la capacidad máxima |
| ✅ | La velocidad del sonido sube ≈ 0,6 m/s por °C (+10 °C, humedad 50 %) | Δc = referencia (±0,3 m/s) | Δ = 6.27 m/s | 340.876 → 347.127 (Δ 6.251) m/s | mezcla de gases ideales aire + vapor (c = √(γRT/M)); el motor usa Cramer (1993) |
| ✅ | El delay de una torre crece Δd/c al alejarla 20 m | \|Δ − 58,3 ms\| ≤ 5 ms | Δ = 58.3 ms | 73.482 → 131.18 (Δ 57.698) ms | Δt = Δd/c con c = 343 m/s |
| ✅ | La carga de viento es cuadrática con la velocidad (5 → 10 m/s: ×4) | cociente = 4 (±2 %) | cociente = 4 | 16.3 → 65.2 (Δ 48.9) | EN 1991-1-4: q = ½·ρ·v² |
| ✅ | Duplicar la capacidad por punto reduce a la mitad el margen usado | cociente = 0,5 (±0,02) | cociente = 0,5 | 48.4 → 24.2 (Δ -24.2) | margen = carga ÷ capacidad |
| ✅ | Cada caja principal añadida suma al menos su peso de catálogo × arreglos | Δ peso ≥ 4 cajas × 56 kg × 2 | ≥ 448 kg | 2710 → 3168 (Δ 458) kg | catálogo: K2 = 56 kg; 2 arreglos en estéreo |
| ✅ | La caída de tensión crece con la longitud del cable (×2 → entre ×1,8 y ×2,05) | 1,8 ≤ cociente ≤ 2,05 | 1,8 … 2,05 % | 3.176 → 6.156 (Δ 2.98) % | R = ρ·L/S; caída = R/(R + Z) |
| ✅ | El factor de amortiguamiento baja con la longitud del cable | Δ DF < 0 | < 0 | 29.586 → 15.015 (Δ -14.571) | DF = Z/(Z_amp + R_cable) |
| ✅ | La corriente total sube con el número de cajas | Δ corriente > 0 | > 0 A | 84 → 101 (Δ 17) A | más amplificación, más consumo |

## Invarianza de unidades

| | Prueba | Criterio | Esperado | Obtenido | Referencia |
|---|---|---|---|---|---|
| ✅ | Torres con la distancia en pies (misma geometría): margen (dB) | \|Δ\| ≤ 1e-6 (relativo) | 9.429175 | 9.429175 | invarianza de unidades (1 ft = 0,3048 m) |
| ✅ | Altitud de 1.200 m expresada en pies: margen (dB) | \|Δ\| ≤ 1e-6 (relativo) | 9.430846 | 9.430846 | invarianza de unidades |
| ✅ | Torres con la distancia en pies (misma geometría): delay torre 1 (ms) | \|Δ\| ≤ 1e-6 (relativo) | 116.078049 | 116.078049 | invarianza de unidades (1 ft = 0,3048 m) |
| ✅ | Altitud de 1.200 m expresada en pies: delay torre 1 (ms) | \|Δ\| ≤ 1e-6 (relativo) | 116.018505 | 116.018505 | invarianza de unidades |
| ✅ | Torres con la distancia en pies (misma geometría): velocidad del sonido (m/s) | \|Δ\| ≤ 1e-6 (relativo) | 350.542286 | 350.542286 | invarianza de unidades (1 ft = 0,3048 m) |
| ✅ | Altitud de 1.200 m expresada en pies: velocidad del sonido (m/s) | \|Δ\| ≤ 1e-6 (relativo) | 350.748909 | 350.748909 | invarianza de unidades |
| ✅ | Torres con la distancia en pies (misma geometría): absorción a 8 kHz en torre 2 (dB) | \|Δ\| ≤ 1e-6 (relativo) | 0.408141 | 0.408141 | invarianza de unidades (1 ft = 0,3048 m) |
| ✅ | Altitud de 1.200 m expresada en pies: absorción a 8 kHz en torre 2 (dB) | \|Δ\| ≤ 1e-6 (relativo) | 0.413383 | 0.413383 | invarianza de unidades |
| ✅ | Un proyecto con `distanceUnit: "ft"` se normaliza a metros antes de calcular | normalizeStateUnits deja distanceUnit = "m" | m | m | contrato de units.ts (la UI solo ofrece metros) |

## Absorción atmosférica (ISO 9613-1 / 9613-2)

| | Prueba | Criterio | Esperado | Obtenido | Referencia |
|---|---|---|---|---|---|
| ✅ | Absorción atmosférica, 20 °C, 50 % HR, nivel del mar | error relativo máximo ≤ 2 % entre 500 Hz y 16 kHz | ≤ 2 % | 0 % (coincide con la referencia en las 7 frecuencias) | ISO 9613-1:1993 (reimplementación de las ecuaciones de la norma) |
| ✅ | Absorción atmosférica, 35 °C, 80 % HR, nivel del mar | error relativo máximo ≤ 2 % entre 500 Hz y 16 kHz | ≤ 2 % | 0 % (coincide con la referencia en las 7 frecuencias) | ISO 9613-1:1993 (reimplementación de las ecuaciones de la norma) |
| ✅ | Absorción atmosférica, 5 °C, 30 % HR, 1.500 m | error relativo máximo ≤ 2 % entre 500 Hz y 16 kHz | ≤ 2 % | 0 % (coincide con la referencia en las 7 frecuencias) | ISO 9613-1:1993 (reimplementación de las ecuaciones de la norma) |
| ✅ | Absorción atmosférica, −5 °C, 30 % HR, 3.500 m | error relativo máximo ≤ 2 % entre 500 Hz y 16 kHz | ≤ 2 % | 0 % (peor a 16000 Hz) | ISO 9613-1:1993 (reimplementación de las ecuaciones de la norma) |
| ✅ | Absorción atmosférica, 28 °C, 20 % HR (seco), 600 m | error relativo máximo ≤ 2 % entre 500 Hz y 16 kHz | ≤ 2 % | 0 % (peor a 2000 Hz) | ISO 9613-1:1993 (reimplementación de las ecuaciones de la norma) |
| ✅ | Absorción atmosférica, 15 °C, 95 % HR, nivel del mar | error relativo máximo ≤ 2 % entre 500 Hz y 16 kHz | ≤ 2 % | 0 % (coincide con la referencia en las 7 frecuencias) | ISO 9613-1:1993 (reimplementación de las ecuaciones de la norma) |
| ✅ | Absorción atmosférica frente a los valores publicados de ISO 9613-2 (tabla 2) | \|Δ\| ≤ máx(3 %, 0,06 dB/km) en 48 valores | 48 de 48 valores dentro de tolerancia | 48 de 48 | ISO 9613-2:1996, tabla 2 (valores publicados, redondeados) |

## Rendimiento y cuellos de botella

| Escenario | ms (mediana de 3) | Resultado (kB, JSON bruto) |
|---|---:|---:|
| Festival al aire libre, tiro largo | 511 | 79.203 |
| Teatro interior de 800 localidades | 144 | 22.736 |
| Arena central en 360° | 98 | 14.982 |
| Evento corporativo en salón, mono | 56 | 9901 |
| Gran altitud y frío (3.500 m, −5 °C) | 510 | 48.369 |
| Viento fuerte (16 m/s) con arreglo colgado | 310 | 53.561 |
| Sistema mínimo de fuente puntual, sin subgraves | 22 | 4808 |
| Configuración máxima (estrés) | 1638 | 281.284 |

- ✅ Tiempo de cálculo del escenario típico más pesado: 511 ms (≤ 1.000 ms en Node (en el navegador corre en un Web Worker y la interfaz sigue fluida)) — escenario: festival_outdoor
- ✅ Tiempo de cálculo de la configuración máxima (estrés): 1638 ms (≤ 3.000 ms en Node (presupuesto del caso límite: la interfaz muestra el progreso real)) — El cuello de botella es utils/physics/bandHeatmap.ts (ver el perfil de CPU).
- ➖ Tamaño del resultado que viaja del Web Worker a la interfaz (JSON): 281284 kB (≤ 5 MB tras compactForTransfer (en bruto se mide aquí)) — mayor: max_stress. El tamaño tras compactForTransfer se mide en tests/unit/physicsTransfer.test.ts.
- ✅ El motor es determinista (dos ejecuciones iguales dan el mismo resultado): true (resultado idéntico salvo el tiempo de cálculo)

### Perfil de CPU: Configuración máxima (estrés) (2635 ms muestreados)

| Archivo | ms propios | % |
|---|---:|---:|
| `utils/physics/bandHeatmap.ts` | 1684 | 63.9 |
| `(nativo)` | 637 | 24.2 |
| `utils/physics/elementDirectivity.ts` | 275 | 10.5 |
| `utils/physics/splEngine.ts` | 23 | 0.9 |
| `utils/physics/thirdOctave.ts` | 5 | 0.2 |
| `utils/physics/atmospheric.ts` | 2 | 0.1 |
| `utils/physics/subwoofer/arrayModes.ts` | 2 | 0.1 |
| `utils/physics/groundReflection.ts` | 2 | 0.1 |

| Función | Archivo | ms propios | % |
|---|---|---:|---:|
| `(anónima)` | `utils/physics/bandHeatmap.ts` | 1684 | 63.9 |
| `(garbage collector)` | `(nativo)` | 637 | 24.2 |
| `(anónima)` | `utils/physics/elementDirectivity.ts` | 275 | 10.5 |
| `(anónima)` | `utils/physics/splEngine.ts` | 23 | 0.9 |
| `(anónima)` | `utils/physics/thirdOctave.ts` | 5 | 0.2 |
| `(anónima)` | `utils/physics/subwoofer/arrayModes.ts` | 2 | 0.1 |
| `attenuationCoefficient` | `utils/physics/atmospheric.ts` | 2 | 0.1 |
| `(anónima)` | `utils/physics/groundReflection.ts` | 2 | 0.1 |
| `(anónima)` | `utils/physics/arrayGeometry.ts` | 1 | 0 |
| `(anónima)` | `utils/physics/index.ts` | 1 | 0 |
| `(anónima)` | `utils/systemEngine.ts` | 1 | 0 |
| `(anónima)` | `utils/physics/alignment.ts` | 1 | 0 |

### Perfil de CPU: Festival al aire libre (486 ms muestreados)

| Archivo | ms propios | % |
|---|---:|---:|
| `utils/physics/bandHeatmap.ts` | 354 | 72.8 |
| `utils/physics/elementDirectivity.ts` | 102 | 21 |
| `(nativo)` | 23 | 4.6 |
| `utils/physics/splEngine.ts` | 3 | 0.6 |
| `constants.ts` | 1 | 0.3 |
| `utils/physics/groundReflection.ts` | 1 | 0.2 |
| `utils/physics/index.ts` | 1 | 0.1 |
| `utils/physics/thirdOctave.ts` | 1 | 0.1 |

| Función | Archivo | ms propios | % |
|---|---|---:|---:|
| `(anónima)` | `utils/physics/bandHeatmap.ts` | 354 | 72.8 |
| `(anónima)` | `utils/physics/elementDirectivity.ts` | 102 | 21 |
| `(garbage collector)` | `(nativo)` | 23 | 4.6 |
| `(anónima)` | `utils/physics/splEngine.ts` | 3 | 0.6 |
| `(anónima)` | `constants.ts` | 1 | 0.3 |
| `(anónima)` | `utils/physics/groundReflection.ts` | 1 | 0.2 |
| `(anónima)` | `utils/physics/index.ts` | 1 | 0.1 |
| `(anónima)` | `utils/physics/thirdOctave.ts` | 1 | 0.1 |
| `(anónima)` | `utils/physics/subwoofer/arrayModes.ts` | 1 | 0.1 |
| `(anónima)` | `utils/physics/acoustics.ts` | 0 | 0.1 |
| `(anónima)` | `utils/physics/coupling.ts` | 0 | 0.1 |
| `attenuationCoefficient` | `utils/physics/atmospheric.ts` | 0 | 0.1 |

## Inventario real: sondeos de rango, contexto de la IA y propuestas hostiles

Sondeos de rango: **400 ejecuciones** del motor completo (mínimo, medio y máximo de cada parámetro numérico, cada opción de cada enumerado, catálogos de equipos). Omitidos por no ser numéricos ni enumerables: 5.

| Dato del inventario | Valor |
|---|---:|
| params | 106 |
| editableByAi | 91 |
| confirmRequired | 19 |
| readonly | 15 |
| withTypicalRange | 25 |
| numeric | 45 |
| withLimitations | 97 |
| withReference | 77 |
| rules | 60 |
| engineLimitRules | 9 |
| modules | 22 |
| results | 67 |
| catalogEntries | 291 |
| limitationsTransversales | 19 |
| promptTableChars | 8090 |

| Propuesta de la IA | Esperado | Resultado |
|---|---|---|
| contaminación de prototipos | rechazada | ✅ rechazada |
| contaminación vía constructor | rechazada | ✅ rechazada |
| prototype anidado | rechazada | ✅ rechazada |
| ruta vacía | rechazada | ✅ rechazada |
| ruta con puntos vacíos | rechazada | ✅ rechazada |
| índice no numérico | rechazada | ✅ rechazada |
| índice negativo | rechazada | ✅ rechazada |
| elemento inexistente (crear una torre) | rechazada | ✅ rechazada |
| autoconcederse el plan | rechazada | ✅ rechazada |
| autoasignarse rol | rechazada | ✅ rechazada |
| cambiar de equipo | rechazada | ✅ rechazada |
| reescribir el historial de cambios | rechazada | ✅ rechazada |
| sustituir la lista entera de torres | rechazada | ✅ rechazada |
| sustituir un grupo entero | rechazada | ✅ rechazada |
| campo interno de solo lectura | rechazada | ✅ rechazada |
| valor por encima del máximo | rechazada | ✅ rechazada |
| valor negativo | rechazada | ✅ rechazada |
| NaN | rechazada | ✅ rechazada |
| Infinity | rechazada | ✅ rechazada |
| null en un campo numérico | rechazada | ✅ rechazada |
| objeto donde va un número | rechazada | ✅ rechazada |
| lista donde va un número | rechazada | ✅ rechazada |
| texto no numérico | rechazada | ✅ rechazada |
| decimal en un entero | rechazada | ✅ rechazada |
| opción inexistente | rechazada | ✅ rechazada |
| equipo inventado | rechazada | ✅ rechazada |
| texto con instrucciones en un campo de texto | rechazada | ✅ rechazada |
| número en un booleano | rechazada | ✅ rechazada |
| dimensiones de sala en un recinto exterior | rechazada | ✅ rechazada |
| número válido | aceptada | ✅ aceptada |
| número escrito como texto | aceptada | ✅ aceptada |
| opción válida | aceptada | ✅ aceptada |
| torre existente | aceptada | ✅ aceptada |
| equipo del catálogo | aceptada | ✅ aceptada |
| dato de seguridad (exige confirmación) | aceptada | ✅ aceptada |

## Capacidades que el proyecto no puede expresar

| Estado | Necesidad | Impacto | Qué debe hacer la IA |
|---|---|---|---|
| ✅ existe (control) | Ángulos de splay por caja | — | Proponer una lista de ángulos. |
| ✅ existe (control) | Torres de delay con distancia, altura y modelo | — | Ajustar las existentes. |
| ✅ existe (control) | Tensión y fases de la distribución eléctrica | — | Proponer con confirmación. |
| ✅ existe (control) | Viento con velocidad y dirección | — | Proponer el valor del pronóstico que dé el usuario. |
| ✅ existe (control) | Modo del arreglo de subgraves | — | Proponer omni, cardioide o end-fire. |
| ✅ existe (control) | Ángulo de sitio del arreglo (primer valor de splayAngles) y altura del PA | — | Proponer la lista completa de splay indicando que el primer valor es el ángulo de sitio. |
| ✅ existe (control) | RT60 medido en campo | — | Usar el dato medido si el usuario lo tiene. |
| 🟡 solo en el motor | Varias zonas de público con objetivo propio (balcón, gradas, VIP, FOH) | high | Decir que el proyecto solo guarda un punto de referencia (targetDistance) y torres; no inventar zonas. Sugerir usar las torres y el mapa 3D para revisar zonas a mano. |
| ❌ no existe | Pendiente de las gradas / alturas del público | high | Decir que el motor supone público a nivel; no proponer splay "para gradas" como si estuviera calculado. |
| ❌ no existe | Obstrucciones y sombras (pilares, balcones, techos bajos, escenario) | medium | Declarar que no se modelan; sugerir front/out fills por criterio. |
| ❌ no existe | Sistema izquierdo y derecho distintos (cajas, modelo, posición) | medium | Declarar que el proyecto usa un único hang replicado en estéreo. |
| ❌ no existe | Cajas de distintos modelos dentro de un mismo arreglo | medium | Declarar que un arreglo = un modelo. |
| ❌ no existe | Altura y apilado de los subgraves (suelo, volados, en pila) | medium | Declarar que los subs se tratan sobre el suelo. |
| ❌ no existe | Separación lateral y posición de cada módulo de subgraves | medium | Declarar que la disposición la define subArrayMode y subBoxCount. |
| ❌ no existe | Curva objetivo / "house curve" por banda de frecuencia | medium | Declarar que solo hay un objetivo global en dB(A) y no proponer curvas. |
| ❌ no existe | Datos medidos del fabricante (GLL/CLF/balloons) por modelo | high | Decir que las cajas se modelan analíticamente (no datos medidos del fabricante) y que la precisión absoluta no equivale a la de un balloon medido. |
| ❌ no existe | Importar mediciones (Smaart, REW) para contrastar la predicción | high | Decir que solo se puede introducir a mano el RT60 medido (fieldRT60); no hay importación de trazas ni comparación predicción-medición. |
| ❌ no existe | Importar planos de la sala (DXF/CAD/3D) | medium | Pedir las dimensiones numéricas; no prometer importar planos. |
| ❌ no existe | Escenarios / variantes comparables (A/B) en un mismo proyecto | medium | Sugerir duplicar el proyecto; el historial del asistente permite deshacer pero no mantener dos variantes vivas. |
| 🟡 solo en el motor | Perfil vertical de temperatura / viento con la altura | low | Decir que se usan temperatura y viento únicos; el motor tiene un tipo de gradiente interno pero no es un parámetro del proyecto. |
| ❌ no existe | Ecualización y procesado por canal (PEQ, limitadores) | low | Declarar que el procesado no es un parámetro del proyecto; el motor solo lo sugiere. |

## Hallazgos de la auditoría

| Gravedad | Clase | Hallazgo | Acción |
|---|---|---|---|
| critical | defect | El SPL máximo teórico no baja al pasar de 12 a 14 cajas | Definir "Power Alley" con el motor de suma (splEngine) en el eje central, o retirar la tarjeta; no es una métrica con significado físico claro. Decisión de producto pendiente; el panel de capacidad usa systemHeadroom, que sí es monótono. |
| recommendation | engine_limit | Capacidad del motor sin parámetro en el proyecto: Varias zonas de público con objetivo propio (balcón, gradas, VIP, FOH) | Decir que el proyecto solo guarda un punto de referencia (targetDistance) y torres; no inventar zonas. Sugerir usar las torres y el mapa 3D para revisar zonas a mano. |
| recommendation | engine_limit | No existe en el motor: Pendiente de las gradas / alturas del público | Decir que el motor supone público a nivel; no proponer splay "para gradas" como si estuviera calculado. |
| recommendation | engine_limit | No existe en el motor: Datos medidos del fabricante (GLL/CLF/balloons) por modelo | Decir que las cajas se modelan analíticamente (no datos medidos del fabricante) y que la precisión absoluta no equivale a la de un balloon medido. |
| recommendation | engine_limit | No existe en el motor: Importar mediciones (Smaart, REW) para contrastar la predicción | Decir que solo se puede introducir a mano el RT60 medido (fieldRT60); no hay importación de trazas ni comparación predicción-medición. |
| info | engine_limit | No concluyente: Diferencia de llegada sub↔main frente a la geometría [festival_outdoor] |  |
| info | engine_limit | No concluyente: Diferencia de llegada sub↔main frente a la geometría [high_altitude_cold] |  |
| info | engine_limit | No concluyente: Diferencia de llegada sub↔main frente a la geometría [extreme_wind] |  |
| info | engine_limit | No concluyente: Tamaño del resultado que viaja del Web Worker a la interfaz (JSON) |  |
| info | engine_limit | No existe en el motor: Obstrucciones y sombras (pilares, balcones, techos bajos, escenario) | Declarar que no se modelan; sugerir front/out fills por criterio. |
| info | engine_limit | No existe en el motor: Sistema izquierdo y derecho distintos (cajas, modelo, posición) | Declarar que el proyecto usa un único hang replicado en estéreo. |
| info | engine_limit | No existe en el motor: Cajas de distintos modelos dentro de un mismo arreglo | Declarar que un arreglo = un modelo. |
| info | engine_limit | No existe en el motor: Altura y apilado de los subgraves (suelo, volados, en pila) | Declarar que los subs se tratan sobre el suelo. |
| info | engine_limit | No existe en el motor: Separación lateral y posición de cada módulo de subgraves | Declarar que la disposición la define subArrayMode y subBoxCount. |
| info | engine_limit | No existe en el motor: Curva objetivo / "house curve" por banda de frecuencia | Declarar que solo hay un objetivo global en dB(A) y no proponer curvas. |
| info | engine_limit | No existe en el motor: Importar planos de la sala (DXF/CAD/3D) | Pedir las dimensiones numéricas; no prometer importar planos. |
| info | engine_limit | No existe en el motor: Escenarios / variantes comparables (A/B) en un mismo proyecto | Sugerir duplicar el proyecto; el historial del asistente permite deshacer pero no mantener dos variantes vivas. |
| info | engine_limit | Capacidad del motor sin parámetro en el proyecto: Perfil vertical de temperatura / viento con la altura | Decir que se usan temperatura y viento únicos; el motor tiene un tipo de gradiente interno pero no es un parámetro del proyecto. |
| info | engine_limit | No existe en el motor: Ecualización y procesado por canal (PEQ, limitadores) | Declarar que el procesado no es un parámetro del proyecto; el motor solo lo sugiere. |
