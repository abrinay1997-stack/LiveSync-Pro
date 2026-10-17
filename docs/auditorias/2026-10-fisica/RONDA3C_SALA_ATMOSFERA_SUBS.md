# Ronda 3C — acústica de sala, atmósfera y subgraves (hallazgos MED)

Fecha: 2026-10-17. Base: `INFORME.md` de esta carpeta (auditoría del 16-oct), filas MED de STI,
modos, atmósfera, subgraves y aviso de Olson. Cada corrección va en su propio commit con su test.
Scripts reproducibles en `scripts/ronda3c_*.ts` (`npx tsx docs/auditorias/2026-10-fisica/scripts/<archivo>`).

| # | Hallazgo (fila del informe) | Antes → después | Test |
|---|---|---|---|
| 1 | STI solo de campo difuso, sin β, SNR fijo 20 dB | T = 2 s en r = Dc: 0.43 → 0.592; referencia 1.00 → 0.72 (§1) | `sti.test.ts` (+12) |
| 2 | Índices de modos ≤ 4, sin frecuencia de Schroeder | 30×20×10 m: 124 → 5566 modos ≤ 200 Hz; análisis y aviso de cruce solo bajo f_S (§2) | `roomModes.test.ts` (6) |

---

## 1. STI con campo directo, SNR por banda, enmascaramiento y redundancia β

**Referencia.** IEC 60268-16:2011 (ed. 4), método indirecto, Anexo A; Houtgast, Steeneken & Plomp,
Acustica 46 (1980); Schroeder, JASA 69(3) (1981); Kuttruff, *Room Acoustics*, 5ª ed., ec. 5.40 (Dc).

```
m_k(F) = |q_k + 1/(1 + j·2πF·T_k/13.8)| / (1 + q_k) · [1 + 10^(−SNR_k/10)]⁻¹
q_k    = Q·A_k/(16π·r²) = (Dc_k/r)²,   A_k = 0.161·V/T_k   (Dc_k = 0.057·√(Q·V/T_k))
m'_k   = m_k · I_k / (I_k + I_am,k + I_rt,k)       (enmascaramiento de la banda k−1 y umbral)
TI     = (clip(10·log10(m'/(1−m')), ±15) + 15)/30,  MTI_k = media en las 14 F
STI    = Σ α_k·MTI_k − Σ β_k·√(MTI_k·MTI_k+1)       (voz masculina)
```

**Qué cambió.**
- `acoustics.ts`: `modulationTransferFactor` (campo directo + reverberante + ruido),
  `calculateSTIDetailed` (SNR por banda, enmascaramiento dependiente del nivel y umbral absoluto
  cuando hay niveles absolutos, redundancia β), `calculateSystemSTI` (oyente del sistema: espectro
  de voz normalizado escalado al nivel de operación, ruido de fondo explícito, q por banda con T de
  `calculateRT60ByBand`, campo libre en exterior). `calculateSTI(rt60, snr, rt60ByBand)` se conserva
  como caso de campo difuso (q = 0) para `roomEQ.ts` y `advancedAnalysis.ts`; con T uniforme da lo
  mismo que antes porque Σα − Σβ = 1.
- `calculateRoomAcoustics` devuelve también `directivityQ` y `volume`.
- `index.ts` (~716): el STI usa `calculateSystemSTI` con voz = min(LEQ objetivo, LEQ que el sistema
  entrega en el punto objetivo), distancia real hang→oyente (con la semiapertura estéreo) y ruido =
  `AppState.backgroundNoiseDbA` o `DEFAULT_BACKGROUND_NOISE_DBA` (35 dB(A) interior, 45 dB(A)
  exterior/carpa, **supuesto editable**). Nuevo `AcousticAnalysis.stiDetails` con los supuestos.
- UI: campo "Ruido de Fondo (dB(A)) · STI" en Recinto; la tarjeta del STI y el PDF indican
  "Estimación IEC 60268-16 · voz X dB(A) · ruido Y dB(A) (supuesto)". La interpretación del PDF
  usa la escala de ISO 9921 (antes STI > 0.6 se rotulaba "EXCELENTE"; es "BUENO").

**Antes → después (verificado con una implementación independiente en Python, misma norma,
código distinto).**

| Caso | Antes | Después |
|---|---|---|
| T = 2 s, SNR 20 dB, r = Dc (q = 1) | 0.43 (campo difuso) | **0.592** (r = Dc/2: 0.753) |
| T = 0.5 / 1 / 4 s, r = Dc | 0.73 / 0.58 / 0.30 | 0.785 / 0.681 / 0.537 |
| Campo libre, voz 70 dB(A), ruido 60 dB(A) | — (el motor no lo admitía) | **0.825** |
| Campo libre, voz 105 dB(A), ruido 45 dB(A) | 1.00 | **0.724** (enmascaramiento ascendente; MTI 1 kHz 0.633) |
| Sala V = 6000 m³, Q = 10, T(f) 2.0…0.9 s, voz 75 / ruido 45 dB(A), r = 5/10/20/40 m | — | 0.830 / 0.681 / 0.572 / 0.531 |
| Proyecto de referencia (exterior) | **1.00** (SNR fijo 20 dB, sin campo directo) | **0.72** |
| Proyecto de referencia en interior, 100 % de ocupación (T_mid 1.29 s, Dc 11.5 m, r = 30.9 m) | 0.52 | 0.46 (q₁ₖ = 0.147; enmascaramiento a 105 dB(A); T125 = 4.5 s) |

Snapshot de regresión: `sti` 1 → 0.72 (único cambio).

**Comprobación independiente (Python 3, sin dependencias, `scripts/ronda3c_sti_ref.py`):** misma ecuación implementada desde
cero con `complex` para |q + 1/(1+jx)|; resultados idénticos a 4 decimales en todos los casos de la
tabla (los valores esperados de los tests salen de ahí). Comprobaciones de consistencia de las
tablas (en los tests): Σα − Σβ = 1; amdB continuo en 63 dB (−33.5) y 67 dB (−26.3), salto de 0.2 dB
en 100 dB; el espectro de voz normalizado suma 0.05 dB(A) con la ponderación A de IEC 61672-1.

**Límites y pendientes.**
- Las tablas (α/β, espectro de voz, enmascaramiento, umbral) se transcribieron de IEC 60268-16:2011
  sin acceso al texto oficial desde el entorno (la descarga de la norma y de sus vistas previas está
  bloqueada por la red); sus comprobaciones internas cuadran, pero falta cotejar la numeración de
  tablas.
- Ruido de fondo con el espectro de la voz (ruido de conversación): SNR igual en todas las bandas.
  Un ruido de ventilación real tiene más graves. Falta un selector de espectro (NR/NC).
- El ruido por defecto es un supuesto (35/45 dB(A)); con público conversando debe indicarse (60–75
  dB(A)). A niveles de concierto domina el enmascaramiento y el valor apenas influye.
- Fuente única equivalente (Q global, la de `calculateRoomAcoustics`, todavía 36000/(H·V), fila LOW
  del informe), sin ecos discretos ni directividad por banda; las torres de delay no entran en el STI.
- La voz se evalúa al nivel de operación (LEQ objetivo). Con el enmascaramiento de la ed. 4, a
  105 dB(A) el STI en campo libre no pasa de ~0.72: es el comportamiento de la norma, no un defecto.

---

## 2. Modos de sala sin truncar y frecuencia de Schroeder

**Referencia.** Rayleigh, f = (c/2)·√((p/L)² + (q/W)² + (r/H)²) (Kuttruff, *Room Acoustics*, 5ª ed.,
ec. 3.13); conteo asintótico de Weyl–Bolt N(f) ≈ (4π/3)V(f/c)³ + (π/4)S(f/c)² + (L_t/8)(f/c)
(ec. 3.15–3.16); f_S = 2000·√(T/V) (Schroeder & Kuttruff, JASA 34, 1962; ec. 3.43); ancho de banda
de media potencia de un modo B = 6.91/(π·T) ≈ 2.2/T (§3.3).

**Qué cambió (`acoustics.ts`).**
- `calculateRoomModes(L, W, H, f_max, c)`: cada índice recorre 0…⌊2·L_i·f_max/c⌋ (antes 0…4).
- `countRoomModes` (conteo exacto sin almacenar, O(p·q)), `weylModeCount`, `modalBandwidthHz`.
- `analyzeRoomModes(state, f_c)`: f_S con T de la banda de 125 Hz (o la medida en campo, misma
  convención que `roomEQ.ts`); lista de modos solo hasta min(200 Hz, f_S); aviso de cruce solo si
  f_c ≤ f_S y un modo **axial** tiene su pico a menos de B/2 de f_c (responde a menos de 3 dB de su
  máximo). Antes: cualquier modo a ±5 Hz, también en el régimen estadístico; con la lista completa
  ese criterio saltaría siempre (densidad modal de 14 modos/Hz a 80 Hz en la sala de referencia).
- `index.ts` (~632, bloque de interior): usa `analyzeRoomModes`; nuevo
  `AcousticAnalysis.roomModeAnalysis` (f_S, límite, B, conteo exacto y de Weyl). La tabla de modos
  de la UI y el PDF muestran f_S y el conteo; el resaltado del cruce usa el mismo criterio.
- Pesos de energía 4 : 2 : 1 (axial/tangencial/oblicuo) documentados (Morse & Bolt 1944).

**Antes → después.**

| Caso | Antes | Después |
|---|---|---|
| 30×20×10 m, modos ≤ 200 Hz | 124 (máx. 80 Hz) | **5566** (68 axiales, 1099 tangenciales, 4399 oblicuos; máx. 199.84 Hz). Weyl–Bolt: 5587.5 (−0.4 %) |
| 10×8×4 m, modos ≤ 200 Hz | — | 353 (Weyl 353.3) |
| Sala de referencia llena (T125 = 4.5 s) | 124 modos listados, aviso si f_c a ±5 Hz | f_S = 54.9 Hz, 155 modos listados, sin aviso a 80 Hz (régimen estadístico) |
| Sala de referencia vacía (hormigón, T125 = 31.6 s) | aviso a ±5 Hz con índices ≤ 4 | f_S = 145 Hz, 2222 modos; aviso: 80 Hz cae en ±0.035 Hz del axial L(14) = 80.03 Hz; a 82 Hz no hay aviso |
| Notches del Room EQ (sala de referencia) | 22.9 / 25.7 / 34.3 Hz | 22.9 / 25.7 / **28.6** Hz (aparece el axial L(5), antes truncado) |

El snapshot de regresión no cambia (el proyecto de referencia es exterior).
Comprobación independiente: `scripts/ronda3c_modes_ref.py` (bucle triple en Python, mismo resultado:
5566 y 353).

**Límites y pendientes.**
- Paredes rígidas y sala rectangular (sin impedancia de contorno ni geometría real); c = 343 m/s fijo
  para el análisis modal (la desviación por temperatura es < 2 % en frecuencia).
- f_S usa T de 125 Hz; con T muy largo (sala de hormigón vacía, 31.6 s, un valor ya señalado como
  irreal en los pendientes de RT60) f_S sube hasta 145 Hz.
- El aviso de cruce solo mira modos axiales; los tangenciales (−3 dB) no se avisan.
