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
 * NO sustituye la verificación de un rigger certificado con los datos del fabricante (DGUV V17/V18, BGV-C1, ANSI E1.6).
 *
 * Código puro (sin dependencias).
 */
export const RIGGING_WARN_PCT = 60;
export const RIGGING_CRITICAL_PCT = 80;
