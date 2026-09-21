#!/usr/bin/env node
/**
 * hooks/bundle-before-build.js
 * Hook Cordova: roda `npm run bundle` antes de cada build
 * 
 * Uso: adicionar no config.xml:
 *   <hook type="before_build" src="hooks/bundle-before-build.js" />
 */
const { spawnSync } = require('child_process');
const path = require('path');

console.log('[Hook] Iniciando bundle antes do build...');

const rootDir = path.join(__dirname, '..');
const result = spawnSync('npm', ['run', 'bundle'], {
  cwd: rootDir,
  stdio: 'inherit',
  shell: true,
  env: { ...process.env, NODE_ENV: 'production' },
});

if (result.status !== 0) {
  console.error('[Hook] Bundle falhou com código:', result.status);
  process.exit(result.status || 1);
}

console.log('[Hook] Bundle concluído com sucesso!');