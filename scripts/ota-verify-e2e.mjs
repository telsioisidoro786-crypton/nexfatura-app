// Teste de ponta a ponta: replica EXATAMENTE a verificação do app (app.js verifyOTASignature)
// sobre o manifesto assinado, usando a nova pública fixada em app.js.
import fs from 'node:fs';
import crypto from 'node:crypto';

const manifest = JSON.parse(fs.readFileSync('ota-publish/update.json', 'utf8'));
const sigBytes = Buffer.from(manifest.signature, 'base64');

// Lógica do app
const manifestCopy = Object.assign({}, manifest);
delete manifestCopy.signature;
const canonical = JSON.stringify(manifestCopy, Object.keys(manifestCopy).sort());
const data = new TextEncoder().encode(canonical);

// Pública = a que está em app.js
const appFile = fs.readFileSync('www/js/app.js', 'utf8');
const appPubB64 = appFile.match(/otaPublicKey:\s*'([^']+)'/)[1];
const inApp =
  appPubB64.includes('TtSRisrkhtaY') ||
  appPubB64 === 'TtSRisrkhtzYJnW35pnvZXjcz0AuDp/f9EZoe8vj2h4=';

// importKey spki (como o app faz)
const header = new Uint8Array([
  0x30, 0x2a, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x03, 0x21, 0x00,
]);
const raw = Buffer.from(appPubB64, 'base64');
const spki = Buffer.concat([Buffer.from(header), raw]);

const key = crypto.createPublicKey({ key: spki, format: 'der', type: 'spki' });
const valid = crypto.verify(null, Buffer.from(data), key, sigBytes);

// teste de manipulated manifest
const tampered = JSON.parse(JSON.stringify(manifest));
tampered.version = '9.9.9';
delete tampered.signature;
const tData = new TextEncoder().encode(JSON.stringify(tampered, Object.keys(tampered).sort()));
const tamperValid = crypto.verify(null, Buffer.from(tData), key, sigBytes);

console.log('publica em app.js e a nova:', inApp);
console.log('verificacao (app logic) sobre manifesto assinado:', valid);
console.log('manipulado e acitado:', tamperValid);
console.log(
  valid && !tamperValid && inApp ? 'PASS: par de chaves rotação OK (app <-> manifest)' : 'FAIL'
);
