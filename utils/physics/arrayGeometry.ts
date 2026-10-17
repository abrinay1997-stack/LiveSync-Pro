/**
 * ARRAYGEOMETRY.TS — Geometría de la cadena de un line array (auditoría física
 * 2026-10, MED index.ts:229-275).
 *
 * Antes, buildArrayElements colocaba la caja i en z = top − i·h·cos(θ_i), con
 * y = 0 para todas: cada caja se proyectaba con el ángulo de SU propia
 * inclinación sobre toda la altura acumulada y no había desplazamiento en
 * profundidad. En el arreglo de referencia de la auditoría (12 × K2, h = 0.35 m,
 * splays 1,1,2,2,3,3,4,4,5,5,6) la caja inferior quedaba 0.54 m demasiado alta
 * y le faltaban 0.95 m de retroceso: a 8 kHz (λ = 4.3 cm) la fase relativa de
 * los elementos no tenía sentido.
 *
 * Modelo (cuerpo rígido articulado por delante, como los line arrays modernos,
 * cuyos herrajes frontales hacen de pivote y el ángulo se fija detrás):
 *   θ_i = Σ_{k≤i} s_k            ángulo de la caja i bajo la horizontal (°).
 *                                 s_0 es el ángulo bumper→caja 1 (sitio), igual
 *                                 que en coupling.calculateAngles.
 *   u(θ) = (−sin θ, −cos θ)       dirección de la cara frontal, de arriba abajo,
 *                                 en el plano (y = profundidad, z = altura). Una
 *                                 caja inclinada hacia abajo retrasa su borde
 *                                 inferior (la J se curva hacia el escenario).
 *   H_{i+1} = H_i + h·u(θ_i)      bisagra frontal superior de la caja i+1.
 *   C_i = H_i + (h/2)·u(θ_i)      centro de la cara frontal de la caja i (centro
 *                                 acústico supuesto).
 * Equivale a acumular C_{i+1} − C_i = (h/2)·[u(θ_i) + u(θ_{i+1})]
 *   = h·cos(Δθ/2)·u((θ_i + θ_{i+1})/2), es decir, h·(cos, sin) del ángulo medio
 * de cada par de cajas (Δθ = s_{i+1}; con Δθ ≤ 10° el factor cos(Δθ/2) ≥ 0.996).
 * Referencias: Ureda, "Analysis of Loudspeaker Line Arrays", JAES 52(5), 2004
 * (arrays en arco y en J: cada elemento girado por su ángulo acumulado sobre una
 * cadena de segmentos de longitud h); Urban, Heil & Bauman, "Wavefront Sculpture
 * Technology", JAES 51(10), 2003 (la curvatura del frente de onda la fija la
 * cadena de cajas con sus ángulos entre elementos).
 *
 * Unidades: metros y grados. Validez: cajas rígidas de cara frontal plana de
 * altura h; pivote en las esquinas frontales; el centro acústico se toma en el
 * centro de la cara (los conos de LF están algo más atrás: no se modela).
 */

export interface ChainPoint {
    /** Profundidad (m), + hacia el público; 0 = plano de la caja superior. */
    y: number;
    /** Altura (m). */
    z: number;
}

export interface LineArrayChain {
    /** Centro de la cara frontal de cada caja (centro acústico supuesto). */
    centres: ChainPoint[];
    /** Bisagra frontal superior de cada caja (punto de rigging). */
    hinges: ChainPoint[];
    /** Ángulo absoluto de cada caja bajo la horizontal θ_i (°), splay positivo = abajo. */
    tilts: number[];
}

/**
 * Posiciones de las cajas de un line array colgado.
 * @param boxCount      número de cajas N
 * @param splays        ángulos s_0…s_{N−1} (°); s_0 = sitio (bumper→caja 1). Los que falten valen 0.
 * @param elementHeight altura h de la cara frontal de una caja (m)
 * @param topCentre     posición del centro acústico de la caja superior (m). Por convención
 *                      del motor es (y = 0, z = paHeight).
 */
export const computeLineArrayChain = (
    boxCount: number,
    splays: number[],
    elementHeight: number,
    topCentre: ChainPoint = { y: 0, z: 0 }
): LineArrayChain => {
    const n = Math.max(0, Math.floor(boxCount));
    const h = elementHeight;
    const rad = Math.PI / 180;
    const tilts: number[] = [];
    let cum = 0;
    for (let i = 0; i < n; i++) {
        const s = splays[i];
        cum += Number.isFinite(s) ? s : 0;
        tilts.push(cum);
    }
    const centres: ChainPoint[] = [];
    const hinges: ChainPoint[] = [];
    if (n === 0) return { centres, hinges, tilts };

    // Bisagra superior de la caja 0: H_0 = C_0 − (h/2)·u(θ_0)
    let hy = topCentre.y + (h / 2) * Math.sin(tilts[0] * rad);
    let hz = topCentre.z + (h / 2) * Math.cos(tilts[0] * rad);
    for (let i = 0; i < n; i++) {
        const uy = -Math.sin(tilts[i] * rad);
        const uz = -Math.cos(tilts[i] * rad);
        hinges.push({ y: hy, z: hz });
        centres.push({ y: hy + (h / 2) * uy, z: hz + (h / 2) * uz });
        hy += h * uy;
        hz += h * uz;
    }
    return { centres, hinges, tilts };
};
