/**
 * Umbrales de seguridad compartidos por el motor, las reglas del inventario y los textos de la interfaz.
 *
 * RIGGING — uso de la capacidad por punto (carga por punto incluido el factor dinámico y el viento, frente al SWL/WLL que
 * declara el usuario): verde < 60 %, advertencia 60–80 %, crítico > 80 % («NO VOLAR»).
 *
 * Decisión técnica del 2026-11-29 (hallazgo H-05): hasta entonces el manual decía 60/80 % y el motor aplicaba 75/90 %, de modo
 * que entre el 80 % y el 90 % el manual decía «no volar» y la aplicación mostraba una simple advertencia. Se adopta el criterio
 * MÁS PRUDENTE (60/80 %, el del manual) por tres motivos: (1) el SWL ya contiene el coeficiente de seguridad contra la rotura y el
 * motor ya aplica el factor dinámico, de modo que pasar del 80 % deja menos del 20 % de reserva para lo que la estimación no
 * modela (reparto desigual real entre puntos, ángulos de eslinga, desgaste, cargas auxiliares); (2) es el margen habitual de
 * operación en rigging de espectáculos; (3) un falso «CRÍTICO» cuesta una revisión; un falso «seguro», una caída. La estimación
 * NO sustituye la verificación de un rigger certificado con los datos del fabricante. Los porcentajes 60/80 son un CRITERIO DE LIVESYNC
 * (política de margen), NO un valor fijado por una norma: la referencia que SÍ existe es la DGUV Información 215-313
 * (antes BGI 810-3, «Lasten über Personen»), leída el 10-dic-2026 en su copia de archivo de la edición 03/2017 (marcada como sustituida: falta
 * contrastarla con la edición vigente): §1.4 da como valor orientativo (Richtwert) un recargo dinámico de AL MENOS el 20 % para cargas en
 * movimiento (el motor aplica 1.25); §2.1 (Tabla 1, Tabla 2b y §2.1.2) limita a LA MITAD de la carga de trabajo del fabricante (coeficiente de
 * seguridad duplicado) los medios de enganche —eslingas, cadenas, grilletes y demás elementos metálicos del tren de carga— cuando hay personas
 * debajo. Ninguna parte de ese texto fija 60 %, 75 %, 80 % ni 90 %: esos porcentajes son nuestros. Un PA sobre público es carga sobre personas,
 * así que el criterio de esa norma (50 % del WLL del medio de enganche) es MÁS estricto que el 80 % «crítico» de la app; queda pendiente un
 * perfil «carga sobre personas» (no se aplica solo porque `riggingCapPerPoint` es la capacidad declarada del punto, que puede ser un motor
 * —con sus propias reglas— y no un medio de enganche). *
 * Código puro (sin dependencias).
 */
export const RIGGING_WARN_PCT = 60;
export const RIGGING_CRITICAL_PCT = 80;

/**
 * VIENTO — dos magnitudes distintas (auditoría independiente 29-nov, F2):
 *  - `windSpeed` = velocidad MEDIA (m/s). Es la que corrige el tiempo de vuelo del sonido (c_eff = c + v·û) y los avisos de
 *    refracción: con una ráfaga el retardo de una torre a 60 m cambia ≈ 3.5 ms (el periodo de 1 kHz es 1 ms).
 *  - `windGustMs` = ráfaga de diseño (m/s) a la altura del array. Es la que carga el rigging (EN 1991-1-4, presión de pico) y la
 *    que se compara con los límites operativos de viento. 0 / ausente = sin dato: se usa la media como ráfaga (comportamiento anterior).
 * La ráfaga efectiva nunca es menor que la media. Código puro.
 */
export const designWindGustMs = (s: { windSpeed?: unknown; windGustMs?: unknown }): number => {
  const pos = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
  return Math.max(pos(s.windSpeed), pos(s.windGustMs));
};
