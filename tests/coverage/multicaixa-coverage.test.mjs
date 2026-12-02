/** Testes de multicaixa.js (v1.23). */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let Multicaixa;

function load(entidade) {
  globalThis.window = globalThis;
  globalThis.getSettings = async () => ({ multicaixaEntity: entidade || '12345' });
  delete require.cache[require.resolve('../../www/js/multicaixa.js')];
  require('../../www/js/multicaixa.js');
  Multicaixa = globalThis.Multicaixa;
}

describe('Multicaixa.coverage', () => {
  beforeEach(() => load());

  it('gera referência com 9 dígitos e entidade', async () => {
    const r = await Multicaixa.gerar({ receiptNumber: 'MPD-20261202-0001', total: 1234.5 });
    assert.equal(r.entidade, '12345');
    assert.match(r.referencia, /^\d{9}$/);
    assert.equal(r.valor, 1234.5);
    assert.equal(r.linhas.length, 3);
  });

  it('referência é determinística (reimpressão estável)', async () => {
    const venda = { receiptNumber: 'MPD-20261202-0001', total: 1234.5 };
    const a = await Multicaixa.gerar(venda);
    const b = await Multicaixa.gerar(venda);
    assert.equal(a.referencia, b.referencia);
  });

  it('deteta multicaixa no método principal', () => {
    assert.equal(Multicaixa.usada({ paymentMethod: 'Multicaixa (TPA)' }), true);
    assert.equal(Multicaixa.usada({ paymentMethod: 'Dinheiro' }), false);
  });

  it('deteta multicaixa em pagamento misto', () => {
    assert.equal(Multicaixa.usada({ paymentMethod: 'Misto', payments: [
      { method: 'Dinheiro', amount: 100 },
      { method: 'Multicaixa (TPA)', amount: 100 },
    ] }), true);
  });

  it('usa entidade configurada', async () => {
    load('54321');
    const r = await Multicaixa.gerar({ receiptNumber: 'MPD-X', total: 10 });
    assert.equal(r.entidade, '54321');
  });

  it('gerarSync funciona sem config', () => {
    const r = Multicaixa.gerarSync({ receiptNumber: 'MPD-X', total: 10 });
    assert.equal(r.entidade, '12345');
    assert.match(r.referencia, /^\d{9}$/);
  });
});
