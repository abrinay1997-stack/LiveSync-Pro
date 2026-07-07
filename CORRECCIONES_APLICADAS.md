# Correcciones aplicadas — trazabilidad hallazgo → fix

Cierre del trabajo iniciado con las dos auditorías (`INFORME_AUDITORIA_CALCULOS.md`
y la adenda de ruteo §7) y verificado en `AUDITORIA_RECTIFICACION.md`. Cada
hallazgo se corrigió con su commit y su test. **145 tests en verde, typecheck y
build de producción limpios.**

## Red de seguridad (Fase 0)
`2f10267` — fixture de referencia congelado, suite golden (verdades físicas
externas) y snapshot de regresión. Cada fix posterior actualiza el snapshot en
su propio commit, con el motivo. Trazabilidad total.

## Errores críticos (Fase 1)

| Hallazgo | Fix | Efecto verificado |
|---|---|---|
| §2.1 Absorción ISO 9613-1 (T01 y h) | `3dbd489` | α@8kHz 12→105 dB/km (valor del estándar) |
| §2.2 Signo de directividad off-axis | `04d2136` | 90° pasaba de +20 dB a ≤0 y monótona |
| §2.5 Reflectividad de suelo + Room EQ | `632265b` | concreto R 0.05→0.95; EQ ya no corta nulls |
| §2.6/§3.2 Fase de filtros + coherencia | `b39faee` | contrafase pasa de "óptimo" a "critical" |
| §2.4 Delay de torres "focus point" | `82da5c4` | 100 m: 100→301.8 ms; igual en todos los motores |
| §3.1 Delay de sub doble compensación | `d20a361` | aplicar la recomendación da +6 dB (antes cancelaba) |
| §3.4 Ejes cruzados entre motores | `2495d35` | convención única {x:ancho, y:prof, z:alt} |
| §3.3 Rear rejection LF | `03928e4` | mide detrás del escenario, no la 1ª fila |
| §2.3 Métricas de sub fabricadas | `86a8a8c` | motor real conectado + end-fire (disparaba al revés) |

## Ruteo de sumas de SPL (Fase 2)

| Hallazgo | Fix | Efecto |
|---|---|---|
| §7 Ganancia de array (3 convenciones) | `cd3c6e7` | `splEngine`: una coherente (+6/dup) y una de programa (+3/dup) |
| §7 Suma no contempla todas las fuentes | `cd3c6e7` `9355825` | `systemLevelAtPoint` suma PA L/R + subs + torres + fills |
| C1 Ocupación calculada y descartada | `b05a752` | temp/humedad efectivas alimentan la física |
| §7.5 Headroom pico vs LEQ sin cresta | `b05a752` | headroom LEQ con factor de cresta (20.6→15.6 dB) |
| C2/C3 Capacidad con atajo y pico coherente | `b05a752` | usa absorción ISO real y nivel entregado |
| §7.3 Proxy de subs inventado (130×0.3) | `9355825` | dashboard usa la suma real del sistema |
| §7.4 Estéreo: un solo hang modelado | `ee7db6d` | dos hangs L/R (avg +2.8 dB, power alley físico) |
| §7.6 Signo de `subDistance` | `9ecd234` | convención única documentada + impulso corregido |
| C4 Promedio aritmético de dB | `78b07ea` | promedio energético (+1.4 a +6.6 dB en la referencia) |

## Consistencia y limpieza (Fase 3)

| Hallazgo | Fix |
|---|---|
| §3.7 Breaker 3φ con corriente 1φ | `eb722bf` (por fase, ~⅓) |
| §3.6 Inrush contradictorio (3 valores) | `eb722bf` (fuente única por topología) |
| §3.8 BOM torres con modelo del PA | `eb722bf` (usa el modelo real de la torre) |
| §3.9 Altura de caja 0.3 fija | `21bbe16` (real por modelo; grating lobe K1≠Kiva II) |
| §4.8 WLL de rigging = MBS | `416bb0e` (tonelaje = WLL; selección con margen 80%) |
| §3.5/§4.10 Worker y código muerto | `930566e` (eliminados) |
| §4.4 Frontfill: dos filosofías | `ddf12c7` (D2: sincronizado al main) |
| §7.1 Impulso solo torres[0] | `ddf12c7` (todas las torres) |
| §4.4 Heatmap 3D dB absolutos falsos | `ddf12c7` (D4: escala relativa al pico) |

## Modelos mejorados (Fase 4)

| Hallazgo | Fix | Efecto |
|---|---|---|
| §4.2 STI no era STI (2 versiones) | `b6aa12c` | método MTF IEC 60268-16; RT60=1s 0.22→0.57 |
| §4.7 Atenuación por público ~100× distinta | `9e6fec8` | un solo modelo en dB/m consistente |
| §4.1 Coupling ignora splay + nulos | `a777a46` | array curvado por splay, estable; hf −19.8→12.1 dB |
| §4.6 Crossover óptimo sesgado a graves | `8b62f8c` | ponderado por idoneidad de banda (70-110 Hz) |

## Pendiente (requiere herramientas externas del usuario — Fase 5)

- **Validación cruzada** contra MAPP/ArrayCalc/Soundvision en 3-4 puntos de
  medición (SPL ±3 dB, delay ±1 ms, rechazo cardioide ±3 dB). Requiere esas
  herramientas; no se puede hacer en este entorno.
- **`logica_calculos_completa.md`**: documenta las fórmulas originales (con los
  bugs). Actualizar para reflejar la implementación corregida.

## Decisiones de producto aplicadas
- **D1** (headroom LEQ, cresta 12 dB configurable) · **D2** (frontfill
  sincronizado al main) · **D3** (worker eliminado) · **D4** (heatmap 3D escala
  relativa) · **D5** (se exponen ganancia coherente y de programa) ·
  **D6** (alturas de caja de flagships verificadas).
