/**
 * rollup-split.config.mjs — NexFatura Code Splitting (IIFE bundles)
 *
 * Gera múltiplos bundles IIFE independentes:
 * - main.js: Core (sempre carregado no index.html)
 * - views/*.js: Um bundle por view (carregado sob demanda via script tag)
 *
 * Uso:
 *   npx rollup -c scripts/rollup-split.config.mjs
 */
import terser from '@rollup/plugin-terser';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync('./package.json', 'utf-8'));

// Módulos CORE - sempre no bundle principal
const CORE_MODULES = [
  'www/js/db.js',
  'www/js/print-queue.js',
  'www/js/printer.js',
  'www/js/crash-reporter.js',
  'www/js/app.js',
  'www/js/pdv-core.js',
  'www/js/security.js',
  'www/js/i18n.js',
  'www/js/auth.js',
];

// Módulos de VIEW - cada um vira um bundle IIFE separado
const VIEW_BUNDLES = {
  'views/pdv': ['www/js/pdv.js'],
  'views/products': ['www/js/products.js'],
  'views/register': ['www/js/register.js'],
  'views/customers': ['www/js/customers.js'],
  'views/purchases': ['www/js/purchases.js'],
  'views/deliveries': ['www/js/offline-map.js', 'www/js/deliveries.js'],
  'views/reports': ['www/js/pdf.js', 'www/js/reports.js'],
  'views/settings': ['www/js/settings.js'],
};

// Banner padrão
const banner = `/* NexFatura v${pkg.version} — Bundle automatico. Nao editar. */`;

export default Object.entries({ main: CORE_MODULES, ...VIEW_BUNDLES }).map(([name, modules]) => ({
  input: `scripts/virtual-entries/${name}.mjs`,
  output: {
    file: `www/dist/${name}.js`,
    format: 'iife',
    name: name === 'main' ? 'NexFaturaCore' : undefined, // apenas main precisa de nome global
    banner,
    sourcemap: true,
    extend: true, // permite que bundles IIFE subsequentes estendam o escopo global
  },
  plugins: [
    terser({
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
          'Dexie',
          'JsBarcode',
        ],
      },
      format: {
        comments: /^ NexFatura/,
      },
    }),
  ],
  onwarn(warning, warn) {
    // Ignorar avisos de "unused external dependency" para vendors
    if (warning.code === 'UNUSED_EXTERNAL_IMPORT') return;
    warn(warning);
  },
}));
