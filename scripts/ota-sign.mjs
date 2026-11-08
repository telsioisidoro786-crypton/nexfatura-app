#!/usr/bin/env node
// Assina/verifica o manifesto OTA (update.json) com Ed25519.
//
// Uso:
//   node scripts/ota-sign.mjs assinar   ota-publish/update.json [caminho-chave-privada.b64]
//   node scripts/ota-sign.mjs verificar ota-publish/update.json [caminho-chave-privada.b64]
//
// A chave privada fica FORA do repositório (ex.: ../keys-local/ota-private-key.pkcs8.b64).
// Se omitida, usa a variável de ambiente OTA_PRIVATE_KEY (conteúdo b64 inline).
// O app verifica com a pública fixada em App.updateConfig.otaPublicKey (www/js/app.js).
//
// Canonicalização idêntica à do app (app.js verifyOTASignature):
//   JSON.stringify({manifest sem signature}, Object.keys(...).sort())
// (o array de chaves faz de replacer, logo a saída sai na ordem ordenada.)
import fs from 'node:fs';
import crypto from 'node:crypto';

function canonicalJson(manifest) {
  return JSON.stringify(manifest, Object.keys(manifest).sort());
}

function loadPrivateKey(explicitArg) {
  const p = explicitArg || process.env.OTA_PRIVATE_KEY;
  if (!p) {
    console.error('Sem chave: passa o caminho como 3.o argumento ou exporta OTA_PRIVATE_KEY.');
    process.exit(1);
  }
  const raw = fs.existsSync(p) ? fs.readFileSync(p, 'utf8').trim() : p.trim();
  return crypto.createPrivateKey({ key: Buffer.from(raw, 'base64'), format: 'der', type: 'pkcs8' });
}

const [, , modo, manifestPath, keyArg] = process.argv;
if (!modo || !manifestPath || !['assinar', 'verificar'].includes(modo)) {
  console.error(
    'Uso: node scripts/ota-sign.mjs <assinar|verificar> <update.json> [chave-privada.b64]'
  );
  process.exit(1);
}

const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

// Remove a assinatura antiga (se existir) antes de canonicalizar - igual ao lado do app
delete manifest.signature;
const data = Buffer.from(canonicalJson(manifest), 'utf8');

if (modo === 'assinar') {
  const priv = loadPrivateKey(keyArg);
  const sig = crypto.sign(null, data, priv); // Ed25519: hash/null
  manifest.signature = sig.toString('base64');
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

  // Self-check: re-verifica com a pública derivada da própria privada
  const pub = crypto.createPublicKey(priv);
  const ok = crypto.verify(null, data, pub, sig);
  console.log('Assinado:', manifestPath);
  console.log('  signature:', (manifest.signature || '').slice(0, 40) + '...'.replace('...', '…'));
  console.log('  self-check:', ok ? 'válido' : 'FALHOU');
  if (!ok) process.exit(1);
} else {
  const priv = loadPrivateKey(keyArg);
  const pub = crypto.createPublicKey(priv);
  // de modo a comparar, volta a ler o manifesto ORIGINAL (com signature)
  const original = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const sig = Buffer.from(original.signature || '', 'base64');
  if (sig.length === 0) {
    console.error('Manifesto sem assinatura.');
    process.exit(1);
  }
  const ok = crypto.verify(null, data, pub, sig);
  console.log(ok ? 'Assinatura VÁLIDA ✓' : 'Assinatura INVÁLIDA ✗');
  process.exit(ok ? 0 : 1);
}
