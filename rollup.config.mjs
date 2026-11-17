/**
 * Rollup Config — NexFatura
 * Build otimizado para produção Cordova
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import terser from '@rollup/plugin-terser';
import resolve from '@rollup/plugin-node-resolve';
import commonjs from '@rollup/plugin-commonjs';
import replace from '@rollup/plugin-replace';
import css from 'rollup-plugin-css-only';
import obfuscateStrings from './scripts/obfuscate-plugin.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const ROOT = join(__dirname);

const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf-8'));
const isDev = process.env.NODE_ENV === 'development';
const isAnalyze = process.env.ANALYZE === 'true';

const banner = `/* NexFatura v${pkg.version} */`;

export default {
  input: 'www/js/main.mjs',
  output: {
    file: 'www/dist/app.bundle.js',
    format: 'iife', // IIFE para compatibilidade Cordova file://
    name: 'NexFaturaBundle',
    sourcemap: !isDev,
    intro: banner,
    footer: '\n//# sourceMappingURL=app.bundle.js.map',
    compact: !isDev,
  },
  plugins: [
    // Substitui variáveis de build
    replace({
      'process.env.NODE_ENV': JSON.stringify(isDev ? 'development' : 'production'),
      'process.env.VERSION': JSON.stringify(pkg.version),
      preventAssignment: true,
    }),
    // Resolve node_modules (para terser, etc)
    resolve({
      browser: true,
      preferBuiltins: false,
    }),
    // Converte CommonJS → ES modules
    commonjs({
      include: 'node_modules/**',
    }),
    // CSS extraction para arquivo separado
    css({
      output: 'www/dist/app.bundle.css',
      styleTag: false,
    }),
    // Minificação produção - HABILITADA com config otimizada para evitar OOM
    !isDev && terser({
      ecma: 2020,
      compress: {
        passes: 2,
        drop_console: true,
        drop_debugger: true,
        pure_funcs: ['console.log', 'console.debug', 'console.warn'],
        module: true,
        toplevel: true,
        unsafe: true,
        unsafe_comps: true,
        unsafe_math: true,
        unsafe_methods: true,
        unsafe_proto: true,
        unsafe_regexp: true,
        unsafe_undefined: true,
      },
      mangle: {
        toplevel: true,
        properties: {
          regex: /^_/
        }
      },
      format: {
        comments: false,
        preamble: banner
      },
      module: true,
      toplevel: true,
    }),

    // Ofuscação de strings literais (após minificação, só em produção)
    !isDev && obfuscateStrings({ threshold: 10 }),
  ].filter(Boolean),
  // Tree-shaking padrão (OfflineMap carregado separadamente via script tag)
  treeshake: {
    moduleSideEffects: true,
  },
  onwarn(warning, warn) {
    // Ignorar warnings conhecidos
    if (warning.code === 'CIRCULAR_DEPENDENCY') return;
    if (warning.code === 'THIS_IS_UNDEFINED') return;
    warn(warning);
  },
};