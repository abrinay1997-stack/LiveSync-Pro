import { SpeakerBrand, Provider } from './types';

// NOTE: ACCESS_DB removed. License keys are now stored securely in Supabase 'license_keys' table.

export const SPEAKER_MODELS: SpeakerBrand = {
  "L-Acoustics": [
    { name: "K1 (SPL 149)", category: "top", type: "line_array_large", spl: 149, weight: 106, verticalDispersion: 5, impedance: 8 },
    { name: "K2 (SPL 147)", category: "top", type: "line_array_large", spl: 147, weight: 56, verticalDispersion: 10, impedance: 8 },
    { name: "K3 (SPL 143)", category: "top", type: "line_array_medium", spl: 143, weight: 43, verticalDispersion: 10, impedance: 8 },
    { name: "Kara II (SPL 142)", category: "top", type: "line_array_medium", spl: 142, weight: 26, verticalDispersion: 10, impedance: 8 },
    { name: "Kiva II (SPL 138)", category: "top", type: "line_array_medium", spl: 138, weight: 14, verticalDispersion: 15, impedance: 16 },
    { name: "KS28 (SPL 145)", category: "sub", type: "subwoofer", spl: 145, weight: 79, verticalDispersion: 0, impedance: 4 },
    { name: "SB28 (SPL 142)", category: "sub", type: "subwoofer", spl: 142, weight: 93, verticalDispersion: 0, impedance: 4 }
  ],
  "Meyer Sound": [
    { name: "Panther (SPL 150)", category: "top", type: "line_array_large", spl: 150, weight: 68, verticalDispersion: 7, impedance: 8 },
    { name: "LEO-M (SPL 146)", category: "top", type: "line_array_large", spl: 146, weight: 120, verticalDispersion: 5, impedance: 8 },
    { name: "Lyon-M (SPL 144)", category: "top", type: "line_array_large", spl: 144, weight: 90, verticalDispersion: 9, impedance: 8 },
    { name: "Leopard (SPL 139)", category: "top", type: "line_array_medium", spl: 139, weight: 34, verticalDispersion: 10, impedance: 8 },
    { name: "LINA (SPL 138)", category: "top", type: "line_array_medium", spl: 138, weight: 19, verticalDispersion: 15, impedance: 8 },
    { name: "1100-LFC (SPL 140)", category: "sub", type: "subwoofer", spl: 140, weight: 113, verticalDispersion: 0, impedance: 4 },
    { name: "900-LFC (SPL 136)", category: "sub", type: "subwoofer", spl: 136, weight: 61, verticalDispersion: 0, impedance: 4 },
    { name: "750-LFC (SPL 135)", category: "sub", type: "subwoofer", spl: 135, weight: 47, verticalDispersion: 0, impedance: 4 }
  ],
  "d&b audiotechnik": [
    { name: "GSL8 (SPL 150)", category: "top", type: "line_array_large", spl: 150, weight: 80, verticalDispersion: 7, impedance: 8 },
    { name: "KSL8 (SPL 145)", category: "top", type: "line_array_large", spl: 145, weight: 58, verticalDispersion: 7, impedance: 8 },
    { name: "J8 (SPL 145)", category: "top", type: "line_array_large", spl: 145, weight: 60, verticalDispersion: 7, impedance: 8 },
    { name: "V8 (SPL 142)", category: "top", type: "line_array_medium", spl: 142, weight: 34, verticalDispersion: 10, impedance: 8 },
    { name: "Y8 (SPL 139)", category: "top", type: "line_array_medium", spl: 139, weight: 20, verticalDispersion: 14, impedance: 8 },
    { name: "SL-SUB (SPL 144)", category: "sub", type: "subwoofer", spl: 144, weight: 138, verticalDispersion: 0, impedance: 4 },
    { name: "J-SUB (SPL 139)", category: "sub", type: "subwoofer", spl: 139, weight: 64, verticalDispersion: 0, impedance: 4 }
  ],
  "JBL Professional": [
    { name: "VTX A12 (SPL 146)", category: "top", type: "line_array_large", spl: 146, weight: 61, verticalDispersion: 10, impedance: 8 },
    { name: "VTX V25 (SPL 147)", category: "top", type: "line_array_large", spl: 147, weight: 88, verticalDispersion: 10, impedance: 8 },
    { name: "VTX A8 (SPL 139)", category: "top", type: "line_array_medium", spl: 139, weight: 29, verticalDispersion: 10, impedance: 8 },
    { name: "VRX932LA-1 (SPL 130)", category: "top", type: "line_array_medium", spl: 130, weight: 21, verticalDispersion: 15, impedance: 8 },
    { name: "SRX910LA (SPL 137)", category: "top", type: "line_array_medium", spl: 137, weight: 27, verticalDispersion: 10, impedance: 8 },
    { name: "VTX B28 (SPL 141)", category: "sub", type: "subwoofer", spl: 141, weight: 87, verticalDispersion: 0, impedance: 4 },
    { name: "VTX G28 (SPL 142)", category: "sub", type: "subwoofer", spl: 142, weight: 93, verticalDispersion: 0, impedance: 4 },
    { name: "SRX928S (SPL 140)", category: "sub", type: "subwoofer", spl: 140, weight: 70, verticalDispersion: 0, impedance: 4 }
  ],
  "Adamson": [
    { name: "E15 (SPL 147)", category: "top", type: "line_array_large", spl: 147, weight: 80, verticalDispersion: 6, impedance: 8 },
    { name: "E12 (SPL 145)", category: "top", type: "line_array_large", spl: 145, weight: 60, verticalDispersion: 8, impedance: 8 },
    { name: "S10 (SPL 141)", category: "top", type: "line_array_medium", spl: 141, weight: 27, verticalDispersion: 10, impedance: 8 },
    { name: "CS10 (SPL 141)", category: "top", type: "line_array_medium", spl: 141, weight: 31, verticalDispersion: 10, impedance: 8 },
    { name: "E219 (SPL 144)", category: "sub", type: "subwoofer", spl: 144, weight: 106, verticalDispersion: 0, impedance: 4 }
  ],
  "RCF": [
    { name: "HDL 50-A 4K (SPL 143)", category: "top", type: "line_array_large", spl: 143, weight: 58, verticalDispersion: 10, impedance: 8 },
    { name: "HDL 30-A (SPL 137)", category: "top", type: "line_array_medium", spl: 137, weight: 25, verticalDispersion: 15, impedance: 8 },
    { name: "HDL 20-A (SPL 135)", category: "top", type: "line_array_medium", spl: 135, weight: 30, verticalDispersion: 10, impedance: 8 },
    { name: "HDL 6-A (SPL 131)", category: "top", type: "line_array_medium", spl: 131, weight: 11, verticalDispersion: 10, impedance: 8 },
    { name: "SUB 9006-AS (SPL 142)", category: "sub", type: "subwoofer", spl: 142, weight: 86, verticalDispersion: 0, impedance: 8 },
    { name: "SUB 8006-AS (SPL 137)", category: "sub", type: "subwoofer", spl: 137, weight: 90, verticalDispersion: 0, impedance: 8 }
  ],
  "Electro-Voice (EV)": [
    { name: "X1-212/90 (SPL 143)", category: "top", type: "line_array_medium", spl: 143, weight: 42, verticalDispersion: 10, impedance: 8 },
    { name: "X2-212/90 (SPL 146)", category: "top", type: "line_array_large", spl: 146, weight: 42, verticalDispersion: 10, impedance: 8 },
    { name: "X12-128 (SPL 145)", category: "sub", type: "subwoofer", spl: 145, weight: 88, verticalDispersion: 0, impedance: 4 },
    { name: "ETX-35P (SPL 136)", category: "top", type: "point_source_single", spl: 136, weight: 38, verticalDispersion: 40, impedance: 8 },
    { name: "ETX-18SP (SPL 135)", category: "sub", type: "subwoofer", spl: 135, weight: 51, verticalDispersion: 0, impedance: 8 }
  ],
  "Audio Center": [
    { name: "AVANDA 212A (SPL 142)", category: "top", type: "line_array_large", spl: 142, weight: 67, verticalDispersion: 7, impedance: 8 },
    { name: "K-LA212-DSP (SPL 139)", category: "top", type: "line_array_medium", spl: 139, weight: 55, verticalDispersion: 10, impedance: 8 },
    { name: "K-LA210-DSP (SPL 135)", category: "top", type: "line_array_medium", spl: 135, weight: 36, verticalDispersion: 10, impedance: 8 },
    { name: "Artis T45-DSP (SPL 136)", category: "top", type: "line_array_medium", spl: 136, weight: 12, verticalDispersion: 20, impedance: 8 },
    { name: "K-LA218-DSP (SPL 140)", category: "sub", type: "subwoofer", spl: 140, weight: 101, verticalDispersion: 0, impedance: 4 },
    { name: "T115S-DSP (SPL 136)", category: "sub", type: "subwoofer", spl: 136, weight: 35, verticalDispersion: 0, impedance: 4 }
  ],
  "FBT": [
    { name: "Horizon VHA 406A (SPL 133)", category: "top", type: "line_array_medium", spl: 133, weight: 29, verticalDispersion: 20, impedance: 8 },
    { name: "MUSE 210LA (SPL 135)", category: "top", type: "line_array_medium", spl: 135, weight: 37, verticalDispersion: 10, impedance: 8 },
    { name: "Mitus 206L (SPL 133)", category: "top", type: "line_array_medium", spl: 133, weight: 14, verticalDispersion: 10, impedance: 16 },
    { name: "MUSE 218SA (SPL 149)", category: "sub", type: "subwoofer", spl: 149, weight: 99, verticalDispersion: 0, impedance: 4 },
    { name: "Vertus CS 1000 (System) (SPL 129)", category: "top", type: "line_array_medium", spl: 129, weight: 31, verticalDispersion: 30, impedance: 8 }
  ],
  "BassBoss": [
    { name: "DV12-MK3 (SPL 138)", category: "top", type: "point_source_single", spl: 138, weight: 28, verticalDispersion: 40, impedance: 8 },
    { name: "AT212 (SPL 142)", category: "top", type: "point_source_single", spl: 142, weight: 39, verticalDispersion: 50, impedance: 8 },
    { name: "ZV28-MK3 (SPL 146)", category: "sub", type: "subwoofer", spl: 146, weight: 102, verticalDispersion: 0, impedance: 8 },
    { name: "SSP218-MK3 (SPL 142)", category: "sub", type: "subwoofer", spl: 142, weight: 90, verticalDispersion: 0, impedance: 8 }
  ],
  "Yamaha": [
    { name: "DZR12 (SPL 139)", category: "top", type: "point_source_single", spl: 139, weight: 21, verticalDispersion: 60, impedance: 8 },
    { name: "DZR15 (SPL 139)", category: "top", type: "point_source_single", spl: 139, weight: 25, verticalDispersion: 50, impedance: 8 },
    { name: "DZR315 (SPL 143)", category: "top", type: "point_source_single", spl: 143, weight: 41, verticalDispersion: 50, impedance: 8 },
    { name: "DXS18XLF (SPL 136)", category: "sub", type: "subwoofer", spl: 136, weight: 48, verticalDispersion: 0, impedance: 8 }
  ],
  "Bose Professional": [
    { name: "ShowMatch SM5 (SPL 145)", category: "top", type: "line_array_large", spl: 145, weight: 29, verticalDispersion: 5, impedance: 8 },
    { name: "F1 Model 812 (SPL 132)", category: "top", type: "point_source_single", spl: 132, weight: 20, verticalDispersion: 40, impedance: 8 },
    { name: "L1 Pro32 (SPL 128)", category: "top", type: "line_array_medium", spl: 128, weight: 13, verticalDispersion: 0, impedance: 8 },
    { name: "SMS118 (SPL 137)", category: "sub", type: "subwoofer", spl: 137, weight: 47, verticalDispersion: 0, impedance: 4 },
    { name: "F1 Subwoofer (SPL 130)", category: "sub", type: "subwoofer", spl: 130, weight: 25, verticalDispersion: 0, impedance: 8 }
  ],
  "DAS Audio": [
    { name: "LARA (SPL 146)", category: "top", type: "line_array_large", spl: 146, weight: 89, verticalDispersion: 8, impedance: 8 },
    { name: "AERO-40A (SPL 138)", category: "top", type: "line_array_medium", spl: 138, weight: 68, verticalDispersion: 10, impedance: 8 },
    { name: "EVENT-210A (SPL 134)", category: "top", type: "line_array_medium", spl: 134, weight: 34, verticalDispersion: 10, impedance: 8 },
    { name: "UX-218A (SPL 143)", category: "sub", type: "subwoofer", spl: 143, weight: 92, verticalDispersion: 0, impedance: 8 }
  ],
  "Mackie": [
    { name: "DRM12A (SPL 135)", category: "top", type: "line_array_medium", spl: 135, weight: 25, verticalDispersion: 20, impedance: 8 },
    { name: "SRM215 V-Class (SPL 136)", category: "top", type: "point_source_single", spl: 136, weight: 22, verticalDispersion: 60, impedance: 8 },
    { name: "Thump215 (SPL 129)", category: "top", type: "point_source_single", spl: 129, weight: 15, verticalDispersion: 60, impedance: 8 },
    { name: "DRM18S (SPL 135)", category: "sub", type: "subwoofer", spl: 135, weight: 40, verticalDispersion: 0, impedance: 8 }
  ],
  "LD Systems": [
    { name: "MAUI 44 G2 (SPL 132)", category: "top", type: "line_array_medium", spl: 132, weight: 47, verticalDispersion: 20, impedance: 8 },
    { name: "STINGER G3 12 (SPL 131)", category: "top", type: "point_source_single", spl: 131, weight: 20, verticalDispersion: 50, impedance: 8 }
  ],
  "Alto Professional": [
    { name: "TS415 (SPL 135)", category: "top", type: "point_source_single", spl: 135, weight: 17, verticalDispersion: 50, impedance: 8 },
    { name: "TS412 (SPL 132)", category: "top", type: "point_source_single", spl: 132, weight: 15, verticalDispersion: 50, impedance: 8 },
    { name: "TS318S (SPL 133)", category: "sub", type: "subwoofer", spl: 133, weight: 39, verticalDispersion: 0, impedance: 8 }
  ],
  "Peavey": [
    { name: "Versarray 112 (SPL 132)", category: "top", type: "line_array_medium", spl: 132, weight: 25, verticalDispersion: 15, impedance: 8 },
    { name: "SP 2 (SPL 131)", category: "top", type: "point_source_single", spl: 131, weight: 34, verticalDispersion: 40, impedance: 8 },
    { name: "SP 218 Sub (SPL 141)", category: "sub", type: "subwoofer", spl: 141, weight: 66, verticalDispersion: 0, impedance: 4 }
  ],
  "Soundbarrier": [
    { name: "Core 82P (SPL 136)", category: "top", type: "line_array_medium", spl: 136, weight: 26, verticalDispersion: 10, impedance: 8 },
    { name: "SBLA210 (SPL 137)", category: "top", type: "line_array_medium", spl: 137, weight: 28, verticalDispersion: 8, impedance: 8 },
    { name: "Core 102A (SPL 136)", category: "top", type: "line_array_medium", spl: 136, weight: 36, verticalDispersion: 10, impedance: 8 },
    { name: "Core 8218SA (SPL 131)", category: "sub", type: "subwoofer", spl: 131, weight: 61, verticalDispersion: 0, impedance: 4 }
  ],
  "Gemini": [
    { name: "WRX-843 (Column) (SPL 126)", category: "top", type: "line_array_medium", spl: 126, weight: 11, verticalDispersion: 40, impedance: 8 },
    { name: "WRX-843 (Sub) (SPL 126)", category: "sub", type: "subwoofer", spl: 126, weight: 13, verticalDispersion: 0, impedance: 4 },
    { name: "GD-L115BT (SPL 120)", category: "top", type: "point_source_single", spl: 120, weight: 18, verticalDispersion: 60, impedance: 8 }
  ],
  "K-array": [
    { name: "Mugello-KH2 (SPL 136)", category: "top", type: "line_array_medium", spl: 136, weight: 29, verticalDispersion: 20, impedance: 8 },
    { name: "KR802 (SPL 138)", category: "top", type: "line_array_medium", spl: 138, weight: 25, verticalDispersion: 10, impedance: 8 }
  ],
  "Crest Audio": [
    { name: "Versarray 212 (SPL 138)", category: "top", type: "line_array_medium", spl: 138, weight: 38, verticalDispersion: 15, impedance: 8 }
  ],
  "Soundking": [
    { name: "G210A (SPL 136)", category: "top", type: "line_array_medium", spl: 136, weight: 32, verticalDispersion: 10, impedance: 8 },
    { name: "L10 (SPL 131)", category: "top", type: "point_source_single", spl: 131, weight: 18, verticalDispersion: 45, impedance: 8 }
  ],
  "Steren Pro": [
    { name: "BAF-1595 (SPL 125)", category: "top", type: "point_source_single", spl: 125, weight: 21, verticalDispersion: 60, impedance: 8 }
  ],
  "Behringer": [
    { name: "B115D (SPL 126)", category: "top", type: "point_source_single", spl: 126, weight: 17, verticalDispersion: 50, impedance: 8 },
    { name: "B1800XP (SPL 129)", category: "sub", type: "subwoofer", spl: 129, weight: 35, verticalDispersion: 0, impedance: 8 }
  ]
};

export const MONITOR_MODELS: SpeakerBrand = {
  "L-Acoustics": [
    { name: "X15 HiQ (SPL 138)", category: "top", type: "point_source_single", spl: 138, weight: 21, verticalDispersion: 40, impedance: 8 },
    { name: "X12 (SPL 136)", category: "top", type: "point_source_single", spl: 136, weight: 20, verticalDispersion: 60, impedance: 8 },
    { name: "Kara II (Side) (SPL 142)", category: "top", type: "line_array_medium", spl: 142, weight: 26, verticalDispersion: 10, impedance: 8 }
  ],
  "d&b audiotechnik": [
    { name: "M2 (SPL 143)", category: "top", type: "point_source_single", spl: 143, weight: 38, verticalDispersion: 45, impedance: 8 },
    { name: "M4 (SPL 138)", category: "top", type: "point_source_single", spl: 138, weight: 20, verticalDispersion: 50, impedance: 8 },
    { name: "MAX2 (SPL 135)", category: "top", type: "point_source_single", spl: 135, weight: 23, verticalDispersion: 75, impedance: 8 }
  ],
  "Meyer Sound": [
    { name: "MJF-212A (SPL 139)", category: "top", type: "point_source_single", spl: 139, weight: 48, verticalDispersion: 50, impedance: 8 },
    { name: "MJF-210 (SPL 136)", category: "top", type: "point_source_single", spl: 136, weight: 30, verticalDispersion: 50, impedance: 8 },
    { name: "UM-1P (SPL 133)", category: "top", type: "point_source_single", spl: 133, weight: 21, verticalDispersion: 45, impedance: 8 }
  ],
  "JBL Professional": [
    { name: "VTX M22 (SPL 138)", category: "top", type: "point_source_single", spl: 138, weight: 27, verticalDispersion: 60, impedance: 8 },
    { name: "VTX M20 (SPL 136)", category: "top", type: "point_source_single", spl: 136, weight: 23, verticalDispersion: 60, impedance: 8 },
    { name: "SRX812P (SPL 136)", category: "top", type: "point_source_single", spl: 136, weight: 26, verticalDispersion: 60, impedance: 8 }
  ],
  "RCF": [
    { name: "TT 25-CXA (SPL 133)", category: "top", type: "point_source_single", spl: 133, weight: 18, verticalDispersion: 60, impedance: 8 },
    { name: "NX 12-SMA (SPL 129)", category: "top", type: "point_source_single", spl: 129, weight: 16, verticalDispersion: 60, impedance: 8 }
  ],
  "Yamaha": [
    { name: "CHR12M (SPL 123)", category: "top", type: "point_source_single", spl: 123, weight: 16, verticalDispersion: 90, impedance: 8 },
    { name: "DHR12M (SPL 129)", category: "top", type: "point_source_single", spl: 129, weight: 18, verticalDispersion: 90, impedance: 8 }
  ],
  "Electro-Voice (EV)": [
    { name: "PXM-12MP (SPL 129)", category: "top", type: "point_source_single", spl: 129, weight: 13, verticalDispersion: 90, impedance: 8 }
  ],
  "Clair Brothers": [
    { name: "12AM (SPL 138)", category: "top", type: "point_source_single", spl: 138, weight: 32, verticalDispersion: 40, impedance: 8 }
  ]
};

// AMPLIFIER MODELS - Real manufacturer specs with CONSERVATIVE safety factors
// Power ratings are MAXIMUM continuous (not burst), PF from datasheets
export const AMPLIFIER_MODELS = {
  "Lab.gruppen": [
    { name: "PLM 20000Q", maxPower: 20000, channels: 4, powerFactor: 0.98, inrushMultiplier: 8, class: "Class-D", ampTopology: "modern_d" as const },
    { name: "PLM 12K44", maxPower: 12000, channels: 4, powerFactor: 0.98, inrushMultiplier: 8, class: "Class-D", ampTopology: "modern_d" as const },
    { name: "PLM 10000Q", maxPower: 10000, channels: 4, powerFactor: 0.98, inrushMultiplier: 7, class: "Class-D", ampTopology: "modern_d" as const },
    { name: "PLM 7000", maxPower: 7000, channels: 2, powerFactor: 0.97, inrushMultiplier: 6, class: "Class-D", ampTopology: "modern_d" as const },
    { name: "FP 10000Q", maxPower: 10000, channels: 4, powerFactor: 0.95, inrushMultiplier: 6, class: "Class-D", ampTopology: "modern_d" as const },
  ],
  "Powersoft": [
    { name: "X8", maxPower: 8000, channels: 4, powerFactor: 0.95, inrushMultiplier: 6, class: "Class-D", ampTopology: "modern_d" as const },
    { name: "X4", maxPower: 4000, channels: 4, powerFactor: 0.95, inrushMultiplier: 6, class: "Class-D", ampTopology: "modern_d" as const },
    { name: "Quattrocanali 8804 DSP+D", maxPower: 8800, channels: 4, powerFactor: 0.96, inrushMultiplier: 7, class: "Class-D", ampTopology: "modern_d" as const },
    { name: "Quattrocanali 4804 DSP+D", maxPower: 4800, channels: 4, powerFactor: 0.95, inrushMultiplier: 6, class: "Class-D", ampTopology: "modern_d" as const },
    { name: "M-Force 200", maxPower: 200000, channels: 1, powerFactor: 0.98, inrushMultiplier: 10, class: "Class-D", ampTopology: "modern_d" as const }, // Subwoofer monster
  ],
  "d&b audiotechnik": [
    { name: "D80", maxPower: 3840, channels: 4, powerFactor: 0.95, inrushMultiplier: 6, class: "Class-D", ampTopology: "modern_d" as const },
    { name: "D20", maxPower: 2000, channels: 4, powerFactor: 0.95, inrushMultiplier: 6, class: "Class-D", ampTopology: "modern_d" as const },
    { name: "D12", maxPower: 1200, channels: 4, powerFactor: 0.94, inrushMultiplier: 5, class: "Class-D", ampTopology: "modern_d" as const },
    { name: "30D", maxPower: 2700, channels: 2, powerFactor: 0.95, inrushMultiplier: 6, class: "Class-D", ampTopology: "modern_d" as const },
  ],
  "Crown": [
    { name: "I-Tech 12000 HD", maxPower: 12000, channels: 2, powerFactor: 0.70, inrushMultiplier: 4, class: "Class-AB", ampTopology: "legacy_ab" as const },
    { name: "I-Tech 9000 HD", maxPower: 9000, channels: 2, powerFactor: 0.70, inrushMultiplier: 4, class: "Class-AB", ampTopology: "legacy_ab" as const },
    { name: "XTi 6002", maxPower: 2400, channels: 2, powerFactor: 0.70, inrushMultiplier: 4, class: "Class-AB", ampTopology: "legacy_ab" as const },
    { name: "XTi 4002", maxPower: 1600, channels: 2, powerFactor: 0.68, inrushMultiplier: 4, class: "Class-AB", ampTopology: "legacy_ab" as const },
    { name: "DCi 4|2400N", maxPower: 2400, channels: 4, powerFactor: 0.95, inrushMultiplier: 6, class: "Class-D", ampTopology: "modern_d" as const },
  ],
  "QSC": [
    { name: "PLD 4.5", maxPower: 4500, channels: 4, powerFactor: 0.95, inrushMultiplier: 6, class: "Class-D", ampTopology: "modern_d" as const },
    { name: "PLD 4.3", maxPower: 4300, channels: 4, powerFactor: 0.95, inrushMultiplier: 6, class: "Class-D", ampTopology: "modern_d" as const },
    { name: "GXD 8", maxPower: 1600, channels: 2, powerFactor: 0.70, inrushMultiplier: 4, class: "Class-AB", ampTopology: "legacy_ab" as const },
    { name: "GXD 4", maxPower: 800, channels: 2, powerFactor: 0.68, inrushMultiplier: 4, class: "Class-AB", ampTopology: "legacy_ab" as const },
    { name: "DCA 3022", maxPower: 6000, channels: 2, powerFactor: 0.96, inrushMultiplier: 6, class: "Class-D", ampTopology: "modern_d" as const },
  ],
  "L-Acoustics": [
    { name: "LA12X", maxPower: 11000, channels: 4, powerFactor: 0.98, inrushMultiplier: 8, class: "Class-D", ampTopology: "modern_d" as const },
    { name: "LA8", maxPower: 7000, channels: 4, powerFactor: 0.97, inrushMultiplier: 7, class: "Class-D", ampTopology: "modern_d" as const },
    { name: "LA4X", maxPower: 4000, channels: 4, powerFactor: 0.96, inrushMultiplier: 6, class: "Class-D", ampTopology: "modern_d" as const },
    { name: "LA-RAK II", maxPower: 6400, channels: 4, powerFactor: 0.96, inrushMultiplier: 6, class: "Class-D", ampTopology: "modern_d" as const },
  ],
  "Meyer Sound": [
    { name: "MPS-488HP", maxPower: 22000, channels: 2, powerFactor: 0.98, inrushMultiplier: 8, class: "Class-D", ampTopology: "modern_d" as const },
    { name: "Galileo GALAXY 816", maxPower: 8000, channels: 16, powerFactor: 0.97, inrushMultiplier: 7, class: "Class-D", ampTopology: "modern_d" as const }, // Integrated DSP+Amps
    { name: "MPS-482HP", maxPower: 11000, channels: 2, powerFactor: 0.97, inrushMultiplier: 7, class: "Class-D", ampTopology: "modern_d" as const },
  ],
  "Genérico/Otro": [
    { name: "Amplificador Class-D Genérico (3500W)", maxPower: 3500, channels: 4, powerFactor: 0.90, inrushMultiplier: 6, class: "Class-D", ampTopology: "modern_d" as const },
    { name: "Amplificador Class-AB Genérico (2000W)", maxPower: 2000, channels: 2, powerFactor: 0.65, inrushMultiplier: 4, class: "Class-AB", ampTopology: "legacy_ab" as const },
  ]
};

// HARDWARE CAPABILITIES
// Expanded with industry standard processors
export const DRIVE_PROCESSOR_CAPS: Record<string, { inputs: number, outputs: number }> = {
  // --- EXISTING / USER DEFINED ---
  'Lake LM44': { inputs: 4, outputs: 4 },
  'Lake LM26': { inputs: 2, outputs: 6 },
  'Meyer Galaxy 816': { inputs: 8, outputs: 16 },
  'Outline Newton': { inputs: 16, outputs: 16 }, // WFIR filters, multi-format
  'DirectAudio.MP': { inputs: 32, outputs: 32 },
  'Internal Console Matrix': { inputs: 64, outputs: 64 },

  // --- MEYER SOUND (Galileo / GALAXY Family) ---
  'Meyer Galaxy 408': { inputs: 4, outputs: 8 },
  'Meyer Galileo 616': { inputs: 6, outputs: 16 },
  'Meyer Galileo Callisto 616': { inputs: 6, outputs: 16 },

  // --- L-ACOUSTICS ---
  'L-Acoustics P1': { inputs: 4, outputs: 8 }, // 4 Analog/AES inputs, 8 outputs (AVB Bridge)

  // --- d&b audiotechnik ---
  'd&b DS100 Signal Engine': { inputs: 64, outputs: 64 }, // Soundscape Matrix
  'd&b DS10 Audio Network Bridge': { inputs: 16, outputs: 16 }, // Dante to AES3

  // --- XTA ELECTRONICS (Industry Standard for Touring) ---
  'XTA DP448': { inputs: 4, outputs: 8 },
  'XTA DP446': { inputs: 4, outputs: 6 },
  'XTA DP444': { inputs: 4, outputs: 4 },
  'XTA DP548': { inputs: 4, outputs: 8 }, // Dynamic Audio Management
  'XTA MX36': { inputs: 4, outputs: 36 }, // Console Switcher (4 sets of inputs)

  // --- dbx PROFESSIONAL ---
  'dbx DriveRack 4800': { inputs: 4, outputs: 8 },
  'dbx DriveRack VENU360': { inputs: 3, outputs: 6 },
  'dbx DriveRack 260': { inputs: 2, outputs: 6 },
  'dbx DriveRack PA2': { inputs: 2, outputs: 6 },

  // --- BSS AUDIO (Soundweb) ---
  'BSS BLU-160': { inputs: 16, outputs: 16 }, // Configurable, max I/O listed
  'BSS BLU-100': { inputs: 12, outputs: 8 },  // Fixed format
  'BSS BLU-50': { inputs: 4, outputs: 4 },

  // --- Q-SYS (QSC) ---
  'Q-SYS Core 110f': { inputs: 24, outputs: 16 }, // 8 In, 8 Out, 8 Flex (treated as max mix)
  'Q-SYS Core 8 Flex': { inputs: 8, outputs: 8 },
  'Q-SYS Core Nano': { inputs: 64, outputs: 64 }, // Purely Networked I/O

  // --- LINEA RESEARCH ---
  'Linea Research ASC48': { inputs: 4, outputs: 8 },

  // --- ASHLY AUDIO ---
  'Ashly Protea 4.8SP': { inputs: 4, outputs: 8 },
  'Ashly Protea 3.6SP': { inputs: 3, outputs: 6 },
  'Ashly ne8800': { inputs: 8, outputs: 8 },

  // --- SYMETRIX ---
  'Symetrix Prism 4x4': { inputs: 4, outputs: 4 },
  'Symetrix Prism 8x8': { inputs: 8, outputs: 8 },
  'Symetrix Jupiter 8': { inputs: 8, outputs: 8 },

  // --- YAMAHA ---
  'Yamaha DME7': { inputs: 64, outputs: 64 },
  'Yamaha MRX7-D': { inputs: 8, outputs: 8 },
  'Yamaha MTX5-D': { inputs: 8, outputs: 8 },

  // --- MARANI (Cost Effective / Common in Rental) ---
  'Marani LPP-480A': { inputs: 4, outputs: 8 },
  'Marani DPA260A': { inputs: 2, outputs: 6 },

  // --- POWERSOFT (Armonía) ---
  // Powersoft processors are usually inside the amps, but valid for signal flow logic
  'Powersoft X4 DSP': { inputs: 4, outputs: 4 },
  'Powersoft X8 DSP': { inputs: 8, outputs: 8 }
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

// --- AMPLIFIER DATABASE ---
export const AMPLIFIER_MODELS = {
  "Lab.gruppen": [
    { name: "PLM 20000Q", maxPower: 20000, channels: 4, powerFactor: 0.98, inrushMultiplier: 8, class: "Class-D", ampTopology: "modern_d" as const },
    { name: "PLM 12K44", maxPower: 12000, channels: 4, powerFactor: 0.98, inrushMultiplier: 8, class: "Class-D", ampTopology: "modern_d" as const },
    { name: "PLM 10000Q", maxPower: 10000, channels: 4, powerFactor: 0.98, inrushMultiplier: 7, class: "Class-D", ampTopology: "modern_d" as const },
    { name: "PLM 7000", maxPower: 7000, channels: 2, powerFactor: 0.97, inrushMultiplier: 6, class: "Class-D", ampTopology: "modern_d" as const },
    { name: "FP 10000Q", maxPower: 10000, channels: 4, powerFactor: 0.95, inrushMultiplier: 6, class: "Class-D", ampTopology: "modern_d" as const },
  ],
  "Powersoft": [
    { name: "X8", maxPower: 8000, channels: 4, powerFactor: 0.95, inrushMultiplier: 6, class: "Class-D", ampTopology: "modern_d" as const },
    { name: "X4", maxPower: 4000, channels: 4, powerFactor: 0.95, inrushMultiplier: 6, class: "Class-D", ampTopology: "modern_d" as const },
    { name: "Quattrocanali 8804 DSP+D", maxPower: 8800, channels: 4, powerFactor: 0.96, inrushMultiplier: 7, class: "Class-D", ampTopology: "modern_d" as const },
    { name: "Quattrocanali 4804 DSP+D", maxPower: 4800, channels: 4, powerFactor: 0.95, inrushMultiplier: 6, class: "Class-D", ampTopology: "modern_d" as const },
    { name: "M-Force 200", maxPower: 200000, channels: 1, powerFactor: 0.98, inrushMultiplier: 10, class: "Class-D", ampTopology: "modern_d" as const }, // Subwoofer monster
  ],
  "d&b audiotechnik": [
    { name: "D80", maxPower: 3840, channels: 4, powerFactor: 0.95, inrushMultiplier: 6, class: "Class-D", ampTopology: "modern_d" as const },
    { name: "D20", maxPower: 2000, channels: 4, powerFactor: 0.95, inrushMultiplier: 6, class: "Class-D", ampTopology: "modern_d" as const },
    { name: "D12", maxPower: 1200, channels: 4, powerFactor: 0.94, inrushMultiplier: 5, class: "Class-D", ampTopology: "modern_d" as const },
    { name: "30D", maxPower: 2700, channels: 2, powerFactor: 0.95, inrushMultiplier: 6, class: "Class-D", ampTopology: "modern_d" as const },
  ],
  "Crown": [
    { name: "I-Tech 12000 HD", maxPower: 12000, channels: 2, powerFactor: 0.70, inrushMultiplier: 4, class: "Class-AB", ampTopology: "legacy_ab" as const },
    { name: "I-Tech 9000 HD", maxPower: 9000, channels: 2, powerFactor: 0.70, inrushMultiplier: 4, class: "Class-AB", ampTopology: "legacy_ab" as const },
    { name: "XTi 6002", maxPower: 2400, channels: 2, powerFactor: 0.70, inrushMultiplier: 4, class: "Class-AB", ampTopology: "legacy_ab" as const },
    { name: "XTi 4002", maxPower: 1600, channels: 2, powerFactor: 0.68, inrushMultiplier: 4, class: "Class-AB", ampTopology: "legacy_ab" as const },
    { name: "DCi 4|2400N", maxPower: 2400, channels: 4, powerFactor: 0.95, inrushMultiplier: 6, class: "Class-D", ampTopology: "modern_d" as const },
  ],
  "QSC": [
    { name: "PLD 4.5", maxPower: 4500, channels: 4, powerFactor: 0.95, inrushMultiplier: 6, class: "Class-D", ampTopology: "modern_d" as const },
    { name: "PLD 4.3", maxPower: 4300, channels: 4, powerFactor: 0.95, inrushMultiplier: 6, class: "Class-D", ampTopology: "modern_d" as const },
    { name: "GXD 8", maxPower: 1600, channels: 2, powerFactor: 0.70, inrushMultiplier: 4, class: "Class-AB", ampTopology: "legacy_ab" as const },
    { name: "GXD 4", maxPower: 800, channels: 2, powerFactor: 0.68, inrushMultiplier: 4, class: "Class-AB", ampTopology: "legacy_ab" as const },
    { name: "DCA 3022", maxPower: 6000, channels: 2, powerFactor: 0.96, inrushMultiplier: 6, class: "Class-D", ampTopology: "modern_d" as const },
  ],
  "L-Acoustics": [
    { name: "LA12X", maxPower: 11000, channels: 4, powerFactor: 0.98, inrushMultiplier: 8, class: "Class-D", ampTopology: "modern_d" as const },
    { name: "LA8", maxPower: 7000, channels: 4, powerFactor: 0.97, inrushMultiplier: 7, class: "Class-D", ampTopology: "modern_d" as const },
    { name: "LA4X", maxPower: 4000, channels: 4, powerFactor: 0.96, inrushMultiplier: 6, class: "Class-D", ampTopology: "modern_d" as const },
    { name: "LA-RAK II", maxPower: 6400, channels: 4, powerFactor: 0.96, inrushMultiplier: 6, class: "Class-D", ampTopology: "modern_d" as const },
  ],
  "Meyer Sound": [
    { name: "MPS-488HP", maxPower: 22000, channels: 2, powerFactor: 0.98, inrushMultiplier: 8, class: "Class-D", ampTopology: "modern_d" as const },
    { name: "Galileo GALAXY 816", maxPower: 8000, channels: 16, powerFactor: 0.97, inrushMultiplier: 7, class: "Class-D", ampTopology: "modern_d" as const }, // Integrated DSP+Amps
    { name: "MPS-482HP", maxPower: 11000, channels: 2, powerFactor: 0.97, inrushMultiplier: 7, class: "Class-D", ampTopology: "modern_d" as const },
  ],
  "Genérico/Otro": [
    { name: "Amplificador Class-D Genérico (3500W)", maxPower: 3500, channels: 4, powerFactor: 0.90, inrushMultiplier: 6, class: "Class-D", ampTopology: "modern_d" as const },
    { name: "Amplificador Class-AB Genérico (2000W)", maxPower: 2000, channels: 2, powerFactor: 0.65, inrushMultiplier: 4, class: "Class-AB", ampTopology: "legacy_ab" as const },
  ]
};

// --- PROVIDERS DIRECTORY MOCK DB ---
export const PROVIDERS_DB: Provider[] = [
  {
    id: "8",
    name: "Audio Concept",
    models: ["Venta", "Producción", "Alquiler", "Servicio Integral"],
    specialties: ["Main PA", "Line Array", "Sub Array", "FOH", "Rigging", "Infraestructura", "Red y Seguridad", "Electricidad", "Dante/AVB"],
    email: "https://docs.google.com/forms/d/e/1FAIpQLSc9DEf3UVq9sj_SBD6Stxvqp2ZF7BTMDfirifsKBjBzdHi75g/viewform",
    phone: "+507 6411-9673",
    website: "https://audioconcept.com.pa/",
    whatsapp: "50764119673", // Clean number for API
    location: "Panamá, Calle 61, Plaza 61, Locales 12 y 13, Obarrio, Bella Vista.",
    description: "Empresa líder en el mercado de audio, iluminación y vídeo, tanto profesiónal como de consumo de alta gama, con gran rénombre por su amplia trayectoria y desempeño en el mercado Panameño.",
    tier: 'pro'
  },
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