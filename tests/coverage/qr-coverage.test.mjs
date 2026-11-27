/** Testes do gerador QR (v1.21). */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../www/js/qr.js');
const QR = globalThis.NexQR;

describe('NexQR', () => {
  it('gera matriz quadrada com finders', () => {
    const m = QR.matrix('NEXFATURA|FT 2026/1|abc|NIF:123|TOTAL:10.00');
    assert.equal(m.length, m[0].length);
    assert.equal(m[0][0], 1); // finder superior esquerdo
    assert.equal(m[0][1], 1);
    assert.equal(m.length >= 21, true);
  });

  it('payload fiscal contém docNo, hash, NIF e total', () => {
    const p = QR.fiscalPayload({
      docNo: 'FT 2026/7',
      hash: 'abcdef0123456789',
      customer: { taxId: '123456789' },
      grossCents: 114000,
    });
    assert.match(p, /FT 2026\/7/);
    assert.match(p, /abcdef0123456789/);
    assert.match(p, /NIF:123456789/);
    assert.match(p, /TOTAL:1140\.00/);
  });

  it('dataUrl devolve data URI SVG', () => {
    const u = QR.dataUrl('teste');
    assert.match(u, /^data:image\/svg\+xml;base64,/);
  });
});
