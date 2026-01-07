
import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
    Waves, Thermometer, Zap, PenTool, ShieldCheck, FileText, Activity,
    ChevronRight, ChevronLeft, CheckCircle2, Menu, X, ArrowRight,
    Lock, User, Mail, FileCheck, Shield, Box, ShoppingCart,
    BadgeCheck, Check, Minus, Database, Store, Star, Instagram, Facebook, Youtube, Twitter, Power,
    Clock, Volume2, Layers, GitMerge, Network, List, Layout, Cloud, Users, Cpu, Radio, Server, Globe,
    Sliders, ChevronDown
} from 'lucide-react';

interface LandingPageProps {
    onLoginClick: () => void;
    onOpenDirectory?: () => void;
    initialAction?: 'pricing' | null;
    onClearAction?: () => void;
}

// ... (Feature Sets and other constants remain unchanged)
const FEATURE_SETS = {
    lf: [
        { title: "Precision Delay Alignment", desc: "Cálculo geométrico exacto (Slant) con corrección por Efecto Haas. Sincronización perfecta de torres." },
        { title: "Gain Shading Calculator", desc: "Calcula la atenuación necesaria por distancia para una cobertura SPL homogénea (Iso-SPL)." },
        { title: "Precision Delay Alignment", desc: "Cálculo geométrico exacto con corrección Haas." },
        { title: "Gain Shading Calculator", desc: "Atenuación por distancia para cobertura homogénea." },
        { title: "Thermal Drift Prediction", desc: "Predicción Delta-Time por cambio de temperatura." },
        { title: "Atmospheric EQ (ISO 9613)", desc: "Compensación de pérdida de HF por humedad." },
        { title: "Real-Time Polar Plots", desc: "Visualiza el patrón de directividad de Subs." },
        { title: "Array Fingerprint", desc: "Análisis de salud de Splay y Over-Coupling." },
        { title: "CAD / DXF Export", desc: "Exporta tu diseño 3D a AutoCAD/Vectorworks." },
        { title: "Infraestructura & Logística Power Analysis", desc: "Calculadora de Carga de Fases y Factor de Potencia." },
        { title: "Network Calculator", desc: "Ancho de banda para Dante/AVB (48k/96k)." },
        { title: "Auto Patching", desc: "Generador automático de Input/Output List." },
        { title: "Master PDF Report", desc: "Genera Riders Técnicos y Reportes completos." },
        { title: "Thermal Drift Prediction", desc: "Predicción Delta-Time por cambio de temperatura. Ajusta tus delays antes del show sin medir." },
        { title: "Atmospheric EQ (ISO 9613)", desc: "Compensación de pérdida de HF por humedad banda por banda (1k-16kHz)." }
    ],
    mf: [
        { title: "Subwoofer Designer", desc: "Diseña arreglos Cardioides, End-Fire y Omni con tiempos de delay y separación física exacta." },
        { title: "Precision Delay Alignment", desc: "Cálculo geométrico exacto con corrección Haas." },
        { title: "Gain Shading Calculator", desc: "Atenuación por distancia para cobertura homogénea." },
        { title: "Thermal Drift Prediction", desc: "Predicción Delta-Time por cambio de temperatura." },
        { title: "Atmospheric EQ (ISO 9613)", desc: "Compensación de pérdida de HF por humedad." },
        { title: "Real-Time Polar Plots", desc: "Visualiza el patrón de directividad de Subs." },
        { title: "Array Fingerprint", desc: "Análisis de salud de Splay y Over-Coupling." },
        { title: "CAD / DXF Export", desc: "Exporta tu diseño 3D a AutoCAD/Vectorworks." },
        { title: "Infraestructura & Logística Power Analysis", desc: "Calculadora de Carga de Fases y Factor de Potencia." },
        { title: "Network Calculator", desc: "Ancho de banda para Dante/AVB (48k/96k)." },
        { title: "Auto Patching", desc: "Generador automático de Input/Output List." },
        { title: "Master PDF Report", desc: "Genera Riders Técnicos y Reportes completos." },
        { title: "Real-Time Polar Plots", desc: "Visualiza el patrón de directividad de tus Subs (Omni/Cardioide) en tiempo real." },
        { title: "Array Fingerprint", desc: "Análisis de salud de Splay. Detecta roturas de línea (Broken Line) y Over-Coupling." },
        { title: "Indoor Acoustics (RT60)", desc: "Estimación de Tiempo de Reverberación (Sabine) y Distancia Crítica para recintos cerrados." },
        { title: "CAD / DXF Export", desc: "Exporta tu diseño 3D a AutoCAD/Vectorworks para verificar montaje y líneas de visión." }
    ],
    hf: [
        { title: "Power Analysis", desc: "Calculadora de Carga de Fases (L1/L2/L3), Neutro y Factor de Potencia. Previene sobrecargas." },
        { title: "Network Calculator", desc: "Ancho de banda para Dante/AVB (48k/96k). Detecta saturación de enlace Gigabit." },
        { title: "Precision Delay Alignment", desc: "Cálculo geométrico exacto con corrección Haas." },
        { title: "Gain Shading Calculator", desc: "Atenuación por distancia para cobertura homogénea." },
        { title: "Thermal Drift Prediction", desc: "Predicción Delta-Time por cambio de temperatura." },
        { title: "Atmospheric EQ (ISO 9613)", desc: "Compensación de pérdida de HF por humedad." },
        { title: "Real-Time Polar Plots", desc: "Visualiza el patrón de directividad de Subs." },
        { title: "Array Fingerprint", desc: "Análisis de salud de Splay y Over-Coupling." },
        { title: "CAD / DXF Export", desc: "Exporta tu diseño 3D a AutoCAD/Vectorworks." },
        { title: "Infraestructura & Logística Power Analysis", desc: "Calculadora de Carga de Fases y Factor de Potencia." },
        { title: "Network Calculator", desc: "Ancho de banda para Dante/AVB (48k/96k)." },
        { title: "Auto Patching", desc: "Generador automático de Input/Output List." },
        { title: "Master PDF Report", desc: "Genera Riders Técnicos y Reportes completos." },
        { title: "Auto Patching", desc: "Generador automático de Input/Output List. Asigna amplificadores y canales por zona." },
        { title: "Cable Damping Factor", desc: "Cálculo de pérdida de voltaje y Damping Factor efectivo según calibre y longitud de cable." },
        { title: "Rigging Safety", desc: "Estimación de peso total y carga por punto. Alertas de SWL y viento." },
        { title: "Master PDF Report", desc: "Genera Riders Técnicos y Reportes de Ingeniería completos con un click." }
    ]
};

const coreFeatures = [
    { id: '1', title: 'Cloud Sync', description: 'Base de datos en tiempo real. Tus proyectos sincronizados en todos tus dispositivos y con tu equipo.', icon: Cloud },
    { id: '2', title: 'Thermal Physics', description: 'Motor de predicción climática. Ajusta delays por temperatura y simula refracción por viento.', icon: Thermometer },
    { id: '3', title: 'Advanced Acoustics', description: 'Análisis WST, Directividad Olson, Modos de Sala y predicción de inteligibilidad STI.', icon: Waves },
    { id: '4', title: 'Team Management', description: 'Gestión corporativa. Crea equipos, asigna roles y centraliza la ingeniería de tus eventos.', icon: Users },
];

const secondaryFeatures = [
    { id: '5', title: 'Power Dynamics', description: 'Simulación de compresión térmica y carga eléctrica trifásica.', icon: Zap },
    { id: '6', title: 'Rigging Safety', description: 'Cálculo vectorial de bridles y cargas dinámicas.', icon: ShieldCheck },
    { id: '7', title: 'Network Audio', description: 'Ancho de banda Dante/AVB y topología de red.', icon: Network },
    { id: '8', title: 'CAD Interop', description: 'Exportación DXF 3D para integración con CAD.', icon: PenTool }
];

const signalNodes = [
    { id: 1, role: "CLOUD CORE", name: "Jefe de Audio", job: "System Owner", company: "Rental Co.", freq: "SYNC", gain: "ACTIVE", status: "ONLINE", text: "Creo el proyecto en la oficina, asigno los recursos y cuando mis técnicos llegan al venue, ya tienen el diseño en sus tablets. La sincronización es instantánea.", color: "text-cyan-400", borderColor: "border-cyan-400" },
    { id: 2, role: "FIELD UNIT", name: "System Tech", job: "On-Site", company: "Touring", freq: "WST", gain: "SAFE", status: "ALIGNED", text: "La alerta de 'Grating Lobes' me salvó el show. El software detectó que mi splay era muy agresivo y rompía la coherencia de línea antes de colgar el PA.", color: "text-purple-400", borderColor: "border-purple-400" },
    { id: 3, role: "LOGISTICS", name: "Prod. Manager", job: "Logística", company: "Festival", freq: "POWER", gain: "STABLE", status: "BALANCED", text: "El reporte de consumo eléctrico es exacto. Pude dimensionar el generador correctamente considerando la corriente de inrush y el factor de potencia.", color: "text-emerald-400", borderColor: "border-emerald-400" }
];

const faqs = [
    { question: "¿Funciona en Windows y Mac?", answer: "Sí. LiveSync PRO es una PWA (Progressive Web App). Esto significa que funciona en cualquier navegador moderno (Chrome, Safari, Edge) en Windows, Mac, iPad y Tablets Android. No requiere instalación compleja." },
    { question: "¿Necesito internet para usarlo?", answer: "Solo para el primer acceso (login). Una vez cargada, la aplicación almacena los módulos de cálculo localmente y puedes trabajar 100% offline en el show." },
    { question: "¿Qué significa Licencia 'Lifetime'?", answer: "Significa que realizas un único pago y tienes acceso al software para siempre, incluyendo las actualizaciones futuras de la versión PRO. No hay cargos mensuales ni anuales ocultos." },
    { question: "¿Puedo exportar mis diseños?", answer: "Sí. Puedes exportar tus diseños de subwoofers y alineación a formato DXF (compatible con AutoCAD, Vectorworks y SketchUp) y generar reportes PDF para el equipo de montaje." },
    { question: "¿Incluye actualizaciones futuras?", answer: "Absolutamente. Tu licencia Lifetime incluye todas las actualizaciones menores (v1.2, v1.5, etc.) y parches de seguridad sin costo adicional." },
    { question: "¿Tienen política de reembolso?", answer: "Sí. Ofrecemos una garantía de satisfacción de 7 días. Si el software no cumple con las funciones descritas, te devolvemos el 100% de tu dinero." },
    { question: "¿Puedo usarlo en múltiples equipos?", answer: "La licencia es por usuario. Puedes tener tu sesión iniciada en tu laptop personal y en tu tablet de campo simultáneamente sin problemas." },
    { question: "¿Reemplaza a Smaart o Soundvision?", answer: "No, los complementa. Soundvision es para predicción SPL (mapas de calor) y Smaart para medición FFT. LiveSync es el 'puente' matemático: calcula los delays, arregla los subs y ajusta por temperatura, algo que las otras herramientas no hacen automáticamente." }
];

const POLICY_CONTENT: Record<string, { title: string; content: React.ReactNode }> = {
    privacy: { title: "Política de Privacidad", content: ( <div className="space-y-4 text-slate-300 text-sm leading-relaxed"><p><strong>Última actualización: Octubre 2024</strong></p><p>En LiveSync PRO, nos tomamos su privacidad muy en serio. Esta política describe cómo recopilamos, usamos y protegemos su información personal.</p><h4 className="text-white font-semibold mt-4">1. Recopilación de Datos</h4><p>Solo recopilamos la información necesaria para procesar su compra y crear su cuenta de usuario: Nombre, Correo Electrónico y Datos de Facturación básicos. No almacenamos información de tarjetas de crédito; estas son procesadas de forma segura a través de PayPal.</p><h4 className="text-white font-semibold mt-4">2. Uso de la Información</h4><p>Utilizamos sus datos exclusivamente para:</p><ul className="list-disc pl-5 space-y-1"><li>Proporcionar acceso a la aplicación LiveSync PRO.</li><li>Enviar actualizaciones críticas del software y notificaciones de seguridad.</li><li>Brindar soporte técnico solicitado por usted.</li></ul><h4 className="text-white font-semibold mt-4">3. Seguridad</h4><p>Implementamos medidas de seguridad estándar de la industria (encriptación SSL) para proteger sus datos durante la transmisión y el almacenamiento.</p></div> ) },
    terms: { title: "Términos de Servicio", content: ( <div className="space-y-4 text-slate-300 text-sm leading-relaxed"><p>Al adquirir y utilizar LiveSync PRO, usted acepta los siguientes términos:</p><h4 className="text-white font-semibold mt-4">1. Licencia de Uso</h4><p>Se le otorga una licencia personal, no transferible para utilizar el software mientras su suscripción esté activa.</p><h4 className="text-white font-semibold mt-4">2. Propiedad Intelectual</h4><p>Todo el código, diseño y algoritmos (incluyendo el motor de cálculo de Drift Térmico) son propiedad exclusiva de Live Sync Audio.</p><h4 className="text-white font-semibold mt-4">3. Limitación de Responsabilidad</h4><p>LiveSync PRO es una herramienta de asistencia. El ingeniero es responsable final de la seguridad física de los montajes y de los niveles de presión sonora. No nos hacemos responsables por daños a equipos derivados de cálculos incorrectos imputados por el usuario.</p><h4 className="text-white font-semibold mt-4">4. Política de Reembolso</h4><p>Ofrecemos una garantía de devolución de dinero de 7 días si el software no cumple con las funciones descritas, previa comunicación con soporte técnico.</p></div> ) },
    support: { title: "Centro de Soporte", content: ( <div className="space-y-4 text-slate-300 text-sm leading-relaxed"><p>Estamos aquí para ayudarte a sacar el máximo provecho de LiveSync PRO.</p><div className="bg-white/5 p-4 rounded-lg border border-white/10 mt-4"><h4 className="text-white font-semibold mb-2 flex items-center gap-2"><Mail size={16}/> Contacto Directo</h4><p className="mb-2">Para consultas técnicas o problemas de facturación:</p><a href="mailto:support@livesync.pro" className="text-cyan-400 hover:underline">support@livesync.pro</a><p className="text-xs text-slate-500 mt-2">Tiempo de respuesta estimado: 24 horas hábiles.</p></div><h4 className="text-white font-semibold mt-6">Preguntas Frecuentes</h4><ul className="list-disc pl-5 space-y-2"><li><strong>¿Funciona offline?</strong> Sí, LiveSync PRO es una PWA y funciona sin internet una vez cargada.</li><li><strong>¿Puedo usarlo en múltiples dispositivos?</strong> Sí, tu licencia permite acceso desde tu laptop y tablet simultáneamente.</li></ul></div> ) }
};

// ... (Background, FeatureCard, LicenseFeatureCard, FeatureReview, CheckItem, Comparison remain unchanged)
const Background = () => {
    const [isMobile, setIsMobile] = useState(false);

    useEffect(() => {
        setIsMobile(window.innerWidth < 768);
        const handleResize = () => setIsMobile(window.innerWidth <768);
        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
    }, []);

    const width = 1920;
    const height = 1080;

    const generatePaths = (config: any) => {
        const paths = [];
        const lines = isMobile ? Math.floor(config.lines * 0.3) : config.lines;
        
        for (let i = 0; i < lines; i++) {
            const p = i / lines;
            const sx = config.startX + (config.spreadSX * i);
            const sy = config.startY + (config.spreadSY * i);
            const ex = config.endX + (config.spreadEX * i);
            const ey = config.endY + (config.spreadEY * i);
            const turbX = Math.sin(p * Math.PI * 1.5) * config.turbulence;
            const turbY = Math.cos(p * Math.PI * 1.5) * config.turbulence;
            const cp1x = sx + config.ctrl1OffsetX + turbX;
            const cp1y = sy + config.ctrl1OffsetY + turbY;
            const cp2x = ex + config.ctrl2OffsetX - turbX;
            const cp2y = ey + config.ctrl2OffsetY + turbY;
            const d = `M ${sx},${sy} C ${cp1x},${cp1y} ${cp2x},${cp2y} ${ex},${ey}`;

            paths.push(
                <path key={i} d={d} stroke={`url(#${config.gradient})`} strokeWidth={config.strokeWidth} fill="none" strokeOpacity={config.opacity} />
            );
        }
        return paths;
    };

    const layer1 = useMemo(() => generatePaths({ lines: 12, gradient: "gradMagenta", startX: -600, startY: height + 100, endX: width + 500, endY: 400, spreadSX: 4, spreadSY: -8, spreadEX: -2, spreadEY: 6, ctrl1OffsetX: -500, ctrl1OffsetY: -1100, ctrl2OffsetX: 500, ctrl2OffsetY: 900, turbulence: 120, opacity: 0.4, strokeWidth: 0.8 }), [isMobile]);
    const layer2 = useMemo(() => generatePaths({ lines: 10, gradient: "gradCyan", startX: 100, startY: -200, endX: width/2 + 200, endY: height + 200, spreadSX: 8, spreadSY: 0, spreadEX: 12, spreadEY: 0, ctrl1OffsetX: 300, ctrl1OffsetY: 900, ctrl2OffsetX: -300, ctrl2OffsetY: -500, turbulence: 90, strokeWidth: 0.6, opacity: 0.35 }), [isMobile]);
    const layer3 = useMemo(() => generatePaths({ lines: 8, gradient: "gradPurple", startX: -300, startY: height * 0.7, endX: width + 300, endY: height * 0.3, spreadSX: 2, spreadSY: 15, spreadEX: 2, spreadEY: -15, ctrl1OffsetX: 900, ctrl1OffsetY: -600, ctrl2OffsetX: -900, ctrl2OffsetY: 600, turbulence: 60, strokeWidth: 0.5, opacity: 0.25 }), [isMobile]);
    
    return (
        <div className="fixed top-0 left-0 w-full h-full z-0 pointer-events-none overflow-hidden bg-[#080112]">
            <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="xMidYMid slice" className="w-full h-full mix-blend-screen" style={{ display: 'block' }}>
                <defs>
                    <linearGradient id="gradCyan" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stopColor="#00f2ff" /><stop offset="100%" stopColor="#4361ee" /></linearGradient>
                    <linearGradient id="gradMagenta" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stopColor="#f72585" /><stop offset="100%" stopColor="#7209b7" /></linearGradient>
                    <linearGradient id="gradPurple" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stopColor="#cc00ff" /><stop offset="100%" stopColor="#3a0ca3" /></linearGradient>
                </defs>
                <g className={isMobile ? "" : "wave-group"}>{layer1}</g>
                <g className={isMobile ? "" : "wave-group"} style={{ animationDelay: '-2s', animationDuration: '14s' }}>{layer2}</g>
                <g className={isMobile ? "" : "wave-group"} style={{ animationDelay: '-5s', animationDuration: '18s' }}>{layer3}</g>
            </svg>
        </div>
    );
};

const FeatureCard = ({ feature, minimal = false, active = true }: { feature: any, minimal?: boolean, active?: boolean }) => {
    const Icon = feature.icon;
    return (
        <div className={`group relative p-8 rounded-[2.5rem] bg-white/5 border transition-all duration-700 h-full flex flex-col items-center text-center overflow-hidden ${active ? 'border-white/20 bg-white/[0.08] shadow-[0_0_50px_-10px_rgba(6,182,212,0.15)] backdrop-blur-3xl' : 'border-white/5 bg-transparent'}`}>
            <div className={`absolute -right-12 -top-12 w-40 h-40 bg-cyan-500/20 blur-[80px] rounded-full opacity-0 transition-opacity duration-700 ${active ? 'opacity-100' : ''}`} />
            <div className="relative z-10 flex-1 flex flex-col items-center justify-center">
                <div className="mb-6 relative">
                    <div className={`absolute inset-0 bg-cyan-500/20 blur-xl rounded-full transition-opacity duration-500 ${active ? 'opacity-100' : 'opacity-0'}`}></div>
                    <div className={`relative p-5 rounded-2xl border transition-all duration-500 shadow-2xl ${active ? 'bg-gradient-to-b from-white/10 to-white/5 border-white/20 text-cyan-400 scale-110' : 'bg-white/5 border-white/5 text-slate-500'}`}>
                        <Icon size={32} strokeWidth={1.5} />
                    </div>
                </div>
                <h3 className={`font-bold text-slate-100 mb-4 tracking-tight leading-tight transition-all duration-500 ${active ? 'text-3xl text-white' : 'text-xl text-slate-500'}`}>{feature.title}</h3>
                {!minimal && <p className={`text-slate-300 leading-relaxed font-light transition-all duration-500 ${active ? 'text-base opacity-100' : 'text-sm opacity-40'}`}>{feature.description}</p>}
            </div>
        </div>
    );
};

const LicenseFeatureCard = ({ icon, title, desc, color }: any) => (
    <div className="bg-white/5 border border-white/5 rounded-xl p-4 hover:bg-white/10 transition-all group">
        <div className={`${color} mb-3 group-hover:scale-110 transition-transform duration-300`}>{icon}</div>
        <h3 className="text-white font-bold text-sm mb-1">{title}</h3>
        <p className="text-xs text-slate-400 leading-relaxed">{desc}</p>
    </div>
);

const FeatureReview = ({ title, desc, icon }: any) => (
    <div className="flex gap-4 p-3 bg-white/5 rounded-xl border border-white/5">
        <div className="shrink-0 mt-1">{icon}</div>
        <div>
            <h4 className="text-slate-200 font-bold text-xs mb-1">{title}</h4>
            <p className="text-[11px] text-slate-400 leading-relaxed">{desc}</p>
        </div>
    </div>
);

const CheckItem = ({ text }: { text: string }) => (
    <div className="flex items-center gap-3">
        <div className="text-cyan-500 shrink-0"><CheckCircle2 size={16} /></div>
        <span className="text-slate-300 text-xs">{text}</span>
    </div>
);

const Comparison = () => {
    const [isPowered, setIsPowered] = useState(true);
    const [knobIndices, setKnobIndices] = useState({ lf: 0, mf: 0, hf: 0 });
    const [activeSource, setActiveSource] = useState<'lf'|'mf'|'hf'|null>('lf');
    const [latency, setLatency] = useState("0.8ms");
    const [curvePath, setCurvePath] = useState("M0,100 L500,100");
    const frameRef = useRef(0);

    const togglePower = () => {
        const newState = !isPowered;
        setIsPowered(newState);
        if (newState) { setActiveSource('lf'); setLatency("0.8ms"); } 
        else { setActiveSource(null); setLatency("---"); }
    };

    const cycleKnob = (key: 'lf'|'mf'|'hf') => {
        if (!isPowered) return;
        setKnobIndices(prev => ({ ...prev, [key]: (prev[key] + 1) % FEATURE_SETS[key].length }));
        setActiveSource(key);
    };

    useEffect(() => {
        const updateCurve = () => {
            if (!isPowered) { setCurvePath("M0,100 L500,100"); return; }
            const time = Date.now() / 1000;
            let lfBoost = activeSource === 'lf' ? 40 : 0;
            let mfBoost = activeSource === 'mf' ? 40 : 0;
            let hfBoost = activeSource === 'hf' ? 40 : 0;
            const baseH = 100;
            const noise = Math.sin(time * 2) * 5;
            const d = `M0,120 C50,${baseH - lfBoost + noise} 100,${baseH - lfBoost - noise} 150,${baseH - (lfBoost+mfBoost)/2} S250,${baseH - mfBoost + noise} 300,${baseH - (mfBoost+hfBoost)/2} S400,${baseH - hfBoost - noise} 500,${baseH - hfBoost}`;
            setCurvePath(d);
            frameRef.current = requestAnimationFrame(updateCurve);
        };
        updateCurve();
        return () => cancelAnimationFrame(frameRef.current);
    }, [isPowered, activeSource]);

    const getRotation = (key: 'lf'|'mf'|'hf') => (knobIndices[key] / FEATURE_SETS[key].length) * 360;
    const activeFeature = activeSource ? FEATURE_SETS[activeSource][knobIndices[activeSource]] : null;

    return (
        <section className="relative z-10 max-w-6xl mx-auto px-4">
            <div className="text-center mb-20">
                <h2 className="text-3xl md:text-5xl font-light text-white mb-6 tracking-tight">Arquitectura de <span className="font-medium text-cyan-400">Sistema</span></h2>
                <p className="text-slate-300 max-w-xl mx-auto font-light leading-relaxed">Control total. Interactúa con los módulos para visualizar la profundidad de ingeniería que LiveSync Pro aplica a tu diseño.</p>
            </div>
            <div className="relative rounded-lg bg-[#0f1115] border border-slate-700 shadow-2xl overflow-hidden select-none">
                <div className="absolute top-4 left-4 w-3 h-3 rounded-full bg-slate-600 shadow-[inset_0_1px_2px_rgba(0,0,0,0.5)] border border-slate-500 flex items-center justify-center"><div className="w-full h-[1px] bg-slate-800 rotate-45"></div></div>
                <div className="absolute top-4 right-4 w-3 h-3 rounded-full bg-slate-600 shadow-[inset_0_1px_2px_rgba(0,0,0,0.5)] border border-slate-500 flex items-center justify-center"><div className="w-full h-[1px] bg-slate-800 rotate-45"></div></div>
                <div className="absolute bottom-4 left-4 w-3 h-3 rounded-full bg-slate-600 shadow-[inset_0_1px_2px_rgba(0,0,0,0.5)] border border-slate-500 flex items-center justify-center"><div className="w-full h-[1px] bg-slate-800 rotate-45"></div></div>
                <div className="absolute bottom-4 right-4 w-3 h-3 rounded-full bg-slate-600 shadow-[inset_0_1px_2px_rgba(0,0,0,0.5)] border border-slate-500 flex items-center justify-center"><div className="w-full h-[1px] bg-slate-800 rotate-45"></div></div>

                <div className="bg-[#1a1d24] border-b border-slate-700 px-8 py-4 flex justify-between items-center">
                    <div className="flex items-center gap-3">
                        <div className={`w-2 h-2 rounded-full ${isPowered ? 'bg-cyan-400 shadow-[0_0_8px_#06b6d4]' : 'bg-red-900'}`}></div>
                        <span className="text-xs font-mono text-slate-400 tracking-[0.3em] uppercase">LiveSync // ENG_CORE_V2</span>
                    </div>
                    <div className="hidden sm:flex gap-1">{[...Array(10)].map((_,i) => <div key={i} className="w-1 h-4 bg-slate-800 rounded-sm"></div>)}</div>
                </div>

                <div className="p-6 md:p-10 grid lg:grid-cols-[1fr_1.5fr_1fr] gap-8 items-center bg-[linear-gradient(to_bottom,#13161c,#0b0d10)]">
                    <div className="flex flex-col gap-8 border-r border-slate-800 pr-6">
                        <div className="flex items-center gap-4 group cursor-pointer" onClick={() => cycleKnob('lf')}>
                            <div className="relative w-14 h-14 rounded-full bg-gradient-to-b from-[#2a2e36] to-[#15171b] border border-slate-600 shadow-lg flex items-center justify-center transition-transform duration-500" style={{ transform: `rotate(${getRotation('lf')}deg)` }}>
                                <div className="absolute top-1 w-1 h-2 bg-white rounded-full shadow-[0_0_5px_white]"></div>
                                <Activity size={20} className="text-slate-500 transform" style={{ transform: `rotate(${-getRotation('lf')}deg)` }} /> 
                            </div>
                            <div><div className="text-[10px] font-mono text-purple-400 uppercase tracking-wider mb-1 flex items-center gap-2">FREQ<span className={`w-2 h-2 rounded-full ${activeSource === 'lf' && isPowered ? 'bg-purple-400 shadow-[0_0_5px_#a855f7]' : 'bg-slate-800'}`}></span></div><div className="text-sm font-bold text-slate-300 group-hover:text-white transition-colors">TAP_HERE</div></div>
                        </div>
                        <div className="flex items-center gap-4 group cursor-pointer" onClick={() => cycleKnob('mf')}>
                            <div className="relative w-14 h-14 rounded-full bg-gradient-to-b from-[#2a2e36] to-[#15171b] border border-slate-600 shadow-lg flex items-center justify-center transition-transform duration-500" style={{ transform: `rotate(${getRotation('mf')}deg)` }}>
                                <div className="absolute top-1 w-1 h-2 bg-cyan-400 rounded-full shadow-[0_0_5px_#06b6d4]"></div>
                                <Waves size={20} className="text-slate-500" style={{ transform: `rotate(${-getRotation('mf')}deg)` }} />
                            </div>
                            <div><div className="text-[10px] font-mono text-cyan-400 uppercase tracking-wider mb-1 flex items-center gap-2">Q<span className={`w-2 h-2 rounded-full ${activeSource === 'mf' && isPowered ? 'bg-cyan-400 shadow-[0_0_5px_#06b6d4]' : 'bg-slate-800'}`}></span></div><div className="text-sm font-bold text-slate-300 group-hover:text-white transition-colors">TAP_HERE</div></div>
                        </div>
                        <div className="flex items-center gap-4 group cursor-pointer" onClick={() => cycleKnob('hf')}>
                            <div className="relative w-14 h-14 rounded-full bg-gradient-to-b from-[#2a2e36] to-[#15171b] border border-slate-600 shadow-lg flex items-center justify-center transition-transform duration-500" style={{ transform: `rotate(${getRotation('hf')}deg)` }}>
                                <div className="absolute top-1 w-1 h-2 bg-emerald-500 rounded-full shadow-[0_0_5px_#10b981]"></div>
                                <Cloud size={20} className="text-slate-500" style={{ transform: `rotate(${-getRotation('hf')}deg)` }} />
                            </div>
                            <div><div className="text-[10px] font-mono text-emerald-500 uppercase tracking-wider mb-1 flex items-center gap-2">GAIN<span className={`w-2 h-2 rounded-full ${activeSource === 'hf' && isPowered ? 'bg-emerald-500 shadow-[0_0_5px_#10b981]' : 'bg-slate-800'}`}></span></div><div className="text-sm font-bold text-slate-300 group-hover:text-white transition-colors">TAP_HERE</div></div>
                        </div>
                    </div>

                    <div className="relative h-64 w-full bg-[#08090c] rounded-lg border border-slate-800 overflow-hidden shadow-[inset_0_0_20px_rgba(0,0,0,0.8)] group">
                        <div className="absolute inset-0 bg-[linear-gradient(to_right,#222_1px,transparent_1px),linear-gradient(to_bottom,#222_1px,transparent_1px)] bg-[size:20px_20px] opacity-30"></div>
                        <svg className="absolute inset-0 w-full h-full opacity-20" preserveAspectRatio="none"><path d="M0,100 L500,100" fill="none" stroke="#333" strokeWidth="2" strokeDasharray="4 4" /></svg>
                        <svg className="absolute inset-0 w-full h-full" preserveAspectRatio="none">
                            <defs><linearGradient id="curveGradient" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stopColor="#a855f7" /><stop offset="50%" stopColor="#06b6d4" /><stop offset="100%" stopColor="#10b981" /></linearGradient></defs>
                            <path d={curvePath} fill="none" stroke={isPowered ? "url(#curveGradient)" : "#333"} strokeWidth="2" className="transition-all duration-500 ease-out opacity-60"/>
                            {isPowered && <path d={`${curvePath} V200 H0 Z`} fill="url(#curveGradient)" className="opacity-10 transition-all duration-500 ease-out"/>}
                        </svg>
                        {isPowered && activeFeature && (
                            <div className="absolute inset-0 flex flex-col justify-center items-center p-6 animate-in fade-in slide-in-from-top-2 duration-300 bg-gradient-to-b from-black/20 via-transparent to-black/60">
                                <div className="inline-block px-2 py-1 bg-black/80 backdrop-blur border border-cyan-500/30 rounded text-cyan-400 text-[10px] font-mono mb-3 uppercase tracking-widest shadow-lg">MODULE: {activeSource?.toUpperCase()}</div>
                                <h4 className="text-white font-bold text-xl md:text-2xl mb-3 text-center tracking-tight bg-black/40 px-4 py-1 rounded">{activeFeature.title}</h4>
                                <p className="text-slate-200 text-sm font-mono leading-relaxed text-center max-w-md bg-black/50 px-4 py-2 rounded border border-white/5 shadow-xl backdrop-blur-sm">{activeFeature.desc}</p>
                            </div>
                        )}
                        {!isPowered && <div className="absolute inset-0 flex items-center justify-center pointer-events-none"><div className="text-xs font-mono text-slate-600 animate-pulse">ENABLE SYSTEM ►</div></div>}
                    </div>

                    <div className="border-l border-slate-800 pl-6 flex flex-col items-center justify-between h-full">
                        <div className="text-center">
                            <div className="text-[10px] font-mono text-slate-500 mb-2">STATUS</div>
                            <div className={`w-16 h-8 rounded border flex items-center justify-center font-mono font-bold shadow-[inset_0_0_10px_rgba(0,0,0,1)] transition-colors ${isPowered ? 'bg-[#080112] text-cyan-400 border-cyan-500/30' : 'bg-[#111] text-slate-700 border-slate-800'}`}>{isPowered ? "LIVE" : "OFF"}</div>
                        </div>
                        <div className="relative h-32 w-12 flex justify-center cursor-pointer group" onClick={togglePower}>
                            <div className="w-2 h-full bg-black rounded-full shadow-[inset_0_0_4px_rgba(0,0,0,1)] mx-auto relative"><div className="absolute top-0 left-1/2 -translate-x-1/2 w-[1px] h-full bg-slate-800"></div></div>
                            <div className={`absolute left-1/2 -translate-x-1/2 w-8 h-12 bg-gradient-to-b from-slate-600 to-slate-800 rounded border border-slate-500 shadow-2xl flex items-center justify-center transition-all duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${isPowered ? 'top-[10%]' : 'top-[70%]'}`}><div className={`w-6 h-[2px] shadow-[0_0_5px_white] ${isPowered ? 'bg-cyan-400' : 'bg-slate-400'}`}></div></div>
                        </div>
                        <div className="flex flex-col items-center gap-1 mt-2"><Cloud size={16} className={`transition-colors ${isPowered ? 'text-cyan-400' : 'text-slate-800'}`} /><span className={`text-[9px] font-mono uppercase tracking-widest transition-colors ${isPowered ? 'text-cyan-400' : 'text-slate-700'}`}>CONNECTED</span></div>
                    </div>
                </div>
                <div className="bg-[#13161c] border-t border-slate-700 px-4 py-2 flex justify-between items-center">
                    <div className="text-[9px] text-slate-600 font-mono">ID: LS-PRO-CLOUD-V2.1 // SERVER: US-EAST</div>
                    <div className="flex gap-2"><div className="text-[9px] text-slate-500 font-mono">LATENCY: {latency}</div><Server size={12} className={`${isPowered ? 'text-cyan-400' : 'text-slate-700'}`} /></div>
                </div>
            </div>
        </section>
    );
};

export const LandingPage: React.FC<LandingPageProps> = ({ onLoginClick, onOpenDirectory, initialAction, onClearAction }) => {
    const [scrolled, setScrolled] = useState(false);
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
    const [activePolicy, setActivePolicy] = useState<string | null>(null);
    const [showPartners, setShowPartners] = useState(false);
    const [showLicense, setShowLicense] = useState(false);
    const [faqOpen, setFaqOpen] = useState<number | null>(null);
    const [currentFeatureIndex, setCurrentFeatureIndex] = useState(0);
    const [activeTab, setActiveTab] = useState<'features' | 'comparison'>('features');
    
    const allFeatures = [...coreFeatures, ...secondaryFeatures];
    const featureLength = allFeatures.length;

    // Handle Initial Action (e.g., from AccessGate redirect)
    useEffect(() => {
        if (initialAction === 'pricing') {
            setShowLicense(true);
            if (onClearAction) onClearAction();
        }
    }, [initialAction, onClearAction]);

    useEffect(() => {
        const handleScroll = () => setScrolled(window.scrollY > 20);
        window.addEventListener('scroll', handleScroll);
        return () => window.removeEventListener('scroll', handleScroll);
    }, []);

    useEffect(() => {
        const interval = setInterval(() => { setCurrentFeatureIndex((prev) => (prev + 1) % featureLength); }, 8000);
        return () => clearInterval(interval);
    }, [featureLength]);

    const nextFeature = () => setCurrentFeatureIndex((prev) => (prev + 1) % featureLength);
    const prevFeature = () => setCurrentFeatureIndex((prev) => (prev - 1 + featureLength) % featureLength);

    useEffect(() => {
        if (activePolicy || showPartners || showLicense) { document.body.style.overflow = 'hidden'; } 
        else { document.body.style.overflow = 'unset'; }
        return () => { document.body.style.overflow = 'unset'; };
    }, [activePolicy, showPartners, showLicense]);

    // Robust PayPal Loader
    const loadPayPalScript = (scriptId: string, callback: () => void) => {
        const existingScript = document.getElementById(scriptId);
        if (!existingScript) {
            const script = document.createElement('script');
            script.id = scriptId;
            script.src = "https://www.paypal.com/sdk/js?client-id=AcIjfVo6DT8GJ5m1KR2yD_GUrrWdNR5oIkWHgBcY1Id1e6b16vy2hgbClB4nu_NMKUPoYxUsOYOmyRw_&vault=true&intent=subscription";
            script.setAttribute('data-sdk-integration-source', 'button-factory');
            script.async = true;
            script.onload = () => setTimeout(callback, 500); // Debounce check
            document.body.appendChild(script);
        } else {
            // Script already exists, wait a bit
            setTimeout(callback, 500);
        }
    };

    // PayPal Integration for Partners
    useEffect(() => {
        if (showPartners) {
            loadPayPalScript('paypal-sdk-script', () => {
                const containerStd = document.getElementById('paypal-button-container-P-1T596709PG339233ENETWSOY');
                const containerCorp = document.getElementById('paypal-button-container-P-40M74619EP649391VNETWU5Q');
                
                if ((window as any).paypal && (containerStd || containerCorp)) {
                    // Clean previous buttons to avoid duplicate ID errors
                    if (containerStd) containerStd.innerHTML = '';
                    if (containerCorp) containerCorp.innerHTML = '';

                    if (containerStd) {
                        (window as any).paypal.Buttons({
                            style: { shape: 'pill', color: 'gold', layout: 'vertical', label: 'subscribe' },
                            createSubscription: (data: any, actions: any) => actions.subscription.create({ plan_id: 'P-1T596709PG339233ENETWSOY' }),
                            onApprove: (data: any) => alert('Suscripción Estándar Exitosa: ' + data.subscriptionID)
                        }).render('#paypal-button-container-P-1T596709PG339233ENETWSOY').catch((err: any) => console.warn("PayPal Render Warning:", err));
                    }
                    if (containerCorp) {
                        (window as any).paypal.Buttons({
                            style: { shape: 'rect', color: 'gold', layout: 'vertical', label: 'subscribe' },
                            createSubscription: (data: any, actions: any) => actions.subscription.create({ plan_id: 'P-40M74619EP649391VNETWU5Q' }),
                            onApprove: (data: any) => alert('Suscripción Corporativa Exitosa: ' + data.subscriptionID)
                        }).render('#paypal-button-container-P-40M74619EP649391VNETWU5Q').catch((err: any) => console.warn("PayPal Render Warning:", err));
                    }
                }
            });
        }
    }, [showPartners]);

    // License Modal PayPal
    useEffect(() => {
        if (showLicense) {
            loadPayPalScript('paypal-sdk-script', () => {
                const container = document.getElementById('paypal-button-container-P-6T200600EV722014WNE4KADY');
                if (container && (window as any).paypal) {
                    container.innerHTML = '';
                    (window as any).paypal.Buttons({
                        style: { shape: 'rect', color: 'gold', layout: 'vertical', label: 'subscribe' },
                        createSubscription: (data: any, actions: any) => actions.subscription.create({ plan_id: 'P-6T200600EV722014WNE4KADY' }),
                        onApprove: (data: any) => alert('Suscripción Anual Exitosa: ' + data.subscriptionID)
                    }).render('#paypal-button-container-P-6T200600EV722014WNE4KADY').catch((err: any) => console.warn("PayPal Render Warning:", err));
                }
            });
        }
    }, [showLicense]);

    const scrollTo = (id: string) => {
        setMobileMenuOpen(false);
        if (id === 'pricing') {
            setShowLicense(true);
        } else {
            const element = document.getElementById(id);
            if (element) element.scrollIntoView({ behavior: 'smooth' });
        }
    };

    // ... (Return JSX is identical to previous, ensuring structure is preserved)
    return (
        <div className="relative min-h-screen font-sans text-slate-300 selection:bg-cyan-500/30 selection:text-white overflow-x-hidden bg-[#080112]">
            <Background />
            
            {/* Policy Modals */}
            {activePolicy && POLICY_CONTENT[activePolicy] && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6 bg-black/60 backdrop-blur-md animate-in fade-in duration-300" onClick={() => setActivePolicy(null)}>
                    <div className="bg-[#0f172a] border border-white/10 w-full max-w-2xl max-h-[80vh] rounded-2xl shadow-2xl flex flex-col overflow-hidden animate-in zoom-in-95 duration-300" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-between p-6 border-b border-white/5 bg-[#080112]/50">
                            <h3 className="text-xl font-bold text-white flex items-center gap-2">{activePolicy === 'privacy' && <Shield size={20} className="text-cyan-400"/>}{activePolicy === 'terms' && <FileCheck size={20} className="text-cyan-400"/>}{activePolicy === 'support' && <Mail size={20} className="text-cyan-400"/>}{POLICY_CONTENT[activePolicy].title}</h3>
                            <button onClick={() => setActivePolicy(null)} className="p-2 rounded-full hover:bg-white/10 text-slate-400 hover:text-white transition-colors"><X size={20} /></button>
                        </div>
                        <div className="p-6 overflow-y-auto custom-scrollbar">{POLICY_CONTENT[activePolicy].content}</div>
                        <div className="p-4 border-t border-white/5 bg-[#080112]/30 flex justify-end"><button onClick={() => setActivePolicy(null)} className="px-4 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-white text-sm font-medium transition-colors">Cerrar Panel</button></div>
                    </div>
                </div>
            )}

            {/* MAIN LICENSE MODAL */}
            {showLicense && (
                <div className="fixed inset-0 z-[200] bg-black/95 backdrop-blur-lg overflow-y-auto">
                    <div className="flex min-h-full items-center justify-center p-0 md:p-4">
                        <div className="w-full max-w-5xl bg-[#0a0a0a] border border-[#222] rounded-2xl shadow-2xl overflow-hidden animate-in slide-in-from-bottom-10 duration-500 flex flex-col-reverse md:flex-row relative">
                            
                            <button 
                                onClick={() => setShowLicense(false)}
                                className="absolute top-4 right-4 z-50 p-2 bg-black/50 rounded-full text-slate-400 hover:text-white hover:bg-white/10 transition-all backdrop-blur-md"
                            >
                                <X size={24} />
                            </button>

                            {/* LEFT PANEL: CONTENT TABS */}
                            <div className="flex-1 p-6 md:p-10 bg-[#0f0f0f] relative overflow-hidden flex flex-col">
                                <div className="mb-8 z-10">
                                    <div className="flex items-center justify-between mb-6">
                                        <div className="flex items-center gap-3">
                                            <img 
                                                src="https://hostedimages-cdn.aweber-static.com/MjM0MTQ0NQ==/optimized/20657f92efa544489526caee3beef9d2.png" 
                                                alt="LiveSync Logo" 
                                                className="h-8 w-auto object-contain brightness-125 drop-shadow-[0_0_10px_rgba(6,182,212,0.5)]" 
                                            />
                                            <h2 className="text-2xl font-bold text-white tracking-tight">LiveSync <span className="text-cyan-400">PRO</span></h2>
                                        </div>
                                        <div className="px-3 py-1 bg-purple-500/10 border border-purple-500/20 rounded-full text-[10px] font-bold text-purple-400 uppercase tracking-wider hidden md:block">
                                            Suscripción Anual
                                        </div>
                                    </div>
                                    <div className="flex p-1 bg-black/40 rounded-lg border border-white/5">
                                        <button onClick={() => setActiveTab('features')} className={`flex-1 py-2 text-[10px] font-bold uppercase tracking-widest rounded-md transition-all ${activeTab === 'features' ? 'bg-white/10 text-white shadow-sm' : 'text-slate-500 hover:text-slate-300'}`}>Prestaciones</button>
                                        <button onClick={() => setActiveTab('comparison')} className={`flex-1 py-2 text-[10px] font-bold uppercase tracking-widest rounded-md transition-all ${activeTab === 'comparison' ? 'bg-white/10 text-white shadow-sm' : 'text-slate-500 hover:text-slate-300'}`}>Review & ROI</button>
                                    </div>
                                </div>

                                <div className="flex-1 overflow-y-auto pr-2 custom-scrollbar z-10 max-h-[500px] md:max-h-[600px]">
                                    {activeTab === 'features' && (
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 animate-in fade-in duration-300">
                                            {/* Feature Cards ... (Keep as existing) */}
                                            <div className="md:col-span-2 text-xs font-bold text-slate-500 uppercase tracking-widest mt-2 mb-1 pl-1">Núcleo de Ingeniería</div>
                                            <LicenseFeatureCard icon={<Clock size={18}/>} title="Precision Delay Alignment" desc="Cálculo geométrico exacto con corrección Haas." color="text-cyan-400"/>
                                            <LicenseFeatureCard icon={<Volume2 size={18}/>} title="Gain Shading Calculator" desc="Atenuación por distancia para cobertura homogénea." color="text-cyan-400"/>
                                            <LicenseFeatureCard icon={<Thermometer size={18}/>} title="Thermal Drift Prediction" desc="Predicción Delta-Time por cambio de temperatura." color="text-orange-400"/>
                                            <LicenseFeatureCard icon={<Waves size={18}/>} title="Atmospheric EQ (ISO 9613)" desc="Compensación de pérdida de HF por humedad." color="text-blue-400"/>

                                            <div className="md:col-span-2 text-xs font-bold text-slate-500 uppercase tracking-widest mt-4 mb-1 pl-1">Diseño de Sistema</div>
                                            <LicenseFeatureCard icon={<Layers size={18}/>} title="Subwoofer Designer" desc="Diseña arreglos Cardioides, End-Fire y Omni." color="text-purple-400"/>
                                            <LicenseFeatureCard icon={<GitMerge size={18}/>} title="Real-Time Polar Plots" desc="Visualiza el patrón de directividad de Subs." color="text-purple-400"/>
                                            <LicenseFeatureCard icon={<Activity size={18}/>} title="Array Fingerprint" desc="Análisis de salud de Splay y Over-Coupling." color="text-orange-400"/>
                                            <LicenseFeatureCard icon={<PenTool size={18}/>} title="CAD / DXF Export" desc="Exporta tu diseño 3D a AutoCAD/Vectorworks." color="text-emerald-400"/>

                                            <div className="md:col-span-2 text-xs font-bold text-slate-500 uppercase tracking-widest mt-4 mb-1 pl-1">Infraestructura & Logística</div>
                                            <LicenseFeatureCard icon={<Zap size={18}/>} title="Power Analysis" desc="Calculadora de Carga de Fases y Factor de Potencia." color="text-yellow-400"/>
                                            <LicenseFeatureCard icon={<Network size={18}/>} title="Network Calculator" desc="Ancho de banda para Dante/AVB (48k/96k)." color="text-cyan-400"/>
                                            <LicenseFeatureCard icon={<List size={18}/>} title="Auto Patching" desc="Generador automático de Input/Output List." color="text-blue-400"/>
                                            <LicenseFeatureCard icon={<FileText size={18}/>} title="Master PDF Report" desc="Genera Riders Técnicos y Reportes completos." color="text-emerald-400"/>
                                        </div>
                                    )}
                                    {activeTab === 'comparison' && (
                                        <div className="space-y-8 animate-in fade-in slide-in-from-right-4 duration-300 text-slate-300 text-sm leading-relaxed">
                                            {/* ... Comparison content (Keep as existing) ... */}
                                            <div className="bg-gradient-to-r from-cyan-500/10 to-purple-500/10 border border-white/10 p-5 rounded-xl">
                                                <div className="flex items-center justify-between mb-2">
                                                    <h3 className="text-white font-bold text-lg">La "Navaja Suiza" del FOH</h3>
                                                    <div className="bg-emerald-500/20 text-emerald-400 px-3 py-1 rounded-full text-xs font-bold uppercase">Veredicto: 9.5/10</div>
                                                </div>
                                                <p className="text-slate-400 text-xs">Ningún otro software integra <span className="text-white font-medium">Cálculo Acústico + Eléctrico + Redes + Clima</span> en una sola interfaz.</p>
                                            </div>
                                            <div>
                                                <h4 className="text-white font-bold text-sm uppercase tracking-widest mb-4 flex items-center gap-2"><Layout size={16} className="text-slate-500"/> 1. El Ecosistema</h4>
                                                <div className="space-y-3">
                                                    <div className="bg-black/30 p-3 rounded-lg border-l-2 border-purple-500"><div className="text-xs font-bold text-purple-400 uppercase mb-1">Soundvision / ArrayCalc</div><p className="text-[11px] text-slate-400">Diseño Teórico.</p></div>
                                                    <div className="bg-black/30 p-3 rounded-lg border-l-2 border-emerald-500"><div className="text-xs font-bold text-emerald-400 uppercase mb-1">Smaart / RiTA</div><p className="text-[11px] text-slate-400">Medición.</p></div>
                                                    <div className="bg-cyan-500/10 p-4 rounded-lg border border-cyan-500/20"><div className="text-xs font-bold text-cyan-400 uppercase mb-1 flex items-center gap-2"><Zap size={14}/> LiveSync PRO</div><p className="text-[11px] text-cyan-100">Ingeniería de <strong>CAMPO y LOGÍSTICA</strong>.</p></div>
                                                </div>
                                            </div>
                                            <div>
                                                <h4 className="text-white font-bold text-sm uppercase tracking-widest mb-4 flex items-center gap-2"><Star size={16} className="text-yellow-400"/> 2. Killer Features</h4>
                                                <div className="grid gap-4">
                                                    <FeatureReview title="Thermal Drift" desc="Ajusta delays por temperatura automáticamente." icon={<Thermometer size={16} className="text-orange-400"/>}/>
                                                    <FeatureReview title="Ingeniería Eléctrica" desc="Calcula Carga de Fases y evita sobrecargas." icon={<Zap size={16} className="text-yellow-400"/>}/>
                                                    <FeatureReview title="Interoperabilidad CAD" desc="Exporta a DXF/AutoCAD." icon={<PenTool size={16} className="text-emerald-400"/>}/>
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                </div>
                                <div className="absolute top-0 right-0 w-64 h-64 bg-cyan-500 blur-[100px] opacity-5 pointer-events-none"></div>
                                <div className="absolute bottom-0 left-0 w-64 h-64 bg-purple-500 blur-[100px] opacity-5 pointer-events-none"></div>
                            </div>

                            {/* RIGHT PANEL: CHECKOUT */}
                            <div className="w-full md:w-[320px] bg-[#0a0a0a] border-t md:border-t-0 md:border-l border-[#222] p-6 md:p-8 flex flex-col relative">
                                <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-cyan-500 via-purple-500 to-cyan-500 opacity-50"></div>
                                <div className="mb-6 mt-2">
                                    <p className="text-xs font-bold text-purple-400 uppercase tracking-widest mb-2">Oferta Especial</p>
                                    <div className="flex items-baseline gap-2">
                                        <span className="text-4xl font-bold text-white">$97</span>
                                        <span className="text-sm text-slate-500">/ año</span>
                                    </div>
                                    <p className="text-[#666] text-xs mt-1">Suscripción Anual (Renovación Automática)</p>
                                </div>
                                <div className="space-y-4 mb-8 flex-1 overflow-y-auto max-h-[200px] md:max-h-none custom-scrollbar">
                                    <CheckItem text="Acceso Completo 1 Año" />
                                    <CheckItem text="Actualizaciones Incluidas" />
                                    <CheckItem text="Drift Térmico & ISO 9613" />
                                    <CheckItem text="Sub Polar Plots & Designer" />
                                    <CheckItem text="Cálculos Eléctricos & Rigging" />
                                    <CheckItem text="Exportación CAD 3D (.dxf)" />
                                    <CheckItem text="Soporte Técnico Prioritario" />
                                </div>
                                <div className="mt-auto space-y-3 pt-4 border-t border-white/5">
                                    {/* PayPal Button Container */}
                                    <div id="paypal-button-container-P-6T200600EV722014WNE4KADY" className="w-full min-h-[50px]"></div>
                                    <p className="text-[10px] text-center text-[#444]">
                                        Pago seguro vía PayPal. Acceso inmediato.
                                        <br/>Garantía de devolución de 7 días.
                                    </p>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* PARTNER/CORPORATE PROGRAM MODAL */}
            {showPartners && (
                <div className="fixed inset-0 z-[100] bg-black/95 backdrop-blur-lg overflow-y-auto">
                    <div className="flex min-h-full items-center justify-center p-0 md:p-4">
                        <div className="w-full max-w-5xl bg-slate-950 border-y md:border border-white/10 md:rounded-3xl shadow-2xl relative flex flex-col animate-in zoom-in-95 duration-300">
                            <button 
                                onClick={() => setShowPartners(false)}
                                className="absolute top-4 right-4 z-50 p-2 bg-black/50 rounded-full text-slate-400 hover:text-white hover:bg-white/10 transition-all backdrop-blur-md"
                            >
                                <X size={24} />
                            </button>

                            <div className="grid grid-cols-1 lg:grid-cols-5">
                                <div className="lg:col-span-2 bg-slate-900/50 p-6 md:p-8 lg:p-10 border-b lg:border-b-0 lg:border-r border-white/5 flex flex-col justify-center relative">
                                    <div className="mb-6 mt-8 md:mt-0">
                                        <div className="w-12 h-12 bg-purple-500/10 rounded-2xl flex items-center justify-center mb-4 border border-purple-500/20">
                                            <Store className="text-purple-400" size={24} />
                                        </div>
                                        <h2 className="text-2xl lg:text-3xl font-bold text-white tracking-tight mb-2">Planes <span className="text-purple-400">Corporativos</span></h2>
                                        <p className="text-sm text-slate-400 leading-relaxed">Soluciones para Rental Companies y Empresas de Producción que necesitan gestionar equipos y visibilidad.</p>
                                    </div>
                                    <div className="space-y-4">
                                        <div className="flex gap-3"><div className="mt-1"><Users size={16} className="text-cyan-400"/></div><div><h4 className="text-xs font-bold text-white uppercase tracking-wide">Gestión de Equipos</h4><p className="text-[11px] text-slate-500">Unifica la ingeniería de tu empresa. Comparte proyectos y roles.</p></div></div>
                                        <div className="flex gap-3"><div className="mt-1"><Store size={16} className="text-yellow-400"/></div><div><h4 className="text-xs font-bold text-white uppercase tracking-wide">Visibilidad en Directorio</h4><p className="text-[11px] text-slate-500">Posiciona tu marca ante miles de ingenieros.</p></div></div>
                                    </div>
                                </div>

                                <div className="lg:col-span-3 p-4 md:p-6 lg:p-10 bg-black/40">
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 lg:gap-6 h-full items-start md:items-center">
                                        <div className="bg-slate-900/40 border border-white/5 rounded-2xl p-5 md:p-6 flex flex-col hover:border-white/10 transition-all">
                                            <div className="mb-4">
                                                <h3 className="text-sm font-bold text-slate-300 uppercase tracking-widest">Partner Estándar</h3>
                                                <div className="flex items-baseline gap-1 mt-2"><span className="text-2xl font-bold text-white">$199</span><span className="text-xs text-slate-500">/ año</span></div>
                                                <p className="text-[10px] text-slate-500 mt-1">Visibilidad Básica</p>
                                            </div>
                                            <ul className="space-y-3 mb-6 flex-1">
                                                {["Ficha en Directorio", "Búsqueda por Ciudad", "Contacto Directo"].map((item, i) => (<li key={i} className="flex items-center gap-2 text-xs text-slate-300"><CheckCircle2 size={14} className="text-slate-500"/> {item}</li>))}
                                                <li className="flex items-center gap-2 text-xs font-bold text-emerald-400"><Zap size={14} /> BONUS: 1 Licencia Pro</li>
                                            </ul>
                                            <div id="paypal-button-container-P-1T596709PG339233ENETWSOY" className="mt-auto w-full min-h-[50px]"></div>
                                        </div>

                                        <div className="bg-slate-900/80 border border-purple-500/30 rounded-2xl p-5 md:p-6 flex flex-col relative shadow-[0_0_30px_rgba(168,85,247,0.15)] transform md:-translate-y-2 mt-4 md:mt-0">
                                            <div className="absolute top-0 right-0 bg-purple-500 text-white text-[9px] font-bold px-2 py-1 rounded-bl-lg rounded-tr-lg uppercase">
                                                Recomendado
                                            </div>
                                            <div className="mb-4">
                                                <h3 className="text-sm font-bold text-purple-400 uppercase tracking-widest">Corporativo PRO</h3>
                                                <div className="flex items-baseline gap-1 mt-2"><span className="text-3xl font-bold text-white">$499</span><span className="text-xs text-slate-500">/ año</span></div>
                                                <p className="text-[10px] text-slate-500 mt-1">Software de Flota & Visibilidad</p>
                                            </div>
                                            <ul className="space-y-3 mb-6 flex-1">
                                                <li className="flex items-center gap-2 text-xs text-white font-medium"><Users size={14} className="text-cyan-400"/> Gestión de Equipos (Teams)</li>
                                                <li className="flex items-center gap-2 text-xs text-white font-medium"><Star size={14} className="text-yellow-400"/> Posicionamiento TOP en Directorio</li>
                                                <li className="flex items-center gap-2 text-xs text-slate-300"><ShieldCheck size={14} className="text-purple-500"/> Perfil Verificado & Badges</li>
                                                <li className="flex items-center gap-2 text-xs font-bold text-emerald-400"><Zap size={14} /> 5 Licencias Incluidas</li>
                                            </ul>
                                            <div id="paypal-button-container-P-40M74619EP649391VNETWU5Q" className="mt-auto w-full min-h-[50px]"></div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            <nav className={`fixed top-0 left-0 right-0 z-50 transition-all duration-500 ${scrolled ? 'py-3' : 'py-8'}`}>
                <div className="max-w-6xl mx-auto px-4">
                    <div className={`relative rounded-full px-6 h-16 flex items-center justify-between transition-all duration-500 ${scrolled ? 'bg-[#080112]/80 backdrop-blur-xl border border-white/15 shadow-[0_10px_30px_-10px_rgba(0,0,0,0.5)]' : 'bg-transparent border border-transparent'}`}>
                        <div className="flex items-center gap-3">
                            <img src="https://hostedimages-cdn.aweber-static.com/MjM0MTQ0NQ==/optimized/20657f92efa544489526caee3beef9d2.png" alt="LiveSync PRO Logo" className="h-8 w-auto object-contain brightness-125 drop-shadow-[0_0_10px_rgba(6,182,212,0.5)]" />
                            <span className="text-lg font-bold text-white tracking-tight hidden sm:block">LiveSync <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-purple-400 font-extrabold ml-1">PRO</span></span>
                        </div>
                        <div className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-300">
                            <button onClick={() => scrollTo('features')} className="hover:text-white transition-colors duration-300">Prestaciones</button>
                            <button onClick={() => scrollTo('comparison')} className="hover:text-white transition-colors duration-300">Arquitectura</button>
                            <button onClick={() => scrollTo('testimonials')} className="hover:text-white transition-colors duration-300">Comunidad</button>
                            
                            {onOpenDirectory && (
                                <button onClick={onOpenDirectory} className="flex items-center gap-2 text-slate-300 hover:text-white transition-colors hover:bg-white/5 px-3 py-1 rounded-full">
                                    <Globe size={16} />
                                    <span>Directorio</span>
                                </button>
                            )}

                            <button onClick={() => setShowPartners(true)} className="flex items-center gap-2 text-purple-400/80 hover:text-purple-400 transition-colors hover:bg-purple-500/10 px-3 py-1 rounded-full border border-transparent hover:border-purple-500/30">
                                <Users size={16} />
                                <span>Empresas</span>
                            </button>

                            <div className="h-4 w-px bg-white/10"></div>
                            <button onClick={onLoginClick} className="flex items-center gap-2 text-slate-300 hover:text-white transition-colors"><User size={16} /><span>Log In</span></button>
                            <button onClick={() => scrollTo('pricing')} className="bg-white text-[#080112] px-6 py-2.5 rounded-full font-bold border border-transparent hover:bg-cyan-400 hover:shadow-[0_0_20px_rgba(6,182,212,0.4)] transition-all duration-300 flex items-center gap-2 group">Obtener Licencia<ChevronRight size={14} className="text-[#080112] group-hover:translate-x-0.5 transition-transform"/></button>
                        </div>
                        <div className="md:hidden flex items-center gap-4">
                            <button onClick={onLoginClick} className="text-sm font-medium text-white">Log In</button>
                            <button onClick={() => setMobileMenuOpen(!mobileMenuOpen)} className="text-white p-1">{mobileMenuOpen ? <X size={24} /> : <Menu size={24} />}</button>
                        </div>
                    </div>
                </div>
                {mobileMenuOpen && (
                    <div className="absolute top-24 left-4 right-4 p-6 rounded-3xl border border-white/15 shadow-[0_20px_50px_rgba(0,0,0,0.8)] backdrop-blur-3xl bg-[#080112]/95 z-50">
                        <button onClick={() => scrollTo('features')} className="text-left text-xl text-white font-light border-b border-white/10 pb-4 flex justify-between items-center group w-full mb-4">Prestaciones <ChevronRight size={16} className="opacity-50 group-hover:opacity-100 group-hover:translate-x-1 transition-all"/></button>
                        <button onClick={() => scrollTo('comparison')} className="text-left text-xl text-white font-light border-b border-white/10 pb-4 flex justify-between items-center group w-full mb-4">Arquitectura <ChevronRight size={16} className="opacity-50 group-hover:opacity-100 group-hover:translate-x-1 transition-all"/></button>
                        <button onClick={() => scrollTo('testimonials')} className="text-left text-xl text-white font-light border-b border-white/10 pb-4 flex justify-between items-center group w-full mb-4">Comunidad <ChevronRight size={16} className="opacity-50 group-hover:opacity-100 group-hover:translate-x-1 transition-all"/></button>
                        {onOpenDirectory && (
                            <button onClick={() => { onOpenDirectory(); setMobileMenuOpen(false); }} className="text-left text-xl text-white font-light border-b border-white/10 pb-4 flex justify-between items-center group w-full mb-4">
                                <span className="flex items-center gap-2"><Globe size={20}/> Directorio</span> <ChevronRight size={16} className="opacity-50 group-hover:opacity-100 group-hover:translate-x-1 transition-all"/>
                            </button>
                        )}
                        <button onClick={() => { setShowPartners(true); setMobileMenuOpen(false); }} className="text-left text-xl text-purple-400 font-light border-b border-white/10 pb-4 flex justify-between items-center group w-full mb-6"><span className="flex items-center gap-2"><Users size={20}/> Planes Corporativos</span> <ChevronRight size={16} className="opacity-50 group-hover:opacity-100 group-hover:translate-x-1 transition-all"/></button>
                        <button onClick={() => { scrollTo('pricing'); setMobileMenuOpen(false); }} className="bg-cyan-500 text-black font-bold py-4 rounded-2xl text-center text-lg shadow-[0_0_20px_rgba(6,182,212,0.3)] hover:scale-[1.02] transition-transform w-full">Obtener Licencia</button>
                    </div>
                )}
            </nav>

            <main className="relative z-10">
                {/* ... Main Content (Same as before) ... */}
                <section className="relative pt-40 pb-20 md:pt-52 md:pb-32 px-4 min-h-[85vh] flex flex-col justify-center items-center text-center max-w-5xl mx-auto">
                    <div className="absolute top-[40%] left-1/2 -translate-x-1/2 -translate-y-1/2 w-[80vw] h-[500px] bg-purple-600/5 rounded-full blur-[120px] pointer-events-none mix-blend-screen"></div>
                    <div className="absolute top-[40%] left-1/2 -translate-x-1/2 -translate-y-1/2 w-[400px] h-[400px] bg-cyan-500/5 rounded-full blur-[100px] pointer-events-none mix-blend-screen"></div>
                    <div className="animate-in fade-in slide-in-from-bottom-10 duration-1000 space-y-6 relative z-10 flex flex-col items-center w-full">
                        <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white/5 border border-white/10 backdrop-blur-md group cursor-default hover:bg-white/10 transition-colors shadow-[0_0_15px_rgba(0,0,0,0.2)]">
                            <span className="relative flex h-2 w-2"><span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75"></span><span className="relative inline-flex rounded-full h-2 w-2 bg-cyan-500"></span></span>
                            <span className="text-[11px] font-bold tracking-[0.2em] text-slate-300 uppercase">Cloud Engineering Suite v1.0</span>
                        </div>
                        <div className="relative flex items-center justify-center"><h1 className="text-5xl md:text-8xl font-bold tracking-tighter leading-[1.1] pb-4 mb-8 text-transparent bg-clip-text bg-gradient-to-b from-white via-cyan-100 to-cyan-400 drop-shadow-2xl">La Navaja Suiza<br/>del Ingeniero.</h1></div>
                        <p className="text-lg md:text-xl text-slate-300 max-w-2xl mx-auto font-light leading-relaxed">
                            Cierra la brecha entre el diseño teórico y la realidad del campo.
                            <br/>
                            <span className="text-white font-medium">Drift Térmico, Física Avanzada y Gestión de Equipos</span> en una plataforma colaborativa.
                        </p>
                        <div className="flex flex-col sm:flex-row gap-5 justify-center items-center pt-8 w-full sm:w-auto">
                            <button onClick={() => scrollTo('pricing')} className="w-full sm:w-auto group relative px-8 py-4 bg-cyan-500 text-black rounded-full font-bold text-sm uppercase tracking-widest overflow-hidden transition-all hover:scale-105 hover:shadow-[0_0_30px_rgba(6,182,212,0.6)]"><span className="relative z-10 flex items-center justify-center gap-3">Obtener Acceso <ArrowRight size={18}/></span></button>
                            <button onClick={() => scrollTo('features')} className="w-full sm:w-auto px-8 py-4 rounded-full text-slate-300 hover:text-white text-sm font-medium border border-white/10 hover:bg-white/5 hover:border-white/20 transition-all flex items-center justify-center gap-2">Explorar Física</button>
                        </div>
                    </div>
                </section>

                <section id="features" className="py-32 px-4 w-full overflow-hidden relative">
                    <div className="absolute left-0 top-40 hidden lg:block -rotate-90 origin-top-left translate-x-8 z-20"><span className="text-xs font-mono text-cyan-500 tracking-[0.5em] uppercase opacity-50">/// CORE_SYSTEMS</span></div>
                    <div className="flex flex-col md:flex-row justify-between items-end mb-10 border-b border-white/5 pb-8 max-w-7xl mx-auto px-4">
                        <div><h2 className="text-4xl md:text-5xl font-light text-white mb-4 tracking-tight">Potencia de <span className="font-medium text-purple-400">Cálculo</span> y Nube</h2><p className="text-slate-300 max-w-md text-lg font-light">Herramientas diseñadas para resolver los problemas de Fase, SPL, Cobertura y Logística que el software convencional ignora.</p></div>
                        <div className="flex items-center gap-2 mt-6 md:mt-0"><span className="h-2 w-2 rounded-full bg-emerald-500 shadow-[0_0_10px_#10b981]"></span><span className="text-xs font-mono text-emerald-500">PHYSICS_ENGINE_ACTIVE</span></div>
                    </div>
                    <div className="max-w-6xl mx-auto relative h-[500px] flex items-center justify-center mt-10 perspective-container" style={{ perspective: '1000px' }}>
                        <div className="relative w-full h-full flex justify-center items-center" style={{ transformStyle: 'preserve-3d' }}>
                            {allFeatures.map((feature, index) => {
                                let offset = (index - currentFeatureIndex + featureLength) % featureLength;
                                if (offset > featureLength / 2) offset -= featureLength; else if (offset < -featureLength / 2) offset += featureLength;
                                const absOffset = Math.abs(offset);
                                const isVisible = absOffset <= 2; 
                                const translateX = offset * 140; const translateZ = -absOffset * 100; const rotateY = -offset * 25; const scale = 1 - (absOffset * 0.1); const opacity = isVisible ? 1 - (absOffset * 0.15) : 0; const zIndex = 50 - absOffset;
                                const styles: React.CSSProperties = offset !== 0 ? { filter: 'brightness(0.3) blur(2px) grayscale(0.5)', pointerEvents: 'none' } : { filter: 'brightness(1) blur(0px) grayscale(0)', cursor: 'pointer' };
                                return (
                                    <div key={feature.id} onClick={() => setCurrentFeatureIndex(index)} className="absolute w-[300px] sm:w-[400px] h-[450px] transition-all duration-700 ease-[cubic-bezier(0.19,1,0.22,1)]" style={{ transform: `translateX(${translateX}px) translateZ(${translateZ}px) rotateY(${rotateY}deg) scale(${scale})`, opacity: opacity, zIndex: zIndex, ...styles }}>
                                        <FeatureCard feature={feature} minimal={false} active={offset === 0} />
                                    </div>
                                );
                            })}
                        </div>
                        <button onClick={prevFeature} className="absolute left-2 sm:left-10 z-50 p-4 text-white/50 hover:text-cyan-400 hover:scale-125 transition-all duration-300 group" aria-label="Anterior"><ChevronLeft size={48} strokeWidth={1.5} /></button>
                        <button onClick={nextFeature} className="absolute right-2 sm:right-10 z-50 p-4 text-white/50 hover:text-cyan-400 hover:scale-125 transition-all duration-300 group" aria-label="Siguiente"><ChevronRight size={48} strokeWidth={1.5} /></button>
                    </div>
                </section>

                <section id="comparison" className="py-20 bg-[#06010f]"><Comparison /></section>

                <section className="py-20 px-4">
                    <div className="max-w-5xl mx-auto">
                        <div className="text-center mb-16"><h2 className="text-3xl font-light text-white mb-4">Posicionamiento de Mercado</h2><p className="text-slate-400">Por qué LiveSync PRO es esencial en tu flujo de trabajo.</p></div>
                        <div className="bg-white/5 rounded-2xl overflow-hidden border border-white/10 backdrop-blur-md">
                            <div className="grid grid-cols-4 text-sm md:text-base bg-white/5 border-b border-white/10 font-mono"><div className="p-4 text-slate-500 font-bold">CARACTERÍSTICA</div><div className="p-4 text-slate-400 text-center opacity-60">Soundvision</div><div className="p-4 text-slate-400 text-center opacity-60">Google Sheets</div><div className="p-4 text-cyan-400 text-center font-bold bg-cyan-500/10">LiveSync PRO</div></div>
                            {[{ feat: "Predicción Acústica", sv: true, sm: false, ls: true }, { feat: "Gestión de Equipos (Cloud)", sv: false, sm: true, ls: true }, { feat: "Drift Térmico & WST", sv: false, sm: false, ls: true }, { feat: "Cálculo Eléctrico & Redes", sv: false, sm: true, ls: true }, { feat: "Logística & Peso", sv: false, sm: true, ls: true }, { feat: "Uso Ideal", sv: "Oficina", sm: "Inventario", ls: "Campo (FOH)" }].map((row, i) => (
                                <div key={i} className={`grid grid-cols-4 items-center border-b border-white/5 last:border-0 ${i%2===0 ? 'bg-transparent' : 'bg-white/[0.02]'}`}>
                                    <div className="p-4 font-medium text-slate-300">{row.feat}</div>
                                    <div className="p-4 text-center flex justify-center">{typeof row.sv === 'boolean' ? (row.sv ? <Check size={18} className="text-slate-400"/> : <Minus size={18} className="text-slate-600"/>) : <span className="text-xs text-slate-500">{row.sv}</span>}</div>
                                    <div className="p-4 text-center flex justify-center">{typeof row.sm === 'boolean' ? (row.sm ? <Check size={18} className="text-slate-400"/> : <Minus size={18} className="text-slate-600"/>) : <span className="text-xs text-slate-500">{row.sm}</span>}</div>
                                    <div className="p-4 text-center flex justify-center bg-cyan-500/5">{typeof row.ls === 'boolean' ? (row.ls ? <CheckCircle2 size={20} className="text-cyan-400"/> : <Minus size={18}/>) : <span className="text-xs font-bold text-cyan-400">{row.ls}</span>}</div>
                                </div>
                            ))}
                        </div>
                    </div>
                </section>

                <section id="testimonials" className="py-32 px-4 relative overflow-hidden">
                    <div className="max-w-7xl mx-auto relative z-10">
                        <div className="text-center mb-24"><h2 className="text-3xl md:text-5xl font-light text-white mb-6 tracking-tight">Colaboración en <span className="font-medium text-cyan-400">Tiempo Real</span></h2><p className="text-slate-300 max-w-xl mx-auto font-light">Datos sincronizados entre el Jefe de Sistema, el Técnico de Campo y el Productor.</p></div>
                        <div className="relative">
                            <div className="hidden md:block absolute top-24 left-12 right-12 h-[2px] bg-white/5 z-0 overflow-hidden"><div className="absolute inset-0 bg-gradient-to-r from-transparent via-cyan-500 to-transparent w-1/2 animate-[signal-flow-h_1s_linear_infinite]"></div></div>
                            <div className="md:hidden absolute left-1/2 top-12 bottom-12 w-[2px] -translate-x-1/2 bg-white/5 z-0 overflow-hidden"><div className="absolute inset-0 bg-gradient-to-b from-transparent via-cyan-500 to-transparent h-1/2 w-full animate-pulse"></div></div>
                            <div className="grid md:grid-cols-3 gap-12 relative z-10">
                                {signalNodes.map((node, idx) => (
                                    <div key={node.id} className="relative group">
                                        <div className={`bg-white/5 border border-white/10 rounded-2xl p-0 overflow-hidden transition-all duration-500 hover:border-white/30 hover:shadow-[0_0_30px_rgba(6,182,212,0.1)] backdrop-blur-xl`}>
                                            <div className="bg-white/5 border-b border-white/10 p-4 flex justify-between items-center">
                                                <div className="flex items-center gap-2"><div className={`w-2 h-2 rounded-full ${idx === 2 ? 'bg-emerald-500 animate-pulse' : 'bg-cyan-400'}`}></div><span className="text-[10px] font-mono text-slate-400 tracking-widest uppercase">{node.role}</span></div>
                                                <div className="text-[10px] font-mono text-cyan-400">{node.status}</div>
                                            </div>
                                            <div className="h-32 w-full bg-[#05000a] relative flex items-end justify-center gap-1 px-8 pb-6 border-b border-white/5 overflow-hidden">
                                                <div className="absolute inset-0 bg-[linear-gradient(to_right,#222_1px,transparent_1px),linear-gradient(to_bottom,#222_1px,transparent_1px)] bg-[size:20px_20px] opacity-20"></div>
                                                {[...Array(16)].map((_, barIdx) => {
                                                    const seed = (barIdx + 1) * (idx + 1);
                                                    let heightStyle = {}, barColor = "";
                                                    if (idx === 0) { barColor = "bg-cyan-400"; const duration = 0.2 + ((seed % 5) / 10); heightStyle = { animation: `eq-bar ${duration}s ease-in-out infinite alternate` }; } 
                                                    else if (idx === 1) { barColor = "bg-purple-400"; heightStyle = { animation: `eq-bar 1.5s ease-in-out infinite alternate`, animationDelay: `${barIdx * 0.1}s` }; } 
                                                    else { barColor = "bg-emerald-500"; const curve = Math.sin((barIdx / 15) * Math.PI); const heightVal = 40 + (curve * 50); heightStyle = { height: `${heightVal}%`, opacity: 0.8 + ((seed % 20) / 100), transition: 'height 0.5s' }; }
                                                    return <div key={barIdx} className={`w-1.5 rounded-t-[1px] shadow-[0_0_8px_currentColor] ${barColor}`} style={heightStyle}></div>;
                                                })}
                                                <div className="absolute top-2 right-2 text-[9px] font-mono text-slate-500">SYNC: ACTIVE</div>
                                            </div>
                                            <div className="p-8">
                                                <div className="flex justify-between items-start mb-6 font-mono text-xs text-slate-500 border-b border-white/5 pb-4"><div><div className="mb-1">DATA</div><div className="text-white">{node.gain}</div></div><div className="text-right"><div className="mb-1">MODULE</div><div className="text-white">{node.freq}</div></div></div>
                                                <p className="text-slate-300 text-sm leading-relaxed italic mb-6">"{node.text}"</p>
                                                <div className="flex items-center gap-3"><div className={`w-8 h-8 rounded bg-white/5 border border-white/10 flex items-center justify-center font-bold text-xs ${node.color}`}>{node.name.charAt(0)}</div><div><div className={`font-bold text-sm ${node.color}`}>{node.name}</div><div className="text-xs text-slate-500 font-mono">{node.job}</div></div></div>
                                            </div>
                                        </div>
                                        <div className="absolute left-1/2 top-0 md:top-24 -translate-x-1/2 -translate-y-1/2 w-4 h-4 bg-[#080112] border border-cyan-400 rounded-full z-20 shadow-[0_0_10px_#06b6d4]"><div className="absolute inset-1 bg-cyan-400 rounded-full animate-ping"></div></div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </section>

                {/* FAQ Section with Faders */}
                <section className="py-32 px-4 max-w-5xl mx-auto relative z-10">
                    <div className="flex items-center justify-center gap-3 mb-16">
                        <Sliders size={20} className="text-cyan-400" />
                        <h3 className="text-2xl text-white font-light tracking-tight uppercase">Base de Conocimiento</h3>
                    </div>
                    <div className="grid md:grid-cols-2 gap-8">
                        {faqs.map((faq, idx) => (
                            <div
                                key={idx}
                                onClick={() => setFaqOpen(faqOpen === idx ? null : idx)}
                                className="bg-white/5 border border-white/10 p-6 rounded-lg cursor-pointer group relative overflow-hidden flex gap-6 hover:border-white/20 transition-colors backdrop-blur-xl"
                            >
                                {/* Corner screws */}
                                <div className="absolute top-2 left-2 w-2 h-2 rounded-full bg-slate-800 border border-slate-700"></div>
                                <div className="absolute top-2 right-2 w-2 h-2 rounded-full bg-slate-800 border border-slate-700"></div>

                                {/* Solo indicator */}
                                <div className={`absolute top-3 right-1/2 translate-x-1/2 w-8 h-4 border border-slate-700 rounded bg-black flex items-center justify-center transition-all duration-300 ${faqOpen === idx ? 'bg-yellow-500/20 border-yellow-500/50 shadow-[0_0_10px_rgba(234,179,8,0.3)]' : ''}`}>
                                    <span className={`text-[8px] font-bold font-mono ${faqOpen === idx ? 'text-yellow-500' : 'text-slate-700'}`}>SOLO</span>
                                </div>

                                {/* Fader Channel Strip */}
                                <div className="relative w-10 h-auto flex flex-col items-center justify-between py-8 bg-[#05000a]/50 rounded border border-white/5 mt-4">
                                    {/* Fader track */}
                                    <div className="absolute top-2 bottom-2 w-1 bg-black rounded-full shadow-[inset_0_0_5px_rgba(0,0,0,1)]"></div>

                                    {/* LED Meter */}
                                    <div className="absolute -right-3 bottom-2 flex flex-col gap-[2px]">
                                        {[...Array(8)].map((_, i) => {
                                            let ledColor = 'bg-emerald-500';
                                            if (i < 2) ledColor = 'bg-red-500';
                                            else if (i < 5) ledColor = 'bg-yellow-400';
                                            const isLit = faqOpen === idx;
                                            const delay = (7 - i) * 50;
                                            return (
                                                <div
                                                    key={i}
                                                    className={`w-1.5 h-1.5 rounded-sm transition-all duration-300 ${isLit ? ledColor + ' shadow-[0_0_5px_currentColor] opacity-100' : 'bg-slate-800 opacity-30'}`}
                                                    style={{ transitionDelay: `${delay}ms` }}
                                                ></div>
                                            );
                                        })}
                                    </div>

                                    {/* Fader Knob */}
                                    <div
                                        className={`relative z-10 w-6 h-10 rounded bg-gradient-to-b from-slate-700 to-black border border-slate-600 shadow-xl transition-all duration-700 ease-[cubic-bezier(0.25, 1, 0.5, 1)] flex items-center justify-center ${faqOpen === idx ? 'translate-y-[-140%]' : 'translate-y-[140%]'}`}
                                        style={{ top: '50%' }}
                                    >
                                        <div className="w-full h-[2px] bg-white/80 shadow-[0_0_5px_white]"></div>
                                    </div>
                                </div>

                                {/* FAQ Content */}
                                <div className="flex-1 pt-6">
                                    {/* Top indicators */}
                                    <div className="flex gap-4 mb-4 opacity-40 grayscale">
                                        <div className="w-6 h-6 rounded-full border border-slate-500 border-b-transparent rotate-[-45deg]"></div>
                                        <div className="w-6 h-6 rounded-full border border-slate-500 border-b-transparent rotate-[45deg]"></div>
                                        <div className="w-6 h-6 rounded-full border border-slate-500 border-b-transparent rotate-[0deg]"></div>
                                    </div>

                                    <h4 className={`font-medium text-base mb-3 transition-colors ${faqOpen === idx ? 'text-white drop-shadow-[0_0_10px_rgba(6,182,212,0.5)]' : 'text-slate-400 group-hover:text-slate-200'}`}>
                                        {faq.question}
                                    </h4>

                                    <div className={`grid transition-all duration-500 ease-[cubic-bezier(0.19,1,0.22,1)] ${faqOpen === idx ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}>
                                        <div className="overflow-hidden">
                                            <p className="text-slate-300 text-sm leading-relaxed font-light border-l-2 border-cyan-400/50 pl-4">
                                                {faq.answer}
                                            </p>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                </section>

                <section id="pricing" className="py-32 px-4 relative overflow-hidden">
                    <div className="max-w-5xl mx-auto relative z-10">
                        <div className="text-center mb-16"><h2 className="text-3xl md:text-5xl font-light text-white mb-6 tracking-tight">Licencia de Software <span className="font-medium text-cyan-400">Profesional</span></h2><p className="text-slate-300 max-w-xl mx-auto font-light">Activa el núcleo de ingeniería. Suscripción anual para Freelancers y Empresas.</p></div>
                        <div className="relative bg-[#0e1014] rounded-lg border-2 border-[#2a2e36] shadow-2xl overflow-hidden max-w-4xl mx-auto">
                            <div className="absolute left-0 top-0 bottom-0 w-12 bg-[#1a1d24] border-r border-slate-800 flex flex-col justify-between py-6 items-center z-20 shadow-inner"><div className="w-6 h-6 rounded-full bg-[#111] shadow-[inset_0_1px_2px_rgba(255,255,255,0.1),0_1px_2px_rgba(0,0,0,0.5)] border border-slate-700 grid place-items-center"><div className="w-3 h-0.5 bg-slate-600 rotate-45"></div></div><div className="w-6 h-6 rounded-full bg-[#111] shadow-[inset_0_1px_2px_rgba(255,255,255,0.1),0_1px_2px_rgba(0,0,0,0.5)] border border-slate-700 grid place-items-center"><div className="w-3 h-0.5 bg-slate-600 rotate-45"></div></div></div>
                            <div className="absolute right-0 top-0 bottom-0 w-12 bg-[#1a1d24] border-l border-slate-800 flex flex-col justify-between py-6 items-center z-20 shadow-inner"><div className="w-6 h-6 rounded-full bg-[#111] shadow-[inset_0_1px_2px_rgba(255,255,255,0.1),0_1px_2px_rgba(0,0,0,0.5)] border border-slate-700 grid place-items-center"><div className="w-3 h-0.5 bg-slate-600 rotate-45"></div></div><div className="w-6 h-6 rounded-full bg-[#111] shadow-[inset_0_1px_2px_rgba(255,255,255,0.1),0_1px_2px_rgba(0,0,0,0.5)] border border-slate-700 grid place-items-center"><div className="w-3 h-0.5 bg-slate-600 rotate-45"></div></div></div>
                            <div className="mx-12 p-6 md:p-10 bg-gradient-to-b from-[#181b21] to-[#0f1115] relative">
                                <div className="flex justify-between items-center mb-8 border-b border-white/5 pb-4"><div className="flex items-center gap-3"><Activity size={18} className="text-slate-500" /><span className="font-mono text-xs text-slate-400 tracking-widest">CLOUD_ENGINE_V2</span></div><div className="flex gap-4 font-mono text-[10px] text-slate-500"><span className="border border-white/10 px-1 rounded bg-white/5">SUBSCRIPTION_ACTIVE</span><span className="text-cyan-400 animate-pulse">● ONLINE</span></div></div>
                                <div className="grid md:grid-cols-[1.2fr_1fr] gap-10 items-center">
                                    <div className="space-y-6">
                                        <div><h3 className="text-3xl text-white font-bold mb-2">Acceso <span className="text-cyan-400">PRO</span></h3><p className="text-slate-400 text-sm leading-relaxed">Desbloquea el motor físico y la nube. Suscripción anual para Ingenieros Freelance.</p></div>
                                        <div className="space-y-3">{["Motor Drift Térmico & WST", "Diseño de Subs Avanzado", "Exportación CAD/PDF", "Sincronización Cloud Personal"].map((item, i) => (<div key={i} className="flex items-center gap-3 text-slate-300 font-mono text-sm"><div className="w-1.5 h-1.5 bg-cyan-400 rounded-sm shadow-[0_0_5px_#06b6d4]"></div>{item}</div>))}</div>
                                    </div>
                                    <div className="relative flex flex-col gap-4">
                                        <div className="bg-black rounded-t-lg border-[3px] border-b-0 border-slate-700 p-1 shadow-[inset_0_0_20px_rgba(0,0,0,1)]">
                                            <div className="bg-[#051014] rounded-sm p-6 relative overflow-hidden h-32 flex flex-col items-center justify-center">
                                                <div className="absolute inset-0 bg-[linear-gradient(rgba(18,16,16,0)_50%,rgba(0,0,0,0.25)_50%),linear-gradient(90deg,rgba(255,0,0,0.06),rgba(0,255,0,0.02),rgba(0,0,255,0.06))] z-10 bg-[length:100%_4px,6px_100%] pointer-events-none"></div>
                                                <div className="absolute top-2 right-2 bg-red-600/90 text-white text-[9px] font-bold px-2 py-0.5 rounded shadow-[0_0_10px_rgba(220,38,38,0.5)] z-20">AHORRAS $100</div>
                                                <span className="text-[10px] font-mono text-cyan-400/60 mb-1">ANNUAL_PRICE</span><div className="text-5xl font-mono font-bold text-cyan-400 drop-shadow-[0_0_10px_rgba(6,182,212,0.5)] tracking-tighter">$97<span className="text-lg font-normal text-slate-500">/año</span></div><div className="text-[10px] text-slate-500 font-mono line-through decoration-red-500 decoration-2">MSRP $197</div>
                                            </div>
                                        </div>
                                        <button onClick={() => setShowLicense(true)} className="group relative h-16 bg-gradient-to-b from-slate-700 to-slate-800 rounded-b-lg border-[3px] border-t-0 border-slate-700 shadow-lg active:translate-y-1 transition-transform flex items-center justify-center overflow-hidden cursor-pointer">
                                            <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/dark-leather.png')] opacity-50 mix-blend-overlay"></div>
                                            <div className="absolute left-4 w-2 h-2 bg-cyan-400 rounded-full shadow-[0_0_8px_#06b6d4] animate-pulse"></div>
                                            <span className="relative z-10 font-bold text-white tracking-widest text-lg flex items-center gap-3 group-hover:text-cyan-400 transition-colors">OBTENER LICENCIA <ShoppingCart size={20} /></span>
                                        </button>
                                        <div className="flex justify-between items-center gap-2 text-[9px] text-slate-500 font-mono px-1"><div className="flex items-center gap-1"><Lock size={10} /> SECURE CHECKOUT</div><div className="flex items-center gap-1 text-emerald-500"><BadgeCheck size={10} /> 7-DAY GUARANTEE</div></div>
                                    </div>
                                </div>
                            </div>
                            <div className="h-4 bg-[#0a0a0a] border-t border-slate-800 flex justify-center gap-1 py-1">{[...Array(20)].map((_,i) => <div key={i} className="w-1 bg-slate-800 h-full rounded-full"></div>)}</div>
                        </div>
                    </div>
                </section>

                <section className="py-24 px-6 bg-[#08090c] border-t border-white/5 relative">
                    <div className="max-w-4xl mx-auto text-center">
                        <div className="inline-block px-3 py-1 mb-6 rounded-full bg-white/5 border border-white/10 text-[10px] font-mono text-slate-400 tracking-widest uppercase">FREE TIER</div>
                        <h3 className="text-2xl md:text-3xl font-light text-white mb-4">¿Solo necesitas lo básico?</h3>
                        <p className="text-slate-400 max-w-xl mx-auto mb-10 font-light leading-relaxed">Prueba <span className="font-medium text-white">LiveSync Lite</span>. Incluye calculadoras básicas de Delay y Ley de Watt sin las funciones avanzadas de física WST ni exportación CAD. Ideal para estudiantes.</p>
                        <button onClick={onLoginClick} className="inline-flex items-center gap-2 px-8 py-3 rounded-lg bg-[#1a1d24] border border-white/10 hover:border-white/20 hover:bg-[#22252b] text-slate-300 hover:text-white transition-all font-medium text-sm">Abrir LiveSync Lite <ArrowRight size={16} /></button>
                    </div>
                </section>
            </main>

            <footer className="relative z-10 bg-[#0f1115] py-16 px-6 border-t border-white/10 text-center md:text-left flex flex-col md:flex-row justify-between items-center gap-8 shadow-[0_-10px_40px_-10px_rgba(0,0,0,0.5)]">
                <div className="flex flex-col gap-4 items-center md:items-start">
                    <div className="flex items-center gap-3 opacity-80 hover:opacity-100 transition-opacity">
                        <img src="https://hostedimages-cdn.aweber-static.com/MjM0MTQ0NQ==/optimized/20657f92efa544489526caee3beef9d2.png" alt="LiveSync PRO Logo" className="h-6 w-auto grayscale brightness-200" />
                        <span className="text-sm font-bold text-white tracking-wider">LiveSync <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-purple-400 font-extrabold ml-1">PRO</span></span>
                    </div>
                    <div className="text-xs text-slate-400 font-mono text-center md:text-left">&copy; {new Date().getFullYear()} LIVE SYNC AUDIO ENGINEERING.<br/>ALL RIGHTS RESERVED.</div>
                    <div className="flex gap-4 mt-2">
                        <a href="https://www.instagram.com/livesyncpro/" target="_blank" rel="noopener noreferrer" className="text-slate-300 hover:text-cyan-400 hover:shadow-[0_0_15px_#06b6d4] transition-all p-2 rounded-full hover:bg-white/5"><Instagram size={18} /></a>
                        <a href="https://www.instagram.com/livesyncpro/" target="_blank" rel="noopener noreferrer" className="text-slate-300 hover:text-cyan-400 hover:shadow-[0_0_15px_#06b6d4] transition-all p-2 rounded-full hover:bg-white/5"><Facebook size={18} /></a>
                        <a href="https://www.instagram.com/livesyncpro/" target="_blank" rel="noopener noreferrer" className="text-slate-300 hover:text-cyan-400 hover:shadow-[0_0_15px_#06b6d4] transition-all p-2 rounded-full hover:bg-white/5"><Youtube size={18} /></a>
                        <a href="https://www.instagram.com/livesyncpro/" target="_blank" rel="noopener noreferrer" className="text-slate-300 hover:text-cyan-400 hover:shadow-[0_0_15px_#06b6d4] transition-all p-2 rounded-full hover:bg-white/5"><Twitter size={18} /></a>
                    </div>
                </div>
                <div className="flex flex-wrap justify-center gap-8 text-xs text-slate-500 font-mono tracking-wide">
                    <button onClick={() => setActivePolicy('privacy')} className="hover:text-cyan-400 transition-colors border-b border-transparent hover:border-cyan-400 pb-0.5">PRIVACY POLICY</button>
                    <button onClick={() => setActivePolicy('terms')} className="hover:text-cyan-400 transition-colors border-b border-transparent hover:border-cyan-400 pb-0.5">TERMS OF SERVICE</button>
                    <button onClick={() => setActivePolicy('support')} className="hover:text-cyan-400 transition-colors border-b border-transparent hover:border-cyan-400 pb-0.5">SUPPORT & FAQ</button>
                </div>
            </footer>
        </div>
    );
};
