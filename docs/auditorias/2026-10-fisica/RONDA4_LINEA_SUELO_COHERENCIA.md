# Ronda 4 (2026-10-18): suma de línea, reflexión de suelo y coherencia del análisis unificado

Base: `INFORME.md` de esta carpeta, apartado "Siguen abiertos". Cada corrección va en su propio
commit con referencia en el código, un test numérico y, si cambia el proyecto de referencia
(`tests/fixtures/referenceProject.ts`: 12 × K2 estéreo a 6 m, splays 1,1,2,2,3,3,4,4,5,5,6,
12 × KS28 omni, 2 torres de 8 × Kara II a 60 m, objetivo 105 dB LEQ a 30 m), la actualización del
snapshot de regresión. Scripts reproducibles en `scripts/ronda4_*` (`npx tsx …` o `python3 -I …`).

| # | Hallazgo | Antes → después | Test |
|---|---|---|---|
| 1 | Signo de θ en `calculateFrequencyDependentCoupling` (ronda 3C) | No estaba invertido en módulo (dos inversiones compensadas, Δ < 1e-13 dB). Unificado con `computeLineArrayChain` + `elementDirectivity`: lf 14.36 → **14.60 dB**, hf 12.01 → **5.86 dB** | `frequencyCoupling.test.ts` (+3, 2 actualizados) |

---

## 1. Signo de θ en `calculateFrequencyDependentCoupling` y unificación con la cadena y la directividad

**Pregunta (ronda 3C).** La fase usaba k·(z·sin θ + y·cos θ), es decir, la dirección
û = (y: cos θ, z: +sin θ), que apunta hacia ARRIBA para θ > 0, mientras `index.ts` pasa
θ = atan((paHeight − 1.7)/d) > 0 para un oyente POR DEBAJO del array.

**Demostración numérica (`scripts/ronda4_theta_sign.ts`).** La cadena antigua además curvaba la J
hacia el público (y += h·sin a), cuando el pivote frontal la hace retroceder (arrayGeometry:
u(θ) = (−sin θ, −cos θ)). Con cajas omnidireccionales solo importa |Σ e^{jφ_i}| y

  φ_antiguo,i = k·(−y_i·cos θ + z_i·sin θ) = −k·(y_i·cos θ − z_i·sin θ) = −φ_real,i,

con y_i ≤ 0 en la cadena real y û_real = (cos θ, −sin θ) hacia abajo. Como |Σe^{−jφ}| = |Σe^{jφ}|,
las dos inversiones se compensan exactamente:

| f (θ = 8.16°, proyecto de referencia) | Fórmula antigua | Cadena real, oyente abajo | Cadena real, oyente arriba (corrigiendo solo una inversión) |
|---|---|---|---|
| 1 kHz | 14.3600 dB | 14.3600 dB (Δ 4e-15) | 2.90 dB |
| 4 kHz | 7.9152 dB | 7.9152 dB (Δ 2e-14) | 6.40 dB |
| 8 kHz | 12.0119 dB | 12.0119 dB (Δ 4e-15) | 9.32 dB |

**Conclusión:** el signo NO estaba invertido en el resultado. Pero el modelo tenía otros cuatro
defectos, y se sustituye:

1. Usaba las bisagras y no los centros de cara (la diferencia (h/2)·[u(θ_i) − u(θ_0)] llega a 0.1 m
   en profundidad entre la caja superior y la inferior; a 8 kHz, λ = 4.3 cm).
2. Cajas omnidireccionales: a 8 kHz sumaban con el mismo peso cajas que apuntan 30° lejos del oyente.
3. Promediaba |AF| (amplitud) en 3 frecuencias, no |AF|² (potencia).
4. Con λ > 4h devolvía 20·log10 N sin calcular (heurística).

**Después (`coupling.ts`).**

  G(θ, f_c) = 10·log10( (1/5)·Σ_j |Σ_i D_i(−θ + θ_i, f_c)·e^{j·k_j·(û·C_i)}|² ),  û = (cos θ, −sin θ)

- C_i: centros de cara de `computeLineArrayChain` (Ureda, JAES 52(5), 2004).
- D_i: directividad vertical del elemento (`elementDirectivityDb`, línea de altura h con transición
  a la guía de onda; Olson 1957; Urban, Heil & Bauman, JAES 51(10), 2003), con la cobertura vertical
  del modelo (`options.nominalVerticalDeg`, que `index.ts` toma de `paModelData.verticalDispersion`).
- 5 subfrecuencias de la banda de 1/3 de octava (IEC 61260-1), definidas una sola vez en el nuevo
  `thirdOctave.ts` (lo reutilizan `bandHeatmap.ts` y, desde la corrección 2, `splEngine.ts`).
- θ > 0 = oyente por debajo, documentado en la firma.

**Antes → después.**

| Caso | Antes | Después |
|---|---|---|
| Proyecto de referencia, 1 kHz (`lfCouplingGain`) | 14.36 dB | **14.60 dB** |
| Proyecto de referencia, 8 kHz (`hfCouplingGain`) | 12.01 dB | **5.86 dB** (≈ 2 cajas eficaces: a 8 kHz cada K2 cubre 10° y las vecinas del oyente están a 1–4° de su eje con fases distintas) |
| `maxTheoreticalSPL` / `powerAlleySPL` | 161.4 / 164.4 dB | 161.6 / 164.6 dB |
| J de 12 cajas, splay constante 5°, 8 kHz: 20° abajo / 20° arriba | (simetría casi nula sin directividad) | 2.21 / −13.44 dB |
| Array recto, 63 Hz, 8° | 21.58 dB (atajo 20·log10 N) | 21.42 dB (factor de array discreto exacto) |

Comprobación independiente: `scripts/ronda4_coupling_ref.py` (Python, cadena por la forma del
ángulo medio, directividad reescrita): 14.6007 / 5.8632 dB, idéntico al código.

**Tests.** `frequencyCoupling.test.ts`: el caso de 63 Hz pasa de exigir 20·log10 N (heurística) a
la forma cerrada |sin(N·x)/sin x| promediada en banda (21.42 dB); el de eje de un array recto pasa
a exigir 20·log10 N con 6 decimales; nuevos: signo (J que radia hacia abajo, 2.207 / −13.437 dB),
demostración de la compensación (Δ < 1e-9 dB) y proyecto de referencia (14.6007 / 5.8632 dB).
Snapshot de regresión: `lfCouplingGain` 14.4 → 14.6, `hfCouplingGain` 12.0 → 5.9,
`maxTheoreticalSPL` 161.4 → 161.6, `powerAlleySPL` 164.4 → 164.6.

**Límites y pendientes.**
- Es una ganancia de CAMPO LEJANO del array (r ≫ L²f/2c, > 200 m para 4.2 m a 8 kHz): describe el
  patrón, no el nivel a 30 m. El nivel en puntos concretos lo dan la suma por bandas (corrección 2)
  y el mapa (`bandHeatmap.ts`).
- El aviso "EFICIENCIA HF BAJA" compara con 20·log10 N, que solo es el techo de un array recto en
  eje; en un J-array a 8 kHz es normal que pocas cajas sumen hacia cada oyente. Ya saltaba antes
  (33 %, ahora 16 %); conviene reformularlo contra el patrón de diseño, no contra N.
- Plano vertical del eje, cajas idénticas sin respuesta en frecuencia propia ni filtros, sin site
  angle distinto de `splays[0]`.
