/**
 * boot-smoke.mjs — simula o carregamento dos scripts na ordem EXATA do
 * index.html (menos cordova.js, que não existe fora do APK) e falha se
 * qualquer módulo lançar erro ao ser executado. Responde à pergunta:
 * «a app arranca ou fica em loop/ecrã branco?»
 */
import { createSandbox, loadModule } from '../tests/helpers/env.mjs';

const ORDER = [
  'vendor/dexie.min.js',
  'vendor/zxing.min.js',
  'JsBarcode.all.min.js',
  'db.js',
  'print-queue.js',
  'printer.js',
  'app.js',
  'pdv-core.js',
  'pdv.js',
  'products.js',
  'register.js',
  'customers.js',
  'purchases.js',
  '../lib/leaflet/leaflet.js',
  'offline-map.js',
  'deliveries.js',
  'pdf.js',
  'reports.js',
  'settings.js',
  'security.js',
  'auth.js',
];

const sandbox = createSandbox();
const failures = [];
for (const file of ORDER) {
  try {
    loadModule(sandbox, file);
    console.log('  OK   ' + file);
  } catch (err) {
    failures.push({ file, err });
    console.log('  FALHA ' + file + ' :: ' + (err && err.message));
  }
}

// Verificações de integração entre módulos novos/existentes:
const w = sandbox.window;
const checks = [
  ['window.PrintQueue existe', typeof w.PrintQueue?.enqueue === 'function'],
  ['window.Printer.describeError existe', typeof w.Printer?.describeError === 'function'],
  ['Printer.print usa a fila sem rebentar sem impressora', (() => {
    try { return !!w.Printer.print(null, 'x'); } catch { return false; }
  })()],
  ['PDV exposto', !!w.PDV],
];

let bad = failures.length;
for (const [name, ok] of checks) {
  console.log((ok ? '  OK   ' : '  FALHA ') + name);
  if (!ok) bad += 1;
}

if (bad > 0) { console.error('BOOT SMOKE: ' + bad + ' problema(s)'); process.exit(1); }
console.log('BOOT SMOKE: todos os ' + ORDER.length + ' módulos carregam sem erros.');
