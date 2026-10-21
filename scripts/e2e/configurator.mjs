/**
 * E2E del configurador asistido en un navegador real (Chromium) contra el servidor local de worker/scripts/e2e-server.ts
 * (Worker real + SPA compilada + IA SIMULADA). Recorre: crear proyecto en dos pasos → elegir método → asistente guiado
 * (propuestas de la IA, rechazos del validador, aplicar) → calcular → panel de hallazgos → deshacer → configuración
 * manual intacta → Ingeniero IA sin selector de modelo. Guarda capturas y un registro JSON de lo observado.
 *
 *   npm run build && npx tsx worker/scripts/e2e-server.ts --port 8811 &
 *   node scripts/e2e/configurator.mjs [--base http://localhost:8811] [--out docs/auditorias/2026-10-configurador/e2e]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let chromium;
for (const p of ['playwright', '/opt/node22/lib/node_modules/playwright', '/opt/node-tools/node_modules/playwright']) {
  try { ({ chromium } = require(p)); break; } catch { /* siguiente */ }
}
if (!chromium) throw new Error('Playwright no está instalado');

const arg = (n, d) => { const i = process.argv.indexOf(n); return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : d; };
const BASE = arg('--base', 'http://localhost:8811');
const OUT = resolve(arg('--out', 'docs/auditorias/2026-10-configurador/e2e'));
mkdirSync(OUT, { recursive: true });

const steps = [];
const log = (name, ok, detail = '') => { steps.push({ name, ok, detail }); console.log(`${ok ? '✅' : '❌'} ${name}${detail ? ' — ' + detail : ''}`); };
const browser = await chromium.launch({ args: ['--no-sandbox'] });
const context = await browser.newContext({ viewport: { width: 1360, height: 900 } });
const page = await context.newPage();
const consoleErrors = [];
page.on('console', (m) => { if (m.type() === 'error' && !/Content Security Policy|csp-report|Failed to load resource/i.test(m.text())) consoleErrors.push(m.text().slice(0, 200)); });
page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + String(e).slice(0, 200)));
const shot = async (n) => { await page.waitForTimeout(450); await page.screenshot({ path: join(OUT, `${n}.png`) }); };
const visible = async (name, locator, timeout = 15000) => {
  try {
    await locator.first().waitFor({ state: 'visible', timeout });
    log(name, true);
    return true;
  } catch (e) {
    log(name, false, String(e.message).split('\n')[0]);
    await shot('fallo-' + name.replace(/\W+/g, '_').slice(0, 40));
    return false;
  }
};
const serverLog = async () => (await fetch(`${BASE}/__e2e/log`)).json();
const sql = async (q) => (await fetch(`${BASE}/__e2e/sql?q=${encodeURIComponent(q)}`)).json();

async function recorrido() {
  const callsBefore = (await serverLog()).calls.length;
  await page.goto(`${BASE}/__e2e/login`);
  await page.waitForLoadState('networkidle');
  await visible('Project Hub visible tras iniciar sesión', page.getByRole('button', { name: 'Nuevo Proyecto' }));
  await shot('01-hub');

  // 1. Creación en dos pasos
  await page.getByRole('button', { name: 'Nuevo Proyecto' }).click();
  await page.getByPlaceholder('Ej: Live Nation').fill('Productora Demo');
  await page.getByPlaceholder('Ej: Festival Estéreo Picnic 2025').fill('Festival de prueba E2E');
  await shot('02-modal-cliente-nombre');
  await page.getByRole('button', { name: /Crear y continuar/ }).click();
  await visible('Paso 2: elegir método (con IA)', page.getByRole('dialog').getByRole('heading', { name: /Configurar con asistencia de IA/ }));
  await visible('Paso 2: opción manual disponible', page.getByRole('dialog').getByRole('heading', { name: /Configurar manualmente/ }));
  await shot('03-eleccion-metodo');

  // 2. Asistente guiado con IA: una pregunta por pantalla
  await page.getByRole('dialog').getByRole('button', { name: /Configurar con asistencia de IA/ }).click();
  await visible('Pantalla 1: «Cuéntame tu evento»', page.getByRole('heading', { name: 'Cuéntame tu evento' }));
  await shot('04-cuentame-tu-evento');
  const wiz = () => page.getByRole('dialog').last();
  const bar = () => page.getByRole('progressbar').getAttribute('aria-valuenow').then(Number);
  log('La barra de porcentaje parte de 0 %', (await bar()) === 0);
  await page.getByLabel('Describe tu evento').fill('Festival al aire libre para unas 5.000 personas');
  await page.getByRole('button', { name: /Pedir sugerencias/ }).click();
  await visible('Pantalla de sugerencias: «Esto es lo que entendí»', page.getByRole('heading', { name: 'Esto es lo que entendí' }));
  await visible('El resumen de la IA se muestra', page.getByText(/Festival al aire libre para unas 5.000 personas: propongo/));
  await shot('05-sugerencias');
  const checks = await page.getByRole('checkbox', { name: /^Usar:/ }).evaluateAll((els) => els.map((e) => `${e.getAttribute('aria-label')}=${e.getAttribute('aria-checked')}`));
  log('Las sugerencias vienen marcadas salvo las de seguridad', checks.some((c) => /SPL Objetivo.*true/.test(c)) && checks.some((c) => /Capacidad.*false/.test(c)), checks.join(' | '));

  // Rechazos del validador (el servidor decide, no el modelo)
  const rejectedSummary = page.getByText(/sugerencia\(s\) descartada\(s\) por la validación/);
  await rejectedSummary.scrollIntoViewIfNeeded();
  await rejectedSummary.click();
  const rejText = await page.locator('details', { hasText: 'descartada(s)' }).innerText();
  log('El validador rechazó el rango imposible (fohDistance 9999)', /fohDistance/.test(rejText), rejText.split('\n').find((l) => /fohDistance/.test(l)) ?? '');
  log('El validador rechazó el campo inexistente (subscription_status)', /subscription_status/.test(rejText), rejText.split('\n').find((l) => /subscription_status/.test(l)) ?? '');
  await shot('06-rechazos');
  const body1 = await page.locator('body').innerText();
  log('Pregunta de la IA mostrada', /¿Qué modelo de PA se va a usar\?/.test(body1));
  log('Sin nombres de proveedor en la interfaz', !/(Anthropic|OpenAI|Claude|Muse|Llama|Meta )/.test(body1));
  const l1 = await serverLog();
  const newCalls = l1.calls.slice(callsBefore);
  log('Una sola llamada al proveedor único en modo configuración (sin duplicados)', newCalls.length === 1 && newCalls[0].kind === 'configure/prefill', JSON.stringify(newCalls.map((c) => c.kind)));
  log('Ninguna llamada a proveedores desactivados (Anthropic/OpenAI)', !l1.calls.some((c) => c.kind === 'PROHIBIDO'));

  // Usar las sugerencias marcadas
  await page.getByRole('button', { name: /^Usar \d+ sugerencia/ }).click();
  await visible('Pregunta: «¿Qué tipo de evento es?»', page.getByRole('heading', { name: '¿Qué tipo de evento es?' }));
  await shot('07-pregunta-evento');
  const pctAfterSuggestions = await bar();
  log('La barra de porcentaje avanza', pctAfterSuggestions > 0, `${pctAfterSuggestions} %`);
  log('Una sola pregunta visible por pantalla', (await wiz().getByRole('heading').count()) === 1);

  // Recorrer las preguntas básicas con «Continuar» y Enter hasta el filtro «¿Quieres afinar…?»
  const seen = [];
  for (let i = 0; i < 20; i++) {
    const h = await wiz().getByRole('heading').first().innerText();
    seen.push(h);
    if (/afinar más detalles/.test(h)) break;
    if (i === 3) await shot('08-pregunta-numerica');
    if (/¿Cuántas cajas por lado\?/.test(h)) {
      await shot('09-pregunta-cajas');
      await page.getByRole('button', { name: /Calcular con el motor/ }).click();
      await visible('El motor calcula el mínimo de cajas', page.getByText(/El mínimo que cumple/), 90000);
      await shot('10-cajas-motor');
    }
    // Enter continúa (primer elemento enfocable): se usa el botón en las pantallas donde Enter no aplica
    await page.getByRole('button', { name: 'Continuar' }).click();
    await page.waitForTimeout(120);
  }
  log('El camino básico es corto (≤ 14 preguntas)', seen.length <= 14, seen.join(' › '));
  await visible('Filtro: «¿Quieres afinar más detalles?»', page.getByRole('heading', { name: '¿Quieres afinar más detalles?' }));
  await shot('11-afinar');
  log('El filtro ofrece revisar ya o afinar', (await page.getByRole('button', { name: 'Revisar y aplicar' }).count()) === 1 && (await page.getByRole('button', { name: 'Afinar más detalles' }).count()) === 1);
  // Afinar: una pregunta opcional de detalle y volver
  await page.getByRole('button', { name: 'Afinar más detalles' }).click();
  await visible('Pregunta de detalle opcional con «Omitir»', page.getByRole('button', { name: 'Omitir' }));
  await shot('12-detalle-opcional');
  for (let i = 0; i < 12; i++) {
    if (await page.getByRole('heading', { name: 'Revisemos los cambios' }).count()) break;
    const omit = page.getByRole('button', { name: 'Omitir' });
    if (await omit.count()) await omit.click();
    else await page.getByRole('button', { name: 'Continuar' }).click();
    await page.waitForTimeout(120);
  }
  await visible('Revisión: «Revisemos los cambios»', page.getByRole('heading', { name: 'Revisemos los cambios' }));
  await shot('13-revision');
  const body2 = await page.locator('body').innerText();
  log('La revisión resume los cambios (antes → después) con la marca de la IA', /→/.test(body2) && /sugerido por la IA/.test(body2));
  await page.getByRole('button', { name: /Comprobar con el motor/ }).click();
  await page.waitForFunction(() => /resultado del motor/i.test(document.body.innerText), null, { timeout: 120000 });
  await page.waitForTimeout(400);
  await shot('14-revision-motor');
  const motorText = await page.locator('body').innerText();
  log('El motor real calcula antes → después (margen, STI, rigging…)', /Margen sobre el objetivo/i.test(motorText) && /STI/.test(motorText) && /Rigging/i.test(motorText));
  log('Se muestra el progreso real con duraciones', /Cálculo completado/.test(motorText) && /\d+ ms/.test(motorText));
  // Si hay datos de seguridad modificados, se pide confirmación
  const ack = page.getByRole('checkbox', { name: /Confirmo que los verifiqué/ });
  if (await ack.count()) await ack.check();
  await page.getByRole('button', { name: /^Aplicar \d+ cambio/ }).click();
  await visible('Pantalla final «Listo»', page.getByRole('heading', { name: 'Listo' }));
  await shot('15-listo');
  log('La barra llega al 100 %', (await bar()) === 100);
  const runs = await sql('select count(*) as n from config_runs');
  log('El registro de la ejecución se guardó en D1', Number(runs?.[0]?.n) >= 1, `config_runs=${runs?.[0]?.n}`);
  const usage = await sql("select count(*) as n, coalesce(sum(cost_micro_usd),0) as micro, coalesce(sum(pending),0) as pending from ai_usage");
  log('El gasto de IA quedó registrado y sin reservas colgadas', Number(usage?.[0]?.n) >= 1 && Number(usage?.[0]?.pending) === 0, JSON.stringify(usage?.[0]));

  // 3. Calcular y panel de hallazgos con el cambio del asistente
  await page.getByRole('button', { name: /Calcular el sistema/ }).click();
  await visible('Vista de resultados con el panel «Hallazgos y pruebas»', page.getByRole('region', { name: 'Hallazgos y pruebas' }), 120000);
  await page.waitForTimeout(1500);
  await shot('11-resultados-hallazgos');
  const panel = page.getByRole('region', { name: 'Hallazgos y pruebas' });
  const panelText = await panel.innerText();
  log('El panel separa críticos / avisos / recomendaciones', /Críticos/.test(panelText) && /Avisos/.test(panelText) && /Recomendaciones/.test(panelText));
  await panel.getByRole('button', { name: /Pruebas/ }).click();
  const testsText = await panel.innerText();
  log('Las pruebas de coherencia se ejecutan sobre el resultado real', /superadas/.test(testsText) && /0 fallidas/.test(testsText), (testsText.match(/\d+ superadas, \d+ fallidas, \d+ no concluyentes/) ?? [''])[0]);
  await shot('12-pruebas');
  await panel.getByRole('button', { name: /Cambios/ }).click();
  const changesText = await panel.innerText();
  log('El historial muestra el cambio aplicado por el asistente (antes → después)', /targetSPL: 105 → 102/.test(changesText) && /wizard|ai|IA/i.test(changesText), (changesText.match(/targetSPL[^\n]*/) ?? [''])[0]);
  await shot('13-cambios');
  await panel.getByRole('button', { name: /Deshacer/ }).first().click();
  await page.waitForTimeout(600);
  const afterUndo = await panel.innerText();
  log('Deshacer marca el conjunto como deshecho y registra la reversión', /\(deshecho\)/.test(afterUndo) && /Deshacer:/.test(afterUndo));
  await shot('14-deshecho');
  await page.getByRole('button', { name: /VOLVER A CONFIGURACI/ }).click();
  await page.waitForTimeout(500);
  // La nube se guarda tras 2 s de inactividad: se espera a que refleje el deshacer.
  let stateRow;
  for (let i = 0; i < 12; i++) {
    stateRow = await sql("select json_extract(data,'$.targetSPL') as spl, json_extract(data,'$.subArrayMode') as mode from projects order by updated_at desc limit 1");
    if (stateRow?.[0]?.spl === 105) break;
    await page.waitForTimeout(1000);
  }
  log('El proyecto en la nube volvió a targetSPL 105 tras deshacer', stateRow?.[0]?.spl === 105, JSON.stringify(stateRow?.[0]));

  // 3b. «Analizar mi diseño»: el motor calcula, la IA lee sus hallazgos y propone cambios de parámetros
  const callsBeforeAnalyze = (await serverLog()).calls.length;
  await page.getByRole('button', { name: /Abrir asistente de ingeniería con IA/ }).click();
  const analyzeBtn = page.getByRole('button', { name: /Analizar mi diseño y proponer cambios/ });
  await visible('El panel ofrece «Analizar mi diseño y proponer cambios»', analyzeBtn);
  await analyzeBtn.click();
  await visible('Análisis guiado: «Análisis de tu diseño»', page.getByRole('heading', { name: 'Análisis de tu diseño' }));
  log('El análisis no hace preguntas: va directo a los hallazgos y a las propuestas', (await page.getByRole('heading', { name: '¿Qué tipo de evento es?' }).count()) === 0);
  await visible('El motor calcula y la IA resume su revisión', page.getByText(/Revisión: el objetivo de nivel es alto/), 90000);
  await shot('17-analisis');
  const analyzeCalls = (await serverLog()).calls.slice(callsBeforeAnalyze).filter((c) => c.kind === 'configure/review');
  log('Una sola llamada a la IA, con el RESUMEN del motor (métricas y hallazgos) y no el resultado crudo', analyzeCalls.length === 1 && analyzeCalls[0].meta?.engineDigest === true && analyzeCalls[0].meta?.rawResult === false, JSON.stringify(analyzeCalls[0]?.meta));
  await page.getByRole('button', { name: /^Usar \d+ sugerencia/ }).click();
  await visible('Los cambios elegidos aparecen como cambios (antes → después)', page.getByText(/Cambios respecto al proyecto actual \(1\)/));
  await page.waitForFunction(() => /resultado del motor/i.test(document.body.innerText), null, { timeout: 120000 });
  await page.waitForTimeout(300);
  await shot('18-analisis-cambios');
  log('Se vuelve a comprobar con el motor (antes → después) sin pedirlo', /Margen sobre el objetivo/i.test(await page.locator('body').innerText()));
  await page.getByRole('button', { name: /^Aplicar 1 cambio/ }).click();
  await visible('Pantalla final «Listo» del análisis', page.getByRole('heading', { name: 'Listo' }));
  let analyzed;
  for (let i = 0; i < 12; i++) {
    analyzed = await sql("select json_extract(data,'$.targetSPL') as spl from projects order by updated_at desc limit 1");
    if (analyzed?.[0]?.spl === 100) break;
    await page.waitForTimeout(1000);
  }
  log('La propuesta aplicada llegó al proyecto en la nube (targetSPL 105 → 100)', analyzed?.[0]?.spl === 100, JSON.stringify(analyzed?.[0]));

  // 4. Configuración manual intacta (proyecto nuevo, método manual)
  await page.goto(`${BASE}/`);
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Nuevo Proyecto' }).click();
  await page.getByPlaceholder('Ej: Festival Estéreo Picnic 2025').fill('Proyecto manual E2E');
  await page.getByRole('button', { name: /Crear y continuar/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: /Configurar manualmente/ }).click();
  await visible('Método manual: la pantalla de configuración de siempre', page.getByText(/Configuración del Sistema/i));
  await shot('15-manual');
  log('La configuración manual conserva sus acordeones', (await page.getByText(/Entorno y Atmósfera/).count()) > 0 && (await page.getByText(/Sistema Principal \(PA\)/).count()) > 0);
  log('La configuración manual ofrece el atajo al asistente', (await page.getByRole('button', { name: /Configurar con asistencia de IA/ }).count()) > 0);

  // 5. Ingeniero IA: sin selector de modelo ni nombres de proveedor, con progreso real
  const lBefore = (await serverLog()).calls.length;
  await page.getByRole('button', { name: /Abrir asistente de ingeniería con IA/ }).click();
  await page.getByLabel('Pregunta para el asistente').fill('¿Cómo se calcula el delay de una torre?');
  await page.getByRole('button', { name: 'Enviar pregunta' }).click();
  await visible('El Ingeniero IA responde (proveedor único simulado)', page.getByText(/Respuesta de prueba del asistente simulado/), 30000);
  const chatCall = (await serverLog()).calls.slice(lBefore).find((c) => c.kind === 'chat');
  log('El chat calculó con el motor (no tenía resultados) y la IA recibió el RESUMEN del motor, no el resultado crudo', chatCall?.meta?.engineDigest === true && chatCall?.meta?.rawResult === false && chatCall?.meta?.noResultsNotice === false, JSON.stringify(chatCall?.meta));
  await shot('16-ingeniero-ia');
  const aiPanel = page.getByRole('complementary', { name: /Asistente de ingeniería con IA/ });
  const aiText = await aiPanel.innerText();
  const bad = aiText.match(/(Anthropic|OpenAI|Claude|Muse|Llama|Meta\b|GPT)/g);
  log('Sin selector de modelo ni nombres de proveedor en el panel de IA', (await aiPanel.getByRole('combobox').count()) === 0 && !bad, bad ? `aparece: ${bad.join(', ')}` : '');
  log('El aviso de datos es neutro y enlaza a privacidad', /pueden usarse para mejorar el modelo del asistente/.test(aiText) && (await page.locator('a[href="/privacidad/"]').count()) > 0);
  const lAfter = (await serverLog()).calls.slice(lBefore);
  log('El chat usó la misma capa única (una llamada, modo chat)', lAfter.length === 1 && lAfter[0].kind === 'chat', JSON.stringify(lAfter.map((c) => c.kind)));

}

try {
  await recorrido();
} catch (e) {
  log('Excepción en el recorrido', false, String(e.message).split('\n')[0]);
  await shot('excepcion');
}

writeFileSync(join(OUT, 'e2e-resultado.json'), JSON.stringify({ base: BASE, at: new Date().toISOString(), steps, consoleErrors }, null, 2));
console.log(`\n${steps.filter((s) => s.ok).length}/${steps.length} pasos correctos; errores de consola: ${consoleErrors.length}`);
if (consoleErrors.length) console.log(consoleErrors.join('\n'));
await browser.close();
process.exit(steps.every((s) => s.ok) ? 0 : 1);
