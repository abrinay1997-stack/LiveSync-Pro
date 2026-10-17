#!/usr/bin/env node
/**
 * Plataforma unificada: compila el manual y la base científica DENTRO de dist/ de la app, para que
 * el mismo Worker los sirva en livesyncpro.com/manual/ y livesyncpro.com/ciencia/ (un solo dominio,
 * un solo despliegue, sin Workers ni DNS adicionales).
 *
 *   npm run build:platform                 # = npm run build && node scripts/build-platform.mjs
 *   node scripts/build-platform.mjs --pin  # fija en platform.json el commit actual de cada repo local
 *   node scripts/build-platform.mjs --strict  # (CI) falla si un repo no está en el commit fijado
 *
 * Los repos (públicos) se buscan en las rutas de platform.json (por defecto, hermanos de este) o en
 * MANUAL_DIR / CIENCIA_DIR. Cada sitio se compila con `base: './'` (rutas relativas, navegación por
 * hash) y SITE_URL=<origin>/<ruta>/ para su canonical.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CONFIG_PATH = join(ROOT, 'platform.json');
const config = JSON.parse(readFileSync(CONFIG_PATH, 'utf8'));
const args = new Set(process.argv.slice(2));
const strict = args.has('--strict');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

function fail(msg) {
  console.error(`✖ ${msg}`);
  process.exit(1);
}

function run(cmd, cmdArgs, cwd, env = {}) {
  const r = spawnSync(cmd, cmdArgs, { cwd, stdio: 'inherit', env: { ...SAFE_ENV, ...env } });
  if (r.status !== 0) fail(`${cmd} ${cmdArgs.join(' ')} falló en ${cwd} (código ${r.status ?? r.signal})`);
}

function git(dir, gitArgs) {
  const r = spawnSync('git', ['-C', dir, ...gitArgs], { encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : null;
}

const siteDir = (site) => resolve(ROOT, process.env[site.dirEnv] || site.defaultDir);

for (const site of config.sites) {
  if (!/^[a-z0-9-]+$/.test(site.route) || !/^[\w.-]+\/[\w.-]+$/.test(site.repo) || !/^[0-9a-f]{40}$/.test(site.commit)) {
    fail(`platform.json: entrada inválida ${JSON.stringify(site)}`);
  }
}

/**
 * Entorno mínimo para el código de los repos satélite (npm, vite, tsc): sin tokens ni rutas de
 * control del runner (GITHUB_ENV, GITHUB_PATH, GITHUB_OUTPUT...). Auditoría 2026-10-17, MEDIO 2.
 */
const SAFE_ENV = Object.fromEntries(
  ['PATH', 'HOME', 'CI', 'TMPDIR', 'LANG', 'npm_config_cache', 'npm_config_registry'].filter((k) => process.env[k]).map((k) => [k, process.env[k]]),
);

if (args.has('--pin')) {
  for (const site of config.sites) {
    const dir = siteDir(site);
    const commit = git(dir, ['rev-parse', 'HEAD']);
    if (!commit) fail(`${site.repo}: no hay un repo git en ${dir}`);
    if (git(dir, ['status', '--porcelain'])) fail(`${site.repo}: hay cambios sin commitear en ${dir}`);
    site.commit = commit;
    site.branch = git(dir, ['rev-parse', '--abbrev-ref', 'HEAD']) ?? site.branch;
    console.log(`${site.route}: ${site.repo}@${commit.slice(0, 7)} (${site.branch})`);
  }
  writeFileSync(CONFIG_PATH, `${JSON.stringify(config, null, 2)}\n`);
  process.exit(0);
}

const dist = join(ROOT, 'dist');
if (!existsSync(join(dist, 'index.html'))) fail('Falta dist/index.html: ejecuta antes `npm run build` (o usa `npm run build:platform`).');

const built = [];
for (const site of config.sites) {
  const dir = siteDir(site);
  if (!existsSync(join(dir, 'package.json'))) fail(`${site.repo}: no encontrado en ${dir} (define ${site.dirEnv} o clónalo ahí).`);

  const head = git(dir, ['rev-parse', 'HEAD']);
  if (strict && !head) fail(`${site.repo}: ${dir} no es un repo git; --strict no puede comprobar el commit fijado`);
  if (head && head !== site.commit) {
    const msg = `${site.repo}: el repo local está en ${head.slice(0, 7)} y platform.json fija ${site.commit.slice(0, 7)}`;
    if (strict) fail(msg);
    console.warn(`⚠ ${msg} (se compila el local; usa --pin para fijarlo)`);
  }

  console.log(`\n▶ ${site.route}: ${site.repo} → dist/${site.route}/`);
  if (process.env.PLATFORM_FORCE_INSTALL === '1' || !existsSync(join(dir, 'node_modules'))) {
    // --ignore-scripts: ningún paquete de terceros ejecuta scripts de instalación (esbuild trae su
    // binario como dependencia opcional y funciona sin postinstall).
    run(npm, ['ci', '--no-audit', '--no-fund', '--ignore-scripts'], dir);
  }
  run(process.execPath, [join(dir, 'node_modules/typescript/bin/tsc'), '--noEmit'], dir);
  const outDir = join(dist, site.route);
  run(
    process.execPath,
    [join(dir, 'node_modules/vite/bin/vite.js'), 'build', '--base', './', '--outDir', outDir, '--emptyOutDir', '--sourcemap', 'false'],
    dir,
    { SITE_URL: `${config.origin}/${site.route}/` },
  );

  // Contrato de rutas relativas: una referencia absoluta "/x" apuntaría a la app, no al sitio.
  const html = readFileSync(join(outDir, 'index.html'), 'utf8');
  const absolute = html.match(/(?:src|href)="\/(?!\/)[^"]*"/g);
  if (absolute) fail(`${site.route}/index.html tiene rutas absolutas (deben ser relativas): ${absolute.join(', ')}`);

  built.push({ route: site.route, repo: site.repo, commit: head ?? site.commit });
}

writeFileSync(join(dist, 'platform.json'), `${JSON.stringify({ sites: built }, null, 2)}\n`);
console.log(`\n✔ Plataforma: ${built.map((s) => `/${s.route}/ (${s.commit.slice(0, 7)})`).join(', ')}`);
