
import React, { useState, useEffect, useRef } from 'react';
import { LOGO_URL, MANUAL_URL, SCIENCE_URL, onLogoError } from '../lib/brand';
import { usePromo } from '../hooks/usePromo';
import { PromoBanner } from './billing/PromoBanner';
import { FREE_AI_TRIAL, FREE_PROJECT_LIMIT, PRO_PRICE_USD_MONTH_APPROX, PRO_PRICE_USD_YEAR } from '../lib/plan';
import {
    Waves, Thermometer, Zap, PenTool, ShieldCheck, FileText, Activity,
    ChevronRight, ChevronLeft, CheckCircle2, Menu, X, ArrowRight,
    Lock, User, Mail, FileCheck, Shield, Box, ShoppingCart,
    BadgeCheck, Check, Minus, Database, Store, Star, Instagram, Facebook, Youtube, Twitter, Power,
    Clock, Volume2, Layers, GitMerge, Network, List, Layout, Cloud, Users, Cpu, Radio, Server, Globe,
    Sliders, ChevronDown, Sparkles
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

const brandLogos = [
    { name: "L-Acoustics", logo: "https://files.soniccdn.com/files/2023/10/17/l-acoustics-vector-logo.png" },
    { name: "Meyer Sound", logo: "https://upload.wikimedia.org/wikipedia/commons/7/7d/Meyer_Sound_Logo.png" },
    { name: "d&b audiotechnik", logo: "https://www.dbaudio.com/fileadmin/_processed_/0/5/csm_dbaudio-logo-black-eee_dbeaf130ce.webp" },
    { name: "JBL Professional", logo: "https://logolook.net/wp-content/uploads/2023/04/JBL-Logo.png" },
    { name: "Adamson", logo: "https://seesound.es/wp-content/uploads/2016/11/Adamson500300.jpg" },
    { name: "RCF", logo: "https://upload.wikimedia.org/wikipedia/commons/7/73/Rcflogo.jpg" },
    { name: "Audio Center", logo: "https://libhermusic.com/images/feature_variant/39/Audiocenter-logo.jpg" },
    { name: "Yamaha", logo: "https://static.vecteezy.com/system/resources/thumbnails/014/414/660/small/yamaha-black-logo-on-transparent-background-free-vector.jpg" },
    { name: "Behringer", logo: "https://1000marcas.net/wp-content/uploads/2021/05/Behringer-Emblem.jpg" },
    { name: "Mackie", logo: "https://mackie.com/img/pic_th/og_image.png" }
];

const faqs = [
    { question: "¿Qué incluye el plan gratis?", answer: `El motor físico completo (alineación, delays, subwoofers, torres, acústica, atmósfera, eléctrica, rigging y vista 3D), ${FREE_PROJECT_LIMIT} proyectos en la nube, el mapa de cobertura en la banda de 1 kHz, el informe PDF con el pie "Calculado con LiveSync Pro", ${FREE_AI_TRIAL} preguntas de bienvenida al Ingeniero IA y el acceso al manual y a la base científica. Sin tarjeta y sin fecha de caducidad. Pro (${PRO_PRICE_USD_YEAR} USD/año) añade exportación DXF y PDF sin marca, proyectos ilimitados, todas las bandas del mapa y el Ingeniero IA completo.` },
    { question: "¿Funciona en Windows y Mac?", answer: "Sí. LiveSync PRO es una aplicación web: funciona en cualquier navegador moderno (Chrome, Safari, Edge) en Windows, Mac, iPad y tablets Android. No requiere instalación." },
    { question: "¿Necesito internet para usarlo?", answer: "Para iniciar sesión y sincronizar tus proyectos, sí. Los cálculos se ejecutan en tu dispositivo: si la red se cae en pleno show, la app abierta sigue calculando y tus cambios se suben solos a la nube cuando vuelve la conexión." },
    { question: "¿Cómo funciona la suscripción anual?", answer: "Tu suscripción Pro se renueva automáticamente cada año por 97 USD. Incluye todas las actualizaciones, nuevas funciones y soporte técnico durante el período activo. Puedes cancelar en cualquier momento; si lo haces, tu cuenta vuelve al plan Gratis y conservas tus proyectos." },
    { question: "¿Puedo exportar mis diseños?", answer: "Sí. En Gratis generas el informe PDF técnico completo con el pie \"Calculado con LiveSync Pro\". Con Pro lo entregas sin marca y exportas a DXF (compatible con AutoCAD, Vectorworks y SketchUp) para tu equipo de montaje y producción." },
    { question: "¿La suscripción incluye actualizaciones?", answer: "Sí. Tu suscripción activa incluye todas las actualizaciones de software, parches de seguridad y nuevas funcionalidades sin costo adicional mientras mantengas la suscripción vigente." },
    { question: "¿Tienen política de reembolso?", answer: "Ofrecemos garantía de satisfacción de 7 días. Si el software no cumple con las funciones descritas, te devolvemos el 100% de tu pago sin preguntas." },
    { question: "¿Puedo usarlo en múltiples dispositivos?", answer: "Sí. Tu licencia personal permite sesiones simultáneas en tu laptop y tablet de campo. Todos tus proyectos se sincronizan automáticamente en la nube entre dispositivos." },
    { question: "¿Reemplaza a Smaart o Soundvision?", answer: "No, los complementa. Soundvision predice SPL, Smaart mide FFT. LiveSync calcula delays, alinea subs y ajusta por temperatura automáticamente - el 'puente matemático' que falta en tu flujo de trabajo." }
];

const POLICY_CONTENT: Record<string, { title: string; content: React.ReactNode }> = {
    privacy: { title: "Política de Privacidad", content: ( <div className="space-y-4 text-slate-300 text-sm leading-relaxed"><p><strong>Última actualización: Octubre 2024</strong></p><p>En LiveSync PRO, nos tomamos su privacidad muy en serio. Esta política describe cómo recopilamos, usamos y protegemos su información personal.</p><h4 className="text-white font-semibold mt-4">1. Recopilación de Datos</h4><p>Solo recopilamos la información necesaria para procesar su compra y crear su cuenta de usuario: Nombre, Correo Electrónico y Datos de Facturación básicos. No almacenamos información de tarjetas de crédito; estas son procesadas de forma segura a través de PayPal.</p><h4 className="text-white font-semibold mt-4">2. Uso de la Información</h4><p>Utilizamos sus datos exclusivamente para:</p><ul className="list-disc pl-5 space-y-1"><li>Proporcionar acceso a la aplicación LiveSync PRO.</li><li>Enviar actualizaciones críticas del software y notificaciones de seguridad.</li><li>Brindar soporte técnico solicitado por usted.</li></ul><h4 className="text-white font-semibold mt-4">3. Seguridad</h4><p>Implementamos medidas de seguridad estándar de la industria (encriptación SSL) para proteger sus datos durante la transmisión y el almacenamiento.</p></div> ) },
    terms: { title: "Términos de Servicio", content: ( <div className="space-y-4 text-slate-300 text-sm leading-relaxed"><p>Al adquirir y utilizar LiveSync PRO, usted acepta los siguientes términos:</p><h4 className="text-white font-semibold mt-4">1. Licencia de Uso</h4><p>Se le otorga una licencia personal, no transferible para utilizar el software mientras su suscripción esté activa.</p><h4 className="text-white font-semibold mt-4">2. Propiedad Intelectual</h4><p>Todo el código, diseño y algoritmos (incluyendo el motor de cálculo de Drift Térmico) son propiedad exclusiva de Live Sync Audio.</p><h4 className="text-white font-semibold mt-4">3. Limitación de Responsabilidad</h4><p>LiveSync PRO es una herramienta de asistencia. El ingeniero es responsable final de la seguridad física de los montajes y de los niveles de presión sonora. No nos hacemos responsables por daños a equipos derivados de cálculos incorrectos imputados por el usuario.</p><h4 className="text-white font-semibold mt-4">4. Política de Reembolso</h4><p>Ofrecemos una garantía de devolución de dinero de 7 días si el software no cumple con las funciones descritas, previa comunicación con soporte técnico.</p></div> ) },
    support: { title: "Centro de Soporte", content: ( <div className="space-y-4 text-slate-300 text-sm leading-relaxed"><p>Estamos aquí para ayudarte a sacar el máximo provecho de LiveSync PRO.</p><div className="bg-white/5 p-4 rounded-lg border border-white/10 mt-4"><h4 className="text-white font-semibold mb-2 flex items-center gap-2"><Mail size={16}/> Contacto Directo</h4><p className="mb-2">Para consultas técnicas o problemas de facturación:</p><a href="mailto:support@livesync.pro" className="text-cyan-400 hover:underline">support@livesync.pro</a><p className="text-xs text-slate-500 mt-2">Tiempo de respuesta estimado: 24 horas hábiles.</p></div><h4 className="text-white font-semibold mt-6">Preguntas Frecuentes</h4><ul className="list-disc pl-5 space-y-2"><li><strong>¿Funciona sin conexión?</strong> Los cálculos se ejecutan en tu dispositivo: si la red se cae, la app abierta sigue funcionando y tus cambios se sincronizan al volver la conexión. Para iniciar sesión necesitas internet.</li><li><strong>¿Puedo usarlo en múltiples dispositivos?</strong> Sí, tu licencia permite acceso desde tu laptop y tablet simultáneamente.</li></ul></div> ) }
};

// Lightweight static backdrop: near-black base with a couple of subtle CSS glow
// blobs. Replaces the old animated SVG line-mesh (heavy on GPU / laggy in browsers).
const Background = () => (
    <div className="fixed inset-0 w-full h-full z-0 pointer-events-none overflow-hidden bg-[#050505]">
        <div className="absolute top-[-10%] right-[-5%] w-[45vw] h-[45vw] max-w-[600px] max-h-[600px] bg-cyan-500/[0.07] rounded-full blur-[120px]"></div>
        <div className="absolute bottom-[-15%] left-[-5%] w-[40vw] h-[40vw] max-w-[520px] max-h-[520px] bg-purple-600/[0.06] rounded-full blur-[130px]"></div>
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-black/40"></div>
    </div>
);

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
                            <div className={`w-16 h-8 rounded border flex items-center justify-center font-mono font-bold shadow-[inset_0_0_10px_rgba(0,0,0,1)] transition-colors ${isPowered ? 'bg-[#050505] text-cyan-400 border-cyan-500/30' : 'bg-[#111] text-slate-700 border-slate-800'}`}>{isPowered ? "LIVE" : "OFF"}</div>
                        </div>
                        <div className="relative h-32 w-12 flex justify-center cursor-pointer group" onClick={togglePower}>
                            <div className="w-2 h-full bg-black rounded-full shadow-[inset_0_0_4px_rgba(0,0,0,1)] mx-auto relative"><div className="absolute top-0 left-1/2 -translate-x-1/2 w-[1px] h-full bg-slate-800"></div></div>
                            <div className={`absolute left-1/2 -translate-x-1/2 w-8 h-12 bg-gradient-to-b from-slate-600 to-slate-800 rounded border border-slate-500 shadow-2xl flex items-center justify-center transition-all duration-500 [transition-timing-function:cubic-bezier(0.34,1.56,0.64,1)] ${isPowered ? 'top-[10%]' : 'top-[70%]'}`}><div className={`w-6 h-[2px] shadow-[0_0_5px_white] ${isPowered ? 'bg-cyan-400' : 'bg-slate-400'}`}></div></div>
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
    // Oferta "Fundadores": solo si el servidor la tiene configurada (GET /api/public/promo).
    const promo = usePromo();
    
    const allFeatures = [...coreFeatures, ...secondaryFeatures];
    const featureLength = allFeatures.length;

    // Handle Initial Action (e.g., from AccessGate redirect)
    useEffect(() => {
        if (initialAction === 'pricing') {
            // Desde el login ("Ver planes y precios"): lleva a la sección de precios (Gratis y Pro).
            requestAnimationFrame(() => document.getElementById('pricing')?.scrollIntoView({ behavior: 'smooth' }));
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

    // Handle plan selection - store plan and redirect to login
    const handleSelectPlan = (plan: 'core' | 'partner' | 'corporate') => {
        // Store selected plan in sessionStorage for after login
        sessionStorage.setItem('livesync_selected_plan', plan);
        // Close any open modals
        setShowLicense(false);
        setShowPartners(false);
        // Trigger login flow
        onLoginClick();
    };

    const scrollTo = (id: string) => {
        setMobileMenuOpen(false);
        const element = document.getElementById(id);
        if (element) element.scrollIntoView({ behavior: 'smooth' });
    };

    // Plan Gratis: se entra con Google y listo (sin tarjeta). Se descarta un plan de pago elegido antes.
    const startFree = () => {
        try { sessionStorage.removeItem('livesync_selected_plan'); } catch { /* noop */ }
        setShowLicense(false);
        setShowPartners(false);
        onLoginClick();
    };

    // ... (Return JSX is identical to previous, ensuring structure is preserved)
    return (
        <div className="relative min-h-screen font-sans text-slate-300 selection:bg-cyan-500/30 selection:text-white overflow-x-hidden bg-[#050505]">
            <Background />
            
            {/* Policy Modals */}
            {activePolicy && POLICY_CONTENT[activePolicy] && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6 bg-black/60 backdrop-blur-md animate-in fade-in duration-300" onClick={() => setActivePolicy(null)}>
                    <div className="bg-[#0f172a] border border-white/10 w-full max-w-2xl max-h-[80vh] rounded-2xl shadow-2xl flex flex-col overflow-hidden animate-in zoom-in-95 duration-300" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-between p-6 border-b border-white/5 bg-[#050505]/50">
                            <h3 className="text-xl font-bold text-white flex items-center gap-2">{activePolicy === 'privacy' && <Shield size={20} className="text-cyan-400"/>}{activePolicy === 'terms' && <FileCheck size={20} className="text-cyan-400"/>}{activePolicy === 'support' && <Mail size={20} className="text-cyan-400"/>}{POLICY_CONTENT[activePolicy].title}</h3>
                            <button onClick={() => setActivePolicy(null)} className="p-2 rounded-full hover:bg-white/10 text-slate-400 hover:text-white transition-colors"><X size={20} /></button>
                        </div>
                        <div className="p-6 overflow-y-auto custom-scrollbar">{POLICY_CONTENT[activePolicy].content}</div>
                        <div className="p-4 border-t border-white/5 bg-[#050505]/30 flex justify-end"><button onClick={() => setActivePolicy(null)} className="px-4 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-white text-sm font-medium transition-colors">Cerrar Panel</button></div>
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
                                                src={LOGO_URL} onError={onLogoError} 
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
                                    <p className="text-xs font-bold text-purple-400 uppercase tracking-widest mb-2">Plan Pro</p>
                                    <div className="flex items-baseline gap-2">
                                        <span className="text-4xl font-bold text-white">$97</span>
                                        <span className="text-sm text-slate-500">/ año</span>
                                    </div>
                                    <p className="text-[#666] text-xs mt-1">Suscripción anual (≈ {PRO_PRICE_USD_MONTH_APPROX} USD/mes, renovación automática)</p>
                                    {promo && <PromoBanner promo={promo} className="mt-3" />}
                                </div>
                                <div className="space-y-4 mb-8 flex-1 overflow-y-auto max-h-[200px] md:max-h-none custom-scrollbar">
                                    <CheckItem text="Ingeniero IA completo (fuentes citadas)" />
                                    <CheckItem text="PDF profesional sin marca" />
                                    <CheckItem text="Todas las bandas del mapa de cobertura" />
                                    <CheckItem text="Proyectos ilimitados en la nube" />
                                    <CheckItem text="Actualizaciones Incluidas" />
                                    <CheckItem text="Drift Térmico & ISO 9613" />
                                    <CheckItem text="Sub Polar Plots & Designer" />
                                    <CheckItem text="Cálculos Eléctricos & Rigging" />
                                    <CheckItem text="Exportación CAD 3D (.dxf)" />
                                    <CheckItem text="Soporte Técnico Prioritario" />
                                </div>
                                <div className="mt-auto space-y-3 pt-4 border-t border-white/5">
                                    {/* Stripe Checkout Button */}
                                    <button
                                        onClick={() => handleSelectPlan('core')}
                                        className="w-full py-3.5 bg-gradient-to-r from-cyan-500 to-purple-500 hover:from-cyan-400 hover:to-purple-400
                                                   text-white font-bold text-sm rounded-xl transition-all duration-300
                                                   shadow-[0_0_20px_rgba(6,182,212,0.3)] hover:shadow-[0_0_30px_rgba(6,182,212,0.5)]
                                                   flex items-center justify-center gap-2"
                                    >
                                        <ShoppingCart size={18} />
                                        Obtener Pro
                                    </button>
                                    <button onClick={startFree} className="w-full text-xs text-slate-400 hover:text-white py-1">
                                        o empieza gratis, sin tarjeta
                                    </button>
                                    <p className="text-[10px] text-center text-[#444]">
                                        Pago seguro con tarjeta vía Stripe. Acceso inmediato.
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
                                            <button
                                                onClick={() => handleSelectPlan('partner')}
                                                className="mt-auto w-full py-3 bg-white/10 hover:bg-white/20 border border-white/20
                                                           text-white font-bold text-sm rounded-xl transition-all duration-300
                                                           flex items-center justify-center gap-2"
                                            >
                                                <ShoppingCart size={16} />
                                                Suscribirse - $199/año
                                            </button>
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
                                            <button
                                                onClick={() => handleSelectPlan('corporate')}
                                                className="mt-auto w-full py-3 bg-gradient-to-r from-purple-600 to-purple-500
                                                           hover:from-purple-500 hover:to-purple-400
                                                           text-white font-bold text-sm rounded-xl transition-all duration-300
                                                           shadow-[0_0_15px_rgba(168,85,247,0.3)] hover:shadow-[0_0_25px_rgba(168,85,247,0.5)]
                                                           flex items-center justify-center gap-2"
                                            >
                                                <ShoppingCart size={16} />
                                                Suscribirse - $499/año
                                            </button>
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
                    <div className={`relative rounded-full px-6 h-16 flex items-center justify-between transition-all duration-500 ${scrolled ? 'bg-[#050505]/80 backdrop-blur-xl border border-white/15 shadow-[0_10px_30px_-10px_rgba(0,0,0,0.5)]' : 'bg-transparent border border-transparent'}`}>
                        <div className="flex items-center gap-3">
                            <img src={LOGO_URL} onError={onLogoError} alt="LiveSync PRO Logo" className="h-8 w-auto object-contain brightness-125 drop-shadow-[0_0_10px_rgba(6,182,212,0.5)]" />
                            <span className="text-lg font-bold text-white tracking-tight hidden sm:block">LiveSync <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-purple-400 font-extrabold ml-1">PRO</span></span>
                        </div>
                        <div className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-300">
                            <button onClick={() => scrollTo('features')} className="hover:text-white transition-colors duration-300">Prestaciones</button>
                            <button onClick={() => scrollTo('comparison')} className="hover:text-white transition-colors duration-300">Arquitectura</button>
                            <button onClick={() => scrollTo('testimonials')} className="hover:text-white transition-colors duration-300">Marcas</button>
                            
                            <a href={MANUAL_URL} className="hover:text-white transition-colors duration-300">Manual</a>
                            <a href={SCIENCE_URL} className="hover:text-white transition-colors duration-300">Ciencia</a>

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
                            <button onClick={() => scrollTo('pricing')} className="hover:text-white transition-colors duration-300">Precios</button>
                            <button onClick={onLoginClick} className="flex items-center gap-2 text-slate-300 hover:text-white transition-colors"><User size={16} /><span>Log In</span></button>
                            <button onClick={startFree} className="bg-white text-[#050505] px-6 py-2.5 rounded-full font-bold border border-transparent hover:bg-cyan-400 hover:shadow-[0_0_20px_rgba(6,182,212,0.4)] transition-all duration-300 flex items-center gap-2 group">Empieza gratis<ChevronRight size={14} className="text-[#050505] group-hover:translate-x-0.5 transition-transform"/></button>
                        </div>
                        <div className="md:hidden flex items-center gap-4">
                            <button onClick={onLoginClick} className="text-sm font-medium text-white">Log In</button>
                            <button onClick={() => setMobileMenuOpen(!mobileMenuOpen)} className="text-white p-1">{mobileMenuOpen ? <X size={24} /> : <Menu size={24} />}</button>
                        </div>
                    </div>
                </div>
                {mobileMenuOpen && (
                    <div className="absolute top-24 left-4 right-4 p-6 rounded-3xl border border-white/15 shadow-[0_20px_50px_rgba(0,0,0,0.8)] backdrop-blur-3xl bg-[#050505]/95 z-50">
                        <button onClick={() => scrollTo('features')} className="text-left text-xl text-white font-light border-b border-white/10 pb-4 flex justify-between items-center group w-full mb-4">Prestaciones <ChevronRight size={16} className="opacity-50 group-hover:opacity-100 group-hover:translate-x-1 transition-all"/></button>
                        <button onClick={() => scrollTo('comparison')} className="text-left text-xl text-white font-light border-b border-white/10 pb-4 flex justify-between items-center group w-full mb-4">Arquitectura <ChevronRight size={16} className="opacity-50 group-hover:opacity-100 group-hover:translate-x-1 transition-all"/></button>
                        <button onClick={() => scrollTo('testimonials')} className="text-left text-xl text-white font-light border-b border-white/10 pb-4 flex justify-between items-center group w-full mb-4">Marcas <ChevronRight size={16} className="opacity-50 group-hover:opacity-100 group-hover:translate-x-1 transition-all"/></button>
                        <a href={MANUAL_URL} className="text-left text-xl text-white font-light border-b border-white/10 pb-4 flex justify-between items-center group w-full mb-4">Manual de usuario <ChevronRight size={16} className="opacity-50 group-hover:opacity-100 group-hover:translate-x-1 transition-all"/></a>
                        <a href={SCIENCE_URL} className="text-left text-xl text-white font-light border-b border-white/10 pb-4 flex justify-between items-center group w-full mb-4">Base científica <ChevronRight size={16} className="opacity-50 group-hover:opacity-100 group-hover:translate-x-1 transition-all"/></a>
                        {onOpenDirectory && (
                            <button onClick={() => { onOpenDirectory(); setMobileMenuOpen(false); }} className="text-left text-xl text-white font-light border-b border-white/10 pb-4 flex justify-between items-center group w-full mb-4">
                                <span className="flex items-center gap-2"><Globe size={20}/> Directorio</span> <ChevronRight size={16} className="opacity-50 group-hover:opacity-100 group-hover:translate-x-1 transition-all"/>
                            </button>
                        )}
                        <button onClick={() => { setShowPartners(true); setMobileMenuOpen(false); }} className="text-left text-xl text-purple-400 font-light border-b border-white/10 pb-4 flex justify-between items-center group w-full mb-6"><span className="flex items-center gap-2"><Users size={20}/> Planes Corporativos</span> <ChevronRight size={16} className="opacity-50 group-hover:opacity-100 group-hover:translate-x-1 transition-all"/></button>
                        <button onClick={() => scrollTo('pricing')} className="text-left text-xl text-white font-light border-b border-white/10 pb-4 flex justify-between items-center group w-full mb-6">Precios <ChevronRight size={16} className="opacity-50 group-hover:opacity-100 group-hover:translate-x-1 transition-all"/></button>
                        <button onClick={() => { setMobileMenuOpen(false); startFree(); }} className="bg-cyan-500 text-black font-bold py-4 rounded-2xl text-center text-lg shadow-[0_0_20px_rgba(6,182,212,0.3)] hover:scale-[1.02] transition-transform w-full">Empieza gratis — sin tarjeta</button>
                    </div>
                )}
            </nav>

            <main className="relative z-10">
                {/* ... Main Content (Same as before) ... */}
                <section className="relative pt-40 pb-20 md:pt-52 md:pb-32 px-4 min-h-[85vh] flex flex-col justify-center items-center text-center max-w-5xl mx-auto">
                    <div className="absolute top-[40%] left-1/2 -translate-x-1/2 -translate-y-1/2 w-[80vw] h-[500px] bg-purple-600/5 rounded-full blur-[120px] pointer-events-none mix-blend-screen"></div>
                    <div className="absolute top-[40%] left-1/2 -translate-x-1/2 -translate-y-1/2 w-[400px] h-[400px] bg-cyan-500/5 rounded-full blur-[100px] pointer-events-none mix-blend-screen"></div>
                    <div className="animate-in fade-in slide-in-from-bottom-10 duration-1000 space-y-6 relative z-10 flex flex-col items-center w-full">
                        {promo && (
                            <div className="rounded-full border border-amber-400/30 bg-amber-500/10 px-4 py-2 backdrop-blur-md">
                                <PromoBanner promo={promo} compact />
                            </div>
                        )}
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
                            <button onClick={startFree} className="w-full sm:w-auto group relative px-8 py-4 bg-cyan-500 text-black rounded-full font-bold text-sm uppercase tracking-widest overflow-hidden transition-all hover:scale-105 hover:shadow-[0_0_30px_rgba(6,182,212,0.6)]"><span className="relative z-10 flex items-center justify-center gap-3">Empieza gratis — sin tarjeta <ArrowRight size={18}/></span></button>
                            <button onClick={() => scrollTo('pricing')} className="w-full sm:w-auto px-8 py-4 rounded-full text-slate-300 hover:text-white text-sm font-medium border border-white/10 hover:bg-white/5 hover:border-white/20 transition-all flex items-center justify-center gap-2">Ver planes</button>
                        </div>
                        <p className="text-xs text-slate-500">Motor físico completo gratis, con cuenta de Google. Pro desde {PRO_PRICE_USD_YEAR} USD/año cuando lo necesites.</p>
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
                                    <div key={feature.id} onClick={() => setCurrentFeatureIndex(index)} className="absolute w-[300px] sm:w-[400px] h-[450px] transition-all duration-700 [transition-timing-function:cubic-bezier(0.19,1,0.22,1)]" style={{ transform: `translateX(${translateX}px) translateZ(${translateZ}px) rotateY(${rotateY}deg) scale(${scale})`, opacity: opacity, zIndex: zIndex, ...styles }}>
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

                <section id="testimonials" className="py-24 px-4 relative overflow-hidden bg-[#06010f]">
                    <div className="max-w-6xl mx-auto relative z-10">
                        <div className="text-center mb-16">
                            <h2 className="text-2xl md:text-4xl font-light text-white mb-4 tracking-tight">
                                Compatible con las <span className="font-medium text-cyan-400">Marcas Profesionales</span>
                            </h2>
                            <p className="text-slate-400 max-w-xl mx-auto font-light text-sm">
                                Calcula y diseña sistemas con equipamiento de fabricantes líderes de la industria.
                            </p>
                        </div>

                        {/* Logos Grid */}
                        <div className="grid grid-cols-2 md:grid-cols-5 gap-8 md:gap-12 items-center justify-items-center">
                            {brandLogos.map((brand) => (
                                <div
                                    key={brand.name}
                                    className="group relative w-full h-20 flex items-center justify-center p-4 bg-white/5 rounded-lg border border-white/5 hover:border-white/20 hover:bg-white/10 transition-all duration-300"
                                >
                                    <img
                                        src={brand.logo}
                                        alt={brand.name}
                                        className="max-w-full max-h-full object-contain grayscale opacity-50 group-hover:grayscale-0 group-hover:opacity-100 transition-all duration-300"
                                        loading="lazy"
                                    />
                                </div>
                            ))}
                        </div>

                        {/* Bottom text */}
                        <div className="text-center mt-16">
                            <p className="text-slate-500 text-xs font-mono">
                                + Más de 100 modelos de speakers en la base de datos
                            </p>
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
                                        className={`relative z-10 w-6 h-10 rounded bg-gradient-to-b from-slate-700 to-black border border-slate-600 shadow-xl transition-all duration-700 [transition-timing-function:cubic-bezier(0.25,1,0.5,1)] flex items-center justify-center ${faqOpen === idx ? 'translate-y-[-140%]' : 'translate-y-[140%]'}`}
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

                                    <div className={`grid transition-all duration-500 [transition-timing-function:cubic-bezier(0.19,1,0.22,1)] ${faqOpen === idx ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}>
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

                <section id="pricing" className="py-32 px-4 relative overflow-hidden scroll-mt-24">
                    <div className="max-w-5xl mx-auto relative z-10">
                        <div className="text-center mb-14">
                            <h2 className="text-3xl md:text-5xl font-light text-white mb-6 tracking-tight">La física es <span className="font-medium text-cyan-400">gratis</span>.</h2>
                            <p className="text-slate-300 max-w-xl mx-auto font-light">Diseña y alinea con el motor completo sin pagar. Pasa a Pro cuando necesites entregar el trabajo: exportación profesional, nube ilimitada, todas las bandas e Ingeniero IA completo.</p>
                        </div>

                        <div className="grid md:grid-cols-2 gap-6 items-stretch">
                            {/* GRATIS */}
                            <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-8 flex flex-col backdrop-blur-md">
                                <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-slate-400 mb-3">Gratis para siempre · sin tarjeta</div>
                                <h3 className="text-2xl font-bold text-white">Gratis</h3>
                                <div className="flex items-baseline gap-2 mt-3 mb-6"><span className="text-5xl font-bold text-white">0</span><span className="text-sm text-slate-500">USD</span></div>
                                <ul className="space-y-3 text-sm text-slate-300 flex-1">
                                    {[
                                        'Motor físico completo: alineación, delays, subs, torres, acústica, atmósfera, eléctrica, rigging y 3D',
                                        `${FREE_PROJECT_LIMIT} proyectos en la nube`,
                                        'Mapa de cobertura en la banda de 1 kHz',
                                        'Informe PDF con el pie "Calculado con LiveSync Pro"',
                                        `${FREE_AI_TRIAL} preguntas de bienvenida al Ingeniero IA`,
                                        'Manual de usuario y base científica',
                                    ].map((item) => (
                                        <li key={item} className="flex gap-3"><Check size={16} className="text-slate-400 shrink-0 mt-0.5" /> <span>{item}</span></li>
                                    ))}
                                </ul>
                                <button onClick={startFree} className="mt-8 w-full py-3.5 rounded-xl bg-white text-black font-bold text-sm hover:bg-cyan-300 transition-colors flex items-center justify-center gap-2">
                                    Empieza gratis <ArrowRight size={16} />
                                </button>
                                <p className="text-[10px] text-slate-500 text-center mt-2">Inicio de sesión con Google. Sin tarjeta.</p>
                            </div>

                            {/* PRO */}
                            <div className="relative rounded-3xl border border-cyan-500/40 bg-gradient-to-b from-cyan-500/10 to-purple-500/10 p-8 flex flex-col shadow-[0_0_50px_-10px_rgba(6,182,212,0.35)]">
                                <div className="absolute -top-3 left-8 bg-cyan-500 text-black text-[10px] font-bold uppercase tracking-widest px-3 py-1 rounded-full">Para trabajar en serio</div>
                                <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-cyan-300 mb-3">Freelance · suscripción anual</div>
                                <h3 className="text-2xl font-bold text-white">Pro</h3>
                                <div className="flex items-baseline gap-2 mt-3 mb-1"><span className="text-5xl font-bold text-white">{PRO_PRICE_USD_YEAR}</span><span className="text-sm text-slate-400">USD/año</span></div>
                                <p className="text-xs text-slate-400 mb-6">≈ {PRO_PRICE_USD_MONTH_APPROX} USD/mes · renovación anual · cancelas cuando quieras</p>
                                <p className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">Todo lo de Gratis, más:</p>
                                <ul className="space-y-3 text-sm text-slate-200 flex-1">
                                    <li className="flex gap-3"><Sparkles size={16} className="text-cyan-400 shrink-0 mt-0.5" /> <span><strong className="text-white">Ingeniero IA completo</strong>: responde con el contexto de tu proyecto y cita sus fuentes, con presupuesto diario.</span></li>
                                    <li className="flex gap-3"><PenTool size={16} className="text-cyan-400 shrink-0 mt-0.5" /> <span><strong className="text-white">Exportación CAD (DXF)</strong> y <strong className="text-white">PDF profesional sin marca</strong>.</span></li>
                                    <li className="flex gap-3"><Layers size={16} className="text-cyan-400 shrink-0 mt-0.5" /> <span><strong className="text-white">Todas las bandas</strong> del mapa de cobertura y comparación entre bandas.</span></li>
                                    <li className="flex gap-3"><Cloud size={16} className="text-cyan-400 shrink-0 mt-0.5" /> <span><strong className="text-white">Proyectos ilimitados</strong> en la nube.</span></li>
                                </ul>
                                {promo && <PromoBanner promo={promo} className="mt-6" />}
                                <button
                                    onClick={() => handleSelectPlan('core')}
                                    className="mt-6 w-full py-3.5 rounded-xl bg-gradient-to-r from-cyan-500 to-purple-500 hover:from-cyan-400 hover:to-purple-400 text-white font-bold text-sm shadow-[0_0_20px_rgba(6,182,212,0.3)] transition-all flex items-center justify-center gap-2"
                                >
                                    <ShoppingCart size={16} /> Obtener Pro
                                </button>
                                <div className="flex justify-between items-center gap-2 text-[10px] text-slate-500 mt-2">
                                    <span className="flex items-center gap-1"><Lock size={10} /> Pago seguro con Stripe</span>
                                    <span className="flex items-center gap-1 text-emerald-500"><BadgeCheck size={10} /> Garantía de 7 días</span>
                                </div>
                                <button onClick={() => setShowLicense(true)} className="mt-3 text-xs text-cyan-300 hover:text-white hover:underline">Ver todo lo que incluye</button>
                            </div>
                        </div>

                        {/* EMPRESAS: Partner y Corporativo */}
                        <div className="mt-6 rounded-2xl border border-purple-500/20 bg-purple-500/5 p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
                            <div>
                                <h3 className="text-white font-bold flex items-center gap-2"><Store size={18} className="text-purple-400" /> ¿Rental o empresa de producción?</h3>
                                <p className="text-sm text-slate-400 mt-1"><strong className="text-slate-200">Partner Estándar</strong> (199 USD/año): ficha en el Directorio + 1 licencia Pro. <strong className="text-slate-200">Corporativo PRO</strong> (499 USD/año): gestión de equipos y posicionamiento destacado en el Directorio.</p>
                            </div>
                            <button onClick={() => setShowPartners(true)} className="shrink-0 px-5 py-3 rounded-xl border border-purple-500/40 text-purple-200 hover:bg-purple-500/10 font-bold text-sm flex items-center justify-center gap-2">
                                <Users size={16} /> Planes para empresas
                            </button>
                        </div>
                    </div>
                </section>

                <section className="py-24 px-6 bg-[#08090c] border-t border-white/5 relative">
                    <div className="max-w-4xl mx-auto text-center">
                        <h3 className="text-2xl md:text-3xl font-light text-white mb-4">Calcula tu próximo show hoy.</h3>
                        <p className="text-slate-400 max-w-xl mx-auto mb-10 font-light leading-relaxed">Las fórmulas tienen su referencia (normas y papers) en la base científica. Pruébalo con un proyecto real: el plan Gratis no caduca y no pide tarjeta.</p>
                        <button onClick={startFree} className="inline-flex items-center gap-2 px-8 py-3 rounded-full bg-cyan-500 text-black hover:bg-cyan-400 transition-all font-bold text-sm">Empieza gratis — sin tarjeta <ArrowRight size={16} /></button>
                    </div>
                </section>
            </main>

            <footer className="relative z-10 bg-[#0f1115] py-16 px-6 border-t border-white/10 text-center md:text-left flex flex-col md:flex-row justify-between items-center gap-8 shadow-[0_-10px_40px_-10px_rgba(0,0,0,0.5)]">
                <div className="flex flex-col gap-4 items-center md:items-start">
                    <div className="flex items-center gap-3 opacity-80 hover:opacity-100 transition-opacity">
                        <img src={LOGO_URL} onError={onLogoError} alt="LiveSync PRO Logo" className="h-6 w-auto grayscale brightness-200" />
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
                    <a href={MANUAL_URL} className="hover:text-cyan-400 transition-colors border-b border-transparent hover:border-cyan-400 pb-0.5">MANUAL</a>
                    <a href={SCIENCE_URL} className="hover:text-cyan-400 transition-colors border-b border-transparent hover:border-cyan-400 pb-0.5">BASE CIENTÍFICA</a>
                    <button onClick={() => setActivePolicy('privacy')} className="hover:text-cyan-400 transition-colors border-b border-transparent hover:border-cyan-400 pb-0.5">PRIVACY POLICY</button>
                    <button onClick={() => setActivePolicy('terms')} className="hover:text-cyan-400 transition-colors border-b border-transparent hover:border-cyan-400 pb-0.5">TERMS OF SERVICE</button>
                    <button onClick={() => setActivePolicy('support')} className="hover:text-cyan-400 transition-colors border-b border-transparent hover:border-cyan-400 pb-0.5">SUPPORT & FAQ</button>
                </div>
            </footer>
        </div>
    );
};
