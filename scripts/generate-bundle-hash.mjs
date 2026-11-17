#!/usr/bin/env node
/**
 * generate-bundle-hash.mjs — Calcula SHA-256 do app.bundle.js e grava em arquivo separado
 *
 * Uso:
 *   node scripts/generate-bundle-hash.mjs
 *
 * Lê www/dist/app.bundle.js, calcula o SHA-256 e grava em www/dist/app.bundle.hash
 * (um arquivo de texto contendo apenas o hash hexadecimal).
 *
 * Esse arquivo é lido pelo app-protection.js no boot da aplicação para verificar
 * se o bundle não foi adulterado.
 */

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const bundlePath = 'www/dist/app.bundle.js';
const hashPath = 'www/dist/app.bundle.hash';

const dados = readFileSync(bundlePath);
const hash = createHash('sha256').update(dados).digest('hex');

writeFileSync(hashPath, hash, 'utf8');

console.log('[generate-bundle-hash] Bundle: ' + bundlePath);
console.log('[generate-bundle-hash] SHA-256: ' + hash);
console.log('[generate-bundle-hash] Hash salvo em: ' + hashPath);
