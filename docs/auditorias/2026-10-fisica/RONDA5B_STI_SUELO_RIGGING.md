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
| 2 | Resistividades de las clases de Nord2000 | Los 8 valores (A 12.5 … H 200 000 kPa·s/m²) **confirmados** (CNOSSOS-EU Tabla 2.5.a, Embleton 1983); tabla única de clases y sensibilidad documentada; sin cambio numérico | `nord2000Classes.test.ts` (6) |
| 3 | Rigging: CdG, motores y eslabones | Antes: reparto igual entre puntos, sin CdG ni eslabones. Ahora: sólido rígido 2D con la cadena real. 12 × K2 de referencia: CdG 0.486 m detrás / 1.748 m bajo la bisagra frontal; con puntos en 0 y 1.2 m, motores **484/484 → 576/392 kg**; eslabón bumper–caja 1: 840 kg debajo, trasero **1112 kg** | `arrayMechanics.test.ts` (13) |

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

---

## 2. Resistividades de las clases de suelo de Nord2000 — `utils/physics/groundReflection.ts`

### Fuentes

- Plovsing & Kragh, "Nord2000. Comprehensive Outdoor Sound Propagation Model. Part 1", DELTA AV 1849/00
  (2000, rev. 2006): origen de las 8 clases de impedancia (no se pudo leer el PDF; tampoco el AV 1106/07).
- **CNOSSOS-EU**, Directiva (UE) 2015/996, Anexo II, **Tabla 2.5.a**: reproduce las mismas clases A–H con
  12.5, 31.5, 80, 200, 500, 2000, 20 000 y 200 000 kPa·s/m² y el factor G = 1, 1, 1, 1, 0.7, 0.3, 0, 0
  (confirmado en reproducciones secundarias de la tabla; EUR-Lex bloqueado desde el entorno).
- Nord2000 en estudios de propagación: la lista {12.5, 31.5, 80, 200, 500, 2000, 20 000, 200 000} kPa·s/m²
  como clases de resistividad (p. ej. "Multi-input model uncertainty analysis for long-range wind farm noise
  predictions", arXiv 2205.13695, que atribuye la clasificación a Plovsing & Kragh 2000).
- Plovsing, "Test cases for railway noise — Nord2000" (DELTA / Agencia Danesa de Medio Ambiente, 2011):
  suelo con hierba = **clase D**.
- Embleton, Piercy & Daigle, JASA 74(4):1239–1244 (1983), resumen: nieve recién caída 10–30, **hierba
  150–300**, **asfalto maduro 30 000**, superficies más duras e impermeables 10⁵–10⁶ rayl cgs (= kPa·s/m²).
- Delany & Bazley (1970) y Attenborough et al., "Predicting Outdoor Sound" (2007): el modelo de impedancia
  ya implementado (sin cambios).

### Contraste

| Tipo (UI) | Clase | σ (kPa·s/m²) | Fuente que lo respalda | Estado |
|---|---|---|---|---|
| Césped | D | 200 | Valor de clase: CNOSSOS/Nord2000. Medida: Embleton 150–300. Hierba = D en los casos de prueba ferroviarios de Nord2000 | **Confirmado** |
| Césped compactado (festival) | E | 500 | Valor de clase: CNOSSOS/Nord2000 ("campo compactado, césped de parque") | **Valor confirmado**; la redacción exacta de la descripción, por verificar |
| Concreto / Asfalto | H | 200 000 | Valor de clase; Embleton: superficies duras e impermeables 10⁵–10⁶ | **Confirmado** para hormigón y asfalto denso. Asfalto envejecido y poroso ≈ 30 000 (entre G y H) |
| Arena | D | 200 | Kozeny–Carman (grano 0.3 mm, φ = 0.4 → 204) | **Estimación** declarada (Nord2000 no tabula la arena) |
| Madera / moqueta | G | 20 000 | Superficie dura / soporte rígido | **Estimación** declarada |
| Público | A desde 354 Hz; suelo de debajo hasta 177 Hz | 12.5 / σ del suelo | Ronda 4B (LOW-4): difracción alrededor de las personas en graves; dispersión de la reflexión especular en agudos (Sessler & West 1964; Schultz & Watters 1964) | **Estimación** declarada (se mantiene) |

**Antes → después.** Sin cambio numérico: los valores ya eran los de la norma. Cambia la estructura y la
procedencia:
- tabla única `NORD2000_CLASS_FLOW_RESISTIVITY_KPA` (A–H); cada tipo de suelo toma su σ de su clase (antes
  el número se repetía en cada entrada y podía desalinearse de la clase declarada);
- cita completa: Plovsing & Kragh (AV 1849/00), CNOSSOS-EU Tabla 2.5.a, Embleton 1983 con sus rangos y el
  caso de prueba de Nord2000 para hierba;
- textos de procedencia que ve el usuario (`ground.source`): hierba con su medida, hormigón con el rango
  de Embleton y la nota del asfalto poroso, arena "Nord2000 no tabula la arena".

**Sensibilidad** (fuente a 6 m, oyente a 1.7 m, `scripts/ronda5b_ground_classes.ts`):

| Distancia | Rígido | H | G | F | E | D | C |
|---|---|---|---|---|---|---|---|
| 5 m | −11.00 dB (66 Hz) | −11.00 | −10.98 | −10.85 | −10.61 | −10.25 | −9.63 |
| 10 m | −17.23 (99 Hz) | −17.20 | −17.10 | −16.56 | −15.56 | −14.28 | −12.36 |
| 30 m | −33.34 (258 Hz) | −32.37 | −29.57 (256 Hz) | −21.90 | −15.49 (236 Hz) | −11.34 (218 Hz) | −7.97 (189 Hz) |

Una clase de error en el suelo blando (C frente a D) mueve el primer nulo a 30 m unos 3.4 dB y 30 Hz; en
suelos duros (G frente a H) solo cambia la profundidad del nulo, que la turbulencia rellena en la práctica.

### Revisión de "público" y "césped compactado"

- **Público (LOW-4).** Se mantiene: por debajo de ~177 Hz la longitud de onda (≥ 1.9 m) supera el tamaño de
  las personas y manda el suelo de debajo; por encima de ~354 Hz la clase A representa el bloqueo de la
  reflexión rasante. Es la parte más incierta del modelo: un público denso es una capa rugosa a esas
  longitudes de onda y la reflexión pasa a ser incoherente; una suma en energía (|Q|²) por encima de
  ~1 kHz sería más fiel que el Q coherente de un suelo poroso liso. No hay una medida publicada que fije σ
  para un público de pie: queda como estimación declarada (la UI ya lo marca).
- **Césped compactado (clase E).** El valor 500 coincide con la clase E de Nord2000/CNOSSOS. Que un recinto
  de festival pisado sea E y no F (2000, "suelo compactado denso, camino de grava") depende del estado del
  terreno: en un aparcamiento o camino de grava conviene F. Se documenta en el informe; no hay opción F en
  la UI.

### Límites y pendientes del suelo

- Por verificar con el texto de Nord2000/CNOSSOS: la redacción exacta de las descripciones de las clases
  (sobre todo C y D, que se reparten "césped" y "pradera").
- Arena, madera, moqueta y público siguen siendo estimaciones.
- UI (fuera de alcance): separar "Concreto" (H) y "Asfalto poroso/envejecido" (G); añadir "Grava / suelo
  compactado denso" (F) y "Suelo suelto / césped blando" (C).

---

## 3. Rigging: centro de gravedad, motores y eslabones — `utils/physics/rigging.ts`

### Antes

- `loadPerPoint = √((W·1.25)² + F_viento²)/n`: el peso se repartía a partes iguales entre los puntos.
- Sin centro de gravedad (CdG), sin el efecto del ángulo de sitio ni de la curvatura en J, sin pickpoint y
  sin la carga de los eslabones entre cajas (la propia cabecera de `calculateRiggingVectors` lo declaraba).

### Después: `calculateArrayMechanics` (sólido rígido plano)

- **Geometría:** la cadena real de `computeLineArrayChain` (arrayGeometry.ts, misma que la acústica),
  con la bisagra frontal superior de la caja 1 en el origen; paso = alto frontal de la hoja técnica
  (`dimensionsMm.heightFront`, K2 0.354 m) y fondo `dimensionsMm.depth` (K2 0.400 m).
- **CdG:** de cada caja en el centro de su sección lateral h × d (**estimación**: las fichas no publican el
  CdG; ArrayCalc y Soundvision usan el medido); bumper y cableado en su punto (por defecto d/2 detrás de la
  bisagra, sobre el plano superior de la caja 1).
- **Pickpoint único:** el sólido gira hasta que el CdG queda en la vertical del punto; para el sitio pedido
  θ₀, x* = −Y_G/cos θ₀ detrás de la bisagra frontal.
- **Dos motores verticales** (si se conocen los puntos del bumper, `AppState.bumperPickPointsM`):
  F_t = W·(Y_G − Y_d)/(Y_t − Y_d), F_d = W − F_t, con factor dinámico 1.25 (el mismo de la carga por punto).
  Si un motor sale negativo, el array no mantiene el sitio con cadenas verticales: aviso y estado crítico.
  El motor más cargado se compara con la capacidad por punto (antes solo la media).
- **Eslabones:** eslabón k (k = 0 es bumper–caja 1) con las cajas k…N−1 debajo; momentos respecto del
  pasador frontal: T = W_b·(H_k,y − Y_b)/d_r (+ tracción, − compresión) y F_pasador = (0, W_b) + T·u(θ_k).
  Por lado = mitad. Con WLL de la ficha (`linkWllKgPerSide`, `linkWllSafetyFactor`) se informa la utilización
  y el factor logrado; el catálogo no los trae: resultado marcado como estimación.
- **Motor (index.ts):** `riggingAnalysis.arrayMechanics` con el resultado (o `null` si el modelo no tiene
  fondo publicado, p. ej. Kara II); avisos `ARRAY:` solo si hay un problema (motor sin carga, motor por
  encima de la capacidad, eslabón sobrecargado o trasero en compresión). El proyecto de referencia no
  recibe avisos nuevos y `loadPerPoint` no cambia (484 kg sin viento).

### Referencias

- Estática del sólido rígido en el plano, ΣF = 0 y ΣM = 0: Beer & Johnston, *Vector Mechanics for Engineers:
  Statics*, cap. 4.
- Geometría de la cadena: Ureda, JAES 52(5) (2004); Urban, Heil & Bauman, JAES 51(10) (2003) (ya en
  arrayGeometry.ts).
- Guías de rigging de fabricantes (L-Acoustics, d&b ArrayCalc; el manual de rigging de la serie V de d&b
  cita DIN EN ISO 12100 y BGV C1 y exige suspensión secundaria independiente): solo como verificación de
  método (CdG → reparto entre puntos y tablas de carga por configuración). No se copió texto ni datos.
- Factores de seguridad: EN 17206 y DGUV V17/V18 (antes BGV C1). **No se pudieron leer**; las fuentes
  secundarias encontradas dan cifras dispares (5:1 a 10:1 según el elemento y la jurisdicción). Por eso el
  factor exigido para los eslabones no se fija en el código: se informa la carga y, si se da el WLL de la
  ficha, la utilización y el factor logrado. El bridle sigue con su SF 5/7/10 elegido por el usuario.

### Casos resueltos (tests)

**A mano** (2 cajas de 50 kg, h 0.4 m, d 0.5 m, sitio 0°, splay 10°, motores en 0 y 0.5 m; aritmética
completa en el comentario del test):

| Magnitud | Valor |
|---|---|
| CdG (y, z) | (−0.265466, −0.376775) m |
| Pickpoint único | 0.265466 m detrás de la bisagra frontal |
| Motor delantero / trasero | 46.907 / 53.093 kg |
| Eslabón bumper–caja 1 (100 kg debajo) | trasero 53.093 kg, pasador 46.907 kg |
| Eslabón caja 1–caja 2 (50 kg debajo) | trasero 28.093 kg, pasador 22.860 kg (vertical 22.334) |

**12 × K2 del proyecto de referencia** (56 kg, splays 1,1,2,2,3,3,4,4,5,5,6 con 1° de sitio, bumper 100 kg +
cable 2.4 kg, factor dinámico 1.25), igual a la referencia independiente en Python a 1e-6
(`scripts/ronda5b_rigging_ref.py`: polígonos girados con matrices de rotación, centroide por la fórmula del
polígono y sistemas lineales con momentos respecto del origen):

| Magnitud | Antes | Después |
|---|---|---|
| CdG | — | 0.486 m detrás y 1.748 m por debajo de la bisagra frontal de la caja 1 |
| Pickpoint único para 1° de sitio | — | 0.486 m detrás de la bisagra frontal |
| Motores en 0 y 1.2 m | 484 / 484 kg (reparto igual) | **575.8 / 392.2 kg** |
| Motores en 0 y 0.4 m | 484 / 484 kg | **delantero negativo**: el CdG queda detrás del punto trasero (aviso "MOTOR DELANTERO SIN CARGA") |
| Eslabón bumper–caja 1 | — | 840 kg debajo; trasero **1112.5 kg** (tracción, 556 kg por lado), pasador 273 kg a compresión |
| Eslabón caja 11–caja 12 | — | trasero 46.5 kg, pasador 42.4 kg |

En un J tan curvado el CdG de las cajas de debajo queda **detrás** del eslabón trasero (0.53 m frente a
0.40 m): ese eslabón lleva más que todo el peso colgado (×1.32) y el pasador frontal trabaja a compresión.
Es la razón física de que los fabricantes publiquen tablas de carga por configuración y no solo por número
de cajas.

### Límites (declarados en `assumptions` del resultado)

- Modelo plano de sólido rígido: sin torsión lateral ni cajas desalineadas, sin dinámica ni oscilación,
  sin elongación ni holgura de los eslabones (el ángulo real puede abrirse algo bajo carga).
- CdG de caja supuesto en el centro de su sección; CdG del bumper supuesto a d/2; masa del bumper de
  `SAFETY_CONSTANTS` (100/45 kg, valor heredado sin fuente de fabricante).
- Eslabón trasero a d_r = d detrás del pasador y paralelo a la cara: la posición real del herraje cambia
  T en proporción 1/d_r.
- Sin viento en el reparto entre motores (el viento sigue en la carga por punto y en el bridle).
- Sin geometría del bumper en el estado no se calcula el reparto (no se inventa); falta la UI para
  introducir los puntos.

### Cambios de UI que hacen falta (los integra el coordinador)

- Panel de rigging (`ResultsVisualizer.tsx`) y PDF: mostrar `riggingAnalysis.arrayMechanics`:
  - "CdG: X m detrás / Z m bajo la bisagra frontal de la caja 1" y "Pickpoint único: x* m" (rótulo
    "estimación, sólido rígido 2D").
  - Tabla de eslabones (al menos el superior y el más cargado): carga debajo, trasero (tracción/compresión),
    pasador, por lado; utilización y SF si hay WLL.
  - Motores delantero/trasero si se dieron los puntos.
  - `assumptions` como nota al pie.
- Configuración (`EnvironmentalControls.tsx` o la sección de rigging): campos opcionales "punto delantero"
  y "punto trasero" del bumper (m detrás de la bisagra frontal) → `AppState.bumperPickPointsM`; solo con
  2 puntos por array.
- Opcional en el catálogo: `linkWllKgPerSide` y `linkWllSafetyFactor` por modelo, con su fuente.
