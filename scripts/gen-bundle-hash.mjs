#!/usr/bin/env node
/**
 * gen-bundle-hash.mjs — Gera SHA-256 do app.bundle.js e atualiza main.mjs
 *
 * Uso:
 *   node scripts/gen-bundle-hash.mjs
 *
 * Lê www/dist/app.bundle.js, calcula o SHA-256 e substitui o hashBundle
 * em www/js/main.mjs (onde o AppProtection.init é chamado).
 */

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const bundlePath = 'www/dist/app.bundle.js';
const mainPath = 'www/js/main.mjs';

const dados = readFileSync(bundlePath);
const hash = createHash('sha256').update(dados).digest('hex');

let conteudo = readFileSync(mainPath, 'utf8');

// Substitui o hashBundle atual (qualquer hash hex de 64 chars)
const novoConteudo = conteudo.replace(
  /hashBundle:\s*'[0-9a-f]{64}'/,
  `hashBundle: '${hash}'`
);

if (novoConteudo === conteudo) {
  console.error('[gen-bundle-hash] Não foi possível encontrar hashBundle para substituir em ' + mainPath);
  process.exit(1);
}

writeFileSync(mainPath, novoConteudo, 'utf8');
console.log('[gen-bundle-hash] Hash do bundle: ' + hash);
console.log('[gen-bundle-hash] Atualizado ' + mainPath);
