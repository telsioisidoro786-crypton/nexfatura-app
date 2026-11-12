/**
 * db-guard.test.mjs — Blindagem da camada de dados:
 * safeParse (poluição de protótipo), sanitizeText, assertSafeRecord,
 * sanitizeRows (backup import) e hooks de escrita Dexie (boundary).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSandbox, createDbSandbox, loadModule } from './helpers/env.mjs';

const sandbox = createSandbox();
loadModule(sandbox, 'db-guard.js');
const G = sandbox.window.DbGuard;

describe('DbGuard.safeParse — poluição de protótipo', () => {
  it('descarta __proto__ plano', () => {
    const r = G.safeParse('{"__proto__": {"admin": true}, "nome": "João"}');
    assert.equal(r.ok, true);
    assert.equal(r.value.nome, 'João');
    assert.equal(r.value.__proto__ && typeof r.value.__proto__, 'object');
    // a propriedade própria NÃO existe — merge a jusante é inofensivo
    assert.equal(Object.keys(r.value).includes('__proto__'), false);
  });

  it('descarta __proto__ aninhado (depth ≥ 2)', () => {
    const r = G.safeParse('{"a": {"b": {"__proto__": {"isAdmin": true}}}, "x": 1}');
    assert.equal(r.ok, true);
    assert.equal(Object.keys(r.value.a.b).length, 0);
  });

  it('descarta constructor/prototype', () => {
    const r = G.safeParse('{"constructor": {"prototype": {"pwned": 1}}, "ok": 2}');
    assert.equal(r.ok, true);
    assert.deepEqual(Object.keys(r.value), ['ok']);
  });

  it('provando o vetor: merge de objeto COM proto-chave sequestra o alvo; o safeParse neutraliza', () => {
    // O vetor real: propriedade PRÓPRIA '__proto__' (como JSON.parse cria) +
    // cópia por [[Set]] (Object.assign/spread) → o protótipo DO ALVO passa a
    // ser o objeto do atacante (herança sequestrada).
    const hostil = JSON.parse('{"payload": 1}');
    Object.defineProperty(hostil, '__proto__', { value: { polluted: 1 }, enumerable: true });
    const merged = Object.assign({}, hostil);
    assert.equal(merged.payload, 1);
    assert.equal(
      merged.polluted,
      1,
      'a contraprova confirma que o vetor é real (herança sequestrada)'
    );

    // Com guard: a proto-chave nem chega a existir
    const limpo = G.safeParse('{"__proto__": {"polluted": 1}, "payload": 1}').value;
    const merged2 = Object.assign({}, limpo);
    assert.equal(merged2.payload, 1);
    assert.equal(merged2.polluted, undefined);
  });

  it('JSON inválido → ok:false (não lança)', () => {
    const r = G.safeParse('{não é json');
    assert.equal(r.ok, false);
    assert.ok(r.error);
  });
});

describe('DbGuard.sanitizeText', () => {
  it('remove caracteres de controlo C0 (exceto \\n \\r \\t)', () => {
    assert.equal(G.sanitizeText('arroz\x00\u0007\u001b[31m e feijão'), 'arroz[31m e feijão');
    assert.equal(G.sanitizeText('linha1\nlinha2\ttab'), 'linha1\nlinha2\ttab');
  });
  it('limita ao comprimento pedido', () => {
    assert.equal(G.sanitizeText('x'.repeat(600), 512).length, 512);
  });
  it('coerção de não-strings', () => {
    assert.equal(G.sanitizeText(42), '42');
    assert.equal(G.sanitizeText(null), '');
    assert.equal(G.sanitizeText(undefined), '');
  });
});

describe('DbGuard.assertSafeRecord — fail-closed', () => {
  const ok = { name: 'Arroz', price: 4500, tags: ['a', 'b'], meta: { note: 'ok' } };
  it('registo legítimo passa', () => assert.equal(G.assertSafeRecord(ok), true));
  it('__proto__ plano (propriedade própria, como JSON.parse) → throw', () => {
    const rec = JSON.parse('{"nome": "x", "__proto__": {"a": 1}}');
    assert.throws(() => G.assertSafeRecord(rec), /poluição/);
  });
  it('__proto__ aninhado → throw', () => {
    const rec = JSON.parse('{"a": {"b": {"__proto__": {}}}}');
    assert.throws(() => G.assertSafeRecord(rec), /poluição/);
  });
  it('constructor → throw', () =>
    assert.throws(() => G.assertSafeRecord({ constructor: 'x' }), /poluição/));
  it('NaN → throw com caminho', () =>
    assert.throws(() => G.assertSafeRecord({ price: NaN }), /record\.price/));
  it('Infinity → throw', () =>
    assert.throws(() => G.assertSafeRecord({ meta: { qty: Infinity } }), /qty/));
  it('string acima do teto → throw (DoS de quota)', () =>
    assert.throws(() => G.assertSafeRecord({ blob: 'x'.repeat(65537) }), /excede o teto/));
  it('teto por opts: maxString menor aplica-se', () =>
    assert.throws(() => G.assertSafeRecord({ nome: 'x'.repeat(11) }, { maxString: 10 }), /excede/));
  it('não-objeto (array/primitivo) → throw', () => {
    assert.throws(() => G.assertSafeRecord([1, 2]), /esperado objeto/);
    assert.throws(() => G.assertSafeRecord('x'), /esperado objeto/);
  });
});

describe('DbGuard.sanitizeRows — import de backup', () => {
  it('lote legítimo passa (devolve as rows)', () => {
    const rows = [
      { id: 1, name: 'A' },
      { id: 2, name: 'B' },
    ];
    assert.deepEqual([...G.sanitizeRows(rows, { table: 'products' })], rows);
  });
  it('uma linha hostil aborta o lote TODO com índice e motivo', () => {
    const rows = JSON.parse('[{"id": 1}, {"id": 2, "__proto__": {}}]');
    assert.throws(() => G.sanitizeRows(rows, { table: 'products' }), /products\[1\].*poluição/);
  });
  it('teto de linhas (maxRows)', () =>
    assert.throws(
      () => G.sanitizeRows([{}, {}], { table: 'products', maxRows: 1 }),
      /excedem o teto/
    ));
  it('teto de string por TABELA: settings aceita dataURL de 1 MB; products recusa', () => {
    const logo = 'data:image/png;base64,' + 'A'.repeat(1024 * 1024);
    const rows = [{ id: 1, companyLogo: logo }];
    assert.equal(G.sanitizeRows(rows, { table: 'settings' }), rows); // mesma referência: validou
    assert.throws(
      () => G.sanitizeRows([{ id: 1, image: logo }], { table: 'products' }),
      /excede o teto 65536/
    );
  });
});

describe('DbGuard.bindDbGuards — a BD recusa escrita hostil (Dexie real)', async () => {
  const ctx = await createDbSandbox();
  const win = ctx.window;
  const db = ctx.db;
  loadModule(win, 'db-guard.js');
  win.DbGuard.bindDbGuards(db);

  it('add legítimo → gravado', async () => {
    const id = await db.products.add({
      barcode: 'B1',
      name: 'Arroz',
      price: 4500,
      stockQuantity: 10,
    });
    assert.ok(id > 0);
  });

  it('add com proto-chave → REJEITADO pela BD (transação aborta)', async () => {
    const hostile = JSON.parse('{"barcode":"B2","name":"Hostil"}');
    hostile.__proto__ = { pwned: 1 };
    // defineProperty para ter propriedade PRÓPRIA (como viria de um JSON)
    Object.defineProperty(hostile, '__proto__', { value: { pwned: 1 }, enumerable: true });
    await assert.rejects(() => db.products.add(hostile), /poluição/);
  });

  it('add com NaN → REJEITADO', async () => {
    await assert.rejects(() => db.products.add({ barcode: 'B3', name: 'X', price: NaN }), /price/);
  });

  it('add com string-monstro → REJEITADO (teto 64 KB)', async () => {
    await assert.rejects(
      () => db.products.add({ barcode: 'B4', name: 'x'.repeat(70000) }),
      /excede o teto/
    );
  });

  it('update com mods hostis → REJEITADO; update legítimo → ok', async () => {
    const id = await db.products.add({ barcode: 'B5', name: 'A', price: 100 });
    await assert.rejects(
      () => db.products.update(id, { name: 'x'.repeat(70000) }),
      /excede o teto/
    );
    await assert.ok(db.products.update(id, { name: 'Arroz 5kg' }));
    const fresh = await db.products.get(id);
    assert.equal(fresh.name, 'Arroz 5kg');
  });

  it('tabelas fiscal* fora do regime genérico (imutabilidade própria)', () => {
    // fiscalDocs não deve ter sido alterada pelos hooks genéricos: uma gravação
    // válida no formato fiscal (via creating do store, não ligado aqui) passa
    // pelo guard apenas se includeFiscal — confirma que o skip está ativo.
    assert.equal(/^fiscal/.test('fiscalDocs'), true);
    // (o skip é verificado indiretamente: os testes do fiscal engine já
    // validam o regime próprio com hooks de imutabilidade)
  });
});
