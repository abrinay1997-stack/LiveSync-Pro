
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { AppState, Project, CalculationResult } from '../types';

export const generateSystemReportPDF = async (state: AppState, activeProject: Project, result: CalculationResult) => {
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
    doc.text(`Proyecto: ${activeProject.name}`, 14, 22);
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
        ['Target SPL', `${state.targetSPL}dB (Headroom: ${acousticAnalysis.systemHeadroom.toFixed(1)}dB)`]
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
    doc.setFontSize(12);
    doc.setTextColor(0, 0, 0);
    doc.text("DISEÑO DE SUBGRAVES & TOPOLOGÍA", 14, currentY);
    currentY += 5;

    // Capture Canvas Image
    const canvas = document.getElementById('sub-polar-canvas') as HTMLCanvasElement;
    const imgData = canvas ? canvas.toDataURL('image/png') : null;
    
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
            ['Sub Time Align', result.subAlignmentDelay > 0 ? `${result.subAlignmentDelay.toFixed(2)} ms` : '0.00 ms', result.subAlignmentDelay > 0 ? 'Delay necesario' : 'Alineado físicamente'],
            ['Polaridad', result.subPolarityInvert ? 'INVERTIDA (Ø)' : 'NORMAL', result.subPolarityInvert ? 'Inversión requerida por fase' : '']
        ],
        theme: 'striped',
        headStyles: { fillColor: [168, 85, 247] }, // Purple
        columnStyles: { 0: { fontStyle: 'bold' } },
        margin: { right: 70 } // Leave space for image
    });

    if (imgData) {
        doc.addImage(imgData, 'PNG', 145, currentY, 50, 50);
        doc.setFontSize(8);
        doc.text("Patrón Polar @ 63Hz", 155, currentY + 55);
    }

    currentY = Math.max((doc as any).lastAutoTable.finalY, currentY + 60) + 10;

    // --- NEW: ADVANCED PHYSICS SECTION ---
    doc.setFontSize(12);
    doc.text("FÍSICA AVANZADA & ACÚSTICA (WST)", 14, currentY);
    currentY += 5;

    autoTable(doc, {
        startY: currentY,
        head: [['MÉTRICA AVANZADA', 'VALOR', 'INTERPRETACIÓN']],
        body: [
            ['STI (Inteligibilidad)', acousticAnalysis.sti.toFixed(2), acousticAnalysis.sti > 0.6 ? 'EXCELENTE' : acousticAnalysis.sti > 0.45 ? 'BUENO' : 'POBRE (Requiere Delays)'],
            ['Criterio WST (Heil)', acousticAnalysis.wstAnalysis.maxCouplingFreq.toFixed(0) + ' Hz', acousticAnalysis.wstAnalysis.isWSTCompliant ? 'OK (Acoplamiento coherente)' : 'FALLO (Splay excesivo)'],
            ['Grating Lobes', acousticAnalysis.wstAnalysis.gratingLobeFreq.toFixed(0) + ' Hz', 'Inicio de lóbulos espurios verticales'],
            ['Refracción Atmosférica', acousticAnalysis.refraction.gradientType, acousticAnalysis.refraction.effectDescription],
            ['Penalización Olson', acousticAnalysis.verticalCoveragePenalty.toFixed(1) + ' dB', acousticAnalysis.offAxisColoration ? 'CRÍTICO: FOH fuera del eje vertical' : 'OK: Cobertura HF aceptable']
        ],
        theme: 'grid',
        headStyles: { fillColor: [79, 70, 229] } // Indigo
    });
    currentY = (doc as any).lastAutoTable.finalY + 10;

    // --- INDOOR MODES (If applicable) ---
    if (state.venueType === 'indoor' && acousticAnalysis.roomModes.length > 0) {
        autoTable(doc, {
            startY: currentY,
            head: [['MODOS PROPIOS DE SALA (RESONANCIAS < 200Hz)']],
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
                '▮'.repeat(m.dangerLevel)
            ]),
            theme: 'striped'
        });
        currentY = (doc as any).lastAutoTable.finalY + 10;
    }

    // --- DRIFT ANALYSIS (If available) ---
    if (driftAnalysis && driftAnalysis.critical) {
        autoTable(doc, {
             startY: currentY,
             head: [['DRIFT TÉRMICO DETECTADO (Check vs Show)']],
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
            head: [['TORRE / ZONA', 'DISTANCIA', 'DELAY TIME', 'SPL PRED.', 'GAIN TRIM']],
            body: result.towers.map(t => [
                t.id,
                `${t.slantDistanceMeters.toFixed(1)}m`,
                `${t.delayTime.toFixed(2)}ms`,
                `${t.splAtTarget.toFixed(1)}dB`,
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
            ['Temp. Bobina', `${logistics.powerDynamics.voiceCoilTemp}°C`, 'Estimado 2h @ Max'],
            ['Compresión Térmica', `${logistics.powerDynamics.powerCompressionDB} dB`, 'Pérdida por Calor']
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
            ['Carga por Punto', `${logistics.riggingAnalysis.loadPerPoint} kg (Factor Dinámico 1.25x)`],
            ['Seguridad Rigging', `Margen usado: ${logistics.riggingAnalysis.safetyMargin}% (${logistics.riggingAnalysis.safetyStatus.toUpperCase()})`],
            ['Red Audio', `${state.networkConfig.protocol.toUpperCase()} @ ${state.networkConfig.sampleRate}Hz`],
            ['Ancho de Banda', `${logistics.networkAnalysis.bandwidthMbps} Mbps (${logistics.networkAnalysis.linkStatus})`]
        ],
        theme: 'striped',
        headStyles: { fillColor: [59, 130, 246] } // Blue
    });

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

    doc.save(`LiveSync_${activeProject.name.replace(/\s+/g, '_')}_Full_Report.pdf`);
};
