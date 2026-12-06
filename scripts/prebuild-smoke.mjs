#!/usr/bin/env node
/**
 * prebuild-smoke.mjs — Teste LOCAL antes de gerar o APK.
 * Verifica bundle, módulos críticos, sintaxe e assets — sem exigir Android SDK.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const WWW = path.join(ROOT, 'www');

function verificar() {
  const obrigatorios = [
    'index.html',
    'dist/app.bundle.js',
    'dist/app.bundle.hash',
    'js/app.js',
    'js/db.js',
    'js/pdv.js',
    'js/fiscal/store.js',
    'js/activation.js',
    'js/telemetry.js',
    'js/sync.js',
    'js/sequence.js',
    'js/qr.js',
    'js/expenses.js',
    'js/multicaixa.js',
    'js/batches.js',
    'js/recurring.js',
    'js/stock-alerts.js',
    'js/labels.js',
    // v1.26 — recuperação de PIN, gráficos, dashboard e tour
    'js/sync-crypto.js',
    'js/pin-recovery.js',
    'js/charts.js',
    'js/dashboard.js',
    'js/tour.js',
    'js/vendor/motion.mjs',
  ];
  const faltando = obrigatorios.filter((f) => !fs.existsSync(path.join(WWW, f)));
  if (faltando.length) throw new Error('Ficheiros em falta: ' + faltando.join(', '));
  console.log('[smoke] ficheiros obrigatórios presentes');

  const bundle = fs.readFileSync(path.join(WWW, 'dist', 'app.bundle.js'), 'utf8');
  const marcas = ['Activation', 'Telemetry', 'Sync', 'Sequence', 'NexQR', 'Expenses', 'Multicaixa', 'Batches', 'Recurring', 'StockAlerts', 'Labels', 'PinRecovery', 'Charts', 'Dashboard', 'Tour'];
  const faltamMarcas = marcas.filter((m) => !bundle.includes(m));
  if (faltamMarcas.length) throw new Error('Marcas ausentes no bundle: ' + faltamMarcas.join(', '));
  console.log('[smoke] bundle válido');

  const html = fs.readFileSync(path.join(WWW, 'index.html'), 'utf8');
  if (!html.includes('app.bundle.js')) throw new Error('index.html não referencia o bundle');
  if (!html.includes('settings-multicaixa-entity')) throw new Error('falta campo de entidade Multicaixa');
  console.log('[smoke] index.html OK');

  const cfg = fs.readFileSync(path.join(ROOT, 'config.xml'), 'utf8');
  const m = cfg.match(/version="([\d.]+)" android-versionCode="(\d+)"/);
  if (!m) throw new Error('config.xml sem versão/versionCode');
  console.log(`[smoke] versão ${m[1]} / code ${m[2]}`);
}

try {
  verificar();
  console.log('[smoke] ✅ TUDO OK — pode fazer a build');
} catch (e) {
  console.error('[smoke] ❌ FALHOU:', e.message);
  process.exit(1);
}
