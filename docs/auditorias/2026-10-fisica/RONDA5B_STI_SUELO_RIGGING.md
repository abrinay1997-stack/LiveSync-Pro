# Ronda 5B — STI frente a IEC 60268-16, resistividades Nord2000 y rigging (CdG y eslabones)

Fecha: 2026-10-20. Base: rama `claude/affectionate-faraday-gr7n50` en 18b9caf. Pendientes de
`INFORME.md` ("Siguen abiertos tras la ronda 4B") y de `docs/PRECISION_CALCULOS.md` (nivel 3, punto 4).
Un commit por punto; `npx tsc --noEmit`, `npx vitest run` y `npm run build` en verde antes de cada uno.

**Restricción del entorno.** La red de los agentes no deja descargar los PDF de las normas ni de los
papers (ISVR, ANSI, iTeh, ODEON, TNO, Acoustic Directions, ScienceDirect: 403/DNS). Sí permite PyPI y
npm, y la búsqueda web devuelve extractos. Por eso cada valor se marca como **confirmado** (con la fuente
concreta) o **por verificar**.

| # | Punto | Antes → después | Test |
|---|---|---|---|
| 1 | STI frente a IEC 60268-16 ed. 4 | Tablas y método confirmados contra una implementación publicada (pyrato 1.1.0) a 1e-6; procedencia corregida: el espectro de voz **no** es el de la ed. 5 (el código decía que sí) | `stiReference.test.ts` (24) |

---

## 1. STI (IEC 60268-16:2011, ed. 4) — `utils/physics/acoustics.ts`

### Fuentes abiertas usadas

- **pyrato 1.1.0** (ecosistema pyfar, PyPI), `pyrato/parameters.py`: `speech_transmission_index_indirect`,
  `modulation_transfer_function`, `_ambient_noise_correction` y `_sti_calc`, con citas a
  IEC 60268-16:2020 (ed. 5) por apartado. Es una implementación publicada e independiente: sus dos
  funciones de cálculo (solo dependen de numpy) se extraen con `ast` y se ejecutan sobre la misma matriz
  de MTF que usa LiveSync (`scripts/ronda5b_sti_pyrato.py`).
- Steeneken & Houtgast, "Past, present and future of the Speech Transmission Index" (TNO, 2002) y
  Steeneken, "Objective prediction of speech intelligibility at high ambient noise levels" (extractos):
  enmascaramiento de la banda k−1 sobre la k, con una pendiente que depende del **nivel del enmascarador**
  (Carter & Kryter: de −40 dB/oct a 46–55 dB a −10 dB/oct por encima de 96 dB).
- NTi Audio, nota de aplicación STIPA (XL2), y Mapp, "A revised speech spectrum for STI calculations"
  (Applied Acoustics, 2018), extractos: la señal masculina de las ed. ≤ 4 es ruido rosa con caída de
  6 dB/oct desde 500 Hz; la **ed. 5 (2020) rebaja las bandas de 125 y 250 Hz** (propuesta de
  Leembruggen et al.: −6 y −3 dB).
- ODEON, "Calculation of Speech Transmission Index in rooms" (nota de aplicación): reproduce la tabla del
  espectro de IEC 60268-16 (en el extracto aparecen −24.8 dB a 8 kHz para voz masculina y los valores
  femeninos −15.8/−16.7/−18.0).
- Schroeder, Acustica 49 (1981) y Houtgast & Steeneken, JASA 77(3) (1985): definición de la MTF a partir
  de la respuesta al impulso y forma cerrada del campo reverberante exponencial.

### Contraste paso a paso

| Elemento | LiveSync | Fuente | Estado |
|---|---|---|---|
| α de voz masculina (125 Hz–8 kHz) | 0.085, 0.127, 0.230, 0.233, 0.309, 0.224, 0.173 | pyrato `_sti_calc` (IEC 60268-16:2020 Tabla A.1) | **Confirmado** (idéntico; mismos valores en ed. 4 y 5) |
| β de redundancia | 0.085, 0.078, 0.065, 0.011, 0.047, 0.095 | pyrato `_sti_calc` | **Confirmado**; Σα − Σβ = 1 |
| Frecuencias de modulación | 14, de 0.63 a 12.5 Hz en tercios de octava | pyrato (IEC 60268-16:2020 A.1.4) | **Confirmado** |
| Ruido: m·[1 + 10^(−SNR/10)]⁻¹ | sí | pyrato (A.2.3) | **Confirmado** |
| Enmascaramiento y umbral: m' = m·I_k/(I_k + I_am,k + I_rt,k), I_k = voz + ruido | sí | pyrato (A.2.4) | **Confirmado** |
| Umbral absoluto de recepción | 46, 27, 12, 6.5, 7.5, 8, 12 dB | pyrato (A.4.3) | **Confirmado** |
| amdB por tramos | 0.5L − 65 (< 63), 1.8L − 146.9 (63–67), 0.5L − 59.8 (67–100), −10 (≥ 100) | pyrato (A.4.2) para los tres primeros tramos | **Confirmado** salvo el último tramo (ver abajo) |
| Nivel que gobierna amdB | el de la banda k−1 (enmascaradora) | Steeneken & Houtgast (física del enmascaramiento ascendente) | **Confirmado por la física**; pyrato usa el de la banda k (difiere) |
| TI = (clip(10·log(m/(1−m)), ±15) + 15)/30; MTI = media de 14 | sí | pyrato (A.2.1) | **Confirmado** |
| STI = Σα·MTI − Σβ·√(MTI_k·MTI_k+1), recortado a [0, 1] | sí | pyrato (A.2.1) | **Confirmado** |
| MTF reverberante 1/√(1 + (2πF·T/13.8)²) y con campo directo \|q + 1/(1 + jx)\|/(1 + q) | sí | Schroeder (1981), Houtgast & Steeneken (1985); integral numérica de h² = e^(−13.8t/T) | **Confirmado** a 1e-6 |
| Espectro de voz masculina | 2.9, 2.9, −0.8, −6.8, −12.8, −18.8, −24.8 dB re dB(A) | NTi/Mapp (forma: rosa + −6 dB/oct desde 500 Hz), ODEON (−24.8 a 8 kHz) | **Forma confirmada** para la ed. 4; **no es el de la ed. 5**. El salto de 3.7 dB entre 250 y 500 Hz queda **por verificar** contra el texto |

### Discrepancias encontradas

1. **Procedencia del espectro (corregida).** El código decía "mismos valores en la ed. 5, 2020". Falso: la
   ed. 5 rebajó 125 y 250 Hz. El espectro implementado es el de la ed. 4, que es la edición que se declara;
   el comentario y la ficha científica (`ScientificReference.tsx`: "IEC 60268-16:2011 (ed. 4), Anexo A",
   con la fórmula completa en lugar de "STI = f(MTF, SNR, RT60)") lo dicen ahora. Sin cambio numérico.
2. **pyrato (no LiveSync) se aparta en dos puntos del enmascaramiento**, que no se adoptan:
   - evalúa amdB con el nivel de la banda k (la enmascarada) en vez de la k−1 (la que enmascara);
   - para L ≥ 100 dB escribe `amdb - 10` (L − 10, p. ej. +95 dB a 105 dB), un enmascaramiento 10^9.5
     veces la banda inferior que anula las bandas de 250 y 500 Hz a nivel de concierto. La fuente física
     (pendiente mínima de 10 dB/oct) y la continuidad de la tabla (−9.8 dB a 99.99 dB) apuntan a −10 dB.

   Diferencias resultantes (script): voz 70 / ruido 60 dB(A) en campo libre 0.825 (LiveSync) frente a
   0.830 (pyrato); sala de 6000 m³ a 20 m 0.572 frente a 0.576; voz 105 dB(A) 0.724 frente a 0.698 (en
   pyrato dominado por el tramo ≥ 100 dB). Sin enmascaramiento coinciden a 1e-6.

### Casos de verificación con valores de la referencia publicada

| Caso | LiveSync | pyrato `_sti_calc` |
|---|---|---|
| Campo difuso, sin ruido, T = 0.5 / 1 / 2 / 4 s | 0.736085 / 0.588219 / 0.437127 / 0.303309 | idénticos (1e-6) |
| T = 2 s, SNR 20 dB, q = 0 / 1 / 4 | 0.433661 / 0.592212 / 0.753231 | idénticos |
| T = 0.5 / 1 / 4 s, q = 1, SNR 20 dB | 0.784482 / 0.680635 / 0.537018 | idénticos |
| m(F) reverberante, T = 1 s: F = 1 / 4 / 12.5 Hz | 0.910106 / 0.481303 / 0.173056 | integral de Schroeder: idénticos (1e-4 con la integral del test) |

No hay cambio numérico en el motor: el proyecto de referencia sigue en STI 0.72.

### Límites y pendientes del STI

- Por verificar con el texto oficial: valores exactos del espectro en 250/500 Hz, numeración de tablas
  (ed. 4: Tabla A.1 = enmascaramiento) y redacción exacta de qué nivel entra en amdB.
- Valorar ofrecer el espectro de la ed. 5 cuando se disponga de sus valores (cambia el STI con ruido de
  graves y a nivel alto por el enmascaramiento de 125/250 Hz).
- Siguen los límites de la ronda 3C: ruido con el espectro de la voz, fuente única equivalente, sin ecos.
- UI fuera de alcance (`ResultsVisualizer.tsx`): la tarjeta dice "Estimación IEC 60268-16"; conviene
  "Estimación IEC 60268-16:2011 (ed. 4)".
