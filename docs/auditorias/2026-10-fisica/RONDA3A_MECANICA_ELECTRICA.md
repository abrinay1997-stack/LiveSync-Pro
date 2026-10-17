## Ronda 3A: mecánica, electricidad y salidas fabricadas (2026-10-17)

Continúa las correcciones de `INFORME.md` (tabla "Prioritized findings"). Cada corrección va en
su propio commit, con la referencia normativa en el código y un test con valor numérico de
referencia calculado de forma independiente (a mano, en el comentario del test).

| # | Sev | Corrección | file (tras el fix) | Antes → después | Test |
|---|---|---|---|---|---|
| 1 | HIGH | Viento sobre el array y estática del bridle | `rigging.ts` (`calculateWindForce`, `speakerFrontAreaM2`, `calculateRiggingVectors`), `index.ts` (logística), `constants.ts` (`dimensionsMm`), `types.ts` | 12 × K2 a 15 m/s: viento **35 → 146.7 kg**; pata del bridle (1000 kg, θ = 30°) **580 → 724 kg** | `windRigging.test.ts` (16) |

### 1. Viento por modelo (EN 1991-1-4) y estática plana del bridle (HIGH)

**Antes.**
- El área de viento era de 0.15 m² por caja, fija y sin fuente (`index.ts`).
- La presión se calculaba como q = 0.613·v², con c_f = 1.4 "conservador" sin referencia.
- El viento se sumaba a la tensión de la pata en cuadratura: T = √(T_g² + (F/2)²). Esa expresión
  no sale del equilibrio del nudo y queda del lado inseguro.
- El `safetyFactor` del bridle no se usaba.
- La carga por punto ignoraba el viento.
- Había viento también en interior.

**Después.**
- **Área de referencia:** A_ref = N × ancho × alto frontal de la hoja técnica. Hay un campo nuevo,
  `SpeakerModel.dimensionsMm`, con la fuente citada en cada entrada. Se rellenó solo donde había
  dato publicado del fabricante: L-Acoustics K1, K2 y K3; d&b GSL8, KSL8, J8, V8 e Y8; Meyer
  PANTHER y LEOPARD; JBL VTX A12.
- **Modelos sin dato:** se usa un respaldo conservador por tipo (`FALLBACK_FRONT_AREA_M2`). Para
  line array grande son 0.60 m², por encima de la mayor cara documentada (K1, 0.588 m²); para
  medio o compacto, 0.40 m² (por encima de K3, 0.339 m²). En ese caso se emite el aviso
  "ÁREA DE VIENTO ESTIMADA", que se ve en la UI y en el PDF.
- **Fuerza:** F = c_s c_d · c_f · q · A_ref (EN 1991-1-4:2005 ec. 5.3), con q = ½ρv² (ec. 4.10),
  ρ = 1.25 kg/m³ (§4.5, nota 2) y c_s c_d = 1 (§6.2(1)a). Se toma **c_f = 1.80** de §7.4.3,
  ec. 7.7: es el valor normativo para carteles separados del suelo más de h/4, es decir, un
  cuerpo plano elevado con la cara normal al viento.
- **Estática plana del nudo, con viento en el plano del bridle (caso más desfavorable):**
  - T₁ = W/(2cosθ) + H/(2sinθ)
  - T₂ = W/(2cosθ) − H/(2sinθ)
  - Si T₂ ≤ 0 se marca "PATA FLOJA" y el estado pasa a crítico; T₁ se toma como
    max(T₁, √(W² + H²)).
  - Si el viento es normal al plano del bridle, la tensión es √(W² + H²)/(2cosθ), siempre menor
    que T₁.
- **Factor de seguridad:** cada pata debe cumplir MBS ≥ T₁ × SF (5, 7 o 10), además de
  WLL ≥ T₁/0.8. El resultado informa el componente, la MBS exigida y el SF real.
- **Carga por punto:** |R| = √((W·1.25)² + F²)/n, porque la cadena se alinea con la resultante.
- **Interior:** viento 0.
- **Avisos:** los del bridle y el de la hipótesis de ráfaga pasan a `riggingAnalysis.warnings`
  (UI y PDF).
- **Referencia científica en la UI** (`ScientificReference.tsx`): "15 m/s ≈ 170 Pa" (erróneo)
  pasa a 141 Pa, con la fórmula y la norma.

**Números de referencia, calculados a mano en el test:**

| Caso | Antes | Después |
|---|---|---|
| q(15 m/s) | 137.9 Pa (ρ = 1.226) | **140.625 Pa** (ρ = 1.25) |
| Área frontal de 12 × K2 | 1.80 m² | **5.684 m²** (12 × 1.338 × 0.354) |
| Viento sobre 12 × K2 a 15 m/s | 35.4 kg | **146.7 kg** (c_f = 1.80). Con las hipótesis de la auditoría (c_f = 1.4, 0.47 m²/caja) se reproducen sus 111.0 kg |
| Pata del bridle: 1000 kg, θ = 30°, H de la auditoría (111 kg) | 580.0 kg | **688.4 kg** (valor de la auditoría) |
| Pata del bridle con c_f = 1.80 (H = 146.7 kg) | 582 kg | **724.1 kg**; sotavento 430.6 kg |
| Carga por punto, proyecto de referencia (12 × K2, 2 puntos) con 15 m/s | 484 kg | **490 kg** |
| SF 10:1 con T = 1500 kg | eslinga 2T (SF ignorado) | **eslinga 4T** (MBS ≥ 15000 kg) |

**Por qué 146.7 kg y no 111 kg.** La cifra de la auditoría usaba el c_f = 1.4 heredado, que no
tiene fuente. Con el c_f normativo de 1.80 la fuerza sube un 29 %, del lado seguro. El test
fija los dos valores, y también reproduce los 111 kg con las hipótesis de la auditoría.

**Límites:**
- La velocidad introducida se trata como la **ráfaga de diseño** a la altura del array. Si es la
  media de 10 min, la presión pico real es 1.7–2.4 veces mayor (EN 1991-1-4 ec. 4.8). Se avisa
  en la UI.
- No se incluyen el área del bumper ni la del cableado.
- Se ignora la reducción por la curvatura del array, lo que es conservador.
- No se resuelve el centro de gravedad del array ni las cargas de los motores delantero y
  trasero (pull-back).
- No se modela la oscilación dinámica.

**Pendientes:**
- Afinar c_f con EN 1991-1-4 §7.6, ec. 7.9: c_f = c_f,0·ψ_r·ψ_λ, con el d/b real de cada caja
  (0.3–0.6, Fig. 7.23) y la esbeltez del array (Fig. 7.36). No se pudo leer el original desde el
  entorno de agentes.
- Añadir dimensiones del resto del catálogo, empezando por Kara II, Kiva II, LEO-M, LYON y E15:
  no se encontró la hoja técnica primaria, o el orden de las cotas era ambiguo.
- Las cotas se tomaron de las páginas y especificaciones de los fabricantes a través de
  resultados de búsqueda; el acceso directo a los PDF estaba bloqueado. Hay que verificarlas
  contra el PDF de cada hoja técnica.
- Viento sobre torres de delay y outfills: hoy solo se calcula para el array principal.
- La UI de configuración del bridle no existe: `bridleConfig` solo llega por proyectos guardados
  o por la API.
