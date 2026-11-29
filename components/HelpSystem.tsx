
import React from 'react';
import { MANUAL_URL, SCIENCE_URL } from '../lib/brand';
import { X, BookOpen, Zap, GraduationCap, HelpCircle, ChevronRight, Atom, LifeBuoy } from 'lucide-react';

export type HelpTopicKey = 
  | 'ENV_BASIC' | 'ENV_WIND' | 'ENV_HAAS' | 'ENV_DRIFT' | 'ENV_HUMIDITY'
  | 'SYS_MAIN' | 'SYS_SPLAY' | 'SYS_TARGETS'
  | 'DELAY_THEORY' | 'DELAY_GAIN'
  | 'RES_ALIGNMENT' | 'RES_EQ' | 'RES_PHYSICS' | 'RES_LOGISTICS'
  | 'RES_POWER_ALLEY' | 'RES_ARRAY_LIMIT' | 'RES_SUB_ALIGN' | 'RES_GROUND'
  | 'RES_CABLE' | 'RES_WEIGHT'
  // NEW KEYS
  | 'RES_PATCH' | 'RES_NETWORK' | 'RES_POWER_DIST' 
  | 'RES_REAR_REJECTION' | 'RES_SUB_SPL' | 'RES_ARRAY_MODE' | 'RES_FINGERPRINT'
  // EXPERT KEYS
  | 'RES_WST' | 'RES_OLSON' | 'RES_THERMAL' | 'RES_ROOM_MODES' | 'STAGE_MONITORS'
  // USER REQUESTED KEYS
  | 'FOH_DETAILS' | 'INFRA_POWER' | 'INFRA_NETWORK'
  // SYSTEM ANALYSIS KEY
  | 'RES_SYSTEM_ANALYSIS';

interface HelpContent {
  title: string;
  basic: string;
  advanced: string;
  proTip?: string;
}

export const HELP_DB: Record<HelpTopicKey, HelpContent> = {
  ENV_BASIC: {
    title: "Entorno Atmosférico",
    basic: "El sonido viaja a través del aire. Si el aire cambia (temperatura o humedad), el sonido cambia. Aquí defines las condiciones actuales para que la calculadora ajuste la velocidad y la ecualización necesaria.",
    advanced: "La velocidad del sonido (c) depende principalmente de la temperatura (c ≈ 331.3 + 0.6T). La humedad tiene un efecto menor en la velocidad pero es CRÍTICA para la absorción de altas frecuencias (Air Absorption Loss). La altitud afecta la presión atmosférica, alterando la densidad del aire y por tanto las curvas de atenuación ISO 9613-1.",
    proTip: "Mida siempre la temperatura en el FOH a la sombra. Un sensor al sol puede dar +5°C de error, desalineando tus delays por varios milisegundos."
  },
  ENV_HUMIDITY: {
    title: "Humedad Relativa",
    basic: "La humedad afecta qué tan lejos viajan los sonidos agudos. Aire muy seco = el sonido muere rápido. Aire húmedo = el sonido viaja mejor.",
    advanced: "Contrario a la intuición, el aire húmedo es menos denso que el seco (H2O pesa menos que N2/O2), pero la absorción molecular del oxígeno y nitrógeno se relaja con la humedad. En condiciones secas (<30%), la atenuación a 10kHz puede superar 1dB cada 30 metros.",
    proTip: "Si la humedad es baja (<40%), necesitarás usar High Shelving filters agresivos en las torres de delay o acercarlas físicamente."
  },
  ENV_WIND: {
    title: "Viento y Refracción",
    basic: "El viento puede 'doblar' el sonido hacia arriba o hacia abajo, y empujarlo. Si el viento viene hacia ti, el sonido podría pasar por encima de tu cabeza. Hay dos datos: la velocidad MEDIA (afecta al sonido y a los retardos) y la RÁFAGA de diseño (es la que empuja el array y decide si se puede volar).",
    advanced: "El gradiente de viento crea refracción. Viento en contra (Headwind) refracta el sonido hacia arriba (creando zonas de sombra). Viento a favor (Tailwind) lo refracta hacia el suelo. El vector de velocidad del viento también se suma/resta vectorialmente a la velocidad del sonido, aunque su impacto en el tiempo de llegada es menor comparado con la temperatura.",
    proTip: "En festivales outdoor, el viento es el mayor enemigo de la coherencia de fase en frecuencias altas. No intente corregir con EQ lo que el viento se lleva; es un fenómeno físico inestable."
  },
  ENV_HAAS: {
    title: "Efecto Haas (Precedencia)",
    basic: "Es un truco cerebral. Si el sonido de la torre de delay llega 'demasiado perfecto' (al mismo tiempo que el principal), el cerebro se confunde. Atrasamos la torre un poquito más (10-15ms) para que el cerebro crea que TODO el sonido viene del escenario.",
    advanced: "El Efecto de Precedencia establece que el sistema auditivo localiza la fuente basándose en el primer frente de onda que llega (0-1ms). Sonidos posteriores (hasta 30-40ms) se integran como 'volumen' y 'cuerpo' sin afectar la localización. Añadir 10-15ms sobre el tiempo matemático de vuelo asegura que el PA Principal llegue primero, manteniendo la imagen estéreo frontal.",
    proTip: "Start at 10ms. If echoes are perceived (drums usually), reduce to 5-7ms. For speeches/corporate, 5ms ensures maximum intelligibility."
  },
  ENV_DRIFT: {
    title: "Drift Térmico (Predicción)",
    basic: "El clima cambia de la tarde a la noche. Cuando hace frío, el sonido viaja más lento. Si ajustas el sistema a las 2pm y no corriges para las 9pm, las torres de delay sonarán tarde (eco).",
    advanced: "Δt = d * (1/c1 - 1/c2). Una caída de 10°C reduce la velocidad del sonido aprox. 6 m/s. En una torre a 100m, esto representa un drift de ~1.7ms. Esto es suficiente para causar comb filtering severo en la zona de transición o un eco discreto si el offset Haas ya era alto.",
    proTip: "Use esta herramienta para calcular el 'New Delay Time' antes del show principal sin tener que volver a disparar ruido rosa con público presente."
  },
  SYS_MAIN: {
    title: "Configuración del PA",
    basic: "Define qué tipo de sistema principal tienes. ¿Es un arreglo Line Array colgado? ¿Izquierda/Derecha o solo uno central?",
    advanced: "La longitud del arreglo (Line Length) determina la frecuencia de control vertical. Arreglos más largos controlan frecuencias más bajas. El modelo de altavoz define el SPL máximo teórico y la respuesta de fase nativa que debe alinearse con los subs y delays.",
  },
  SYS_SPLAY: {
    title: "Ángulos Inter-caja (Splay)",
    basic: "La curvatura de la banana. Si está muy recta (0°), dispara lejos como un láser. Si está muy curva, abre el sonido para cubrir a la gente cerca.",
    advanced: "Los ángulos determinan la cobertura vertical y la suma entre componentes. Ángulos pequeños (0-1°) crean suma coherente para tiro largo (Long Throw). Ángulos grandes desvinculan las fuentes para tiro corto. Un 'J-Shape' progresivo es estándar para mantener tonalidad consistente.",
    proTip: "Utilice los botones de 'Presets Rápidos' para poblar una configuración inicial estándar si no tiene los datos de predicción exactos."
  },
  
  // UPDATED TOPIC
  SYS_TARGETS: {
    title: "Guía de Objetivos: SPL y Distancias",
    basic: "REGLAS DE ORO:\n1. Posición FOH: Ubícate a 1.5 veces el ancho del escenario (triángulo equilátero). Mínimo 20m, Máximo 45m.\n2. SPL Objetivo: Corporativo (95dB), Concierto (100-102dB), Festival (105dB+).\n3. Distancias: No te pegues a la pared trasera.",
    advanced: "DISTANCIAS RECOMENDADAS:\n- PA a FOH: Ideal 30-40m. Si FOH < 20m, escucharás mucho 'overhead' del escenario y no el PA real. Si FOH > 50m, la pérdida de HF será drástica y mezclarás demasiado brillante.\n- PA a Subs: Idealmente 0m (Colgados detrás). Si van al piso, el offset físico crea pasillos de cancelación.\n- PA a Delays: La primera torre va donde la inteligibilidad cae (aprox 50-60m en sistemas grandes).",
    proTip: "Nunca ubiques el FOH a más de 50m sin monitores de campo cercano (Nearfields) de referencia. El retardo y la absorción de aire te harán tomar malas decisiones de mezcla."
  },

  DELAY_THEORY: {
    title: "Teoría de Torres de Delay",
    basic: "Las torres no son solo para 'sonar más fuerte'. Son para recuperar los agudos que el aire se comió y mantener el volumen constante hasta el final del público.",
    advanced: "El objetivo de una línea de delay es mantener la relación Señal/Ruido (S/N) alta sobre el ruido de la audiencia y extender el campo directo. Idealmente, una torre debe tomar el relevo cuando el PA principal cae al mismo nivel que el ruido ambiente o pierde inteligibilidad por reverberación.",
  },
  DELAY_GAIN: {
    title: "Gain Shading (Alineación de Nivel)",
    basic: "No pongas la torre al 100% de volumen. Debe mezclarse suavemente con el sonido que viene del escenario. Esta herramienta te dice cuánto bajarle.",
    advanced: "Para una transición imperceptible, el nivel de la torre debe ser solo 2-3dB superior al nivel del PA principal en el punto de escucha de la torre. Si la torre está demasiado fuerte, el efecto Haas colapsa y el público se gira hacia la torre. El 'Gain Trim' calculado sugiere la atenuación necesaria respecto al headroom máximo de la caja.",
  },
  RES_ALIGNMENT: {
    title: "Tabla de Alineación",
    basic: "Aquí están tus números mágicos. Pon estos tiempos de delay en tu procesador o consola digital.",
    advanced: "Los tiempos mostrados incluyen: Tiempo de Vuelo Geométrico + Offset Haas seleccionado. El SPL predicho es una estimación de campo libre y no considera suma constructiva/destructiva de fase en la zona de crossover electrónico, pero sí la suma energética.",
  },
  RES_EQ: {
    title: "Curvas de Corrección EQ",
    basic: "El aire actúa como un filtro que quita brillo. Estas gráficas te dicen cuánto 'Treble' o agudos debes subirle a cada torre para que suene igual que el escenario.",
    advanced: "Muestra la absorción atmosférica (ISO 9613-1) acumulada por distancia. Observe cómo las frecuencias superiores a 8kHz caen drásticamente. Use filtros High-Shelf o Compensación HF en los amplificadores para restaurar esta respuesta, pero tenga cuidado de no saturar los drivers de compresión.",
  },
  RES_PHYSICS: {
    title: "Análisis Físico",
    basic: "Resumen de salud del sistema. Muestra métricas avanzadas sobre cómo interactúa tu PA con el entorno y los Subwoofers.",
    advanced: "Incluye cálculos de velocidad del sonido en tiempo real, potencial SPL máximo teórico (sumando todas las cajas en fase) y la interacción con el suelo.",
  },
  RES_LOGISTICS: {
    title: "Logística y Crew",
    basic: "¿Cuántos camiones, cables y personas necesitas? Calculado en base al equipo que configuraste.",
    advanced: "Cálculos estimados basados en estándares de producción. El peso incluye cableado (Socapex/Multicore) y Bumpers. El personal (Crew) se escala según la complejidad (número de motores de rigging y volumen de carga).",
  },
  RES_POWER_ALLEY: {
    title: "Power Alley (Callejón de Potencia)",
    basic: "Es una línea invisible en el centro del público donde los bajos suenan MUCHO más fuerte. Ocurre porque estás exactamente a la misma distancia de los altavoces izquierdo y derecho.",
    advanced: "En el eje central geométrico entre L y R, la llegada de señal es perfectamente coherente en fase para todas las frecuencias, resultando en una suma de +6dB. A medida que te mueves lateralmente, la diferencia de tiempo crea cancelaciones (Comb Filtering), reduciendo drásticamente el nivel de subgraves fuera del centro.",
    proTip: "Para reducir este efecto y suavizar la cobertura de bajos, considere configuraciones de 'Gradient Subwoofer Array' o arcos de delay."
  },
  RES_ARRAY_LIMIT: {
    title: "Line Array Limit (Transición)",
    basic: "Es la distancia hasta donde tu arreglo lineal funciona 'bien' como una línea. Más allá de este punto, el sonido cae más rápido (se comporta como un altavoz normal).",
    advanced: "Marca la transición de Campo Cercano (Fresnel) a Campo Lejano (Fraunhofer). Dentro de esta distancia, el arreglo decae teóricamente a 3dB por duplicación de distancia (onda cilíndrica coherente). Más allá, decae a 6dB (onda esférica). Calculado aprox. como D = (H^2 * f) / 2c.",
  },
  RES_SUB_ALIGN: {
    title: "Sub Alignment (Alineación de Subs)",
    basic: "Alinear los Subbajos con el PA Principal. Si no están alineados, el golpe del bombo pierde fuerza o desaparece en ciertas zonas.",
    advanced: "Implica igualar el tiempo de llegada de la energía acústica de los Subs y el Main PA en la frecuencia de crossover. Un desalineamiento de media longitud de onda provoca cancelación total. Si el sistema detecta un desfase cercano a 180°, sugerirá invertir la polaridad (Ø) en lugar de añadir delays masivos.",
  },
  RES_GROUND: {
    title: "Efecto Suelo (Ground Bounce)",
    basic: "El suelo rebota el sonido. A veces ese rebote choca con el sonido directo y cancela ciertas frecuencias, quitando 'cuerpo' a las voces o guitarras.",
    advanced: "La interferencia entre el sonido directo y el reflejado en el suelo crea un filtro de peine (Comb Filter): p/p_directo = 1 + Q·(r1/r2)·e^(ik·Δr). La primera cancelación está cerca de F = c / (2·Δr) y su profundidad depende de r1/r2 y del coeficiente de reflexión de onda esférica Q (Chien–Soroka con la impedancia de Delany–Bazley del suelo, clases de Nord2000). Cuanto más cerca del PA, menos profunda: con la fuente a 6 m sobre hormigón, unos −11 dB a 5 m, −15 dB a 8 m y −17 dB a 10 m, y se acerca a la cancelación total al alejarse (hierba: −10, −13 y −14 dB). Un suelo duro refleja en fase (Q ≈ +1, sin inversión); los blandos (césped) reducen y desplazan los nulos. La fuente se coloca en el centro acústico del arreglo (la caja que apunta al oyente). Público y moqueta se modelan como estimación.",
  },
  RES_CABLE: {
    title: "Main Snake / Drive Lines",
    basic: "Son las 'venas' del sistema. Los cables principales que llevan la señal desde tu consola (FOH) hasta el escenario y los amplificadores.",
    advanced: "El cálculo asume longitudes estándar para Snake analógico o digital (CAT6/Fiber) considerando la distancia FOH + ancho de escenario + holgura (slack) para subida a amplificadores. Es crítico mantener estas líneas separadas de la corriente eléctrica para evitar ruido inducido.",
  },
  RES_WEIGHT: {
    title: "Peso Total (Total Weight)",
    basic: "El peso total aproximado que colgarás del techo o estructura. Incluye altavoces, bumpers (marcos de metal) y cables gordos.",
    advanced: "Estimación de carga estática para Rigging. Incluye el peso de las cajas (según modelo), Bumpers (Top Grid) y un estimado de cableado (Socapex/Multicore pesa aprox 0.5kg/m). No incluye carga dinámica de motores en movimiento. Verifique siempre con un ingeniero estructural.",
  },
  RES_PATCH: {
      title: "Patch & Routing Automático",
      basic: "Lista automática que te dice qué caja conectar a qué amplificador. Organiza tu sistema por zonas (Main L, Main R, Subs, Delays).",
      advanced: "El algoritmo distribuye la carga basándose en amplificadores estándar de 4 canales. Agrupa cajas en paralelo (máximo 3 por canal) para optimizar la impedancia de carga (2.7Ω - 4Ω) y el uso de recursos DSP. Genera etiquetas lógicas para el parcheo físico.",
      proTip: "Copie esta lista en la sección 'Notas' de su procesador Lake/Galaxy para tener referencia rápida en caso de fallas."
  },
  RES_NETWORK: {
      title: "Network Audio (Dante/AVB)",
      basic: "¿Aguantará mi cable de red? Calcula si estás saturando la conexión digital de audio.",
      advanced: "Calcula el ancho de banda (Mbps) = Fs * BitDepth * ChCount + Overhead de protocolo (aprox 20%). Advierte si el flujo supera los 100Mbps (Fast Ethernet) requiriendo Gigabit Switches. Es vital para evitar 'drops' de audio en sistemas grandes.",
      proTip: "Siempre use switches Gigabit Gestionados con QoS (Quality of Service) activado para priorizar los paquetes PTP (reloj)."
  },
  RES_POWER_DIST: {
      title: "Power Distro & Fases",
      basic: "Cálculo de consumo eléctrico. Te dice si necesitas un generador trifásico y cómo repartir los amplificadores para no quemar nada.",
      advanced: "Utiliza la Ley de Watt (P=IV) y factor de potencia (PFC) para estimar amperaje. Simula el balanceo de cargas en un sistema trifásico (L1/L2/L3) y calcula la corriente de retorno por el Neutro: suma vectorial de las fundamentales (desequilibrio) más la suma aritmética del 3.er armónico de las tres fases (IEC 60364-5-52 Anexo E; con carga equilibrada I_N = 3·I_3). Sin medida, el 3.er armónico se acota por el factor de potencia (h3 ≤ √(1 − PF²)); introduzca el valor medido si lo tiene. Con más del 33 % de 3.er armónico el neutro conduce más que las fases y fija la sección del feeder. Un Neutro sobrecargado es la causa #1 de fallas catastróficas por voltaje flotante.",
      proTip: "Mantenga el desbalance entre fases por debajo del 20% para minimizar la corriente en el neutro y reducir el 'hum' de inducción."
  },
  RES_REAR_REJECTION: {
      title: "Rechazo Trasero (Rear Rejection)",
      basic: "Cuánto silencio logras en el escenario detrás de los subwoofers. Vital para que el baterista no sufra y los micrófonos no se acoplen.",
      advanced: "Es la diferencia de SPL entre el frente y la parte trasera del arreglo. Arreglos Cardioides (CSA) logran típicamente 15dB de rechazo mediante cancelación de fase activa. Arreglos End-Fire logran 12-20dB dependiendo de la longitud de la línea.",
  },
  RES_SUB_SPL: {
      title: "Sub SPL Max (Theoretical)",
      basic: "El volumen máximo que tus bajos pueden dar si los pones todos juntos.",
      advanced: "Cálculo de suma coherente: SPL_Max_Unit + 20*log10(N). Asume acoplamiento perfecto en media esfera (Half-Space, suelo). No considera compresión de potencia térmica ni pérdidas por separación física excesiva.",
  },
  RES_ARRAY_MODE: {
      title: "Topología de Subgraves",
      basic: "La forma física en que colocas los bajos cambia cómo suenan.",
      advanced: "OMNI: Línea simple, máxima eficiencia al frente, mucho ruido atrás. CARDIOIDE (CSA): 2 frente / 1 atrás invertido. Cancela atrás, pierde un poco de impacto al frente. END-FIRE: Fila india. Máximo 'tiro' (throw) y rechazo trasero, pero requiere mucho espacio físico (profundidad).",
      proTip: "Use Cardioide para escenarios con micrófonos sensibles (Orquestas/Pop). Use End-Fire para EDM/DJs donde se necesita impacto a larga distancia."
  },
  RES_FINGERPRINT: {
      title: "Salud del Arreglo (Fingerprint)",
      basic: "Verifica si tu Line Array está bien curvado. Si abres mucho los ángulos, el sonido se rompe (huecos). Si los cierras mucho, se solapa (interferencia).",
      advanced: "Analiza la progresión de splay angles. Detecta 'Broken Line Source' (Splay > Dispersión nominal de la caja) que causa pérdida de HF. Detecta 'Over-Coupling' que causa filtrado de peine. Busca una progresión logarítmica suave (J-Shape) para cobertura uniforme.",
      proTip: "Mantenga los ángulos superiores cerrados (0-1°) para tiro largo y ábralos progresivamente para tiro corto (downfill)."
  },
  
  // --- NEW ADVANCED TOPICS ---
  RES_WST: {
      title: "Criterios WST & Grating Lobes",
      basic: "Wavefront Sculpture Technology. Es la física que hace que un Line Array funcione como una línea y no como muchas cajas sueltas. Si separas mucho las cajas, aparecen 'lóbulos fantasmas' que ensucian el sonido.",
      advanced: "Para acoplamiento coherente, la distancia entre centros acústicos debe ser < λ/2. Si se viola este principio (por splay excesivo), aparecen Grating Lobes (lóbulos espurios) verticales, enviando energía al techo o al suelo en lugar del público. El análisis WST advierte la frecuencia donde esto ocurre.",
      proTip: "Si tiene Grating Lobes por debajo de 8kHz, cierre los ángulos entre cajas o añada 'downfills' dedicados en lugar de abrir el main array."
  },
  RES_OLSON: {
      title: "Cobertura Vertical HF (arreglo curvo)",
      basic: "En un line array curvo cada caja cubre su propio sector vertical. Si ninguna caja apunta al punto objetivo, ese punto recibe menos agudos que el resto del público.",
      advanced: "Para cada caja se calcula el ángulo entre su eje (splay acumulado, caja superior horizontal) y la dirección caja→oyente, y su atenuación con la directividad de una línea isofásica de altura h (Olson: R = sin(x)/x, x = (π·h/λ)·sin Δ), promediada en 1/3 de octava a 8 kHz. Se informa la pérdida de la caja mejor apuntada: es una estimación y una cota superior (las cajas vecinas suman). >6 dB indica que ninguna caja apunta al objetivo. Antes se aplicaba el sinc de una línea recta de N·h, que no vale para un arreglo curvo (Ureda, JAES 2004).",
  },
  RES_THERMAL: {
      title: "Dinámica Térmica (Power Compression)",
      basic: "Cuando los altavoces se calientan, suenan más despacio. Después de 2 horas de show a todo volumen, puedes perder hasta 3dB de potencia sin mover el fader.",
      advanced: "El calor aumenta la resistencia eléctrica de la bobina de voz (Cobre/Aluminio), reduciendo la eficiencia (Power Compression). El modelo exponencial simula este calentamiento basándose en la constante de tiempo térmica del driver. También calcula la 'Corriente de Irrupción' (Inrush) al encender los amplificadores.",
      proTip: "No intente compensar la compresión térmica subiendo el volumen; solo generará más calor y riesgo de quemar la bobina. Acepte la pérdida o añada más cajas para tener más headroom."
  },
  RES_ROOM_MODES: {
      title: "Modos Propios (Room Modes)",
      basic: "Todas las salas cerradas tienen notas que 'retumban' más que otras. Estas son frecuencias donde la longitud de onda cabe exactamente en la sala, creando ondas estacionarias.",
      advanced: "Calcula los modos Axiales, Tangenciales y Oblicuos basados en las dimensiones L/W/H. Las coincidencias entre la frecuencia de Crossover y un Modo Axial fuerte causarán una respuesta de graves muy desigual (picos y valles) en toda la sala.",
      proTip: "Si su crossover coincide con un modo, mueva la frecuencia de corte +/- 5Hz para evitar excitar la resonancia."
  },
  STAGE_MONITORS: {
      title: "Monitores y Escenario",
      basic: "Gestión de escuchas para los músicos. Wedges (pisos) para rock, IEMs (In-Ears) para pop/corporativo, Sidefills para cobertura general del escenario.",
      advanced: "Define la cantidad de mezclas y el tipo de transductores. Los Sidefills suelen requerir delays de alineación con el PA principal para evitar ecos en el escenario. El cálculo de consumo eléctrico incluye estos sistemas.",
  },

  FOH_DETAILS: {
      title: "Control FOH & Drive System",
      basic: "El cerebro del sistema. Define cómo llega la señal desde la mezcla hasta los amplificadores y qué seguridad (redundancia) tienes si algo falla.",
      advanced: "DRIVE PROCESSOR: Matriz de gestión (Lake/Galaxy) que realiza EQ/Delay global. Actúa como buffer de seguridad entre consolas invitadas y el PA. MODO OPERATIVO: Define la redundancia. 'Main+Backup' usa dos consolas en espejo. 'Split' separa FOH y Monitores. TRANSPORTE: Fibra Óptica es estándar para >100m e inmune a EMI. CAT6 (Ethernet) está limitado a 100m.",
      proTip: "En festivales, siempre use una consola 'Master' o Drive Rack para recibir a las consolas invitadas. Nunca conecte una consola invitada directo a los amplificadores."
  },

  INFRA_POWER: {
      title: "Electricidad y Factor de Potencia",
      basic: "La calidad de la energía define la calidad del bajo. Cables delgados o voltajes bajos hacen que el sistema suene 'débil' y los amplificadores se calienten.",
      advanced: "VOLTAJE: 208V/240V es más eficiente que 120V (requiere la mitad de amperaje). PFC (Power Factor Correction): Amplificadores modernos consumen corriente de forma constante (PF > 0.95), reduciendo picos. CABLE GAUGE: Cables largos añaden resistencia (Ohms). Si la resistencia del cable se acerca a la impedancia del altavoz (4Ω), el Damping Factor cae, perdiendo control del cono (bajo 'bofo').",
      proTip: "Para Subwoofers a más de 30m, use cable 8 AWG o 4 AWG. El 12 AWG estándar causará pérdida de presión (SPL) notable."
  },

  INFRA_NETWORK: {
      title: "Protocolos de Red (Dante/AVB)",
      basic: "Dante y AVB son idiomas digitales. Ambos llevan audio por cable de red, pero no se entienden entre sí. Elige el que usen tus equipos.",
      advanced: "PROTOCOLO: Dante (Layer 3) usa IP estándar, es flexible pero requiere configuración de switches. AVB/Milan (Layer 2) reserva ancho de banda por hardware, es determinista y robusto pero requiere switches certificados (Avnu). SAMPLE RATE: 96kHz ofrece menos latencia y mejor calidad, pero consume el doble de ancho de banda que 48kHz.",
      proTip: "Nunca mezcle tráfico de Audio con tráfico de Iluminación (ArtNet) o Wi-Fi público en la misma VLAN. Use switches separados o VLANs estrictas."
  },

  RES_SYSTEM_ANALYSIS: {
      title: "Análisis del Sistema PA",
      basic: "Análisis unificado que evalúa todo el sistema: PA Principal, Subwoofers y Fills trabajando juntos. Muestra métricas SPL integradas, coherencia de fase, timing y advertencias consolidadas para ayudarte a optimizar el sistema completo.",
      advanced: "MÉTRICAS SPL INTEGRADAS: Calcula la suma científica de todas las fuentes: SPL_total = 10*log10(Σ10^(SPLn/10)). Incluye PA Principal + Subwoofers + Fills.\n\nCOHERENCIA: Mide qué tan bien se alinean las fases entre fuentes en la frecuencia de crossover. Valores >0.8 indican buena suma.\n\nTIMING: Verifica que todas las fuentes lleguen al público en el orden correcto (PA antes que Delays) con el margen Haas configurado.\n\nUNIFORMIDAD: Evalúa la variación de SPL en el área de cobertura. ±3dB = Excelente, ±6dB = Aceptable, >10dB = Revisar.",
      proTip: "El Score Global pondera todas las métricas. Priorice resolver advertencias de Timing primero (afectan la inteligibilidad), luego Coherencia (afecta el cuerpo del sonido) y finalmente SPL (afecta el nivel pero no la calidad)."
  }
};

export const HelpTrigger = ({ topic, onOpen, className = "" }: { topic: HelpTopicKey, onOpen: (t: HelpTopicKey) => void, className?: string }) => (
  <button 
    onClick={(e) => { e.stopPropagation(); onOpen(topic); }}
    className={`group flex items-center justify-center w-5 h-5 rounded-full bg-white/10 hover:bg-cyan-500 hover:text-black text-slate-400 transition-all ${className}`}
    title="Información"
  >
    <HelpCircle size={12} />
  </button>
);

export const HelpModal = ({
  isOpen,
  onClose,
  topicKey,
  onOpenScientificRef
}: {
  isOpen: boolean;
  onClose: () => void;
  topicKey: HelpTopicKey | null;
  onOpenScientificRef?: () => void;
}) => {
  if (!isOpen || !topicKey) return null;

  const content = HELP_DB[topicKey];
  if (!content) return null;

  return (
    <div className="fixed inset-0 z-[100] flex justify-end pointer-events-none">
      {/* Backdrop */}
      <div 
        className="absolute inset-0 bg-black/60 backdrop-blur-sm transition-opacity pointer-events-auto" 
        onClick={onClose}
      />

      {/* Slide-over Panel */}
      <div className="relative w-full max-w-md h-full bg-slate-950/90 border-l border-white/10 shadow-2xl transform transition-transform pointer-events-auto flex flex-col overflow-hidden">
        {/* Header */}
        <div className="p-6 border-b border-white/10 bg-white/5 flex justify-between items-start">
          <div className="flex items-center gap-3">
             <div className="bg-cyan-500/20 p-2 rounded-xl text-cyan-400">
                <BookOpen size={24} />
             </div>
             <div>
               <h2 className="text-xl font-bold text-white">{content.title}</h2>
               <p className="text-xs text-slate-400 uppercase tracking-wider font-medium mt-1">Base de Conocimiento</p>
             </div>
          </div>
          <button 
            onClick={onClose}
            className="text-slate-400 hover:text-white hover:bg-white/10 p-2 rounded-full transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-8 custom-scrollbar">
           
           {/* Basic Section */}
           <div className="space-y-3 animate-in fade-in slide-in-from-right-4 duration-500 delay-100">
              <div className="flex items-center gap-2 text-emerald-400 font-bold uppercase text-xs tracking-widest">
                 <GraduationCap size={16} /> Concepto Básico
              </div>
              <p className="text-slate-300 leading-relaxed text-sm bg-emerald-500/5 border border-emerald-500/10 p-4 rounded-2xl whitespace-pre-line">
                {content.basic}
              </p>
           </div>

           {/* Advanced Section */}
           <div className="space-y-3 animate-in fade-in slide-in-from-right-4 duration-500 delay-200">
              <div className="flex items-center gap-2 text-purple-400 font-bold uppercase text-xs tracking-widest">
                 <Zap size={16} /> Ingeniería Avanzada
              </div>
              <p className="text-slate-400 leading-relaxed text-sm border-l-2 border-purple-500/30 pl-4 whitespace-pre-line">
                {content.advanced}
              </p>
           </div>

           {/* Pro Tip */}
           {content.proTip && (
             <div className="mt-6 bg-cyan-500/10 border border-cyan-500/20 p-5 rounded-2xl animate-in fade-in slide-in-from-bottom-4 duration-500 delay-300">
                <div className="flex items-center gap-2 text-cyan-300 font-bold text-xs uppercase tracking-widest mb-2">
                   <ChevronRight size={14} className="bg-cyan-500 text-black rounded-full p-0.5"/> Pro Tip
                </div>
                <p className="text-cyan-100/80 text-sm italic font-medium">
                   "{content.proTip}"
                </p>
             </div>
           )}

        </div>

        {/* Footer */}
        <div className="p-4 border-t border-white/10 bg-black/20">
          {/* Scientific Reference Button */}
          {onOpenScientificRef && (
            <button
              onClick={() => {
                onOpenScientificRef();
                onClose();
              }}
              className="w-full mb-3 flex items-center justify-center gap-2 px-4 py-3 bg-gradient-to-r from-purple-500/20 to-cyan-500/20 hover:from-purple-500/30 hover:to-cyan-500/30 border border-purple-500/30 hover:border-purple-500/50 rounded-xl text-purple-300 hover:text-purple-200 transition-all group"
            >
              <Atom size={18} className="group-hover:rotate-180 transition-transform duration-500" />
              <span className="text-sm font-bold uppercase tracking-wider">
                Referencias Científicas
              </span>
              <ChevronRight size={16} className="group-hover:translate-x-1 transition-transform" />
            </button>
          )}

          {/* Manual y base científica (plataforma unificada: /manual/ y /ciencia/) */}
          <div className="grid grid-cols-2 gap-3 mb-3">
            <a
              href={MANUAL_URL}
              target="_blank"
              rel="noopener"
              className="flex items-center justify-center gap-2 px-3 py-3 bg-white/5 hover:bg-white/10 border border-white/10 hover:border-cyan-500/40 rounded-xl text-slate-300 hover:text-white transition-all"
            >
              <BookOpen size={16} />
              <span className="text-xs font-bold uppercase tracking-wider">Manual</span>
            </a>
            <a
              href={SCIENCE_URL}
              target="_blank"
              rel="noopener"
              className="flex items-center justify-center gap-2 px-3 py-3 bg-white/5 hover:bg-white/10 border border-white/10 hover:border-purple-500/40 rounded-xl text-slate-300 hover:text-white transition-all"
            >
              <Atom size={16} />
              <span className="text-xs font-bold uppercase tracking-wider">Ciencia</span>
            </a>
          </div>

          {/* Support Button */}
          <button
            onClick={() => {
              window.open('https://support.livesyncpro.com/', '_blank', 'noopener,noreferrer');
            }}
            className="w-full mb-3 flex items-center justify-center gap-2 px-4 py-3 bg-gradient-to-r from-emerald-500/20 to-blue-500/20 hover:from-emerald-500/30 hover:to-blue-500/30 border border-emerald-500/30 hover:border-emerald-500/50 rounded-xl text-emerald-300 hover:text-emerald-200 transition-all group"
          >
            <LifeBuoy size={18} className="group-hover:rotate-12 group-hover:scale-110 transition-transform duration-500" />
            <span className="text-sm font-bold uppercase tracking-wider">
              Soporte
            </span>
            <ChevronRight size={16} className="group-hover:translate-x-1 transition-transform" />
          </button>

          <p className="text-[10px] text-slate-600 text-center">LiveSync Pro by. Bukoflow LLC</p>
        </div>
      </div>
    </div>
  );
};