# Ronda 3C — acústica de sala, atmósfera y subgraves (hallazgos MED)

Fecha: 2026-10-17. Base: `INFORME.md` de esta carpeta (auditoría del 16-oct), filas MED de STI,
modos, atmósfera, subgraves y aviso de Olson. Cada corrección va en su propio commit con su test.
Scripts reproducibles en `scripts/ronda3c_*.ts` (`npx tsx docs/auditorias/2026-10-fisica/scripts/<archivo>`).

| # | Hallazgo (fila del informe) | Antes → después | Test |
|---|---|---|---|
| 1 | STI solo de campo difuso, sin β, SNR fijo 20 dB | ver §1 | `sti.test.ts` (+12) |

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
