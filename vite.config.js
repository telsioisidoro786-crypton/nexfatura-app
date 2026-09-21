/**
 * vite.config.js — NexFatura Bundle Configuration
 *
 * Estratégia:
 * - Vendor libs (dexie, zxing, JsBarcode, leaflet) ficam como globals externos
 *   (já são minificados, funcionam bem como estão, não valem a pena bundlar)
 * - Módulos próprios (www/js/*.js) são convertidos para ES Modules e bundlados
 * - Output: dist/app.bundle.js (produção) + dist/app.bundle.legacy.js (fallback)
 * - Mantém compatibilidade com window.X globals para não quebrar código existente
 */
import { defineConfig } from 'rollup';
import { terser } from '@rollup/plugin-terser';
import resolve from '@rollup/plugin-node-resolve';
import commonjs from '@rollup/plugin-commonjs';
import { readFileSync } from 'fs';
import { join } from 'path';

// Módulos próprios na ordem de dependência (igual ao index.html)
const MODULE_ORDER = [
  'db.js',
  'print-queue.js',
  'printer.js',
  'crash-reporter.js',
  'app.js',
  'pdv-core.js',
  'pdv.js',
  'products.js',
  'register.js',
  'customers.js',
  'purchases.js',
  'offline-map.js',
  'deliveries.js',
  'pdf.js',
  'reports.js',
  'settings.js',
  'security.js',
  'i18n.js',
  'auth.js',
];

// Vendor globals que já existem no browser (não bundlar)
const VENDOR_GLOBALS = {
  Dexie: 'Dexie',
  ZXing: 'ZXing',
  JsBarcode: 'JsBarcode',
  L: 'L', // Leaflet
};

// Plugin para converter IIFEs para ES Modules mantendo window.X
function iifeToEsmPlugin() {
  return {
    name: 'iife-to-esm',
    transform(code, id) {
      // Só processa nossos módulos (não vendor, não node_modules)
      if (!id.includes('/www/js/') || id.includes('vendor/') || id.includes('lib/')) {
        return null;
      }

      // Detecta padrão IIFE: (function(window) { ... })(window);
      const iifeMatch = code.match(/^\(\s*function\s*\(\s*window\s*\)\s*\{\s*['"]use strict['"];\s*([\s\S]*?)\s*\}\s*\(\s*window\s*\)\s*\)\s*;?\s*$/);
      if (!iifeMatch) {
        // Já é ES Module ou formato diferente
        return null;
      }

      const body = iifeMatch[1];

      // Extrai o que é exposto no window
      const windowExports = [];
      const exportRegex = /window\.(\w+)\s*=\s*([^;]+);/g;
      let match;
      while ((match = exportRegex.exec(body)) !== null) {
        windowExports.push({ name: match[1], value: match[2].trim() });
      }

      // Gera código ES Module
      let esmCode = `'use strict';\n\n`;
      esmCode += body.replace(/window\.(\w+)\s*=\s*([^;]+);/g, 'export const $1 = $2;');
      
      // Mantém window.X para compatibilidade
      if (windowExports.length > 0) {
        esmCode += '\n// Compatibilidade: manter globals window.X\n';
        esmCode += 'if (typeof window !== "undefined") {\n';
        for (const exp of windowExports) {
          esmCode += `  window.${exp.name} = ${exp.name};\n`;
        }
        esmCode += '}\n';
      }

      return {
        code: esmCode,
        map: { mappings: '' } // source map simples
      };
    }
  };
}

// Plugin para criar entry point dinâmico
function entryPointPlugin() {
  return {
    name: 'entry-point',
    buildStart() {
      // Cria main.js temporário
      const imports = MODULE_ORDER.map(m => `import './${m.replace('.js', '')}';`).join('\n');
      const content = `// Entry point auto-gerado - NÃO EDITAR MANUALMENTE\n${imports}\n`;
      this.emitFile({
        type: 'asset',
        fileName: 'main.js',
        source: content
      });
    }
  };
}

export default defineConfig({
  // Build de produção (bundle único minificado)
  build: {
    lib: {
      entry: 'www/js/main.js', // Será criado pelo plugin
      name: 'NexFatura',
      fileName: (format) => `app.bundle.${format}.js`,
      formats: ['iife', 'es']
    },
    outDir: 'www/dist',
    emptyOutDir: true,
    minify: 'terser',
    terserOptions: {
      compress: {
        drop_console: false, // Manter logs de erro
        pure_funcs: ['console.debug', 'console.log']
      },
      mangle: {
        reserved: ['Dexie', 'ZXing', 'JsBarcode', 'L', 'cordova']
      },
      format: {
        comments: /^!/ // Manter licenças
      }
    },
    rollupOptions: {
      // Vendor libs são externos (já carregados via script tags no index.html)
      external: Object.keys(VENDOR_GLOBALS),
      output: {
        globals: VENDOR_GLOBALS,
        // Não fazer tree-shaking agressivo - manter tudo
        manualChunks: undefined
      },
      plugins: [
        iifeToEsmPlugin(),
        resolve({ browser: true, preferBuiltins: false }),
        commonjs()
      ]
    }
  },

  // Dev server (para teste local com live-server)
  server: {
    port: 3000,
    root: 'www',
    open: false
  },

  // Resolver paths
  resolve: {
    alias: {
      '@': join(process.cwd(), 'www/js')
    }
  },

  // Plugins
  plugins: [
    entryPointPlugin(),
    iifeToEsmPlugin(),
    resolve({ browser: true, preferBuiltins: false }),
    commonjs()
  ],

  // Define globals para o browser
  define: {
    'process.env.NODE_ENV': '"production"'
  }
});