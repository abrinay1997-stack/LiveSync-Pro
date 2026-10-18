import { SpeakerBrand, SpeakerModel, Provider, AppState } from './types';

// NOTE: ACCESS_DB removed. License keys are now stored securely in Supabase 'license_keys' table.

export const SPEAKER_MODELS: SpeakerBrand = {
  "L-Acoustics": [
    { id: "l-acoustics.k1", name: "K1 (SPL 149)", category: "top", type: "line_array_large", spl: 149, weight: 106, verticalDispersion: 5, impedance: 8, elementHeight: 0.44, dimensionsMm: { width: 1342, heightFront: 438, depth: 520, source: 'L-Acoustics, K1, página de producto (Specifications): 1342 / 438 / 520 mm' } },
    { id: "l-acoustics.k2", name: "K2 (SPL 147)", category: "top", type: "line_array_large", spl: 147, weight: 56, verticalDispersion: 10, impedance: 8, elementHeight: 0.35, dimensionsMm: { width: 1338, heightFront: 354, depth: 400, source: 'L-Acoustics, K2, especificaciones: W×H×D 1338 × 354 × 400 mm (alto trasero 286 mm)' } },
    { id: "l-acoustics.k3", name: "K3 (SPL 143)", category: "top", type: "line_array_medium", spl: 143, weight: 43, verticalDispersion: 10, impedance: 8, elementHeight: 0.31, dimensionsMm: { width: 950, heightFront: 357, depth: 403, source: 'L-Acoustics, K3, ficha técnica: 950 / 403 / 357 / 287 mm; se toma el alto frontal mayor publicado (357 mm; un distribuidor indica 355 mm)' } },
    { id: "l-acoustics.kara-ii", name: "Kara II (SPL 142)", category: "top", type: "line_array_medium", spl: 142, weight: 26, verticalDispersion: 10, impedance: 8, elementHeight: 0.25 },
    { id: "l-acoustics.kiva-ii", name: "Kiva II (SPL 138)", category: "top", type: "line_array_medium", spl: 138, weight: 14, verticalDispersion: 15, impedance: 16, elementHeight: 0.17 },
    { id: "l-acoustics.ks28", name: "KS28 (SPL 145)", category: "sub", type: "subwoofer", spl: 145, weight: 79, verticalDispersion: 0, impedance: 4 },
    { id: "l-acoustics.sb28", name: "SB28 (SPL 142)", category: "sub", type: "subwoofer", spl: 142, weight: 93, verticalDispersion: 0, impedance: 4 }
  ],
  "Meyer Sound": [
    { id: "meyer-sound.panther", name: "Panther (SPL 150)", category: "top", type: "line_array_large", spl: 150, weight: 68, verticalDispersion: 7, impedance: 8, elementHeight: 0.28, dimensionsMm: { width: 969, heightFront: 377, depth: 565, source: 'Meyer Sound, PANTHER, especificaciones: W/H/D 969 / 377 / 565 mm' } },
    { id: "meyer-sound.leo-m", name: "LEO-M (SPL 146)", category: "top", type: "line_array_large", spl: 146, weight: 120, verticalDispersion: 5, impedance: 8 },
    { id: "meyer-sound.lyon-m", name: "Lyon-M (SPL 144)", category: "top", type: "line_array_large", spl: 144, weight: 90, verticalDispersion: 9, impedance: 8 },
    { id: "meyer-sound.leopard", name: "Leopard (SPL 139)", category: "top", type: "line_array_medium", spl: 139, weight: 34, verticalDispersion: 10, impedance: 8, dimensionsMm: { width: 684, heightFront: 282, depth: 550, source: 'Meyer Sound, LEOPARD, especificaciones de arquitecto (docs.meyersound.com): W 684 × H 282 × D 550 mm' } },
    { id: "meyer-sound.lina", name: "LINA (SPL 138)", category: "top", type: "line_array_medium", spl: 138, weight: 19, verticalDispersion: 15, impedance: 8 },
    { id: "meyer-sound.1100-lfc", name: "1100-LFC (SPL 140)", category: "sub", type: "subwoofer", spl: 140, weight: 113, verticalDispersion: 0, impedance: 4 },
    { id: "meyer-sound.900-lfc", name: "900-LFC (SPL 136)", category: "sub", type: "subwoofer", spl: 136, weight: 61, verticalDispersion: 0, impedance: 4 },
    { id: "meyer-sound.750-lfc", name: "750-LFC (SPL 135)", category: "sub", type: "subwoofer", spl: 135, weight: 47, verticalDispersion: 0, impedance: 4 }
  ],
  "d&b audiotechnik": [
    { id: "db-audiotechnik.gsl8", name: "GSL8 (SPL 150)", category: "top", type: "line_array_large", spl: 150, weight: 80, verticalDispersion: 7, impedance: 8, elementHeight: 0.37, dimensionsMm: { width: 1300, heightFront: 391, depth: 627, source: 'd&b audiotechnik, GSL8, especificaciones de arquitecto (dbaudio-arch-specs-gsl8-en): W×H×D 1300 × 391 × 627 mm' } },
    { id: "db-audiotechnik.ksl8", name: "KSL8 (SPL 145)", category: "top", type: "line_array_large", spl: 145, weight: 58, verticalDispersion: 7, impedance: 8, dimensionsMm: { width: 1000, heightFront: 330, depth: 597, source: 'd&b audiotechnik, KSL8, especificaciones de arquitecto (dbaudio-arch-specs-ksl8-en): W×H×D 1000 × 330 × 597 mm' } },
    { id: "db-audiotechnik.j8", name: "J8 (SPL 145)", category: "top", type: "line_array_large", spl: 145, weight: 60, verticalDispersion: 7, impedance: 8, dimensionsMm: { width: 1100, heightFront: 360, depth: 570, source: 'd&b audiotechnik, J8, especificaciones de arquitecto (dbaudio-arch-specs-j8-en): W×H×D 1100 × 360 × 570 mm' } },
    { id: "db-audiotechnik.v8", name: "V8 (SPL 142)", category: "top", type: "line_array_medium", spl: 142, weight: 34, verticalDispersion: 10, impedance: 8, dimensionsMm: { width: 700, heightFront: 310, depth: 460, source: 'd&b audiotechnik, V8, página de producto: H×W×D 310 × 700 × 460 mm (la especificación de arquitecto da 406 mm de fondo)' } },
    { id: "db-audiotechnik.y8", name: "Y8 (SPL 139)", category: "top", type: "line_array_medium", spl: 139, weight: 20, verticalDispersion: 14, impedance: 8, dimensionsMm: { width: 630, heightFront: 257, depth: 375, source: 'd&b audiotechnik, Y8, especificaciones de arquitecto (dbaudio-arch-specs-y8-en): W×H×D 630 × 257 × 375 mm' } },
    { id: "db-audiotechnik.sl-sub", name: "SL-SUB (SPL 144)", category: "sub", type: "subwoofer", spl: 144, weight: 138, verticalDispersion: 0, impedance: 4 },
    { id: "db-audiotechnik.j-sub", name: "J-SUB (SPL 139)", category: "sub", type: "subwoofer", spl: 139, weight: 64, verticalDispersion: 0, impedance: 4 }
  ],
  "JBL Professional": [
    { id: "jbl.vtx-a12", name: "VTX A12 (SPL 146)", category: "top", type: "line_array_large", spl: 146, weight: 61, verticalDispersion: 10, impedance: 8, dimensionsMm: { width: 1118, heightFront: 330, depth: 495, source: 'JBL Professional, VTX A12W spec sheet 5093534-00E: H×W×D 330 × 1118 × 495 mm (el folleto VTX A12 indica especificaciones idénticas salvo la dispersión horizontal)' } },
    { id: "jbl.vtx-v25", name: "VTX V25 (SPL 147)", category: "top", type: "line_array_large", spl: 147, weight: 88, verticalDispersion: 10, impedance: 8 },
    { id: "jbl.vtx-a8", name: "VTX A8 (SPL 139)", category: "top", type: "line_array_medium", spl: 139, weight: 29, verticalDispersion: 10, impedance: 8 },
    { id: "jbl.vrx932la-1", name: "VRX932LA-1 (SPL 130)", category: "top", type: "line_array_medium", spl: 130, weight: 21, verticalDispersion: 15, impedance: 8 },
    { id: "jbl.srx910la", name: "SRX910LA (SPL 137)", category: "top", type: "line_array_medium", spl: 137, weight: 27, verticalDispersion: 10, impedance: 8 },
    { id: "jbl.vtx-b28", name: "VTX B28 (SPL 141)", category: "sub", type: "subwoofer", spl: 141, weight: 87, verticalDispersion: 0, impedance: 4 },
    { id: "jbl.vtx-g28", name: "VTX G28 (SPL 142)", category: "sub", type: "subwoofer", spl: 142, weight: 93, verticalDispersion: 0, impedance: 4 },
    { id: "jbl.srx928s", name: "SRX928S (SPL 140)", category: "sub", type: "subwoofer", spl: 140, weight: 70, verticalDispersion: 0, impedance: 4 }
  ],
  "Adamson": [
    { id: "adamson.e15", name: "E15 (SPL 147)", category: "top", type: "line_array_large", spl: 147, weight: 80, verticalDispersion: 6, impedance: 8 },
    { id: "adamson.e12", name: "E12 (SPL 145)", category: "top", type: "line_array_large", spl: 145, weight: 60, verticalDispersion: 8, impedance: 8 },
    { id: "adamson.s10", name: "S10 (SPL 141)", category: "top", type: "line_array_medium", spl: 141, weight: 27, verticalDispersion: 10, impedance: 8 },
    { id: "adamson.cs10", name: "CS10 (SPL 141)", category: "top", type: "line_array_medium", spl: 141, weight: 31, verticalDispersion: 10, impedance: 8 },
    { id: "adamson.e219", name: "E219 (SPL 144)", category: "sub", type: "subwoofer", spl: 144, weight: 106, verticalDispersion: 0, impedance: 4 }
  ],
  "RCF": [
    { id: "rcf.hdl-50-a-4k", name: "HDL 50-A 4K (SPL 143)", category: "top", type: "line_array_large", spl: 143, weight: 58, verticalDispersion: 10, impedance: 8 },
    { id: "rcf.hdl-30-a", name: "HDL 30-A (SPL 137)", category: "top", type: "line_array_medium", spl: 137, weight: 25, verticalDispersion: 15, impedance: 8 },
    { id: "rcf.hdl-20-a", name: "HDL 20-A (SPL 135)", category: "top", type: "line_array_medium", spl: 135, weight: 30, verticalDispersion: 10, impedance: 8 },
    { id: "rcf.hdl-6-a", name: "HDL 6-A (SPL 131)", category: "top", type: "line_array_medium", spl: 131, weight: 11, verticalDispersion: 10, impedance: 8 },
    { id: "rcf.sub-9006-as", name: "SUB 9006-AS (SPL 142)", category: "sub", type: "subwoofer", spl: 142, weight: 86, verticalDispersion: 0, impedance: 8 },
    { id: "rcf.sub-8006-as", name: "SUB 8006-AS (SPL 137)", category: "sub", type: "subwoofer", spl: 137, weight: 90, verticalDispersion: 0, impedance: 8 }
  ],
  "Electro-Voice (EV)": [
    { id: "electro-voice.x1-212-90", name: "X1-212/90 (SPL 143)", category: "top", type: "line_array_medium", spl: 143, weight: 42, verticalDispersion: 10, impedance: 8 },
    { id: "electro-voice.x2-212-90", name: "X2-212/90 (SPL 146)", category: "top", type: "line_array_large", spl: 146, weight: 42, verticalDispersion: 10, impedance: 8 },
    { id: "electro-voice.x12-128", name: "X12-128 (SPL 145)", category: "sub", type: "subwoofer", spl: 145, weight: 88, verticalDispersion: 0, impedance: 4 },
    { id: "electro-voice.etx-35p", name: "ETX-35P (SPL 136)", category: "top", type: "point_source_single", spl: 136, weight: 38, verticalDispersion: 40, impedance: 8 },
    { id: "electro-voice.etx-18sp", name: "ETX-18SP (SPL 135)", category: "sub", type: "subwoofer", spl: 135, weight: 51, verticalDispersion: 0, impedance: 8 }
  ],
  "Audio Center": [
    { id: "audio-center.avanda-212a", name: "AVANDA 212A (SPL 142)", category: "top", type: "line_array_large", spl: 142, weight: 67, verticalDispersion: 7, impedance: 8 },
    { id: "audio-center.k-la212-dsp", name: "K-LA212-DSP (SPL 139)", category: "top", type: "line_array_medium", spl: 139, weight: 55, verticalDispersion: 10, impedance: 8 },
    { id: "audio-center.k-la210-dsp", name: "K-LA210-DSP (SPL 135)", category: "top", type: "line_array_medium", spl: 135, weight: 36, verticalDispersion: 10, impedance: 8 },
    { id: "audio-center.artis-t45-dsp", name: "Artis T45-DSP (SPL 136)", category: "top", type: "line_array_medium", spl: 136, weight: 12, verticalDispersion: 20, impedance: 8 },
    { id: "audio-center.k-la218-dsp", name: "K-LA218-DSP (SPL 140)", category: "sub", type: "subwoofer", spl: 140, weight: 101, verticalDispersion: 0, impedance: 4 },
    { id: "audio-center.t115s-dsp", name: "T115S-DSP (SPL 136)", category: "sub", type: "subwoofer", spl: 136, weight: 35, verticalDispersion: 0, impedance: 4 }
  ],
  "FBT": [
    { id: "fbt.horizon-vha-406a", name: "Horizon VHA 406A (SPL 133)", category: "top", type: "line_array_medium", spl: 133, weight: 29, verticalDispersion: 20, impedance: 8 },
    { id: "fbt.muse-210la", name: "MUSE 210LA (SPL 135)", category: "top", type: "line_array_medium", spl: 135, weight: 37, verticalDispersion: 10, impedance: 8 },
    { id: "fbt.mitus-206l", name: "Mitus 206L (SPL 133)", category: "top", type: "line_array_medium", spl: 133, weight: 14, verticalDispersion: 10, impedance: 16 },
    { id: "fbt.muse-218sa", name: "MUSE 218SA (SPL 149)", category: "sub", type: "subwoofer", spl: 149, weight: 99, verticalDispersion: 0, impedance: 4 },
    { id: "fbt.vertus-cs-1000-system", name: "Vertus CS 1000 (System) (SPL 129)", category: "top", type: "line_array_medium", spl: 129, weight: 31, verticalDispersion: 30, impedance: 8 }
  ],
  "BassBoss": [
    { id: "bassboss.dv12-mk3", name: "DV12-MK3 (SPL 138)", category: "top", type: "point_source_single", spl: 138, weight: 28, verticalDispersion: 40, impedance: 8 },
    { id: "bassboss.at212", name: "AT212 (SPL 142)", category: "top", type: "point_source_single", spl: 142, weight: 39, verticalDispersion: 50, impedance: 8 },
    { id: "bassboss.zv28-mk3", name: "ZV28-MK3 (SPL 146)", category: "sub", type: "subwoofer", spl: 146, weight: 102, verticalDispersion: 0, impedance: 8 },
    { id: "bassboss.ssp218-mk3", name: "SSP218-MK3 (SPL 142)", category: "sub", type: "subwoofer", spl: 142, weight: 90, verticalDispersion: 0, impedance: 8 }
  ],
  "Yamaha": [
    { id: "yamaha.dzr12", name: "DZR12 (SPL 139)", category: "top", type: "point_source_single", spl: 139, weight: 21, verticalDispersion: 60, impedance: 8 },
    { id: "yamaha.dzr15", name: "DZR15 (SPL 139)", category: "top", type: "point_source_single", spl: 139, weight: 25, verticalDispersion: 50, impedance: 8 },
    { id: "yamaha.dzr315", name: "DZR315 (SPL 143)", category: "top", type: "point_source_single", spl: 143, weight: 41, verticalDispersion: 50, impedance: 8 },
    { id: "yamaha.dxs18xlf", name: "DXS18XLF (SPL 136)", category: "sub", type: "subwoofer", spl: 136, weight: 48, verticalDispersion: 0, impedance: 8 }
  ],
  "Bose Professional": [
    { id: "bose.showmatch-sm5", name: "ShowMatch SM5 (SPL 145)", category: "top", type: "line_array_large", spl: 145, weight: 29, verticalDispersion: 5, impedance: 8 },
    { id: "bose.f1-model-812", name: "F1 Model 812 (SPL 132)", category: "top", type: "point_source_single", spl: 132, weight: 20, verticalDispersion: 40, impedance: 8 },
    { id: "bose.l1-pro32", name: "L1 Pro32 (SPL 128)", category: "top", type: "line_array_medium", spl: 128, weight: 13, verticalDispersion: 0, impedance: 8 },
    { id: "bose.sms118", name: "SMS118 (SPL 137)", category: "sub", type: "subwoofer", spl: 137, weight: 47, verticalDispersion: 0, impedance: 4 },
    { id: "bose.f1-subwoofer", name: "F1 Subwoofer (SPL 130)", category: "sub", type: "subwoofer", spl: 130, weight: 25, verticalDispersion: 0, impedance: 8 }
  ],
  "DAS Audio": [
    { id: "das-audio.lara", name: "LARA (SPL 146)", category: "top", type: "line_array_large", spl: 146, weight: 89, verticalDispersion: 8, impedance: 8 },
    { id: "das-audio.aero-40a", name: "AERO-40A (SPL 138)", category: "top", type: "line_array_medium", spl: 138, weight: 68, verticalDispersion: 10, impedance: 8 },
    { id: "das-audio.event-210a", name: "EVENT-210A (SPL 134)", category: "top", type: "line_array_medium", spl: 134, weight: 34, verticalDispersion: 10, impedance: 8 },
    { id: "das-audio.ux-218a", name: "UX-218A (SPL 143)", category: "sub", type: "subwoofer", spl: 143, weight: 92, verticalDispersion: 0, impedance: 8 }
  ],
  "Mackie": [
    { id: "mackie.drm12a", name: "DRM12A (SPL 135)", category: "top", type: "line_array_medium", spl: 135, weight: 25, verticalDispersion: 20, impedance: 8 },
    { id: "mackie.srm215-v-class", name: "SRM215 V-Class (SPL 136)", category: "top", type: "point_source_single", spl: 136, weight: 22, verticalDispersion: 60, impedance: 8 },
    { id: "mackie.thump215", name: "Thump215 (SPL 129)", category: "top", type: "point_source_single", spl: 129, weight: 15, verticalDispersion: 60, impedance: 8 },
    { id: "mackie.drm18s", name: "DRM18S (SPL 135)", category: "sub", type: "subwoofer", spl: 135, weight: 40, verticalDispersion: 0, impedance: 8 }
  ],
  "LD Systems": [
    { id: "ld-systems.maui-44-g2", name: "MAUI 44 G2 (SPL 132)", category: "top", type: "line_array_medium", spl: 132, weight: 47, verticalDispersion: 20, impedance: 8 },
    { id: "ld-systems.stinger-g3-12", name: "STINGER G3 12 (SPL 131)", category: "top", type: "point_source_single", spl: 131, weight: 20, verticalDispersion: 50, impedance: 8 }
  ],
  "Alto Professional": [
    { id: "alto.ts415", name: "TS415 (SPL 135)", category: "top", type: "point_source_single", spl: 135, weight: 17, verticalDispersion: 50, impedance: 8 },
    { id: "alto.ts412", name: "TS412 (SPL 132)", category: "top", type: "point_source_single", spl: 132, weight: 15, verticalDispersion: 50, impedance: 8 },
    { id: "alto.ts318s", name: "TS318S (SPL 133)", category: "sub", type: "subwoofer", spl: 133, weight: 39, verticalDispersion: 0, impedance: 8 }
  ],
  "Peavey": [
    { id: "peavey.versarray-112", name: "Versarray 112 (SPL 132)", category: "top", type: "line_array_medium", spl: 132, weight: 25, verticalDispersion: 15, impedance: 8 },
    { id: "peavey.sp-2", name: "SP 2 (SPL 131)", category: "top", type: "point_source_single", spl: 131, weight: 34, verticalDispersion: 40, impedance: 8 },
    { id: "peavey.sp-218-sub", name: "SP 218 Sub (SPL 141)", category: "sub", type: "subwoofer", spl: 141, weight: 66, verticalDispersion: 0, impedance: 4 }
  ],
  "Soundbarrier": [
    { id: "soundbarrier.core-82p", name: "Core 82P (SPL 136)", category: "top", type: "line_array_medium", spl: 136, weight: 26, verticalDispersion: 10, impedance: 8 },
    { id: "soundbarrier.sbla210", name: "SBLA210 (SPL 137)", category: "top", type: "line_array_medium", spl: 137, weight: 28, verticalDispersion: 8, impedance: 8 },
    { id: "soundbarrier.core-102a", name: "Core 102A (SPL 136)", category: "top", type: "line_array_medium", spl: 136, weight: 36, verticalDispersion: 10, impedance: 8 },
    { id: "soundbarrier.core-8218sa", name: "Core 8218SA (SPL 131)", category: "sub", type: "subwoofer", spl: 131, weight: 61, verticalDispersion: 0, impedance: 4 }
  ],
  "Gemini": [
    { id: "gemini.wrx-843-column", name: "WRX-843 (Column) (SPL 126)", category: "top", type: "line_array_medium", spl: 126, weight: 11, verticalDispersion: 40, impedance: 8 },
    { id: "gemini.wrx-843-sub", name: "WRX-843 (Sub) (SPL 126)", category: "sub", type: "subwoofer", spl: 126, weight: 13, verticalDispersion: 0, impedance: 4 },
    { id: "gemini.gd-l115bt", name: "GD-L115BT (SPL 120)", category: "top", type: "point_source_single", spl: 120, weight: 18, verticalDispersion: 60, impedance: 8 }
  ],
  "K-array": [
    { id: "k-array.mugello-kh2", name: "Mugello-KH2 (SPL 136)", category: "top", type: "line_array_medium", spl: 136, weight: 29, verticalDispersion: 20, impedance: 8 },
    { id: "k-array.kr802", name: "KR802 (SPL 138)", category: "top", type: "line_array_medium", spl: 138, weight: 25, verticalDispersion: 10, impedance: 8 }
  ],
  "Crest Audio": [
    { id: "crest-audio.versarray-212", name: "Versarray 212 (SPL 138)", category: "top", type: "line_array_medium", spl: 138, weight: 38, verticalDispersion: 15, impedance: 8 }
  ],
  "Soundking": [
    { id: "soundking.g210a", name: "G210A (SPL 136)", category: "top", type: "line_array_medium", spl: 136, weight: 32, verticalDispersion: 10, impedance: 8 },
    { id: "soundking.l10", name: "L10 (SPL 131)", category: "top", type: "point_source_single", spl: 131, weight: 18, verticalDispersion: 45, impedance: 8 }
  ],
  "Steren Pro": [
    { id: "steren.baf-1595", name: "BAF-1595 (SPL 125)", category: "top", type: "point_source_single", spl: 125, weight: 21, verticalDispersion: 60, impedance: 8 }
  ],
  "Behringer": [
    { id: "behringer.b115d", name: "B115D (SPL 126)", category: "top", type: "point_source_single", spl: 126, weight: 17, verticalDispersion: 50, impedance: 8 },
    { id: "behringer.b1800xp", name: "B1800XP (SPL 129)", category: "sub", type: "subwoofer", spl: 129, weight: 35, verticalDispersion: 0, impedance: 8 }
  ]
};

export const MONITOR_MODELS: SpeakerBrand = {
  "L-Acoustics": [
    { id: "l-acoustics.x15-hiq", name: "X15 HiQ (SPL 138)", category: "top", type: "point_source_single", spl: 138, weight: 21, verticalDispersion: 40, impedance: 8 },
    { id: "l-acoustics.x12", name: "X12 (SPL 136)", category: "top", type: "point_source_single", spl: 136, weight: 20, verticalDispersion: 60, impedance: 8 },
    { id: "l-acoustics.kara-ii-side", name: "Kara II (Side) (SPL 142)", category: "top", type: "line_array_medium", spl: 142, weight: 26, verticalDispersion: 10, impedance: 8 }
  ],
  "d&b audiotechnik": [
    { id: "db-audiotechnik.m2", name: "M2 (SPL 143)", category: "top", type: "point_source_single", spl: 143, weight: 38, verticalDispersion: 45, impedance: 8 },
    { id: "db-audiotechnik.m4", name: "M4 (SPL 138)", category: "top", type: "point_source_single", spl: 138, weight: 20, verticalDispersion: 50, impedance: 8 },
    { id: "db-audiotechnik.max2", name: "MAX2 (SPL 135)", category: "top", type: "point_source_single", spl: 135, weight: 23, verticalDispersion: 75, impedance: 8 }
  ],
  "Meyer Sound": [
    { id: "meyer-sound.mjf-212a", name: "MJF-212A (SPL 139)", category: "top", type: "point_source_single", spl: 139, weight: 48, verticalDispersion: 50, impedance: 8 },
    { id: "meyer-sound.mjf-210", name: "MJF-210 (SPL 136)", category: "top", type: "point_source_single", spl: 136, weight: 30, verticalDispersion: 50, impedance: 8 },
    { id: "meyer-sound.um-1p", name: "UM-1P (SPL 133)", category: "top", type: "point_source_single", spl: 133, weight: 21, verticalDispersion: 45, impedance: 8 }
  ],
  "JBL Professional": [
    { id: "jbl.vtx-m22", name: "VTX M22 (SPL 138)", category: "top", type: "point_source_single", spl: 138, weight: 27, verticalDispersion: 60, impedance: 8 },
    { id: "jbl.vtx-m20", name: "VTX M20 (SPL 136)", category: "top", type: "point_source_single", spl: 136, weight: 23, verticalDispersion: 60, impedance: 8 },
    { id: "jbl.srx812p", name: "SRX812P (SPL 136)", category: "top", type: "point_source_single", spl: 136, weight: 26, verticalDispersion: 60, impedance: 8 }
  ],
  "RCF": [
    { id: "rcf.tt-25-cxa", name: "TT 25-CXA (SPL 133)", category: "top", type: "point_source_single", spl: 133, weight: 18, verticalDispersion: 60, impedance: 8 },
    { id: "rcf.nx-12-sma", name: "NX 12-SMA (SPL 129)", category: "top", type: "point_source_single", spl: 129, weight: 16, verticalDispersion: 60, impedance: 8 }
  ],
  "Yamaha": [
    { id: "yamaha.chr12m", name: "CHR12M (SPL 123)", category: "top", type: "point_source_single", spl: 123, weight: 16, verticalDispersion: 90, impedance: 8 },
    { id: "yamaha.dhr12m", name: "DHR12M (SPL 129)", category: "top", type: "point_source_single", spl: 129, weight: 18, verticalDispersion: 90, impedance: 8 }
  ],
  "Electro-Voice (EV)": [
    { id: "electro-voice.pxm-12mp", name: "PXM-12MP (SPL 129)", category: "top", type: "point_source_single", spl: 129, weight: 13, verticalDispersion: 90, impedance: 8 }
  ],
  "Clair Brothers": [
    { id: "clair-brothers.12am", name: "12AM (SPL 138)", category: "top", type: "point_source_single", spl: 138, weight: 32, verticalDispersion: 40, impedance: 8 }
  ]
};

// ============================================================================
// RESOLUCIÓN DE MODELOS DE ALTAVOZ — IDs ESTABLES (auditoría física 2026-10, HIGH)
// ============================================================================
//
// Antes cada módulo buscaba el modelo a su manera: `nombre.includes(m.name)`
// (systemEngine, splEngine, beamforming, adaptador unificado) o `m.name === nombre`
// (logística). Los nombres por defecto ('L-Acoustics K2', 'Kara') no contenían el
// sufijo "(SPL 147)" del catálogo y la logística comparaba "K2 (SPL 147)" con
// "L-Acoustics K2 (SPL 147)": nunca coincidían. Resultado: genérico 140/138/130 dB
// en silencio, torres fuera del beamforming (40 → 24 elementos) y pesos de fills
// y monitores inventados. Ahora hay UN resolvedor y un aviso explícito si falla.

export type SpeakerCatalog = 'speakers' | 'monitors' | 'all';
export type SpeakerMatchKind = 'id' | 'name' | 'normalized' | 'alias';

export interface SpeakerModelMatch {
  /** Id estable (`marca.modelo`). */
  id: string;
  /** Marca tal como aparece en el catálogo. */
  brand: string;
  model: SpeakerModel;
  /** Valor que guarda la UI: `${marca} ${nombre}` (formato de los proyectos guardados). */
  optionValue: string;
  /** Cómo se resolvió: id exacto, nombre exacto, nombre normalizado o alias documentado. */
  matchedBy: SpeakerMatchKind;
  /** Explicación del alias (solo si matchedBy === 'alias'). */
  aliasNote?: string;
}

/**
 * Alias documentados: nombres que no existen en el catálogo pero que la app guardó
 * en algún momento (compatibilidad con proyectos antiguos). Clave = nombre
 * normalizado (ver normalizeSpeakerKey); valor = id del catálogo + motivo.
 * Un alias siempre genera un aviso en los resultados (los datos son aproximados).
 */
export const SPEAKER_MODEL_ALIASES: Record<string, { id: string; note: string }> = {
  // App.tsx creaba torres nuevas con 'L-Acoustics Kara' (modelo predecesor de
  // Kara II, mismo formato 2×8" + 3"), que no está en el catálogo.
  'l acoustics kara': {
    id: 'l-acoustics.kara-ii',
    note: 'Kara no está en el catálogo; se usan los datos de su sucesor Kara II (mismo formato 2×8" + 3") como aproximación'
  }
};

/** Quita el sufijo "(SPL nnn)", pasa a minúsculas y deja solo letras/dígitos separados por un espacio. */
export const normalizeSpeakerKey = (raw: string): string =>
  raw
    .replace(/\s*\(SPL\s*[\d.]+\)\s*$/i, '')
    .toLowerCase()
    .replace(/&/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

interface CatalogEntry { id: string; brand: string; model: SpeakerModel; catalog: 'speakers' | 'monitors'; }

const buildCatalogIndex = (): CatalogEntry[] => {
  const out: CatalogEntry[] = [];
  const add = (brands: SpeakerBrand, catalog: 'speakers' | 'monitors') => {
    for (const [brand, models] of Object.entries(brands)) {
      for (const model of models) out.push({ id: model.id ?? `${brand}.${model.name}`, brand, model, catalog });
    }
  };
  add(SPEAKER_MODELS, 'speakers');
  add(MONITOR_MODELS, 'monitors');
  return out;
};

const CATALOG_INDEX: CatalogEntry[] = buildCatalogIndex();

const toMatch = (e: CatalogEntry, matchedBy: SpeakerMatchKind, aliasNote?: string): SpeakerModelMatch => ({
  id: e.id, brand: e.brand, model: e.model, optionValue: `${e.brand} ${e.model.name}`, matchedBy, aliasNote
});

/**
 * Resolvedor ÚNICO de modelos de altavoz. Orden:
 *  1. id exacto (sin distinguir mayúsculas): "l-acoustics.k2".
 *  2. nombre exacto sin distinguir mayúsculas: "L-Acoustics K2 (SPL 147)" (valor de la UI)
 *     o "K2 (SPL 147)".
 *  3. nombre normalizado (sin "(SPL nnn)", sin puntuación), dentro de la marca si el
 *     texto empieza por una marca conocida: "L-Acoustics K2" → K2. Si hay varios
 *     candidatos se desempata por `category`; si sigue ambiguo, no se resuelve.
 *  4. alias documentado (SPEAKER_MODEL_ALIASES).
 * Devuelve null si no hay coincidencia: el llamador debe avisar (collectSpeakerModelWarnings).
 */
export const findSpeakerModel = (
  raw: string | null | undefined,
  opts: { catalog?: SpeakerCatalog; category?: SpeakerModel['category'] } = {}
): SpeakerModelMatch | null => {
  if (!raw || typeof raw !== 'string') return null;
  const text = raw.trim();
  if (!text) return null;
  const catalog = opts.catalog ?? 'speakers';
  const entries = catalog === 'all' ? CATALOG_INDEX : CATALOG_INDEX.filter(e => e.catalog === catalog);
  const lower = text.toLowerCase();

  // 1. id exacto
  const byId = entries.find(e => e.id.toLowerCase() === lower);
  if (byId) return toMatch(byId, 'id');

  // 2. nombre exacto (con o sin marca)
  const byFull = entries.find(e => `${e.brand} ${e.model.name}`.toLowerCase() === lower);
  if (byFull) return toMatch(byFull, 'name');
  const byName = entries.filter(e => e.model.name.toLowerCase() === lower);
  if (byName.length === 1) return toMatch(byName[0], 'name');

  // 3. nombre normalizado, restringido a la marca si se reconoce el prefijo
  const brands = Array.from(new Set(entries.map(e => e.brand))).sort((a, b) => b.length - a.length);
  const brand = brands.find(b => lower.startsWith(b.toLowerCase() + ' '));
  const rest = brand ? text.slice(brand.length + 1) : text;
  const key = normalizeSpeakerKey(rest);
  let candidates = entries.filter(e => (!brand || e.brand === brand) && normalizeSpeakerKey(e.model.name) === key);
  if (candidates.length > 1 && opts.category) candidates = candidates.filter(e => e.model.category === opts.category);
  if (candidates.length === 1) return toMatch(candidates[0], 'normalized');

  // 4. alias documentado
  const alias = SPEAKER_MODEL_ALIASES[normalizeSpeakerKey(text)];
  if (alias) {
    const target = CATALOG_INDEX.find(e => e.id === alias.id);
    if (target) return toMatch(target, 'alias', alias.note);
  }
  return null;
};

/** Valor de la UI (`${marca} ${nombre}`) para un id del catálogo; devuelve el id si no existe. */
export const speakerOptionValue = (id: string): string => {
  const e = CATALOG_INDEX.find(x => x.id === id);
  return e ? `${e.brand} ${e.model.name}` : id;
};

/** Valor a mostrar en un <select>: el del modelo resuelto o, si no se resuelve, el texto guardado. */
export const speakerSelectValue = (raw: string | null | undefined, catalog: SpeakerCatalog = 'speakers'): string =>
  findSpeakerModel(raw, { catalog })?.optionValue ?? (raw || '');

/** Ids de los modelos por defecto de un proyecto nuevo. */
export const DEFAULT_SPEAKER_MODEL_IDS = {
  pa: 'l-acoustics.k2',
  sub: 'l-acoustics.ks28',
  frontFill: 'l-acoustics.kara-ii',
  outFill: 'l-acoustics.kara-ii',
  tower: 'l-acoustics.kara-ii',
  wedge: 'l-acoustics.x15-hiq',
  sidefill: 'l-acoustics.kara-ii-side'
} as const;

/** Valores por defecto en el formato que guarda la UI (siempre resuelven por nombre exacto). */
export const DEFAULT_SPEAKER_MODELS: Record<keyof typeof DEFAULT_SPEAKER_MODEL_IDS, string> = {
  pa: speakerOptionValue(DEFAULT_SPEAKER_MODEL_IDS.pa),
  sub: speakerOptionValue(DEFAULT_SPEAKER_MODEL_IDS.sub),
  frontFill: speakerOptionValue(DEFAULT_SPEAKER_MODEL_IDS.frontFill),
  outFill: speakerOptionValue(DEFAULT_SPEAKER_MODEL_IDS.outFill),
  tower: speakerOptionValue(DEFAULT_SPEAKER_MODEL_IDS.tower),
  wedge: speakerOptionValue(DEFAULT_SPEAKER_MODEL_IDS.wedge),
  sidefill: speakerOptionValue(DEFAULT_SPEAKER_MODEL_IDS.sidefill)
};

/**
 * Avisos de resolución de modelos del proyecto, para mostrarlos en los resultados.
 * Un modelo no encontrado ya no cae en silencio a un genérico: se informa qué se usó.
 */
export const collectSpeakerModelWarnings = (state: AppState): string[] => {
  const warnings: string[] = [];
  const check = (label: string, raw: string | undefined, fallback: string, catalog: SpeakerCatalog = 'speakers') => {
    const m = findSpeakerModel(raw, { catalog });
    if (!m) {
      warnings.push(`MODELO NO ENCONTRADO: ${label} «${raw ?? ''}» no está en el catálogo; ${fallback}. Resultados no fiables: elige un modelo de la lista.`);
    } else if (m.matchedBy === 'alias') {
      warnings.push(`MODELO POR ALIAS: ${label} «${raw}» se calcula como ${m.optionValue}. ${m.aliasNote}.`);
    }
  };
  check('PA principal', state.paModel, 'se usa un genérico de 140 dB y 50 kg por caja');
  if (state.subBoxCount > 0) check('Subwoofer', state.subModel, 'se usa un genérico de 135 dB y 60 kg por caja');
  if (state.frontFill?.enabled) check('Frontfill', state.frontFill.model, 'se usan valores genéricos (130 dB, 20 kg)');
  if (state.outFill?.enabled) check('Outfill', state.outFill.model, 'se usan valores genéricos (138 dB, 30 kg)');
  (state.towers || []).forEach(t =>
    check(`Torre "${t.id}"`, t.model, 'se usan valores genéricos (130 dB en la tabla de torres, 138 dB en la suma del sistema, 30 kg) y la torre queda fuera del mapa de cobertura')
  );
  if (state.monitorConfig?.wedges?.enabled) check('Monitores de piso', state.monitorConfig.wedges.model, 'se usa un peso genérico de 25 kg', 'monitors');
  if (state.monitorConfig?.sidefills?.enabled) check('Sidefills', state.monitorConfig.sidefills.model, 'se usa un peso genérico de 30 kg', 'monitors');
  return warnings;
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

// OBSOLETO desde la ronda 4 de la auditoría física (2026-10): el efecto suelo usa el
// coeficiente de onda esférica con la impedancia de Delany–Bazley por tipo de suelo
// (utils/physics/groundReflection.ts, GROUND_FLOW_RESISTIVITY). Se conserva solo como
// referencia histórica; ningún cálculo lo usa.
// Coeficiente de REFLECTIVIDAD del suelo (magnitud de presión, incidencia rasante).
// 1.0 = espejo perfecto, 0 = totalmente absorbente.
// Nota: la tabla anterior se llamaba GROUND_ABSORPTION pero contenía estos
// mismos valores de reflectividad, y el código los invertía (R = 1 - valor),
// dejando al concreto casi absorbente y a la multitud reflectante.
export const GROUND_REFLECTIVITY: Record<string, number> = {
  concrete: 0.95,
  wood: 0.80,
  carpet: 0.40,
  sand: 0.35,
  grass: 0.30,
  crowd: 0.20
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