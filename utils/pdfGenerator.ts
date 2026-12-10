
import jsPDF from 'jspdf';
import baseAutoTable, { type UserOptions } from 'jspdf-autotable';
import { AppState, Project, CalculationResult } from '../types';
import { pdfSafe } from './pdfText';
import { AMPLIFIER_MODELS } from '../constants';
import { stampFreePlanFooter } from './pdfWatermark';
import { computeSystemLevelMetrics, SystemLevelMetrics } from './physics/systemLevelMetrics';
import type { ArrayMechanicsResult } from './physics/rigging';

/**
 * Filas de la tabla "COBERTURA DEL SISTEMA (LAeq)" del informe: las MISMAS métricas que el panel de
 * análisis (systemLevelMetrics.computeSystemLevelMetrics; ronda 4B de la auditoría física, MED-1/MED-2):
 * LAeq ponderado A (−cresta) de PA + subs + torres + fills sobre el área del mapa, en operación al
 * objetivo, y la capacidad aparte. Antes el PDF solo daba el mapa de 1 kHz por banda (otra base:
 * con 120 dB(A), 91.3 % frente al 50.2 % del panel).
 */
export const systemLevelReportRows = (m: SystemLevelMetrics, targetDistanceM: number): string[][] => {
    const op = m.operating;
    const t = m.targetLeqDbA;
    const variation = op.max - op.min;
    const operating = m.operatingOffsetDb < 0
        ? `Sistema atenuado ${(-m.operatingOffsetDb).toFixed(1)} dB para dar ${t} dB(A) a ${targetDistanceM} m`
        : `A plena potencia: no alcanza ${t} dB(A) a ${targetDistanceM} m`;
    return [
        ['LAeq mínimo (operación)', `${op.min.toFixed(1)} dB(A)`, op.min < t - 6 ? '[!] Bajo cobertura' : 'OK'],
        ['LAeq máximo (operación)', `${op.max.toFixed(1)} dB(A)`, op.max > t + 6 ? '(i) > objetivo + 6 dB' : 'OK'],
        ['LAeq promedio (operación)', `${op.avg.toFixed(1)} dB(A)`, 'Promedio energético'],
        ['Cobertura -6 dB (operación)', `${op.coverage6dB.toFixed(1)}%`, op.coverage6dB >= 85 ? 'Excelente' : op.coverage6dB >= 70 ? '(i) Aceptable' : '[!] Insuficiente'],
        ['Variación (máx - mín)', `${variation.toFixed(1)} dB`, variation <= 6 ? 'Uniforme' : variation <= 10 ? '(i) Aceptable' : '[!] Revisar'],
        ['Capacidad en el punto objetivo', `${m.capacityAtTargetDbA.toFixed(1)} dB(A)`, 'LAeq a plena potencia'],
        ['Headroom', `${m.headroomDb >= 0 ? '+' : ''}${m.headroomDb.toFixed(1)} dB`, m.headroomDb >= 0 ? 'OK' : '[!] No alcanza el objetivo'],
        ['Operación', `${m.operatingOffsetDb.toFixed(1)} dB`, operating],
        ['Base (estimación)', `${m.sampleCount} puntos`, `Bandas 1/3 oct, ponderación A, -${m.crestFactorDb} dB de cresta; área ${m.area.depthMinM}-${m.area.depthMaxM.toFixed(0)} m x ${m.area.widthM.toFixed(0)} m`]
    ];
};

/**
 * Filas de "Mecánica del array" (ronda 5B, rigging.ts: calculateArrayMechanics): CdG, pickpoint,
 * reparto entre motores y eslabones (el superior y el más cargado). Es una estimación de sólido
 * rígido 2D; los supuestos van en la última fila.
 */
export const arrayMechanicsRows = (am: ArrayMechanicsResult | null | undefined): string[][] => {
    if (!am) return [];
    const linkMax = (l: ArrayMechanicsResult['links'][number]) => Math.max(Math.abs(l.rearLinkKgPerSide), l.frontPinKgPerSide);
    const top = am.links[0];
    const worst = am.links.reduce((a, b) => (linkMax(b) > linkMax(a) ? b : a), top);
    const linkText = (l: typeof top) =>
        `trasero ${Math.abs(l.rearLinkKgPerSide).toFixed(0)} kg/lado (${l.rearLinkKg < 0 ? 'compresión' : 'tracción'}), pasador ${l.frontPinKgPerSide.toFixed(0)} kg/lado${l.frontPinVerticalKg < 0 ? ' (compresión)' : ''}`;
    const rows: string[][] = [
        ['Centro de gravedad (estimación 2D)', `${am.cogBehindFrontHingeM.toFixed(2)} m detrás y ${Math.abs(am.cog.z).toFixed(2)} m debajo de la bisagra frontal de la caja 1`]
    ];
    if (am.singlePickPointM !== null) rows.push(['Pickpoint único', `${am.singlePickPointM.toFixed(2)} m detrás de la bisagra frontal`]);
    if (am.motors) {
        rows.push(['Motores (delantero / trasero)', `${am.motors.frontKg.toFixed(0)} / ${am.motors.rearKg.toFixed(0)} kg (factor dinámico ${am.dynamicFactor}x)${am.motors.status === 'ok' ? '' : ' [!] un motor sin carga'}`]);
    }
    if (top) rows.push([`Eslabón ${top.label}`, `${top.loadBelowKg.toFixed(0)} kg debajo; ${linkText(top)}`]);
    if (worst && worst !== top) rows.push([`Eslabón más cargado (${worst.label})`, linkText(worst)]);
    rows.push(['Supuestos', am.assumptions.join(' ')]);
    return rows;
};

/** autoTable con el texto de cada celda pasado por pdfSafe. */
/** Clase del amplificador ELEGIDO (la del modelo del catálogo; `state.ampTopology` es un campo derivado que el asistente o la IA no sincronizan). */
const ampTopologyLabel = (state: AppState): string => {
    const model = (AMPLIFIER_MODELS as Record<string, { name: string; ampTopology?: string }[]>)[state.amplifierBrand ?? '']?.find((a) => a.name === state.amplifierModel);
    switch (model?.ampTopology) {
        case 'legacy_ab': return 'Legacy AB';
        case 'modern_pfc': return 'Class-D con PFC';
        case 'modern_d': return 'Class-D';
        default: return 'según modelo';
    }
};

const autoTable = (doc: jsPDF, opts: UserOptions) =>
  baseAutoTable(doc, {
    ...opts,
    didParseCell: (data) => {
      data.cell.text = data.cell.text.map(pdfSafe);
      opts.didParseCell?.(data);
    },
  });

export interface SystemReportOptions {
    /** Plan Gratis: pie "Calculado con LiveSync Pro (plan Gratis) · livesyncpro.com" en cada página. */
    watermark?: boolean;
}

export const generateSystemReportPDF = async (state: AppState, activeProject: Project, result: CalculationResult, options: SystemReportOptions = {}) => {
    const doc = new jsPDF();
    const { logistics, acousticAnalysis, driftAnalysis } = result;

    // --- HEADER ---
    doc.setFillColor(8, 1, 18); // Slate 950ish
    doc.rect(0, 0, 210, 25, 'F');
    doc.setTextColor(6, 182, 212); // Cyan
    doc.setFontSize(18); 
    doc.text("LIVESYNC PRO | SYSTEM REPORT", 14, 16);
    doc.setTextColor(255, 255, 255); 
    doc.setFontSize(10); 
    doc.text(pdfSafe(`Proyecto: ${activeProject.name}`), 14, 22);
    doc.text(`Fecha: ${new Date().toLocaleDateString()}`, 150, 16);
    doc.setFontSize(8);
    doc.setTextColor(200, 200, 200);
    doc.text(`Recinto: ${state.venueType.toUpperCase()} | Capacidad Est: ~${acousticAnalysis.estimatedCapacity} pax`, 14, 30);

    // --- ALERTS SECTION ---
    const allWarnings = [
            ...acousticAnalysis.structuralWarnings,
            ...(logistics.riggingAnalysis.safetyStatus === 'critical' ? [`RIGGING CRÍTICO: Peso (${logistics.riggingAnalysis.weightPerMainArray}kg) excede límites de seguridad.`] : []),
            ...(logistics.electricalAnalysis.status === 'critical' ? [`ELÉCTRICO CRÍTICO: ${logistics.electricalAnalysis.advice}`] : []),
            ...(!logistics.powerAnalysis.phaseBalanced ? [`DESBALANCE DE FASE: Neutro con ${logistics.powerAnalysis.phaseLoad.neutral}A.`] : []),
            ...(logistics.powerAnalysis.groundWarning ? [`PELIGRO: Sistema sin tierra física verificada.`] : []),
            ...((logistics.electricalDistribution?.errors ?? []) as string[]).map(e => `ELÉCTRICO: ${e}`),
            ...((logistics.riggingAnalysis.warnings ?? []) as string[]).map(w => `RIGGING: ${w}`),
            ...(logistics.networkAnalysis.linkStatus === 'Critical' ? [`RED SATURADA: Ancho de banda > 900Mbps.`] : []),
            ...(logistics.fohValidation.status === 'critical' || logistics.fohValidation.status === 'warning' ? logistics.fohValidation.messages : [])
    ];

    let startY = 35;
    if (allWarnings.length > 0) {
        autoTable(doc, {
            startY: 35,
            head: [['INFORME DE SEGURIDAD Y ALERTAS']],
            body: allWarnings.map(w => [`• ${w}`]),
            headStyles: { fillColor: [220, 38, 38], textColor: 255, fontStyle: 'bold' },
            bodyStyles: { textColor: [220, 38, 38] },
            theme: 'grid'
        });
        startY = (doc as any).lastAutoTable.finalY + 10;
    }

    // --- SYSTEM OVERVIEW ---
    const sysOverview = [
        ['Modelo PA', state.paModel],
        ['Cantidad', `${state.paBoxCount} cajas por lado (${state.mainPASetup.toUpperCase()})`],
        ['Layout', state.stageLayout.toUpperCase()],
        ['Altura PA', `${state.paHeight}m`],
        ['Splay Angles', state.splayAngles || '0° (Linear)'],
        ['Target SPL', `${state.targetSPL} dB(A) LEQ (Headroom LAeq: ${acousticAnalysis.systemHeadroom.toFixed(1)} dB)`]
    ];

    if (state.frontFill?.enabled) sysOverview.push(['Frontfills', `${state.frontFill.count}x ${state.frontFill.model} (Sp: ${state.frontFill.spacing}m)`]);
    if (state.outFill?.enabled) sysOverview.push(['Outfills', `${state.outFill.count * 2}x ${state.outFill.model} (L+R)`]);

    autoTable(doc, { 
        startY: startY, 
        head: [['SISTEMA PRINCIPAL', 'CONFIGURACIÓN']], 
        body: sysOverview, 
        theme: 'grid', 
        headStyles: { fillColor: [6, 182, 212] } 
    });
    
    let currentY = (doc as any).lastAutoTable.finalY + 10;

    // --- SUBWOOFER DESIGN ---
    // El bloque necesita ~70 mm (título + polar de 60 mm): si no cabe, empieza en una página nueva.
    if (currentY + 70 > doc.internal.pageSize.getHeight() - 15) { doc.addPage(); currentY = 20; }
    doc.setFontSize(12);
    doc.setTextColor(0, 0, 0);
    doc.text("DISEÑO DE SUBGRAVES & TOPOLOGÍA", 14, currentY);
    currentY += 5;

    // Capture Canvas Image
    const canvas = document.getElementById('sub-polar-canvas') as HTMLCanvasElement;
    const imgData = canvas ? canvas.toDataURL('image/png') : null;
    
    const subTablePage = doc.getNumberOfPages();
    autoTable(doc, {
        startY: currentY,
        head: [['PARÁMETRO', 'VALOR', 'DESCRIPCIÓN']],
        body: [
            ['Modelo', state.subModel, `${state.subBoxCount} Unidades`],
            ['Topología / Modo Array', state.subArrayMode.toUpperCase(), acousticAnalysis.subArrayStats?.description || 'Estándar'],
            ['SPL Máximo', `${acousticAnalysis.maxSubSPL.toFixed(0)} dB`, 'Teórico Half-Space'],
            ['Power Alley', `${acousticAnalysis.powerAlleySPL.toFixed(0)} dB`, 'Suma en eje central'],
            ['Rechazo Trasero', `${acousticAnalysis.subArrayStats?.rearRejectionDB || 0} dB`, 'Atenuación en escenario'],
            ['DSP Phase Shift', `${acousticAnalysis.phaseShiftAtXover}°`, `Filtro: ${state.crossoverFilterType}`],
            ['Sub Time Align', result.subAlignmentDelay > 0 ? `${result.subAlignmentDelay.toFixed(2)} ms` : '0.00 ms', result.subAlignmentDelay > 0 ? 'Delay necesario' : (result.subMainAlignment && result.subMainAlignment.mainDelayMs > 0 ? `Retrasar main ${result.subMainAlignment.mainDelayMs.toFixed(2)} ms` : 'Alineado físicamente')],
            ...(result.subMainAlignment ? [[
                'Ref. alineación',
                `${result.subMainAlignment.referenceDistanceM.toFixed(1)} m (${result.subMainAlignment.referenceSource === 'foh' ? 'FOH' : '2/3 prof.'})`,
                `Sin delay: ${result.subMainAlignment.uncompensatedPhaseDeg.toFixed(0)}° @ ${result.subMainAlignment.crossoverFreq} Hz, suma ${result.subMainAlignment.uncompensatedSummationDb.toFixed(1)} dB; con delay: ${result.subMainAlignment.residualSummationDb.toFixed(1)} dB`
            ]] : []),
            ['Polaridad', result.subPolarityInvert ? 'INVERTIDA (Ø)' : 'NORMAL', result.subPolarityInvert ? 'Inversión requerida por fase' : '']
        ],
        theme: 'striped',
        headStyles: { fillColor: [168, 85, 247] }, // Purple
        columnStyles: { 0: { fontStyle: 'bold' } },
        margin: { right: 70 } // Leave space for image
    });

    // El polar va junto al inicio de la tabla, aunque la tabla continúe en la página siguiente.
    const lastPage = doc.getNumberOfPages();
    if (imgData) {
        doc.setPage(subTablePage);
        doc.addImage(imgData, 'PNG', 145, currentY, 50, 50);
        doc.setFontSize(8);
        doc.text("Patrón Polar @ 63Hz", 155, currentY + 55);
        doc.setPage(lastPage);
    }

    currentY = lastPage > subTablePage
        ? (doc as any).lastAutoTable.finalY + 10
        : Math.max((doc as any).lastAutoTable.finalY, currentY + 60) + 10;

    // --- COBERTURA DEL SISTEMA EN LAeq (las métricas del panel; ronda 4B, MED-2) ---
    try {
        const levelMetrics = computeSystemLevelMetrics(state, result.soundSpeed);
        if (levelMetrics.sampleCount > 0 && Number.isFinite(levelMetrics.capacityAtTargetDbA)) {
            doc.setFontSize(12);
            doc.text(`COBERTURA DEL SISTEMA (LAeq dB(A), objetivo ${state.targetSPL} dB(A))`, 14, currentY);
            currentY += 5;
            autoTable(doc, {
                startY: currentY,
                head: [['MÉTRICA', 'VALOR', 'ESTADO']],
                body: systemLevelReportRows(levelMetrics, state.targetDistance),
                theme: 'grid',
                headStyles: { fillColor: [6, 182, 212] }, // Cyan
                columnStyles: { 0: { fontStyle: 'bold', cellWidth: 55 }, 1: { halign: 'center', cellWidth: 35 } }
            });
            currentY = (doc as any).lastAutoTable.finalY + 10;
        }
    } catch (err) {
        console.error('PDF: métricas LAeq del sistema no disponibles', err);
    }

    // --- SPL COVERAGE ANALYSIS (Beamforming Results) ---
    if (acousticAnalysis.beamformingAnalysis && acousticAnalysis.beamformingAnalysis.enabled) {
        const beamforming = acousticAnalysis.beamformingAnalysis;
        // Get the 1kHz heatmap as reference (or first available)
        const refHeatmap = beamforming.heatmaps.find(h => h.frequency === 1000) || beamforming.heatmaps[0];

        if (refHeatmap) {
            const variation = refHeatmap.maxSPL - refHeatmap.minSPL;
            // Mapas por banda de 1/3 oct: nivel LEQ por banda -> objetivo por banda (objetivo - 10*log10 N_b)
            const mapTarget = refHeatmap.bandTargetSPL ?? state.targetSPL;

            doc.setFontSize(12);
            // Mapa POR BANDA (nivel de banda sin ponderar, capacidad a plena potencia): otra magnitud que la
            // tabla LAeq de arriba; se rotula para que no se confundan (ronda 4B, MED-2).
            doc.text(`MAPA POR BANDA 1/3 OCT @ ${refHeatmap.frequency >= 1000 ? `${refHeatmap.frequency / 1000} kHz` : `${refHeatmap.frequency} Hz`} (CAPACIDAD, PLENA POTENCIA)`, 14, currentY);
            currentY += 5;

            autoTable(doc, {
                startY: currentY,
                head: [['MÉTRICA', 'VALOR', 'ESTADO']],
                body: [
                    ['Nivel de banda mínimo', `${refHeatmap.minSPL.toFixed(1)} dB`, refHeatmap.minSPL < mapTarget - 6 ? '[!] Bajo cobertura' : 'OK'],
                    ['Nivel de banda máximo', `${refHeatmap.maxSPL.toFixed(1)} dB`, refHeatmap.maxSPL > mapTarget + 6 ? '(i) > objetivo de banda + 6 dB' : 'OK'],
                    ['Nivel de banda promedio', `${refHeatmap.avgSPL.toFixed(1)} dB`, Math.abs(refHeatmap.avgSPL - mapTarget) < 3 ? 'En objetivo de banda' : '(i) Revisar niveles'],
                    ['Cobertura -6dB de la banda (capacidad)', `${refHeatmap.coverage6dB.toFixed(0)}%`, refHeatmap.coverage6dB >= 80 ? 'Excelente' : refHeatmap.coverage6dB >= 70 ? '(i) Aceptable' : '[!] Insuficiente'],
                    ['Variación (Max-Min)', `${variation.toFixed(1)} dB`, variation <= 12 ? 'Uniforme' : variation <= 20 ? '(i) Aceptable' : '[!] Alta variación'],
                    ['Tiempo de Cómputo', `${beamforming.computeTimeMs.toFixed(0)} ms`, 'Referencia'],
                    ['Frecuencia de Referencia', `${refHeatmap.frequency >= 1000 ? `${refHeatmap.frequency/1000} kHz` : `${refHeatmap.frequency} Hz`}`, `Grid: ${refHeatmap.grid.xResolution}x${refHeatmap.grid.yResolution}`],
                    ...(refHeatmap.levelType === 'band_leq'
                        ? [['Objetivo por banda 1/3 oct (estimación)', `${mapTarget.toFixed(1)} dB`, refHeatmap.bandTargetWeighting === 'Z'
                            ? `LEQ por banda: ${state.targetSPL} dB - 10*log10(${refHeatmap.spectrumBands ?? 25}); cresta ${refHeatmap.crestFactorDb ?? 12} dB`
                            : `Banda de un rosa con ${state.targetSPL} dB(A): ${state.targetSPL} - 10*log10(suma 10^(A_b/10)); cresta ${refHeatmap.crestFactorDb ?? 12} dB`]]
                        : [])
                ],
                theme: 'grid',
                headStyles: { fillColor: [59, 130, 246] }, // Blue
                columnStyles: {
                    0: { fontStyle: 'bold', cellWidth: 50 },
                    1: { halign: 'center', cellWidth: 40 },
                    2: { cellWidth: 50 }
                }
            });
            currentY = (doc as any).lastAutoTable.finalY + 10;

            // Add warnings if any
            if (beamforming.warnings && beamforming.warnings.length > 0) {
                autoTable(doc, {
                    startY: currentY,
                    head: [['ADVERTENCIAS DE COBERTURA BEAMFORMING']],
                    body: beamforming.warnings.map(w => [`• ${w}`]),
                    headStyles: { fillColor: [249, 115, 22], textColor: 255, fontStyle: 'bold' },
                    bodyStyles: { textColor: [180, 83, 9], fontSize: 8 },
                    theme: 'grid'
                });
                currentY = (doc as any).lastAutoTable.finalY + 10;
            }
        }
    }

    // --- NEW: ADVANCED PHYSICS SECTION ---
    doc.setFontSize(12);
    doc.text("FÍSICA AVANZADA & ACÚSTICA (WST)", 14, currentY);
    currentY += 5;

    autoTable(doc, {
        startY: currentY,
        head: [['MÉTRICA AVANZADA', 'VALOR', 'INTERPRETACIÓN']],
        body: [
            // Escala de ISO 9921:2003 / IEC 60268-16 ed. 3 (malo <0.30, pobre <0.45,
            // regular <0.60, bueno <0.75, excelente ≥0.75). Antes >0.6 se llamaba "EXCELENTE".
            ['STI (Inteligibilidad)', acousticAnalysis.sti.toFixed(2),
                (acousticAnalysis.sti >= 0.75 ? 'EXCELENTE' : acousticAnalysis.sti >= 0.6 ? 'BUENO' : acousticAnalysis.sti >= 0.45 ? 'REGULAR' : acousticAnalysis.sti >= 0.3 ? 'POBRE (Requiere Delays)' : 'MALO')
                + (acousticAnalysis.stiDetails
                    ? ` · estimación IEC 60268-16: voz ${acousticAnalysis.stiDetails.speechLevelDbA.toFixed(0)} dB(A), ruido ${acousticAnalysis.stiDetails.backgroundNoiseDbA.toFixed(0)} dB(A)${acousticAnalysis.stiDetails.noiseIsDefault ? ' (supuesto)' : ''}`
                    : '')],
            ['Criterio WST (Heil)', acousticAnalysis.wstAnalysis.maxCouplingFreq.toFixed(0) + ' Hz', acousticAnalysis.wstAnalysis.isWSTCompliant ? 'OK (Acoplamiento coherente)' : 'FALLO (Splay excesivo)'],
            ['Grating Lobes', acousticAnalysis.wstAnalysis.gratingLobeFreq.toFixed(0) + ' Hz', 'Inicio de lóbulos espurios verticales'],
            ['Refracción Atmosférica', acousticAnalysis.refraction.gradientType, acousticAnalysis.refraction.effectDescription],
            ['Cobertura vertical HF (8 kHz)', acousticAnalysis.verticalCoveragePenalty.toFixed(1) + ' dB', acousticAnalysis.offAxisColoration ? 'CRÍTICO: ninguna caja apunta al objetivo (revisar splays)' : 'OK: una caja cubre el objetivo (estimación, cota superior)']
        ],
        theme: 'grid',
        headStyles: { fillColor: [79, 70, 229] } // Indigo
    });
    currentY = (doc as any).lastAutoTable.finalY + 10;

    // --- INDOOR MODES (If applicable) ---
    if (state.venueType === 'indoor' && acousticAnalysis.roomModes.length > 0) {
        autoTable(doc, {
            startY: currentY,
            head: [[acousticAnalysis.roomModeAnalysis
                ? `MODOS PROPIOS DE SALA (por debajo de f_Schroeder = ${acousticAnalysis.roomModeAnalysis.schroederFrequencyHz.toFixed(0)} Hz; ${acousticAnalysis.roomModeAnalysis.modeCountTo200Hz} modos hasta 200 Hz)`
                : 'MODOS PROPIOS DE SALA (RESONANCIAS < 200Hz)']],
            body: [], 
            theme: 'plain',
            headStyles: { fillColor: [234, 88, 12], textColor: 255, halign: 'center' } // Orange
        });
        
        autoTable(doc, {
            startY: (doc as any).lastAutoTable.finalY,
            head: [['FREQ', 'TIPO', 'EJE', 'ENERGÍA']],
            body: acousticAnalysis.roomModes.slice(0, 5).map(m => [
                `${m.freq.toFixed(1)} Hz`,
                m.type,
                m.axis,
                '|'.repeat(m.dangerLevel)
            ]),
            theme: 'striped'
        });
        currentY = (doc as any).lastAutoTable.finalY + 10;
    }

    // --- DRIFT ANALYSIS (If available) ---
    if (driftAnalysis && driftAnalysis.critical) {
        autoTable(doc, {
             startY: currentY,
             head: [[{ content: 'DRIFT TÉRMICO DETECTADO (Check vs Show)', colSpan: 3 }]],
             body: [
                 ['Temp Check', `${state.temperature}°C`, 'Sound Speed: ' + driftAnalysis.soundSpeedCheck.toFixed(1) + ' m/s'],
                 ['Temp Show', `${state.showtimeTemperature}°C`, 'Sound Speed: ' + driftAnalysis.soundSpeedShow.toFixed(1) + ' m/s'],
                 ['Delta Tonal', `${driftAnalysis.tonalDrift.toFixed(1)} dB @ 12kHz`, driftAnalysis.tonalDrift > 0 ? 'Aire más seco (Boost HF)' : 'Aire más húmedo (Cut HF)']
             ],
             headStyles: { fillColor: [249, 115, 22] }, // Orange
             theme: 'grid'
        });
        currentY = (doc as any).lastAutoTable.finalY + 10;
    }

    // --- ALIGNMENT TABLE ---
    autoTable(doc, {
            startY: currentY,
            // LAeq dB(A) de la fuente sola en su zona, a plena potencia y sin trim (ronda 4B, MED-3).
            head: [['TORRE / ZONA', 'DISTANCIA', 'DELAY TIME', 'LAeq PRED. (A)', 'GAIN TRIM']],
            body: result.towers.map(t => [
                t.id,
                `${t.slantDistanceMeters.toFixed(1)}m`,
                `${t.delayTime.toFixed(2)}ms`,
                t.id.includes('Main PA') ? '-' : `${t.splAtTarget.toFixed(1)} dB(A)${t.headroomWarning ? ' [!]' : ''}`,
                t.gainTrim > 0 ? 'MAX' : `${t.gainTrim.toFixed(1)}dB`
            ]),
            headStyles: { fillColor: [16, 185, 129] }, // Emerald
            theme: 'grid'
    });
    currentY = (doc as any).lastAutoTable.finalY + 10;

    // --- ATMOSPHERIC EQ ---
    autoTable(doc, {
        startY: currentY,
        head: [['ESTRATEGIA DE EQ ATMOSFÉRICA & CORRECCIÓN (ISO 9613)']],
        body: [], 
        theme: 'plain',
        headStyles: { fillColor: [236, 72, 153], textColor: 255, halign: 'center', fontStyle: 'bold' } 
    });

    autoTable(doc, {
        startY: (doc as any).lastAutoTable.finalY,
        head: [['TORRE / ZONA', '1 kHz', '2 kHz', '4 kHz', '8 kHz', '12 kHz', '16 kHz']],
        body: result.towers.map(t => [
            t.id,
            `+${(t.atmosphericLoss[1000] || 0).toFixed(1)}`,
            `+${(t.atmosphericLoss[2000] || 0).toFixed(1)}`,
            `+${(t.atmosphericLoss[4000] || 0).toFixed(1)}`,
            `+${(t.atmosphericLoss[8000] || 0).toFixed(1)}`,
            `+${(t.atmosphericLoss[12000] || 0).toFixed(1)}`,
            `+${(t.atmosphericLoss[16000] || 0).toFixed(1)}`
        ]),
        theme: 'grid',
        headStyles: { fillColor: [80, 80, 80] }, 
        styles: { halign: 'center' },
        columnStyles: { 0: { halign: 'left', fontStyle: 'bold' } }
    });
    currentY = (doc as any).lastAutoTable.finalY + 10;

    // --- MONITORS SECTION ---
    if (state.monitorConfig.wedges?.enabled || state.monitorConfig.sidefills?.enabled || state.monitorConfig.iems?.enabled) {
        const monBody = [];
        if (state.monitorConfig.wedges.enabled) monBody.push(['Wedges', state.monitorConfig.wedges.model, `${state.monitorConfig.wedges.count} units / ${state.monitorConfig.wedges.mixes} mixes`]);
        if (state.monitorConfig.sidefills.enabled) monBody.push(['Sidefills', state.monitorConfig.sidefills.model, `${state.monitorConfig.sidefills.count} units (L/R)`]);
        if (state.monitorConfig.iems.enabled) monBody.push(['IEMs', 'Wireless Systems', `${state.monitorConfig.iems.count} packs (${state.monitorConfig.iems.type.toUpperCase()})`]);

        autoTable(doc, {
            startY: currentY,
            head: [['MONITOR WORLD & STAGE', 'MODELO', 'CANTIDAD / MIXES']],
            body: monBody,
            theme: 'striped',
            headStyles: { fillColor: [147, 51, 234] } // Purple
        });
        currentY = (doc as any).lastAutoTable.finalY + 10;
    }

    // --- FOH SECTION ---
    autoTable(doc, {
        startY: currentY,
        head: [['CONTROL FOH & INFRAESTRUCTURA']],
        body: [
            [`Consola: ${state.fohConfig.consoleQuantity}x ${state.fohConfig.consoleModel}`],
            [`Procesador: ${state.fohConfig.driveProcessor}`],
            [`Modo: ${state.fohConfig.consoleMode} | Snake: ${state.fohConfig.snakeType}`],
            [`Infraestructura: ${state.fohConfig.fohInfrastructure}`]
        ],
        theme: 'striped',
        headStyles: { fillColor: [71, 85, 105] }
    });
    currentY = (doc as any).lastAutoTable.finalY + 10;

    // Page Break if needed
    if (currentY > 200) { doc.addPage(); currentY = 20; }
    
    // --- ENGINEERING & LOGISTICS ---
    doc.setFontSize(12);
    doc.text("AUDITORÍA DE INGENIERÍA & LOGÍSTICA", 14, currentY);
    currentY += 5;

    autoTable(doc, {
        startY: currentY,
        head: [['INGENIERÍA ELÉCTRICA', 'VALOR', 'ESTADO']],
        body: [
            ['Consumo Total', `${(logistics.powerAnalysis.totalWatts/1000).toFixed(1)} kW`, `${logistics.powerAnalysis.totalAmps}A Total`],
            ['Generador Req.', logistics.powerAnalysis.generatorRecommend, state.powerPhase.toUpperCase()],
            ['Balance Fases', `L1:${logistics.powerAnalysis.phaseLoad.l1}A | L2:${logistics.powerAnalysis.phaseLoad.l2}A | L3:${logistics.powerAnalysis.phaseLoad.l3}A`, logistics.powerAnalysis.phaseBalanced ? 'OK' : 'DESBALANCEADO'],
            ['Voltaje / PFC', `${state.powerVoltage}V`, `PFC: ${logistics.powerAnalysis.powerFactorUsed}`],
            ['Cableado', `${state.cableLengthMeters}m @ ${state.speakerCableGauge}AWG`, `${logistics.electricalAnalysis.voltageDropPct.toFixed(1)}% Caída`],
            ['Damping Factor', logistics.electricalAnalysis.effectiveDampingFactor.toFixed(0), logistics.electricalAnalysis.status.toUpperCase()],
            ['Temp. Bobina', `${logistics.powerDynamics.voiceCoilTemp}°C`, 'Estimación genérica 2h @ Max (ΔT 130 K)'],
            ['Compresión Térmica', `${logistics.powerDynamics.powerCompressionDB} dB`, '20·log(R_hot/R_cold), tensión constante']
        ],
        theme: 'grid',
        headStyles: { fillColor: [245, 158, 11] }, // Amber
        columnStyles: { 2: { fontStyle: 'bold' } }
    });

    autoTable(doc, {
        startY: (doc as any).lastAutoTable.finalY + 5,
        head: [['RIGGING & RED', 'DETALLES']],
        body: [
            ['Peso Total', `${logistics.totalWeight} kg (Incluye cableado y bumpers)`],
            ['Carga por Punto', `${logistics.riggingAnalysis.loadPerPoint} kg (Factor Dinámico 1.25x${(logistics.riggingAnalysis.windLoadKg ?? 0) > 0 ? ` + viento ${logistics.riggingAnalysis.windLoadKg} kg/array, EN 1991-1-4` : ''})`],
            ['Seguridad Rigging', `Margen usado: ${logistics.riggingAnalysis.safetyMargin}% (${logistics.riggingAnalysis.safetyStatus.toUpperCase()})`],
            ...arrayMechanicsRows(logistics.riggingAnalysis.arrayMechanics),
            ['Red Audio', `${state.networkConfig.protocol.toUpperCase()} @ ${state.networkConfig.sampleRate}Hz`],
            ['Ancho de Banda', `${logistics.networkAnalysis.bandwidthMbps} Mbps (${logistics.networkAnalysis.linkStatus})`]
        ],
        theme: 'striped',
        headStyles: { fillColor: [59, 130, 246] } // Blue
    });

    // --- PROFESSIONAL ELECTRICAL DISTRIBUTION ---
    if (logistics.electricalDistribution) {
        const elec = logistics.electricalDistribution;
        let elecY = (doc as any).lastAutoTable.finalY + 10;

        // Check if we need a new page
        if (elecY > 200) {
            doc.addPage();
            elecY = 20;
        }

        doc.setFontSize(14);
        doc.setTextColor(245, 158, 11); // Orange/Yellow for electrical
        doc.text("PLAN DE DISTRIBUCIÓN ELÉCTRICA", 14, elecY);
        elecY += 8;

        // === PHASE BALANCE SECTION ===
        doc.setFontSize(11);
        doc.setTextColor(0, 0, 0);
        doc.text("BALANCE DE FASES", 14, elecY);
        elecY += 5;

        const phaseData = [
            ['L1 (Rojo)', `${logistics.powerAnalysis.phaseLoad.l1.toFixed(1)} A`, `${((logistics.powerAnalysis.phaseLoad.l1 / logistics.powerAnalysis.totalAmps) * 100).toFixed(0)}%`],
            ['L2 (Negro)', `${logistics.powerAnalysis.phaseLoad.l2.toFixed(1)} A`, `${((logistics.powerAnalysis.phaseLoad.l2 / logistics.powerAnalysis.totalAmps) * 100).toFixed(0)}%`],
            ['L3 (Azul)', `${logistics.powerAnalysis.phaseLoad.l3.toFixed(1)} A`, `${((logistics.powerAnalysis.phaseLoad.l3 / logistics.powerAnalysis.totalAmps) * 100).toFixed(0)}%`],
            ['Neutro', `${logistics.powerAnalysis.phaseLoad.neutral.toFixed(1)} A`, `${logistics.powerAnalysis.phaseBalanced ? 'Balanceado' : '[!] Desbalance'}${typeof logistics.powerAnalysis.thirdHarmonicPct === 'number' ? ` · incl. 3.er armónico ${logistics.powerAnalysis.thirdHarmonicPct}% (${logistics.powerAnalysis.thirdHarmonicSource === 'measured' ? 'medido' : 'cota por PF'}, IEC 60364-5-52 Anexo E)` : ''}`]
        ];

        autoTable(doc, {
            startY: elecY,
            head: [['FASE', 'CORRIENTE', 'CARGA (%)']],
            body: phaseData,
            theme: 'grid',
            headStyles: { fillColor: [245, 158, 11], fontSize: 9, halign: 'center' },
            bodyStyles: { fontSize: 8 },
            columnStyles: {
                0: { fontStyle: 'bold', cellWidth: 40 },
                1: { halign: 'center', cellWidth: 35 },
                2: { halign: 'center', cellWidth: 35 }
            }
        });
        elecY = (doc as any).lastAutoTable.finalY + 3;

        // Balance Status Badge
        doc.setFontSize(8);
        if (logistics.powerAnalysis.phaseBalanced) {
            doc.setFillColor(34, 197, 94); // Green
            doc.setTextColor(255, 255, 255);
            doc.rect(115, elecY, 80, 6, 'F');
            doc.text('Balance Óptimo (<5% Desviación)', 120, elecY + 4);
        } else {
            doc.setFillColor(239, 68, 68); // Red
            doc.setTextColor(255, 255, 255);
            doc.rect(115, elecY, 80, 6, 'F');
            doc.text('[!] DESBALANCE DETECTADO - Revisar Distribución', 120, elecY + 4);
        }
        elecY += 10;

        // === MAIN ELECTRICAL PARAMETERS ===
        doc.setFontSize(11);
        doc.setTextColor(0, 0, 0);
        doc.text("PARÁMETROS PRINCIPALES", 14, elecY);
        elecY += 5;

        autoTable(doc, {
            startY: elecY,
            head: [['PARÁMETRO', 'VALOR', 'DETALLES']],
            body: [
                ['Breaker Principal', elec.mainBreaker.rating === null ? `N/D ${elec.mainBreaker.type} (ver errores)` : `${elec.mainBreaker.rating}A ${elec.mainBreaker.type}`, elec.mainBreaker.busbarRating === null ? 'Busbar: N/D' : `Busbar: ${elec.mainBreaker.busbarRating}A`],
                ['Voltaje Sistema', `${state.powerVoltage}V ${state.powerPhase === 'three' ? 'Trifásico' : 'Monofásico'}`, `PF: ${logistics.powerAnalysis.powerFactorUsed.toFixed(2)} (${logistics.powerAnalysis.usingGenericAmp ? 'Genérico, estimación conservadora' : ampTopologyLabel(state)})`],
                ['Corriente Total', `${logistics.powerAnalysis.totalAmps.toFixed(1)} A`, `Potencia: ${(logistics.powerAnalysis.totalWatts / 1000).toFixed(1)} kW`],
                ['Inrush Current', `${elec.inrushCurrent.peak.toFixed(0)} A pico`, `Duración: ${elec.inrushCurrent.duration}ms${elec.inrushCurrent.peakOverBreaker === null ? '' : ` · ${elec.inrushCurrent.peakOverBreaker.toFixed(1)} × In del breaker`}${elec.inrushCurrent.breakerAdvice === 'ok' ? ' (OK; arranque escalonado recomendado)' : ' ([!] ver aviso)'}`],
                ['Cable Principal', elec.cableSpecs.mainFeeder.size, `${elec.cableSpecs.mainFeeder.length}m - ${elec.cableSpecs.mainFeeder.type}${elec.cableSpecs.mainFeeder.harmonics ? ` · 3.er armónico ${(elec.cableSpecs.mainFeeder.harmonics.thirdHarmonicFraction * 100).toFixed(0)}%: sección por ${elec.cableSpecs.mainFeeder.harmonics.basis === 'neutral' ? 'neutro' : 'fase'}, factor ${elec.cableSpecs.mainFeeder.harmonics.reductionFactor} (IEC 60364-5-52 Tab. E.52.1)` : ''}`],
                ['Sistema Tierra', elec.earthing.system, `${elec.earthing.earthStakeRequired ? 'Requiere estaca' : 'Tierra existente'} - Cable: ${elec.earthing.earthCableSize}`]
            ],
            theme: 'grid',
            headStyles: { fillColor: [107, 33, 168], fontSize: 9 },
            bodyStyles: { fontSize: 8 },
            columnStyles: {
                0: { fontStyle: 'bold', cellWidth: 45 },
                1: { cellWidth: 45, halign: 'center' },
                2: { cellWidth: 100 }
            }
        });
        elecY = (doc as any).lastAutoTable.finalY + 8;

        // === CIRCUIT BREAKERS TABLE ===
        doc.setFontSize(11);
        doc.setTextColor(0, 0, 0);
        doc.text("TABLA DE CIRCUITOS Y PROTECCIONES", 14, elecY);
        elecY += 5;

        autoTable(doc, {
            startY: elecY,
            head: [['ZONA / CIRCUITO', 'FASE', 'CORRIENTE', 'BREAKER', 'CABLE', 'PROTECCIÓN']],
            body: elec.breakers.map((b: any) => [
                b.zone,
                b.phase,
                b.rating === null ? `${b.estimatedCurrent.toFixed(1)}A` : `${b.estimatedCurrent.toFixed(1)}A\n(${b.utilization.toFixed(0)}% uso)`,
                b.rating === null ? `N/D\n${b.type} ${b.curve}` : `${b.rating}A\n${b.type} ${b.curve}`,
                b.cableSize,
                b.protectionType
            ]),
            theme: 'striped',
            headStyles: { fillColor: [59, 130, 246], fontSize: 8, halign: 'center' },
            bodyStyles: { fontSize: 7, valign: 'middle' },
            columnStyles: {
                0: { cellWidth: 55, fontStyle: 'bold' },
                1: { cellWidth: 18, halign: 'center' },
                2: { cellWidth: 28, halign: 'center' },
                3: { cellWidth: 25, halign: 'center' },
                4: { cellWidth: 28, halign: 'center' },
                5: { cellWidth: 28, halign: 'center', fontSize: 6.5 }
            }
        });
        elecY = (doc as any).lastAutoTable.finalY + 8;

        // === ELECTRICAL WARNINGS ===
        const electricalWarnings: string[] = [];

        // Errores de dimensionamiento (IEC 60364-5-52/-5-54): sin breaker o
        // conductor normalizado que cumpla. Nunca se ocultan.
        (elec.errors ?? []).forEach((e: string) => {
            electricalWarnings.push(`[!!] DIMENSIONAMIENTO: ${e}`);
        });

        if (!logistics.powerAnalysis.phaseBalanced) {
            electricalWarnings.push(`[!] DESBALANCE DE FASE: Neutro con ${logistics.powerAnalysis.phaseLoad.neutral.toFixed(1)}A. Redistribuir cargas.`);
        }
        if (logistics.powerAnalysis.groundWarning) {
            electricalWarnings.push(`[!!] PELIGRO ELÉCTRICO: Sistema sin tierra física verificada. OBLIGATORIO antes de energizar.`);
        }
        if (logistics.electricalAnalysis.status === 'critical') {
            electricalWarnings.push(`[!!] CRÍTICO: ${logistics.electricalAnalysis.advice}`);
        }
        if (logistics.electricalAnalysis.status === 'poor') {
            electricalWarnings.push(`[!] ADVERTENCIA: ${logistics.electricalAnalysis.advice}`);
        }
        if (elec.inrushCurrent.breakerAdvice !== 'ok') {
            const x = elec.inrushCurrent.peakOverBreaker === null ? 'más de' : `${elec.inrushCurrent.peakOverBreaker.toFixed(1)} ×`;
            electricalWarnings.push(
                `[!] ARRANQUE: pico estimado de ${elec.inrushCurrent.peak.toFixed(0)} A (${x} el calibre del breaker principal). ` +
                (elec.inrushCurrent.breakerAdvice === 'curve_d_or_stagger'
                    ? 'Con curva C (5–10 × In, IEC 60898-1) puede disparar: usar curva D o arranque escalonado de los amplificadores.'
                    : 'Puede disparar incluso con curva D (10–20 × In): arranque escalonado de los amplificadores. Verificar el generador con el fabricante.')
            );
        }

        if (electricalWarnings.length > 0) {
            doc.setFontSize(10);
            doc.setTextColor(220, 38, 38); // Red
            doc.text("[!] ADVERTENCIAS ELÉCTRICAS CRÍTICAS", 14, elecY);
            elecY += 5;

            autoTable(doc, {
                startY: elecY,
                body: electricalWarnings.map(w => [w]),
                theme: 'plain',
                bodyStyles: {
                    fontSize: 8,
                    textColor: [220, 38, 38],
                    cellPadding: 2
                },
                columnStyles: {
                    0: { cellWidth: 180 }
                }
            });
            elecY = (doc as any).lastAutoTable.finalY + 6;
        }

        // === PROTECTION NOTES ===
        doc.setFontSize(8);
        doc.setTextColor(100, 100, 100);
        doc.text("GLOSARIO DE PROTECCIONES:", 14, elecY);
        elecY += 4;

        const notes = [
            `• MCB (Miniature Circuit Breaker): Protección térmica/magnética estándar`,
            `• RCD (Residual Current Device): Diferencial 30mA para protección personal`,
            `• RCBO: Combinación RCD + MCB en un solo dispositivo`,
            `• Curva B: Electrónica sensible (disparo 3-5x In) | Curva C: Motores/Amplificadores (5-10x In)`,
            `• ${elec.earthing.system}: ${elec.earthing.system === 'TN-S' ? 'Neutro y Tierra separados (más seguro)' : elec.earthing.system === 'TT' ? 'Requiere estaca de tierra independiente' : 'Sistema estándar'}`
        ];

        notes.forEach(note => {
            doc.text(note, 16, elecY);
            elecY += 3.5;
        });
    }

    // --- PATCH LIST (New Page) ---
    doc.addPage();
    doc.text("LISTA DE PATCH & RUTEO", 14, 20);
    autoTable(doc, {
        startY: 25,
        head: [['ZONA', 'AMPLIFICADOR', 'CANAL', 'DEVICE / CARGA']],
        body: logistics.patchList.map(p => [p.zone, p.ampId, p.channel, p.device]),
        theme: 'grid',
        headStyles: { fillColor: [0, 0, 0] }
    });

    let patchY = (doc as any).lastAutoTable.finalY + 10;

    // --- ROOM EQ CORRECTION (Indoor Only) ---
    if (state.venueType === 'indoor' && acousticAnalysis.roomEQCorrection) {
        const eqCorrection = acousticAnalysis.roomEQCorrection;

        // Check if we need a new page
        if (patchY > 200) {
            doc.addPage();
            patchY = 20;
        }

        doc.setFontSize(12);
        doc.setTextColor(0, 0, 0);
        doc.text("CORRECCIÓN EQ MASTER (Indoor)", 14, patchY);
        patchY += 5;

        // Severity Badge
        const severityColors: Record<string, [number, number, number]> = {
            'Problemas Menores': [34, 197, 94],      // Green
            'Problemas Moderados': [234, 179, 8],    // Yellow
            'Sala Muy Problemática': [239, 68, 68]   // Red
        };
        const color = severityColors[eqCorrection.severity] || [100, 100, 100] as [number, number, number];

        autoTable(doc, {
            startY: patchY,
            head: [['SEVERIDAD', 'ESTRATEGIA DE CORRECCIÓN']],
            body: [[eqCorrection.severity, eqCorrection.overallStrategy]],
            theme: 'grid',
            headStyles: { fillColor: [147, 51, 234] }, // Purple
            bodyStyles: { cellPadding: 3 },
            columnStyles: {
                0: { fontStyle: 'bold', fillColor: color, textColor: 255, halign: 'center' },
                1: { cellWidth: 130 }
            }
        });
        patchY = (doc as any).lastAutoTable.finalY + 5;

        // STI Improvement (if available)
        if (eqCorrection.stiImprovement) {
            const { before, after, percentImprovement } = eqCorrection.stiImprovement;
            autoTable(doc, {
                startY: patchY,
                head: [['MEJORA DE INTELIGIBILIDAD (STI)']],
                body: [[`Antes: ${before.toFixed(2)} -> Después: ${after.toFixed(2)} (Mejora: +${percentImprovement.toFixed(1)}%)`]],
                theme: 'plain',
                headStyles: { fillColor: [16, 185, 129], textColor: 255, halign: 'center', fontSize: 10 },
                bodyStyles: { halign: 'center', fontStyle: 'bold', fontSize: 10 }
            });
            patchY = (doc as any).lastAutoTable.finalY + 5;
        }

        // EQ Curve Graph (Simple visualization using lines)
        if (eqCorrection.frequencyResponse.length > 0) {
            const graphHeight = 40;
            const graphWidth = 180;
            const graphX = 15;
            const graphY = patchY;

            // Background
            doc.setFillColor(250, 250, 250);
            doc.rect(graphX, graphY, graphWidth, graphHeight, 'F');

            // Grid lines
            doc.setDrawColor(200, 200, 200);
            doc.setLineWidth(0.1);
            for (let i = 0; i <= 4; i++) {
                const y = graphY + (graphHeight / 4) * i;
                doc.line(graphX, y, graphX + graphWidth, y);
            }

            // 0dB reference line (middle)
            doc.setDrawColor(100, 100, 100);
            doc.setLineWidth(0.3);
            const zeroY = graphY + graphHeight / 2;
            doc.line(graphX, zeroY, graphX + graphWidth, zeroY);

            // Plot EQ curve
            doc.setDrawColor(147, 51, 234); // Purple
            doc.setLineWidth(1.5);
            const points = eqCorrection.frequencyResponse;
            const xStep = graphWidth / (points.length - 1);
            const minDb = Math.min(...points.map(p => p.db));
            const maxDb = 0; // Never boost, so max is always 0
            const dbRange = Math.max(Math.abs(minDb), 3); // Minimum 3dB range for visibility

            for (let i = 0; i < points.length - 1; i++) {
                const x1 = graphX + i * xStep;
                const x2 = graphX + (i + 1) * xStep;

                // Normalize to graph height (0dB at top, negative below)
                const y1 = zeroY - (points[i].db / dbRange) * (graphHeight / 2);
                const y2 = zeroY - (points[i + 1].db / dbRange) * (graphHeight / 2);

                doc.line(x1, y1, x2, y2);
            }

            // Axis labels
            doc.setFontSize(7);
            doc.setTextColor(100, 100, 100);
            points.forEach((p, i) => {
                const x = graphX + i * xStep;
                const label = p.freq >= 1000 ? `${(p.freq/1000).toFixed(0)}k` : `${p.freq}`;
                doc.text(label, x - 3, graphY + graphHeight + 4);
            });

            // dB labels
            doc.text('0dB', graphX - 8, zeroY + 1);
            doc.text(`${minDb.toFixed(0)}dB`, graphX - 12, graphY + graphHeight);

            // Title
            doc.setFontSize(9);
            doc.setTextColor(0, 0, 0);
            doc.text('Curva de Respuesta EQ', graphX, graphY - 2);

            patchY = graphY + graphHeight + 10;
        }

        // Filters Table
        if (eqCorrection.points.length > 0) {
            autoTable(doc, {
                startY: patchY,
                head: [['TIPO', 'FREQ', 'GAIN', 'Q / SLOPE', 'MOTIVO', 'PRIORIDAD']],
                body: eqCorrection.points.map(p => [
                    p.filterType,
                    `${Math.round(p.frequency)}Hz`,
                    p.filterType === 'HPF' || p.filterType === 'LPF' ? '-' : `${p.gain.toFixed(1)}dB`,
                    p.slope ? `${p.slope}dB/oct` : p.Q ? `Q=${p.Q}` : '-',
                    p.reason,
                    p.priority
                ]),
                theme: 'striped',
                headStyles: { fillColor: [107, 33, 168], fontSize: 8 },
                bodyStyles: { fontSize: 7 },
                columnStyles: {
                    0: { cellWidth: 22, fontStyle: 'bold' },
                    1: { cellWidth: 20, halign: 'center' },
                    2: { cellWidth: 18, halign: 'center' },
                    3: { cellWidth: 20, halign: 'center' },
                    4: { cellWidth: 75 },
                    5: { cellWidth: 22, halign: 'center', fontSize: 7 }
                }
            });
            patchY = (doc as any).lastAutoTable.finalY + 5;
        }

        // Recommendations (simple text list)
        if (eqCorrection.recommendations.length > 0) {
            doc.setFontSize(10);
            doc.setTextColor(234, 88, 12); // Orange
            doc.text("RECOMENDACIONES", 14, patchY);
            patchY += 6;

            doc.setFontSize(8);
            doc.setTextColor(0, 0, 0);
            eqCorrection.recommendations.forEach(rec => {
                doc.text(rec, 18, patchY);
                patchY += 5;
            });
            patchY += 5;
        }
    }

    // --- SIGNAL FLOW & SYSTEM ARCHITECTURE ---
    if (patchY > 200) {
        doc.addPage();
        patchY = 20;
    }

    doc.setFontSize(12);
    doc.setTextColor(0, 0, 0);
    doc.text("FLUJO DE SEÑAL & ARQUITECTURA DEL SISTEMA", 14, patchY);
    patchY += 5;

    // POWER FLOW SECTION
    doc.setFontSize(10);
    doc.setTextColor(245, 158, 11); // Amber
    doc.text("1. DISTRIBUCIÓN DE ENERGÍA", 14, patchY);
    patchY += 5;

    const powerFlowDiagram = [
        `[=>] GENERADOR (${logistics.powerAnalysis.generatorRecommend}) @ ${state.powerVoltage}V ${state.powerPhase.toUpperCase()}`,
        `        |`,
        `        v`,
        `[===] DISTRIBUCION DE FASES:`,
        `        L1: ${logistics.powerAnalysis.phaseLoad.l1}A | L2: ${logistics.powerAnalysis.phaseLoad.l2}A | L3: ${logistics.powerAnalysis.phaseLoad.l3}A`,
        `        |`,
        `        v`,
        `[AMP] AMPLIFICADORES (${logistics.patchList.filter(p => p.ampId.includes('AMP')).length} canales activos)`,
        `        Cable: ${state.cableLengthMeters}m @ ${state.speakerCableGauge}AWG (Caida: ${logistics.electricalAnalysis.voltageDropPct.toFixed(1)}%)`,
        `        |`,
        `        v`,
        `[SPK] SPEAKERS (PA + Subs + Fills)`,
        `        Consumo Total: ${(logistics.powerAnalysis.totalWatts/1000).toFixed(1)}kW | ${logistics.powerAnalysis.totalAmps}A`
    ];

    autoTable(doc, {
        startY: patchY,
        body: powerFlowDiagram.map(line => [line]),
        theme: 'plain',
        bodyStyles: { fontSize: 8, cellPadding: 1 },
        margin: { left: 18 }
    });
    patchY = (doc as any).lastAutoTable.finalY + 8;

    // SIGNAL FLOW SECTION
    doc.setFontSize(10);
    doc.setTextColor(6, 182, 212); // Cyan
    doc.text("2. FLUJO DE SEÑAL DE AUDIO", 14, patchY);
    patchY += 5;

    const signalFlowDiagram = [
        `[==] CONSOLA FOH (${state.fohConfig.consoleModel})`,
        `        |`,
        `        v`
    ];

    // Add Room EQ if indoor
    if (state.venueType === 'indoor' && acousticAnalysis.roomEQCorrection) {
        signalFlowDiagram.push(
            `[EQ] ROOM EQ CORRECTION (Master Insert / Global EQ)`,
            `        > Correccion: ${acousticAnalysis.roomEQCorrection.severity}`,
            `        > ${acousticAnalysis.roomEQCorrection.points.length} filtros aplicados`,
            `        |`,
            `        v`
        );
    }

    signalFlowDiagram.push(
        `[>>] MATRIX OUTPUTS (Separados por zona)`,
        `        |`,
        `        v`,
        `[DSP] DRIVE PROCESSOR / DSP (${state.fohConfig.driveProcessor})`,
        ``
    );

    // Main PA Input
    signalFlowDiagram.push(
        `     +-- Input 1: MAIN PA (${state.paModel})`,
        `     |       +-- ATMOSPHERIC EQ: Compensacion por distancia`,
        `     |       +-- Delay: 0ms (Referencia)`,
        `     |       +-- Gain: 0dB`,
        ``
    );

    // Delay Towers
    if (result.towers.length > 1) {
        result.towers.slice(1).forEach((tower, idx) => {
            const isLast = idx === result.towers.length - 2;
            const prefix = isLast ? '+--' : '+--';
            const connector = isLast ? ' ' : '|';
            signalFlowDiagram.push(
                `     ${prefix} Input ${idx + 2}: ${tower.id}`,
                `     ${connector}       +-- ATMOSPHERIC EQ: +${Object.values(tower.atmosphericLoss).reduce((a,b) => a+b, 0).toFixed(1)}dB boost promedio`,
                `     ${connector}       +-- Delay: ${tower.delayTime.toFixed(2)}ms`,
                `     ${connector}       +-- Gain: ${tower.gainTrim.toFixed(1)}dB`,
                ``
            );
        });
    } else {
        signalFlowDiagram.push(`     |`);
    }

    // Subwoofer Input
    if (acousticAnalysis.phaseAlignment) {
        signalFlowDiagram.push(
            `     +-- Input N: SUBWOOFERS (${state.subModel})`,
            `             +-- HPF @ ${state.crossoverFreq}Hz (${state.crossoverFilterType})`,
            `             +-- Phase Align Delay: ${acousticAnalysis.phaseAlignment.recommendedSubDelay.toFixed(2)}ms`,
            `             +-- Polarity: ${acousticAnalysis.phaseAlignment.recommendedPolarity.toUpperCase()}`
        );
    }

    autoTable(doc, {
        startY: patchY,
        body: signalFlowDiagram.map(line => [line]),
        theme: 'plain',
        bodyStyles: { fontSize: 7, cellPadding: 0.8 },
        margin: { left: 18 }
    });
    patchY = (doc as any).lastAutoTable.finalY + 8;

    // KEY CONCEPTS
    doc.setFontSize(10);
    doc.setTextColor(147, 51, 234); // Purple
    doc.text("3. CONCEPTOS CLAVE", 14, patchY);
    patchY += 5;

    const keyConcepts = [
        ['ROOM EQ (Consola Master)', 'Corrección global de problemas acústicos de la sala (RT60, modos, reflexiones). Solo cortes, nunca boosts.'],
        ['ATMOSPHERIC EQ (DSP)', 'Compensación por torre según distancia y absorción del aire. Aplicada individualmente en cada input del DSP.'],
        ['DELAY ALIGNMENT (DSP)', 'Sincronización temporal para que todas las torres lleguen al mismo tiempo a la audiencia.'],
        ['PHASE ALIGNMENT (Subs)', 'Ajuste de polaridad y delay para coherencia acústica entre PA y subwoofers en frecuencia de crossover.']
    ];

    autoTable(doc, {
        startY: patchY,
        head: [['CONCEPTO', 'DESCRIPCIÓN']],
        body: keyConcepts,
        theme: 'striped',
        headStyles: { fillColor: [107, 114, 128], fontSize: 9 },
        bodyStyles: { fontSize: 8 },
        columnStyles: {
            0: { cellWidth: 50, fontStyle: 'bold' },
            1: { cellWidth: 140 }
        }
    });
    patchY = (doc as any).lastAutoTable.finalY + 15;

    // ===================================================================
    // EQUIPMENT LIST (BILL OF MATERIALS)
    // ===================================================================

    if (logistics.billOfMaterials) {
        const bom = logistics.billOfMaterials;

        // Check if we need a new page
        if (patchY > 240) {
            doc.addPage();
            patchY = 20;
        }

        doc.setFontSize(14);
        doc.setTextColor(0, 0, 0);
        doc.text("LISTA DE EQUIPOS NECESARIOS (BILL OF MATERIALS)", 14, patchY);
        patchY += 5;

        doc.setFontSize(8);
        doc.setTextColor(100, 100, 100);
        doc.text("Lista completa de equipamiento requerido para el evento. Los precios no están incluidos.", 14, patchY);
        patchY += 8;

        // AUDIO EQUIPMENT
        if (bom.audio.length > 0) {
            doc.setFontSize(11);
            doc.setTextColor(59, 130, 246); // Blue
            doc.text("EQUIPOS DE AUDIO", 14, patchY);
            patchY += 5;

            autoTable(doc, {
                startY: patchY,
                head: [['CATEGORÍA', 'EQUIPO', 'CANTIDAD', 'NOTAS']],
                body: bom.audio.map(item => [
                    item.category,
                    item.item,
                    `${item.quantity} ${item.unit}`,
                    item.notes || ''
                ]),
                theme: 'striped',
                headStyles: { fillColor: [59, 130, 246], fontSize: 8, halign: 'center' },
                bodyStyles: { fontSize: 7 },
                columnStyles: {
                    0: { cellWidth: 35, fontStyle: 'bold' },
                    1: { cellWidth: 60 },
                    2: { cellWidth: 25, halign: 'center' },
                    3: { cellWidth: 60, fontSize: 6.5 }
                }
            });
            patchY = (doc as any).lastAutoTable.finalY + 8;
        }

        // ELECTRICAL EQUIPMENT
        if (bom.electrical.length > 0) {
            if (patchY > 240) {
                doc.addPage();
                patchY = 20;
            }

            doc.setFontSize(11);
            doc.setTextColor(234, 179, 8); // Yellow
            doc.text("EQUIPOS ELÉCTRICOS", 14, patchY);
            patchY += 5;

            autoTable(doc, {
                startY: patchY,
                head: [['CATEGORÍA', 'EQUIPO', 'CANTIDAD', 'NOTAS']],
                body: bom.electrical.map(item => [
                    item.category,
                    item.item,
                    `${item.quantity} ${item.unit}`,
                    item.notes || ''
                ]),
                theme: 'striped',
                headStyles: { fillColor: [234, 179, 8], fontSize: 8, halign: 'center' },
                bodyStyles: { fontSize: 7 },
                columnStyles: {
                    0: { cellWidth: 35, fontStyle: 'bold' },
                    1: { cellWidth: 60 },
                    2: { cellWidth: 25, halign: 'center' },
                    3: { cellWidth: 60, fontSize: 6.5 }
                }
            });
            patchY = (doc as any).lastAutoTable.finalY + 8;
        }

        // NETWORK EQUIPMENT
        if (bom.network.length > 0) {
            if (patchY > 240) {
                doc.addPage();
                patchY = 20;
            }

            doc.setFontSize(11);
            doc.setTextColor(16, 185, 129); // Green
            doc.text("EQUIPOS DE RED", 14, patchY);
            patchY += 5;

            autoTable(doc, {
                startY: patchY,
                head: [['CATEGORÍA', 'EQUIPO', 'CANTIDAD', 'NOTAS']],
                body: bom.network.map(item => [
                    item.category,
                    item.item,
                    `${item.quantity} ${item.unit}`,
                    item.notes || ''
                ]),
                theme: 'striped',
                headStyles: { fillColor: [16, 185, 129], fontSize: 8, halign: 'center' },
                bodyStyles: { fontSize: 7 },
                columnStyles: {
                    0: { cellWidth: 35, fontStyle: 'bold' },
                    1: { cellWidth: 60 },
                    2: { cellWidth: 25, halign: 'center' },
                    3: { cellWidth: 60, fontSize: 6.5 }
                }
            });
            patchY = (doc as any).lastAutoTable.finalY + 8;
        }

        // RIGGING EQUIPMENT
        if (bom.rigging.length > 0) {
            if (patchY > 240) {
                doc.addPage();
                patchY = 20;
            }

            doc.setFontSize(11);
            doc.setTextColor(239, 68, 68); // Red
            doc.text("EQUIPOS DE RIGGING", 14, patchY);
            patchY += 5;

            autoTable(doc, {
                startY: patchY,
                head: [['CATEGORÍA', 'EQUIPO', 'CANTIDAD', 'NOTAS']],
                body: bom.rigging.map(item => [
                    item.category,
                    item.item,
                    `${item.quantity} ${item.unit}`,
                    item.notes || ''
                ]),
                theme: 'striped',
                headStyles: { fillColor: [239, 68, 68], fontSize: 8, halign: 'center' },
                bodyStyles: { fontSize: 7 },
                columnStyles: {
                    0: { cellWidth: 35, fontStyle: 'bold' },
                    1: { cellWidth: 60 },
                    2: { cellWidth: 25, halign: 'center' },
                    3: { cellWidth: 60, fontSize: 6.5 }
                }
            });
            patchY = (doc as any).lastAutoTable.finalY + 8;
        }

        // CABLING
        if (bom.cabling.length > 0) {
            if (patchY > 240) {
                doc.addPage();
                patchY = 20;
            }

            doc.setFontSize(11);
            doc.setTextColor(107, 114, 128); // Gray
            doc.text("CABLEADO Y SEÑAL", 14, patchY);
            patchY += 5;

            autoTable(doc, {
                startY: patchY,
                head: [['CATEGORÍA', 'CABLE', 'CANTIDAD', 'NOTAS']],
                body: bom.cabling.map(item => [
                    item.category,
                    item.item,
                    `${item.quantity} ${item.unit}`,
                    item.notes || ''
                ]),
                theme: 'striped',
                headStyles: { fillColor: [107, 114, 128], fontSize: 8, halign: 'center' },
                bodyStyles: { fontSize: 7 },
                columnStyles: {
                    0: { cellWidth: 35, fontStyle: 'bold' },
                    1: { cellWidth: 60 },
                    2: { cellWidth: 25, halign: 'center' },
                    3: { cellWidth: 60, fontSize: 6.5 }
                }
            });
            patchY = (doc as any).lastAutoTable.finalY + 8;
        }

        // DISCLAIMER
        if (patchY > 260) {
            doc.addPage();
            patchY = 20;
        }

        doc.setFontSize(8);
        doc.setTextColor(200, 0, 0);
        doc.text("NOTA IMPORTANTE: Esta lista de equipos es un estimado basado en el diseño del sistema.", 14, patchY);
        patchY += 4;
        doc.setTextColor(100, 100, 100);
        doc.text("Las cantidades finales pueden variar según condiciones del venue y requerimientos específicos del evento.", 14, patchY);
        patchY += 4;
        doc.text("Los precios no están incluidos. Consulte con su proveedor de equipos para cotización detallada.", 14, patchY);
    }

    if (options.watermark) stampFreePlanFooter(doc);

    doc.save(`LiveSync_${activeProject.name.replace(/\s+/g, '_')}_Full_Report.pdf`);
};