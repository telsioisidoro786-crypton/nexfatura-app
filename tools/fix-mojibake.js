/**
 * fix-mojibake.js — Repara corrupção cp850 em ficheiros UTF-8
 *
 * A corrupção veio de redirects do PowerShell: os bytes UTF-8 dos acentos
 * foram lidos como CP850 e re-escritos como UTF-8 daquela interpretação
 * (ex.: 'ç' → '├º', '—' → 'ÔÇö', 'í' → '├¡').
 *
 * Estratégia: para cada run maximal de chars não-ASCII, tenta inverter
 * (cp850 encode → utf8 decode). Só aceita a inversão se o resultado for
 * UTF-8 válido sem U+FFFD. Runs com acentos legítimos falham a validação e
 * ficam intactos.
 *
 * Uso: node tools/fix-mojibake.js arquivo1 arquivo2 ...
 */
const fs = require('fs');
const iconv = require('iconv-lite');

for (const file of process.argv.slice(2)) {
  const original = fs.readFileSync(file, 'utf8');
  let out = '';
  let fixedRuns = 0;
  let skippedRuns = 0;
  let i = 0;

  const isNonAscii = (c) => c.charCodeAt(0) > 127;

  while (i < original.length) {
    const c = original[i];
    if (!isNonAscii(c)) {
      out += c;
      i++;
      continue;
    }
    // Run maximal de chars não-ASCII
    let j = i;
    while (j < original.length && isNonAscii(original[j])) j++;
    const run = original.slice(i, j);
    let bytes;
    try {
      bytes = iconv.encode(run, 'cp850');
    } catch (e) {
      bytes = null;
    }
    let replaced = false;
    if (bytes) {
      const decoded = bytes.toString('utf8');
      if (!decoded.includes('\uFFFD') && decoded !== run) {
        out += decoded;
        replaced = true;
      }
    }
    if (replaced) fixedRuns++;
    else {
      out += run;
      skippedRuns++;
    }
    i = j;
  }

  const remaining = (out.match(/[\u251C\u2524\u2534\u2510\u00D4\u00C7]/g) || []).length;
  if (
    fixedRuns ||
    remaining !== (original.match(/[\u251C\u2524\u2534\u2510\u00D4\u00C7]/g) || []).length
  ) {
    fs.writeFileSync(file, out);
  }
  console.log(
    `${file}: runsFixados=${fixedRuns} runsIgnorados=${skippedRuns} boxRestante=${remaining}`
  );
}
