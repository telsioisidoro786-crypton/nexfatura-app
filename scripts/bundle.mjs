/**
 * bundle.mjs — NexFatura
 *
 * Script de build que:
 * 1. Le todos os modulos JS na ordem correta
 * 2. Concatena num unico ficheiro
 * 3. Cria sourcemap
 * 4. Opcionalmente minifica com terser
 *
 * Uso:
 *   node scripts/bundle.mjs              # build producao
 *   node scripts/bundle.mjs --dev        # build sem minificacao
 *   node scripts/bundle.mjs --analyze    # mostra tamanho de cada modulo
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const ROOT = join(__dirname, '..');

// Ordem dos modulos (copiada do index.html)
const MODULES = [
  'www/js/db.js',
  'www/js/print-queue.js',
  'www/js/printer.js',
  'www/js/crash-reporter.js',
  'www/js/app.js',
  'www/js/pdv-core.js',
  'www/js/pdv.js',
  'www/js/products.js',
  'www/js/register.js',
  'www/js/customers.js',
  'www/js/purchases.js',
  'www/js/offline-map.js',
  'www/js/deliveries.js',
  'www/js/pdf.js',
  'www/js/reports.js',
  'www/js/settings.js',
  'www/js/security.js',
  'www/js/i18n.js',
  'www/js/auth.js',
];

// Vendor files (nao sao bundled, permanecem separados)
const VENDORS = [
  'www/js/vendor/dexie.min.js',
  'www/js/vendor/zxing.min.js',
  'www/JsBarcode.all.min.js',
];

// Ler versao
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf-8'));

const args = process.argv.slice(2);
const isDev = args.includes('--dev');
const isAnalyze = args.includes('--analyze');

// -----------------------------------------------------------------------
// 1. Ler e concatenar modulos
// -----------------------------------------------------------------------

const banner = `/* NexFatura v${pkg.version} — Bundle automatico (${new Date().toISOString()}). Nao editar manualmente. */\n`;

let totalSize = 0;
const moduleSizes = [];

const parts = [banner];

for (const mod of MODULES) {
  const fullPath = join(ROOT, mod);
  try {
    const content = readFileSync(fullPath, 'utf-8');
    parts.push(`\n/* ========== ${mod} ========== */\n`);
    parts.push(content);
    const size = Buffer.byteLength(content, 'utf-8');
    totalSize += size;
    moduleSizes.push({ name: mod, size });
  } catch (e) {
    console.error(`ERRO: Nao foi possivel ler ${mod}: ${e.message}`);
    process.exit(1);
  }
}

const concatenated = parts.join('\n');

// -----------------------------------------------------------------------
// 2. Minificar (se nao for dev mode)
// -----------------------------------------------------------------------

let outputCode = concatenated;
let outputMap = null;

if (!isDev) {
  try {
    // Tentar usar terser para minificacao
    const { minify } = await import('terser');
    const result = await minify(concatenated, {
      compress: {
        drop_console: false,
        drop_debugger: true,
        passes: 2,
      },
      mangle: {
        reserved: [
          'App',
          'Auth',
          'Security',
          'PDV',
          'PdvCore',
          'Products',
          'Register',
          'Customers',
          'Purchases',
          'Deliveries',
          'Reports',
          'Settings',
          'Printer',
          'PrintQueue',
          'Pdf',
          'OfflineMap',
          'DbUpgrades',
          'CrashReporter',
          'i18n',
        ],
      },
      output: {
        comments: /^ NexFatura/,
      },
      sourceMap: {
        filename: 'app.bundle.js',
        url: 'app.bundle.js.map',
      },
    });
    outputCode = result.code;
    outputMap = result.map;
    console.log('Minificacao concluida com terser.');
  } catch (e) {
    console.warn('Terser nao disponivel, bundle sem minificacao:', e.message);
    outputCode = concatenated;
  }
} else {
  console.log('Build dev: sem minificacao.');
}

// -----------------------------------------------------------------------
// 3. Escrever output
// -----------------------------------------------------------------------

const distDir = join(ROOT, 'www', 'dist');
if (!existsSync(distDir)) {
  mkdirSync(distDir, { recursive: true });
}

const outFile = join(distDir, 'app.bundle.js');
writeFileSync(outFile, outputCode, 'utf-8');
console.log(`Bundle escrito: ${outFile}`);

if (outputMap) {
  const mapFile = join(distDir, 'app.bundle.js.map');
  writeFileSync(mapFile, outputMap, 'utf-8');
  console.log(`Sourcemap escrito: ${mapFile}`);
}

// -----------------------------------------------------------------------
// 4. Analise de tamanho
// -----------------------------------------------------------------------

const originalSize = Buffer.byteLength(concatenated, 'utf-8');
const bundledSize = Buffer.byteLength(outputCode, 'utf-8');
const savings = originalSize > 0 ? ((1 - bundledSize / originalSize) * 100).toFixed(1) : 0;

console.log('\n--- Analise de Bundle ---');
console.log(`Modulos: ${MODULES.length}`);
console.log(`Tamanho original: ${(originalSize / 1024).toFixed(1)} KB`);
console.log(`Tamanho bundled: ${(bundledSize / 1024).toFixed(1)} KB`);
console.log(`Reducao: ${savings}%`);

if (isAnalyze) {
  console.log('\n--- Tamanho por Modulo ---');
  moduleSizes
    .sort((a, b) => b.size - a.size)
    .forEach((m) => {
      console.log(`  ${(m.size / 1024).toFixed(1).padStart(6)} KB  ${m.name}`);
    });
}

console.log('\nBundle completo!');
