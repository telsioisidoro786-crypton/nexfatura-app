#!/usr/bin/env node
/**
 * generate-ota-keys.mjs — Gera par de chaves Ed25519 para assinatura OTA
 *
 * Uso:
 *   node scripts/generate-ota-keys.mjs
 *
 * Saída:
 *   - private-key.pkcs8.b64 (base64 PKCS#8) — GUARDAR COM SEGURANÇA MÁXIMA
 *   - public-key.b64 (base64 raw 32 bytes) — COLOCAR NO app.js (otaPublicKey)
 *   - public-key-spki.b64 (base64 SPKI/DER) — Para uso em outros contextos
 *
 * IMPORTANTE: A chave privada NUNCA deve ir no repositório ou no app.
 *             Apenas a chave pública (public-key.b64) vai no app.js.
 */

import { writeFileSync } from 'node:fs';

const subtle = globalThis.crypto.subtle;

async function generateKeys() {
  console.log('[OTA Keys] Gerando par de chaves Ed25519...');

  // Gerar par de chaves
  const keyPair = await subtle.generateKey(
    { name: 'Ed25519' },
    true, // extractable
    ['sign', 'verify']
  );

  // Exportar chave privada (PKCS#8)
  const privateKeyPkcs8 = await subtle.exportKey('pkcs8', keyPair.privateKey);
  const privateKeyPkcs8B64 = Buffer.from(privateKeyPkcs8).toString('base64');

  // Exportar chave pública (raw 32 bytes) - para o app
  const publicKeyRaw = await subtle.exportKey('raw', keyPair.publicKey);
  const publicKeyB64 = Buffer.from(publicKeyRaw).toString('base64');

  // Exportar chave pública em formato SPKI (para compatibilidade)
  const publicKeySpki = await subtle.exportKey('spki', keyPair.publicKey);
  const publicKeySpkiB64 = Buffer.from(publicKeySpki).toString('base64');

  // Salvar arquivos
  writeFileSync('private-key.pkcs8.b64', privateKeyPkcs8B64);
  writeFileSync('public-key.b64', publicKeyB64);
  writeFileSync('public-key-spki.b64', publicKeySpkiB64);

  console.log('[OTA Keys] Chaves geradas com sucesso:');
  console.log('  private-key.pkcs8.b64 ->', privateKeyPkcs8B64);
  console.log('  public-key.b64        ->', publicKeyB64, '(COLOCAR NO app.js)');
  console.log('  public-key-spki.b64   ->', publicKeySpkiB64);
  console.log('');
  console.log('⚠️  IMPORTANTE:');
  console.log(
    '  - private-key.pkcs8.b64 = GUARDAR COM SEGURANÇA MÁXIMA (fora do repo, cofre de senhas, HSM)'
  );
  console.log('  - public-key.b64        = Colocar em app.js -> updateConfig.otaPublicKey');
  console.log('  - NUNCA commitar private-key.pkcs8.b64 no git!');
}

generateKeys().catch(function (err) {
  console.error('[OTA Keys] Erro:', err);
  process.exit(1);
});
