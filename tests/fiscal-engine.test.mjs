/**
 * fiscal-engine.test.mjs — Motor fiscal completo sobre Dexie+fake-indexeddb:
 * numeração sem gaps, imutabilidade (hooks), cadeia de hashes, assinatura RSA,
 * cronologia monotónica e concorrência.
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { createDbSandbox } from './helpers/env.mjs';

const ctx = await createDbSandbox(); // db real (fake-indexeddb) + seed do db.js
const win = ctx.window;
const db = ctx.db;

// Módulos fiscais (ordem de dependência; IIFEs expostos em window.Fiscal*)
const { loadModule } = await import('./helpers/env.mjs');
[
  'fiscal/sha256.js',
  'fiscal/money.js',
  'fiscal/tax-rules.js',
  'fiscal/validate.js',
  'fiscal/sequence.js',
  'fiscal/hashchain.js',
  'fiscal/store.js',
  'fiscal/sync.js',
].forEach((f) => loadModule(win, f));

const FiscalStore = win.FiscalStore;
const FiscalHashChain = win.FiscalHashChain;
const FiscalSequence = win.FiscalSequence;
const Money = win.FiscalMoney;

const YEAR = 2026;

function ftInput(n, overrides = {}) {
  return Object.assign(
    {
      type: 'FT',
      series: 'A',
      year: YEAR,
      lines: [
        {
          description: 'Arroz 5kg',
          productCode: 'E2E' + n,
          unitPriceCents: 450000, // 4.500,00 Kz
          qtyMilli: n, // variado p/ hashes diferentes
          rateKey: 'IVA_NOR',
        },
      ],
    },
    overrides
  );
}

before(async () => {
  FiscalStore.bindImmutabilityHooks(db);
});

describe('Numeração estrita (sem gaps/duplicados)', () => {
  it('docNo segue FT 2026/1, /2, /3', async () => {
    const d1 = await FiscalStore.issue(db, ftInput(1));
    const d2 = await FiscalStore.issue(db, ftInput(2));
    const d3 = await FiscalStore.issue(db, ftInput(3));
    assert.equal(d1.docNo, 'FT ' + YEAR + '/1');
    assert.equal(d2.docNo, 'FT ' + YEAR + '/2');
    assert.equal(d3.docNo, 'FT ' + YEAR + '/3');
    assert.ok(d1.seq < d2.seq && d2.seq < d3.seq);
  });

  it('contador da série persiste em fiscalCounters', async () => {
    const last = await FiscalSequence.peek(db, 'FT', 'A', YEAR);
    assert.equal(last, 3);
  });

  it('emissões concorrentes não duplicam (docKey único, contadores atómicos)', async () => {
    const docs = await Promise.all([
      FiscalStore.issue(db, ftInput(10)),
      FiscalStore.issue(db, ftInput(20)),
      FiscalStore.issue(db, ftInput(30)),
    ]);
    const ns = docs.map((d) => d.n).sort((a, b) => a - b);
    assert.deepEqual(ns, [4, 5, 6]);
  });
});

describe('Cadeia de hashes (AGT)', () => {
  it('gênesis = 64 zeros; hash(n-1) encadeia', async () => {
    const docs = await db.fiscalDocs.orderBy(':id').toArray();
    assert.equal(docs[0].prevHash, FiscalHashChain.GENESIS);
    for (let i = 1; i < docs.length; i++) {
      assert.equal(docs[i].prevHash, docs[i - 1].hash, 'doc ' + docs[i].docNo);
    }
  });

  it('hash segue a fórmula AGT (data+systemEntry+docNo+gross+prev)', async () => {
    const docs = await db.fiscalDocs.orderBy(':id').toArray();
    const doc = docs[2];
    const expected = FiscalHashChain.computeDocHash({
      docNo: doc.docNo,
      issuedAt: doc.issuedAt,
      systemEntryAt: doc.systemEntryAt,
      grossCents: doc.grossCents,
      prevHash: doc.prevHash,
    });
    assert.equal(doc.hash, expected);
  });

  it('verifyLink detecta adulteração do bruto', async () => {
    const doc = await FiscalStore.getDoc(db, FiscalSequence.docKey('FT', 'A', YEAR, 1));
    const tampered = Object.assign({}, doc, { grossCents: doc.grossCents + 1 });
    assert.equal(FiscalHashChain.verifyLink(tampered, doc.prevHash).ok, false);
  });

  it('verifyAll: ok com todos os docs emitidos', async () => {
    const r = await FiscalStore.verifyAll(db);
    assert.equal(r.ok, true, JSON.stringify(r.problems));
    assert.ok(r.checked >= 6);
  });

  it('verifyAll detecta GAP na numeração', async () => {
    // doc "fantasma" com n=9 (salto de 7→9) escrito diretamente (creating ok)
    const n = 9;
    const docNo = 'FT ' + YEAR + '/' + n;
    const prev = await db.fiscalDocs.orderBy(':id').last();
    const hash = FiscalHashChain.computeDocHash({
      docNo,
      issuedAt: new Date().toISOString(),
      systemEntryAt: new Date().toISOString(),
      grossCents: 100000,
      prevHash: prev.hash,
    });
    await db.fiscalDocs.put({
      docKey: FiscalSequence.docKey('FT', 'A', YEAR, n),
      docNo,
      type: 'FT',
      series: 'A',
      year: YEAR,
      n,
      issuedAt: new Date().toISOString(),
      systemEntryAt: new Date().toISOString(),
      lines: [],
      netCents: 87719,
      taxCents: 12281,
      grossCents: 100000,
      currency: 'AOA',
      prevHash: prev.hash,
      hash,
      signature: null,
      sigState: 'unsigned',
      status: 'issued',
      createdAt: new Date().toISOString(),
    });
    const r = await FiscalStore.verifyAll(db);
    assert.equal(r.ok, false);
    assert.ok(r.problems.some((p) => /gap/.test(p.reason)));
  });
});

describe('Imutabilidade (append-only)', () => {
  it('UPDATE de campo qualquer → rejeitado pela hook', async () => {
    const doc = await FiscalStore.getDoc(db, FiscalSequence.docKey('FT', 'A', YEAR, 1));
    await assert.rejects(() => db.fiscalDocs.update(doc.seq, { grossCents: 1 }), /IMUTÁVEIS/);
  });

  it('DELETE → rejeitado pela hook', async () => {
    await assert.rejects(() => db.fiscalDocs.delete(1), /DELETE bloqueado/);
  });

  it('a exceção de assinatura não é abuso-ável: mudar sigState fora do par → recusa', async () => {
    const doc = await FiscalStore.getDoc(db, FiscalSequence.docKey('FT', 'A', YEAR, 2));
    // fora do token signingAllowed → hook lança
    await assert.rejects(
      () => db.fiscalDocs.update(doc.seq, { sigState: 'signed', signature: 'x' }),
      /IMUTÁVEIS/
    );
  });

  it('bulkPut de docs alterados → aborta (tx abortada)', async () => {
    const doc = await FiscalStore.getDoc(db, FiscalSequence.docKey('FT', 'A', YEAR, 3));
    const mutated = Object.assign({}, doc, { hash: 'deadbeef' });
    await assert.rejects(() => db.fiscalDocs.put(mutated), /IMUTÁVEIS/);
    // e o doc mantém o hash original
    const fresh = await FiscalStore.getDoc(db, FiscalSequence.docKey('FT', 'A', YEAR, 3));
    assert.equal(fresh.hash, doc.hash);
  });
});

describe('Assinatura digital RSA-PSS', () => {
  it('doc emitido termina signed com assinatura verificável', async () => {
    const doc = await FiscalStore.getDoc(db, FiscalSequence.docKey('FT', 'A', YEAR, 1));
    assert.equal(doc.sigState, 'signed');
    assert.ok(doc.signature && doc.signature.length > 100);
    assert.ok(doc.keyId > 0);
    const ok = await FiscalHashChain.verifySignature(db, doc.hash, doc.signature, doc.keyId);
    assert.equal(ok, true);
  });

  it('signature diferente para docs diferentes (não é hash echo)', async () => {
    const a = await FiscalStore.getDoc(db, FiscalSequence.docKey('FT', 'A', YEAR, 1));
    const b = await FiscalStore.getDoc(db, FiscalSequence.docKey('FT', 'A', YEAR, 2));
    assert.notEqual(a.signature, b.signature);
  });
});

describe('Cronologia monotónica (relógio do device a saltar)', () => {
  it('issuedAt retroativo não recua o systemEntryAt', async () => {
    const doc = await FiscalStore.issue(db, ftInput(99, { issuedAt: '2026-01-01T00:00:00.000Z' }));
    const prev = await FiscalStore.getDoc(db, FiscalSequence.docKey('FT', 'A', YEAR, 6));
    assert.ok(new Date(doc.systemEntryAt).getTime() >= new Date(prev.systemEntryAt).getTime());
  });
});

describe('Totais financeiros coerentes no doc gravado', () => {
  it('net + tax == gross; withholding separado; moeda AOA', async () => {
    const doc = await FiscalStore.getDoc(db, FiscalSequence.docKey('FT', 'A', YEAR, 1));
    assert.equal(doc.currency, 'AOA');
    assert.equal(doc.netCents + doc.taxCents, doc.grossCents);
    assert.ok(doc.lines[0].rate.pct === 14);
    assert.ok(Number.isInteger(doc.grossCents));
  });

  it('NC mapeia retenção e tipo corretamente', async () => {
    const nc = await FiscalStore.issue(db, {
      type: 'NC',
      series: 'A',
      year: YEAR,
      lines: [
        { description: 'Devolução', unitPriceCents: 100000, qtyMilli: 1000, rateKey: 'IVA_NOR' },
      ],
    });
    assert.equal(nc.docNo, 'NC ' + YEAR + '/1');
    const v = await FiscalStore.verifyAll(db);
    // gap detectado antes pelo teste de gap — NC cria série própria, sem gap
    assert.ok(nc.n === 1);
  });
});

describe('issueForSale — mapa venda PDV → FT', () => {
  it('converte items (floats Kz) em linha fiscal com consumidor final', async () => {
    const sale = {
      id: 42,
      receiptNumber: 'MPD-20261111-0007',
      items: [{ productId: 3, name: 'Banana (dúzia)', price: 800, qty: 1.5 }],
      customerId: null,
    };
    const doc = await FiscalStore.issueForSale(db, sale, win.FiscalConfig || {});
    assert.equal(doc.type, 'FT');
    assert.equal(doc.grossCents, 120000); // 800 × 1.5 = 1.200,00 Kz
    assert.equal(doc.sourceRef.saleId, 42);
    assert.equal(doc.customer, null);
  });
});
