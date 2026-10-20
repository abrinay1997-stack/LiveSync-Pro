# ¿Qué tan precisos son los cálculos de LiveSync Pro?

Fecha: 2026-10-20. Basado en la auditoría verificada numéricamente (`docs/auditorias/2026-10-fisica/`,
correcciones 1–43 y 5B-1…5B-3, 543 pruebas automáticas). Para el dueño y para no afirmar en público más de lo demostrado.

## La respuesta corta

La precisión de un software de predicción se mide en **tres niveles**, y estamos en puntos distintos de cada uno:

| Nivel | Pregunta | Estado |
|---|---|---|
| **1. Matemática** | ¿El programa calcula *exactamente* lo que dice la fórmula? | ✅ **Verificado.** Cada fórmula auditada se recalculó con un programa independiente; las diferencias son de milésimas a centésimas de dB. |
| **2. Física** | ¿Es la fórmula correcta, con la norma o el paper adecuado, los signos, las unidades y los logaritmos bien puestos? | ✅ **Corregido y referenciado.** La auditoría encontró 2 errores críticos, 9 altos y una docena de medios; los 39 están corregidos y cada fórmula cita su fuente. |
| **3. Realidad** | ¿Coincide la predicción con lo que mide un micrófono en un evento real? | ⚠️ **Aún no validado.** Nunca se ha contrastado con mediciones de campo ni con ArrayCalc o Soundvision para el mismo sistema. Es el paso que falta para hablar de "precisión exacta". |

**En una frase:** la matemática es exacta y la física está bien planteada, pero hasta medir no podemos afirmar con
números cuánto se parece la predicción a la realidad. Y en line arrays nos falta el ingrediente que más pesa: los
datos medidos de directividad de cada caja.

## Nivel 1 — Matemática (exactitud de la implementación)

| Qué se comprobó | Contra qué | Diferencia |
|---|---|---|
| Absorción del aire (ISO 9613-1) | Implementación independiente de la fórmula exacta | **0,001 dB/km** (a 8 kHz, la tabla de la norma usa la frecuencia exacta de banda: 1,5 %) |
| Ponderación A | Tabla 3 de IEC 61672-1, 10 Hz–20 kHz | **≤ 0,10 dB** |
| Suma de las cajas del arreglo (coupling) | Programa independiente en Python + fuerza bruta a 20 km | **≤ 0,004 dB** |
| Suma de línea caja a caja | Suma exacta con la misma discretización | **< 0,005 dB** |
| Reflexión de suelo (función de Faddeeva) | `scipy.special.wofz`, 20 022 puntos | error relativo **3,2·10⁻⁵** |
| Coeficiente de onda esférica Q | Solución exacta de imagen compleja (Di & Gilbert, 1993) | **≤ 0,07 dB** |
| Panel de análisis (mín./máx./prom./cobertura) | Recalculado desde cero en Python | Idéntico (109,74 / 125,25 / 116,19 dB(A)) |
| Factor Q de Molloy | Casos de libro (180°×180° → Q = 2) | Exacto |

**Aritmética:** doble precisión IEEE-754 (15–16 cifras significativas). El redondeo no influye en ningún resultado.

**Discretización** (el único error numérico apreciable, medido y documentado):
- Bandas de 1/3 de octava calculadas con 5 subfrecuencias. Frente a la integral densa: ≤ 0,06 dB en el eje,
  ≤ 0,02 dB en el nivel de banda ancha, pero **hasta 3 dB por banda** cerca del arreglo y fuera de su eje.
  Existe un modo preciso (subfrecuencias adaptativas, error ≤ 0,56 dB p95), unas 8 veces más lento.
- Mapa 3D: nodos exactos más corrección interpolada; error p95 0,26 dB, máximo 1,85 dB bajo los arreglos.

## Nivel 2 — Física (fórmulas correctas y bien aplicadas)

**Lo que estaba mal y ya no** (impacto en el proyecto de referencia antes de corregir):
- **Signo del splay** (CRÍTICO): las primeras filas salían de 11 a 17 dB más bajas de lo real.
- **Cables eléctricos** (CRÍTICO): dimensionados solo por caída de tensión. 125 A en un cable de 6 mm², con riesgo
  de incendio. Ahora por ampacidad IEC 60364-5-52, conductor de tierra y neutro con armónicos.
- **Consumo de amplificadores** 8 veces exagerado (368 kW en lugar de 45–55 kW). Ahora a 1/8 de potencia.
- **Fórmula de suma coherente**: 20·log(1+cos φ) en lugar de 10·log(2+2cos φ), con hasta 11,7 dB de error.
- **Logaritmos**: compresión de la bobina con 10·log en lugar de 20·log (1,8 frente a 3,6 dB); promedios
  aritméticos de dB y de fases (ahora promedio energético y media circular).
- **RT60** sin público ni aire: 12,4 s en lugar de unos 1,6 s, lo que hundía el STI y disparaba la EQ.
- **Delay sub↔main** ignoraba la geometría: 0 ms en lugar de 7,2 ms (−6,7 dB a 80 Hz).
- **Trim de torres** comparaba niveles en sitios distintos: −24 dB en lugar de ≈ −0,5 dB.
- **Mapas** con nivel de pico frente a un objetivo LEQ (20 dB optimistas), resultados fabricados con
  `Math.random()`, pies tratados como metros, y geometría de la cadena sin el retroceso en profundidad.

**Base científica actual por área:**

| Área | Modelo y referencia | Confianza |
|---|---|---|
| Absorción del aire | ISO 9613-1 (fórmula exacta) | **Alta** |
| Velocidad del sonido y delays | Cramer (1993); viento uniforme por trayecto; geometría real | **Alta** |
| Suma de fuentes e interferencia | Suma compleja de presiones (superposición) | **Alta** |
| Ponderación y niveles LAeq | IEC 61672-1; factor de cresta 12 dB (supuesto declarado) | **Alta** (el factor de cresta es una estimación) |
| Reflexión de suelo | Chien–Soroka + Delany–Bazley, clases Nord2000 (A–H confirmadas con CNOSSOS-EU y Embleton, ronda 5B) | **Media-alta** (arena, madera y moqueta estimadas; público como estimación declarada) |
| Acústica de sala | Eyring/Sabine con público y aire, modos con Schroeder, STI IEC 60268-16 ed. 4 (cotejado con la implementación publicada pyrato a 1e-6, ronda 5B) | **Media** (modelo estadístico, sin geometría 3D ni trazado de rayos) |
| Eléctrica | IEC 60364-5-52/54, Anexo E | **Alta** en la norma; **media** donde falta el consumo medido del amplificador |
| Rigging y viento | EN 1991-1-4, estática de brida; centro de gravedad, pickpoint, reparto entre motores y carga por eslabón (sólido rígido 2D, ronda 5B) | **Media** (área real en 11 modelos; CdG de caja supuesto; sin WLL de eslabón ni factores EN 17206/DGUV del fabricante) |
| **Line arrays (SPL y cobertura)** | Directividad por caja: pistón lineal + ensanche de Keele con **coberturas nominales** | **Media**: es el mayor límite frente a ArrayCalc o Soundvision |
| Subgraves | Suma compleja + fuentes imagen (SBIR); cardioide y end-fire con su geometría, retardos y polaridad (ronda 5A); delay sub↔main del end-fire desde su centro acústico equivalente | **Media** (monopolos; paso entre cajas supuesto: el proyecto no guarda la geometría real) |

Las verificaciones de rigging y eléctrica son de **asistencia**: la responsabilidad final es de un técnico
certificado (consta en los Términos).

## Nivel 3 — Realidad: qué falta para "precisión exacta"

Ningún software de predicción es exacto frente a un evento real: viento con gradientes, temperatura que cambia,
público, ganancias reales, unidades de fabricación. Lo que distingue a las herramientas de referencia es que usan
**datos medidos** de cada caja y están **validadas contra mediciones**. Nuestro camino, por orden de impacto:

1. **Datos medidos de directividad** (balones complejos tipo GLL/CLF por caja, magnitud y fase, en resolución fina).
   Es el mayor salto en line arrays; hoy usamos coberturas nominales de catálogo.
2. **Comparación con ArrayCalc y Soundvision**: el mismo sistema en ambas herramientas, comparando por bandas y por
   punto. Requiere que alguien con esas herramientas exporte sus predicciones.
3. **Campaña de medición en campo**: un evento real con micrófono calibrado (Smaart o similar) en puntos conocidos,
   y publicar el error (mediana y percentil 95). Pocos lo publican: sería un diferenciador.
4. **Cerrar los pendientes conocidos**: texto oficial de IEC 60268-16 (espectro en 250/500 Hz) y espectro de la
   ed. 5, inclinación de las torres, WLL de eslabón y factores de seguridad del fabricante, disposiciones de subs
   del DXF y del gráfico polar iguales a la configurada. (Cerrados en la ronda 5: cardioide de subs en
   `splEngine`, trim de torres por bandas, falso "grating lobes CRÍTICO" en K2, latencia del end-fire en la
   alineación sub↔main, tablas del STI cotejadas con una implementación publicada, resistividades Nord2000,
   centro de gravedad y cargas por eslabón como estimación 2D.)

## Sensibilidad útil para el usuario (calculada)

- **Temperatura y delays**: c ≈ 331,3 + 0,606·T m/s ⇒ 0,18 % por °C. A 60 m (≈ 175 ms), **1 °C de error ≈ 0,3 ms**.
  Por eso pedimos la temperatura medida en el lugar.
- **Viento**: 5 m/s a lo largo del trayecto cambia c un 1,5 % ⇒ ≈ 2,5 ms en 175 ms (lo modelamos si se introduce
  el viento y el azimut del escenario).

## Qué podemos decir en público (y qué no)

- ✅ "Cada fórmula cita su norma o paper y está verificada numéricamente con pruebas automáticas."
- ✅ "Absorción del aire según ISO 9613-1, STI según IEC 60268-16, eléctrica según IEC 60364."
- ❌ "Más preciso que ArrayCalc, Soundvision o EASE": no, hasta validarlo con datos medidos y mediciones.
