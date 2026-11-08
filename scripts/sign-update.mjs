#!/usr/bin/env node
/**
 * sign-update.mjs — Assina manifesto OTA com Ed25519
 *
 * Uso:
 *   node scripts/sign-update.mjs <manifest.json> <private-key.pkcs8.b64> [output.json]
 *
 * Exemplo:
 *   node scripts/sign-update.mjs ota-publish/update.json private-key.pkcs8.b64 ota-publish/update-signed.json
 *
 * O script:
 * 1. Lê o manifesto (sem campo signature)
 * 2. Canonicaliza JSON (chaves ordenadas, sem espaços)
 * 3. Assina com Ed25519 usando a chave privada
 * 4. Adiciona campo "signature" (base64) ao manifesto
 * 5. Salva o manifesto assinado
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const subtle = globalThis.crypto.subtle;

function b64ToBytes(b64) {
  const buf = Buffer.from(b64, 'base64');
  return new Uint8Array(buf);
}

function bytesToB64(bytes) {
  return Buffer.from(bytes).toString('base64');
}

async function signManifest(manifestPath, privateKeyPath, outputPath) {
  console.log('[Sign Update] Lendo manifesto:', manifestPath);
  console.log('[Sign Update] Lendo chave privada:', privateKeyPath);

  // Ler manifesto
  const manifestRaw = readFileSync(resolve(manifestPath), 'utf-8');
  const manifest = JSON.parse(manifestRaw);

  // Verificar se já tem signature (remover para assinar)
  if (manifest.signature) {
    console.log('[Sign Update] Aviso: manifesto já tem signature. Será substituída.');
    delete manifest.signature;
  }

  // Canonicalizar: chaves ordenadas, sem espaços
  const canonical = JSON.stringify(manifest, Object.keys(manifest).sort());
  console.log('[Sign Update] JSON canônico para assinatura:', canonical);

  // Ler chave privada (PKCS#8 base64)
  const privateKeyPkcs8B64 = readFileSync(resolve(privateKeyPath), 'utf-8').trim();
  const privateKeyPkcs8 = b64ToBytes(privateKeyPkcs8B64);

  // Importar chave privada (PKCS#8)
  const privateKey = await subtle.importKey(
    'pkcs8',
    privateKeyPkcs8.buffer,
    { name: 'Ed25519' },
    false,
    ['sign']
  );

  // Assinar
  const encoder = new TextEncoder();
  const data = encoder.encode(canonical);
  const signature = await subtle.sign({ name: 'Ed25519' }, privateKey, data);
  const signatureB64 = bytesToB64(new Uint8Array(signature));

  console.log('[Sign Update] Assinatura (base64):', signatureB64);

  // Adicionar signature ao manifesto
  manifest.signature = signatureB64;

  // Salvar manifesto assinado
  const output = JSON.stringify(manifest, null, 2);
  writeFileSync(resolve(outputPath), output, 'utf-8');
  console.log('[Sign Update] Manifesto assinado salvo em:', outputPath);

  // Verificar a assinatura (auto-teste) usando a chave pública exportada em SPKI
  // Nota: chave privada importada de PKCS#8 pode não ser extractable no Node.js
  // Usamos a chave pública SPKI salva separadamente
  const publicKeySpkiB64 = readFileSync(resolve('public-key-spki.b64'), 'utf-8').trim();
  const publicKeySpki = b64ToBytes(publicKeySpkiB64);
  const publicKey = await subtle.importKey(
    'spki',
    publicKeySpki.buffer,
    { name: 'Ed25519' },
    false,
    ['verify']
  );
  const valid = await subtle.verify({ name: 'Ed25519' }, publicKey, b64ToBytes(signatureB64), data);
  console.log('[Sign Update] Auto-verificação:', valid ? '✅ VÁLIDA' : '❌ INVÁLIDA');

  if (!valid) {
    throw new Error('Auto-verificação falhou — assinatura inválida!');
  }
}

// CLI
const [, , manifestPath, privateKeyPath, outputPath] = process.argv;
if (!manifestPath || !privateKeyPath) {
  console.error(
    'Uso: node scripts/sign-update.mjs <manifest.json> <private-key.pkcs8.b64> [output.json]'
  );
  process.exit(1);
}

const out = outputPath || manifestPath.replace('.json', '-signed.json');
signManifest(manifestPath, privateKeyPath, out).catch(function (err) {
  console.error('[Sign Update] Erro:', err);
  process.exit(1);
});
