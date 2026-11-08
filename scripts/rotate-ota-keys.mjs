// Rotação de segredos OTA — gera novo par Ed25519 FORA do repositório.
// Uso: node scripts/rotate-ota-keys.mjs <pasta-destino-fora-do-repo>
// A chave privada NUNCA fica no repo. A pública vai para www/js/app.js (fixa no código).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const outDir = process.argv[2];
if (!outDir) {
  console.error('Uso: node scripts/rotate-ota-keys.mjs <pasta-destino-fora-do-repo>');
  process.exit(1);
}
fs.mkdirSync(outDir, { recursive: true });

const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');

// SPKI DER: header de 12 bytes + raw 32 bytes
const spkiDer = publicKey.export({ type: 'spki', format: 'der' });
const spkiHeader = Buffer.from([
  0x30, 0x2a, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x03, 0x21, 0x00,
]);
if (!spkiDer.subarray(0, spkiHeader.length).equals(spkiHeader)) {
  throw new Error('Header SPKI Ed25519 inesperado.');
}
const rawPub = spkiDer.subarray(spkiHeader.length);

const pkcs8Der = privateKey.export({ type: 'pkcs8', format: 'der' });

const privB64 = pkcs8Der.toString('base64');
const pubRawB64 = rawPub.toString('base64');
const pubSpkiB64 = spkiDer.toString('base64');

fs.writeFileSync(path.join(outDir, 'ota-private-key.pkcs8.b64'), privB64, 'utf8');
fs.writeFileSync(path.join(outDir, 'ota-public-key.raw.b64'), pubRawB64, 'utf8');
fs.writeFileSync(path.join(outDir, 'ota-public-key.spki.b64'), pubSpkiB64, 'utf8');

console.log('Novo par gerado em:', outDir);
console.log('  PUBLICA (raw, colar em app.js otaPublicKey):', pubRawB64);
console.log('  PRIVADA :', path.join(outDir, 'ota-private-key.pkcs8.b64'));
