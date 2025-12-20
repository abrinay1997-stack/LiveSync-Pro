import { SpeakerBrand, Provider } from './types';

// NOTE: ACCESS_DB removed. License keys are now stored securely in Supabase 'license_keys' table.

export const SPEAKER_MODELS: SpeakerBrand = {
  "L-Acoustics": [
    { name: "K1 | spl: 149", category: "top", type: "line_array_large", spl: 149, weight: 106, verticalDispersion: 5, impedance: 8 },
    { name: "K2", category: "top", type: "line_array_large", spl: 147, weight: 56, verticalDispersion: 10, impedance: 8 },
    { name: "K3", category: "top", type: "line_array_medium", spl: 143, weight: 43, verticalDispersion: 10, impedance: 8 },
    { name: "Kara II", category: "top", type: "line_array_medium", spl: 142, weight: 26, verticalDispersion: 10, impedance: 8 },
    { name: "KS28", category: "sub", type: "subwoofer", spl: 145, weight: 79, verticalDispersion: 0, impedance: 4 },
    { name: "SB28", category: "sub", type: "subwoofer", spl: 142, weight: 93, verticalDispersion: 0, impedance: 4 }
  ],
  "Meyer Sound": [
    { name: "Panther", category: "top", type: "line_array_large", spl: 150, weight: 68, verticalDispersion: 7, impedance: 8 }, // Active, but simulating cable loss for consistency or power
    { name: "LEO-M", category: "top", type: "line_array_large", spl: 146, weight: 120, verticalDispersion: 5, impedance: 8 },
    { name: "Leopard", category: "top", type: "line_array_medium", spl: 139, weight: 34, verticalDispersion: 10, impedance: 8 },
    { name: "1100-LFC", category: "sub", type: "subwoofer", spl: 140, weight: 113, verticalDispersion: 0, impedance: 4 },
    { name: "900-LFC", category: "sub", type: "subwoofer", spl: 136, weight: 61, verticalDispersion: 0, impedance: 4 }
  ],
  "d&b audiotechnik": [
    { name: "GSL8", category: "top", type: "line_array_large", spl: 150, weight: 80, verticalDispersion: 7, impedance: 8 },
    { name: "KSL8", category: "top", type: "line_array_large", spl: 145, weight: 58, verticalDispersion: 7, impedance: 8 },
    { name: "J8", category: "top", type: "line_array_large", spl: 145, weight: 60, verticalDispersion: 7, impedance: 8 },
    { name: "V8", category: "top", type: "line_array_medium", spl: 142, weight: 34, verticalDispersion: 10, impedance: 8 },
    { name: "SL-SUB", category: "sub", type: "subwoofer", spl: 144, weight: 138, verticalDispersion: 0, impedance: 4 },
    { name: "J-SUB", category: "sub", type: "subwoofer", spl: 139, weight: 64, verticalDispersion: 0, impedance: 4 }
  ],
  "JBL": [
    { name: "VTX A12", category: "top", type: "line_array_large", spl: 146, weight: 61, verticalDispersion: 10, impedance: 8 },
    { name: "VTX V25", category: "top", type: "line_array_large", spl: 147, weight: 88, verticalDispersion: 10, impedance: 8 },
    { name: "VTX B28", category: "sub", type: "subwoofer", spl: 141, weight: 87, verticalDispersion: 0, impedance: 4 },
    { name: "VTX G28", category: "sub", type: "subwoofer", spl: 142, weight: 93, verticalDispersion: 0, impedance: 4 }
  ],
  "Adamson": [
     { name: "E15", category: "top", type: "line_array_large", spl: 147, weight: 80, verticalDispersion: 6, impedance: 8 },
     { name: "S10", category: "top", type: "line_array_medium", spl: 141, weight: 27, verticalDispersion: 10, impedance: 8 },
     { name: "E219", category: "sub", type: "subwoofer", spl: 144, weight: 106, verticalDispersion: 0, impedance: 4 }
  ],
  "Audio Center": [
    { name: "AVANDA 212A", category: "top", type: "line_array_large", spl: 142, weight: 67, verticalDispersion: 7, impedance: 8 },
    { name: "Artis T45-DSP", category: "top", type: "line_array_medium", spl: 136, weight: 12, verticalDispersion: 20, impedance: 8 },
    { name: "T115S-DSP", category: "sub", type: "subwoofer", spl: 136, weight: 35, verticalDispersion: 0, impedance: 4 }
  ],
  "FBT": [
    { name: "Horizon VHA 406A", category: "top", type: "line_array_medium", spl: 133, weight: 29, verticalDispersion: 20, impedance: 8 },
    { name: "MUSE 210LA", category: "top", type: "line_array_medium", spl: 135, weight: 37, verticalDispersion: 10, impedance: 8 },
    { name: "Mitus 206L", category: "top", type: "line_array_medium", spl: 133, weight: 14, verticalDispersion: 10, impedance: 16 },
    { name: "MUSE 210L", category: "top", type: "line_array_medium", spl: 133, weight: 38, verticalDispersion: 10, impedance: 16 },
    { name: "MUSE 218SA", category: "sub", type: "subwoofer", spl: 149, weight: 99, verticalDispersion: 0, impedance: 4 },
    { name: "Vertus CS 1000 (Satellite)", category: "top", type: "line_array_medium", spl: 129, weight: 4, verticalDispersion: 30, impedance: 8 },
    { name: "Vertus CS 1000 (Sub)", category: "sub", type: "subwoofer", spl: 129, weight: 27, verticalDispersion: 0, impedance: 4 }
  ],
  "Soundbarrier": [
    { name: "Core 82P", category: "top", type: "line_array_medium", spl: 136, weight: 26, verticalDispersion: 10, impedance: 8 },
    { name: "SBLA210", category: "top", type: "line_array_medium", spl: 137, weight: 28, verticalDispersion: 8, impedance: 8 },
    { name: "Core 102A", category: "top", type: "line_array_medium", spl: 136, weight: 36, verticalDispersion: 10, impedance: 8 },
    { name: "Core 8218SA", category: "sub", type: "subwoofer", spl: 131, weight: 61, verticalDispersion: 0, impedance: 4 }
  ],
  "Gemini": [
    { name: "WRX-843 (Column)", category: "top", type: "line_array_medium", spl: 126, weight: 11, verticalDispersion: 40, impedance: 8 },
    { name: "WRX-843 (Sub)", category: "sub", type: "subwoofer", spl: 126, weight: 13, verticalDispersion: 0, impedance: 4 }
  ],
  "K-array": [
    { name: "KR802", category: "top", type: "line_array_medium", spl: 138, weight: 25, verticalDispersion: 10, impedance: 8 }
  ]
};

export const MONITOR_MODELS: SpeakerBrand = {
    "L-Acoustics": [
        { name: "X15 HiQ", category: "top", type: "point_source_single", spl: 138, weight: 21, verticalDispersion: 40, impedance: 8 },
        { name: "X12", category: "top", type: "point_source_single", spl: 136, weight: 20, verticalDispersion: 60, impedance: 8 },
        { name: "Kara II (Side)", category: "top", type: "line_array_medium", spl: 142, weight: 26, verticalDispersion: 10, impedance: 8 }
    ],
    "d&b audiotechnik": [
        { name: "M2", category: "top", type: "point_source_single", spl: 143, weight: 38, verticalDispersion: 45, impedance: 8 },
        { name: "M4", category: "top", type: "point_source_single", spl: 138, weight: 20, verticalDispersion: 50, impedance: 8 }
    ],
    "Meyer Sound": [
        { name: "MJF-212A", category: "top", type: "point_source_single", spl: 139, weight: 48, verticalDispersion: 50, impedance: 8 },
        { name: "MJF-210", category: "top", type: "point_source_single", spl: 136, weight: 30, verticalDispersion: 50, impedance: 8 }
    ],
    "JBL": [
        { name: "VTX M22", category: "top", type: "point_source_single", spl: 138, weight: 27, verticalDispersion: 60, impedance: 8 }
    ]
};

// HARDWARE CAPABILITIES
export const DRIVE_PROCESSOR_CAPS: Record<string, { inputs: number, outputs: number }> = {
    'Lake LM44': { inputs: 4, outputs: 4 },
    'Lake LM26': { inputs: 2, outputs: 6 },
    'Meyer Galaxy 816': { inputs: 8, outputs: 16 },
    'Outline Newton': { inputs: 16, outputs: 16 },
    'DirectAudio.MP': { inputs: 32, outputs: 32 },
    'Internal Console Matrix': { inputs: 64, outputs: 64 }
};

export const SNAKE_LIMITS = {
    ANALOG_COPPER_MAX_M: 100, // HF Loss threshold
    DIGITAL_CAT6_MAX_M: 90,   // Ethernet standard safety margin
    DIGITAL_FIBER_MAX_M: 2000 // Multi-mode / Single-mode typical
};

export const GROUND_ABSORPTION: Record<string, number> = {
  concrete: 0.95,
  wood: 0.85,
  carpet: 0.70,
  sand: 0.60,
  grass: 0.50,
  crowd: 0.40
};

// Sabine Absorption Coefficients (Average at 1kHz)
export const MATERIAL_ABSORPTION: Record<string, number> = {
    concrete: 0.03,
    brick: 0.04,
    drywall: 0.05,
    wood: 0.10,
    carpet: 0.35,
    curtain: 0.60,
    acoustic_tile: 0.70,
    metal: 0.05,
    glass: 0.03
};

// Absorption Coefficients by Frequency Band (ISO 354 / ASTM C423)
// Used for frequency-dependent RT60 calculation and Room EQ correction
export const MATERIAL_ABSORPTION_BY_FREQ: Record<string, Record<number, number>> = {
    concrete: { 63: 0.01, 125: 0.01, 250: 0.02, 500: 0.02, 1000: 0.03, 2000: 0.04, 4000: 0.05, 8000: 0.06 },
    brick: { 63: 0.02, 125: 0.02, 250: 0.03, 500: 0.04, 1000: 0.04, 2000: 0.05, 4000: 0.05, 8000: 0.05 },
    drywall: { 63: 0.29, 125: 0.10, 250: 0.05, 500: 0.04, 1000: 0.05, 2000: 0.07, 4000: 0.09, 8000: 0.09 },
    wood: { 63: 0.15, 125: 0.11, 250: 0.10, 500: 0.08, 1000: 0.10, 2000: 0.11, 4000: 0.11, 8000: 0.11 },
    carpet: { 63: 0.02, 125: 0.05, 250: 0.10, 500: 0.20, 1000: 0.35, 2000: 0.50, 4000: 0.60, 8000: 0.65 },
    curtain: { 63: 0.03, 125: 0.10, 250: 0.25, 500: 0.45, 1000: 0.60, 2000: 0.70, 4000: 0.75, 8000: 0.75 },
    acoustic_tile: { 63: 0.08, 125: 0.25, 250: 0.55, 500: 0.70, 1000: 0.70, 2000: 0.75, 4000: 0.80, 8000: 0.85 },
    metal: { 63: 0.02, 125: 0.02, 250: 0.03, 500: 0.04, 1000: 0.05, 2000: 0.05, 4000: 0.05, 8000: 0.06 },
    glass: { 63: 0.35, 125: 0.25, 250: 0.18, 500: 0.12, 1000: 0.07, 2000: 0.04, 4000: 0.03, 8000: 0.02 },
    tile: { 63: 0.01, 125: 0.01, 250: 0.01, 500: 0.02, 1000: 0.02, 2000: 0.02, 4000: 0.02, 8000: 0.02 }
};

// EQ Frequency Bands for Room Correction (Octave bands)
export const EQ_BANDS = [63, 125, 250, 500, 1000, 2000, 4000, 8000];

// Safety constants
export const SAFETY_CONSTANTS = {
  BUMPER_WEIGHT_LARGE: 100, // kg (e.g., K2 bumper)
  BUMPER_WEIGHT_MEDIUM: 45, // kg (e.g., Kara bumper)
  CABLE_WEIGHT_PER_M: 0.5 // kg per meter for heavy multicore/socapex
};

// Electrical Constants
export const AMP_DAMPING_FACTOR = 1000; // Average modern touring amp (e.g. LA12X, D80)
export const CABLE_RESISTANCE_OHMS_PER_M: Record<number, number> = {
  4: 0.00082,  // 4 AWG (~21mm2) - Feeder / Heavy Long Run
  8: 0.00206,  // 8 AWG (~8.3mm2) - High Power
  10: 0.00328, // 10 AWG (~5.2mm2)
  12: 0.00521, // 12 AWG (~3.3mm2)
  14: 0.00828, // 14 AWG
  16: 0.01317  // 16 AWG
};

export const DIGITAL_AUDIO = {
    DANTE_OVERHEAD: 1.2, // 20% overhead
    AVB_OVERHEAD: 1.1,
    MBPS_PER_CH_48_24: 1.15, // Approx raw throughput per channel
    MBPS_PER_CH_96_24: 2.3,
    MBPS_PER_CH_96_32: 3.1
};

export const FREQUENCIES = [125, 500, 1000, 2000, 4000, 8000, 12000, 16000];

// --- PROVIDERS DIRECTORY MOCK DB ---
export const PROVIDERS_DB: Provider[] = [
// ---  {
// ---    id: "8",
// ---    name: "Audio Concept",
// ---    models: ["Venta", "Producción", "Alquiler", "Servicio Integral"],
// ---    specialties: ["Main PA", "Line Array", "Sub Array", "FOH", "Rigging", "Infraestructura", "Red y Seguridad", "Electricidad", "Dante/AVB"], 
// ---    email: "https://docs.google.com/forms/d/e/1FAIpQLSc9DEf3UVq9sj_SBD6Stxvqp2ZF7BTMDfirifsKBjBzdHi75g/viewform",
// ---    phone: "+507 6411-9673",
// ---    website: "https://audioconcept.com.pa/",
// ---    whatsapp: "50764119673", // Clean number for API
// ---    location: "Panamá, Calle 61, Plaza 61, Locales 12 y 13, Obarrio, Bella Vista.",
// ---    description: "Empresa líder en el mercado de audio, iluminación y vídeo, tanto profesiónal como de consumo de alta gama, con gran rénombre por su amplia trayectoria y desempeño en el mercado Panameño.",
// ---    tier: 'pro'
// ---  }, 
  {
    id: "6",
    name: "MusicShop PTY",
    models: ["Venta", "Producción", "Alquiler"],
    specialties: ["Main PA", "Line Array", "FOH", "Electricidad"],
    email: "ventas@musicshoppty.com",
    phone: "+507 6242 7698",
    website: "https://musicshoppty.com",
    whatsapp: "50762427698", // Clean number for API
    location: "Panamá, El Dorado Mall",
    description: "Líderes en venta de instrumentos y audio profesional. Organización de eventos corporativos y conciertos. Distribuidores Autorizados.",
    tier: 'pro'
  },
  {
    id: "7",
    name: "Music Planet",
    models: ["Venta"],
    specialties: ["Main PA", "Line Array", "FOH", "Electricidad"],
    email: "ventas@MusicPlanet.com",
    phone: "+507 6846-5618",
    website: "https://www.instagram.com/musicplanet507/?hl=es",
    whatsapp: "50768465618", // Clean number for API
    location: "Panamá, Albrook Mall, Pasillo del Elefante, Carrusel Food court, 2do piso.",
    description: "Empresa de venta de Instrumentos Musicales, Audio Profesional, Luces de Escenarios y Discotecas, Estructuras Truss.",
    tier: 'pro'
  },
  {
    id: "1",
    name: "Pro Digital",
    models: ["Alquiler", "Producción"],
    specialties: ["Main PA", "Line Array", "Dante/AVB"],
    email: "prodigital@gmail.com",
    phone: "+507 6643 6469",
    location: "Panamá, Panamá",
    description: "Servicios Audio-visuales."
  },
  {
    id: "2",
    name: "LiveRigging Solutions",
    models: ["Alquiler", "Producción"],
    specialties: ["Rigging", "Infraestructura", "Electricidad"],
    email: "contacto@liverigging.com",
    phone: "+34 91 987 6543",
    location: "Madrid, España",
    description: "Especialistas en estructuras temporales, motores de cadena y seguridad certificada para festivales."
  },
  {
    id: "3",
    name: "Redes & Frecuencias",
    models: ["Servicio Integral"],
    specialties: ["Red y Seguridad", "Dante/AVB", "FOH"],  
    email: "support@redesyfrecuencias.com",
    phone: "+1 305 555 0101",
    location: "Miami, USA",
    description: "Consultoría de RF y redes de audio digital complejas. Coordinación de frecuencias y optimización Dante."
  },
  {
    id: "4",
    name: "SubBass Rental",
    models: ["Alquiler"],
    specialties: ["Sub Array", "Electricidad", "Main PA"],
    email: "rentals@subbass.com",
    phone: "+57 1 234 5678",
    location: "Bogotá, Colombia",
    description: "Alquiler de backline y sistemas de refuerzo sonoro d&b audiotechnik. Expertos en arreglos cardioides."
  },
  {
    id: "5",
    name: "Total Event Prod",
    models: ["Producción"],
    specialties: ["FOH", "Main PA", "Electricidad", "Rigging"],
    email: "info@totalevent.com",
    phone: "+54 11 4444 5555",
    location: "Buenos Aires, Argentina",
    description: "Producción técnica integral para giras y eventos corporativos de gran escala."
  }
];