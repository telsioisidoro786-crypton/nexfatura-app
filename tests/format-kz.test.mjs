/**
 * format-kz.test.mjs — App.formatKz (www/js/app.js)
 * Formatação de Kwanza pt-AO: «1.250,50 Kz». Testes de caracterização:
 * fixam o comportamento atual para refatorações futuras não quebrarem recibos.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSandbox, loadModule } from './helpers/env.mjs';

const sandbox = createSandbox();
loadModule(sandbox, 'app.js');
const formatKz = sandbox.window.App.formatKz;

describe('formatKz — formatação pt-AO', () => {
  it('0 → «0,00 Kz»', () => assert.equal(formatKz(0), '0,00 Kz'));
  it('100 → «100,00 Kz»', () => assert.equal(formatKz(100), '100,00 Kz'));
  it('1250.5 → «1.250,50 Kz»', () => assert.equal(formatKz(1250.5), '1.250,50 Kz'));
  it('4500 → «4.500,00 Kz»', () => assert.equal(formatKz(4500), '4.500,00 Kz'));
  it('1234567.891 → arredonda a 2 casas: «1.234.567,89 Kz»', () =>
    assert.equal(formatKz(1234567.891), '1.234.567,89 Kz'));
  it('valores < 1000 não têm separador de milhares', () =>
    assert.equal(formatKz(999.99), '999,99 Kz'));
});

describe('formatKz — entradas degeneradas (caracterização)', () => {
  it('NaN/undefined → tratado como 0: «0,00 Kz»', () => {
    assert.equal(formatKz(NaN), '0,00 Kz');
    assert.equal(formatKz(undefined), '0,00 Kz');
  });
});
