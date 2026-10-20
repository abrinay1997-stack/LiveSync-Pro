# Ronda 5A (2026-10-20): subgraves cardioide/end-fire en la suma del sistema, trim de torres por bandas y lóbulos de rejilla

Rama de partida `18b9caf` (rama `claude/affectionate-faraday-gr7n50`). Tres pendientes de la ronda 4B, un
commit por punto, con la referencia en el código, test numérico y `npx tsc --noEmit && npx vitest run &&
npm run build` limpios antes de cada commit. Proyecto de referencia: `tests/fixtures/referenceProject.ts`
(12 × K2 estéreo a 6 m, splays 1,1,2,2,3,3,4,4,5,5,6, 12 × KS28 omni, 2 torres de 8 × Kara II a 60 m,
objetivo 105 dB(A) LEQ a 30 m; c = 343.99 m/s).

| # | Pendiente | Antes → después | Test |
|---|---|---|---|
| 1 | Subs del `splEngine` como línea omnidireccional en todos los modos | Geometría, retardos y polaridades del arreglo configurado (fuente única `subwoofer/subArrayLayout.ts`). Referencia en CSA: 110.63 dB(A) delante y detrás → **109.73 delante / 102.22 detrás** (30 m); end-fire 110.63/110.63 → **110.51 / 101.81** | `subArraySplEngine.test.ts` (10, nuevo) |

---

## 1. Subgraves cardioide y end-fire en `splEngine`

**Hallazgo.** `splEngine.buildSystemSources` sumaba los subgraves como una línea omnidireccional (paso
1.5 m en y = `subDistance`, sin retardos ni polaridades) aunque el proyecto fuera cardioide (CSA) o
end-fire. El motor de subgraves (`subwoofer/`) sí construía el arreglo, pero solo para sus mapas de LF:
el panel, el mapa 3D, el PDF, el headroom y el LAeq de las torres (todos sobre `splEngine`) no veían el
rechazo trasero ni la pérdida frontal del arreglo.

**Corrección.**
- Nuevo `utils/physics/subwoofer/subArrayLayout.ts`, **fuente única** de la geometría y el procesado:
  `buildSubwooferElements` (movido sin cambios desde `subwoofer/index.ts`, que ahora lo importa) y
  `buildConfiguredSubArray` = elementos + `arrayModes.buildArrayConfiguration` (retardos, polaridades y
  ganancias de su `delayMatrix`). No se duplica la física: CSA = `calculateCSAConfiguration` (fila
  trasera invertida con retardo d/c, 0 dB), end-fire = `calculateEndFireDelays` (retardo i·d/c, i = 0 la
  caja más trasera).
- `splEngine.buildSubwooferSource` traslada ese arreglo a y = `subDistance` (fila frontal) y cada
  `SystemSourceElement` lleva ahora `delayMs`, `polarity` (±1) y `gainDb` opcionales.
- Suma compleja por bandas con el procesado, en la convención de fase de `splEngine` (e^{+jωt}: la
  propagación es e^{−jkr} y un retardo τ multiplica por e^{−jωτ}):

      |p_b|² = (1/n)·Σ_j |Σ_i s_i·g_i·D_i·e^{−j(k_j·r_i + ω_j·τ_i)}·e^{−a_j·r_i}/r_i|²,   ω_j·τ_i = k_j·c·τ_i

  con s_i = ±1 la polaridad y g_i = 10^(G_i/20). El modo `'peak'` (techo coherente Σ|p_i|) usa |·| y no
  depende de la polaridad. El modo adaptativo de subfrecuencias cuenta el camino eléctrico c·τ_i en la
  dispersión de caminos.

Referencias: superposición de monopolos (Kinsler et al., *Fundamentals of Acoustics*, 4.ª ed.,
§7.3–7.4; Olson, *Acoustical Engineering*, §1.8), las mismas de `arrayModes.ts` (ronda 3A).

**Disposición** (la del motor de subgraves, ahora compartida): omni = línea en x con paso 1.5 m; CSA =
⌈0.6·N⌉ cajas frontales en y = `subDistance` y el resto 1.5 m detrás (hacia el escenario), cada fila
centrada en x; end-fire = columna en x = 0 con paso 1.5 m hacia el escenario.

**Antes → después** (proyecto de referencia cambiando solo `subArrayMode`; nivel de los subs en
programa, sin restar cresta; script `scripts/ronda5a_subs.ts`):

| Modo | Punto | Antes Z / A | Después Z / A |
|---|---|---|---|
| omni | (0, 30) y (0, −30) m | 136.02 / 110.63 | **136.02 / 110.63** (sin cambios) |
| CSA 8 + 4 | delante (0, 30) | 136.02 / 110.63 | **135.42 / 109.73** |
| CSA 8 + 4 | detrás (0, −30) | 136.02 / 110.63 | **126.84 / 102.22** |
| end-fire 12 | delante (0, 30) | 136.02 / 110.63 | **135.08 / 110.51** |
| end-fire 12 | detrás (0, −30) | 136.02 / 110.63 | **122.48 / 101.81** |

Rechazo por banda a 30 m (delante − detrás), CSA 8 + 4: 31.3 Hz 7.60 · 39.4 Hz 8.73 · 49.6 Hz 9.58 ·
62.5 Hz 9.82 · 78.7 Hz 8.89 · 99.2 Hz 5.48 dB. End-fire 12: 15.29 · 16.79 · 17.36 · 18.25 · 16.09 · 6.54 dB
(antes 0 dB en todas: la línea era simétrica).

Panel (`systemLevelMetrics`, LAeq en A sobre el área del mapa): los subs pesan poco en ponderación A
(98.6 dB(A) frente a 116.9 del PA a 30 m), así que cambia poco. CSA: capacidad 117.02 → 117.00 dB(A),
headroom 12.02 → 12.00 dB, cobertura en operación 93.6 → 93.6 %. End-fire: capacidad 117.01 dB(A),
cobertura 93.6 → 94.6 %. El proyecto de referencia es omni: **el snapshot no cambia**.

**Comparación con las cifras de la ronda 3A** (`fabricatedOutputs.test.ts`, factor de array en campo
lejano a una frecuencia). Con la suma del `splEngine` a una sola frecuencia (62.5 Hz) y a 20 km:

| Caso | Ronda 3A (factor de array) | `splEngine` (suma por cajas) |
|---|---|---|
| CSA 2 + 1 a λ/4 | rechazo 9.54 dB | **9.54 dB**; frontal +9.54 dB sobre una caja (la trasera suma en fase) |
| end-fire 4 a λ/4 | null (> 40 dB) | **> 40 dB**; frontal +12.04 dB (4 en fase) |
| end-fire 4 a λ/6 | 12.04 dB | **12.04 dB** |
| CSA 8 + 4 del proyecto | `axialRejectionDb` a 62.5 Hz | igual a ±0.005 dB |

A 2 km el residuo 1/r de campo cercano todavía es ~0.01 dB. A 30 m y por bandas el rechazo del CSA 8 + 4
es 9.82 dB en la banda de 63 Hz: el modelo es el mismo (monopolos, retardo d/c, polaridad), cambian la
distancia finita, el ancho de las filas (10.5 m), el promedio en la banda y el desbalance 8 frente a 4
(|AF(180°)| = |N_f − N_r| = 4).

**Tests** (`subArraySplEngine.test.ts`, 10 nuevos):
- geometría = la del motor de subgraves (`calculateSubwooferAnalysis(...).configuration`), posición a
  posición, con `subDistance` = 2 m; valores explícitos (CSA 8 + 4, traseras invertidas a 1.5/c =
  4.373 ms; end-fire i·1.5/c);
- omni sin cambios: misma línea y mismo nivel, bit a bit;
- campo lejano: CSA 2 + 1 a λ/4 (9.54 dB y frontal +9.54 dB), end-fire 4 a λ/4 (+12.04 dB delante, > 40 dB
  de rechazo), end-fire 4 a λ/6 (12.04 dB), y la misma convención de fase que `arrayModes.axialRejectionDb`;
- distancia finita: CSA 8 + 4 y end-fire 12 del proyecto iguales a 1e-9 dB a una reimplementación
  independiente (posiciones, retardos y polaridades escritos en el test, 5 subfrecuencias, aire ISO 9613-1,
  ponderación A); niveles 109.73 / 102.22 dB(A) y rechazo de 18.25 dB a 63 Hz del end-fire;
- `'peak'` no depende de la polaridad.

**Límites.**
- Cada caja es un **monopolo**: no se modela la directividad propia de la caja trasera del CSA (mira al
  escenario), así que el rechazo real puede ser algo mayor; tampoco el DSP del preset del fabricante.
- **Paso fijo de 1.5 m** (el del motor de subgraves; λ/4 a 57 Hz) y reparto 60/40 del CSA: el estado del
  proyecto no guarda la geometría real de los subs. Un end-fire de 12 cajas es una columna de 16.5 m
  detrás de la línea de PA (punto (0, −10) m: dentro de la columna).
- La forma fina del mapa 3D (`systemLevelMap.ts`) es energética para los subs; el patrón cardioide llega
  por la corrección interpolada en 25 × 25 nodos (~5 m), que varía despacio en LF.

**Pendientes detectados (no corregidos en este punto).**
- `utils/physics/index.ts` (`subArrayStats`) calcula el rechazo de una topología "recomendada" (λ/4 a
  63 Hz = 1.365 m, ⌊N/3⌋ traseras apiladas en x = 0), distinta de la configurada (1.5 m, ⌈0.6·N⌉
  frontales). Con 12 cajas el reparto coincide (8 + 4) y la diferencia es pequeña (CSA 9.1 frente a
  8.93 dB; end-fire 23.7 frente a 23.80 dB), pero con 8 cajas difiere (6 + 2 frente a 5 + 3). Conviene
  que `subArrayStats` use `buildConfiguredSubArray` (archivo compartido con el otro agente: no tocado).
- `unifiedAnalysis/appStateAdapter.ts` (`calculateSubPositions`) tiene una tercera disposición (CSA
  ½ + ½ con paso λ/4 del cruce; end-fire con retardo solo en la segunda mitad y c = 343 fijo) y
  `dxfGenerator.ts` dibuja pilas de 3; `components/SubPolarPlot.tsx` dibuja un 1 + 1 a λ/4 de 63 Hz.
  Deberían leer `buildConfiguredSubArray`.
- **Latencia del end-fire en la alineación sub↔main**: la caja frontal de un end-fire lleva (N−1)·d/c
  de retardo (12 cajas: 11·1.5/343.99 = **47.97 ms**), y hacia el público todo el arreglo llega como esa
  caja. `alignment.calculateSubMainAlignment` coloca el sub en y = `subDistance` sin ese retardo, así que
  el delay sub↔main de un end-fire queda ~48 ms corto (en CSA la fila frontal va a 0 ms: sin efecto).
