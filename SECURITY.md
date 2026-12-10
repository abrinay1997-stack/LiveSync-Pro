# Política de seguridad — LiveSync Pro

## Cómo avisar de una vulnerabilidad

**No abras un issue público.** Usa el aviso privado de GitHub: pestaña **Security → Report a vulnerability** de este repositorio
(*Private vulnerability reporting*). Incluye qué encontraste, cómo reproducirlo y el impacto que ves. Respondemos en español o en inglés.
No hace falta que pruebes nada contra datos de otras personas: con una descripción y, si puedes, un caso mínimo basta.

Alcance: la aplicación (`livesyncpro.com`), el Worker de Cloudflare (`worker/`), el manual y la base de conocimiento. Fuera de alcance:
ataques de denegación de servicio, ingeniería social y pruebas físicas.

## Dónde van los secretos

- **Nunca en el repositorio** ni en el código del navegador (`VITE_*` es público). Se guardan como secretos de Cloudflare / GitHub
  (ver `docs/GUIA_VARIABLES_DESPLIEGUE.md`) y el servidor nunca los devuelve ni los escribe en registros.
- El repositorio es **público**: todo lo que se suba queda visible en el historial aunque se borre después. Si alguna vez se sube una
  clave por error, hay que **revocarla** en su proveedor de inmediato; borrarla del repo no basta.
- `.env.example` solo trae nombres de variables, nunca valores reales.

## Modelo de seguridad

El diseño, las decisiones y las auditorías están en `docs/SEGURIDAD.md`. Resumen: el servidor decide el acceso (el navegador nunca
escribe plan, rol ni equipo); toda acción que cambia datos exige sesión válida, propiedad, validación de entrada, límite de frecuencia y
bitácora; los pagos se confirman por webhook firmado e idempotente; la IA solo recibe las entradas del motor (sin nombres ni notas) y
propone cambios que el código valida y el usuario decide.

## Cambios que requieren revisión del dueño

`.github/CODEOWNERS` marca como sensibles `.github/`, `.claude/`, `CLAUDE.md`, `worker/src/`, `worker/scripts/` y `worker/migrations/`
(flujos con secretos, instrucciones de agentes y backend). Para que se cumpla hace falta activar en GitHub la regla de rama
*Require review from Code Owners* en `main` y en la rama de despliegue.
