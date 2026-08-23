/**
 * parse-currency.test.mjs — App.parseCurrencyInput (www/js/app.js)
 * Função crítica: 12+ pontos de entrada de dinheiro em 8 módulos.
 * Casos derivados da docstring da própria função e das heurísticas pt-AO.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSandbox, loadModule } from './helpers/env.mjs';

const sandbox = createSandbox();
loadModule(sandbox, 'app.js');
const parse = sandbox.window.App.parseCurrencyInput;

describe('parseCurrencyInput — passagem direta de números', () => {
  it('devolve o número tal como vem', () => {
    assert.equal(parse(1250), 1250);
    assert.equal(parse(10.5), 10.5);
    assert.equal(parse(0), 0);
  });

  it('NaN e Infinity tornam-se 0', () => {
    assert.equal(parse(NaN), 0);
    assert.equal(parse(Infinity), 0);
    assert.equal(parse(-Infinity), 0);
  });
});

describe('parseCurrencyInput — entradas vazias ou inválidas', () => {
  it('vazio, null, espaços e lixo → 0', () => {
    for (const input of ['', null, undefined, '   ', 'abc', 'Kz']) {
      assert.equal(parse(input), 0, `input ${JSON.stringify(input)}`);
    }
  });
});

describe('parseCurrencyInput — formato do teclado numérico (ponto decimal)', () => {
  it('«10.50» → 10.5', () => assert.equal(parse('10.50'), 10.5));
  it('«10.5» → 10.5', () => assert.equal(parse('10.5'), 10.5));
  it('«0.5» → 0.5', () => assert.equal(parse('0.5'), 0.5));
  it('«0» → 0', () => assert.equal(parse('0'), 0));
});

describe('parseCurrencyInput — milhares pt-AO com ponto', () => {
  it('«1.250» → 1250 (3 casas = milhar)', () => assert.equal(parse('1.250'), 1250));
  it('«100.000» → 100000', () => assert.equal(parse('100.000'), 100000));
  it('«1.250.000» → 1250000 (vários pontos)', () => assert.equal(parse('1.250.000'), 1250000));
  it('«1234.5678» mantém-se decimal (parte inteira > 3 dígitos)', () =>
    assert.equal(parse('1234.5678'), 1234.5678));
});

describe('parseCurrencyInput — EXCEÇÃO documentada «0.500» ⇒ 0,5', () => {
  // Docstring: "exceto quando começa por 0 («0.500»⇒0,5)"
  it('«0.500» → 0.5 (valor colado em estilo ponto-decimal)', () =>
    assert.equal(parse('0.500'), 0.5));
  it('«0.250» → 0.25… na verdade 3 casas: comportamento documentado diz decimal', () =>
    assert.equal(parse('0.750'), 0.75));
});

describe('parseCurrencyInput — vírgula como decimal (pt-AO)', () => {
  it('«0,5» → 0.5', () => assert.equal(parse('0,5'), 0.5));
  it('«10,55» → 10.55', () => assert.equal(parse('10,55'), 10.55));
  it('«1250,50» → 1250.5', () => assert.equal(parse('1250,50'), 1250.5));
});

describe('parseCurrencyInput — misto (ponto milhares + vírgula decimal)', () => {
  it('«1.250,50» → 1250.5', () => assert.equal(parse('1.250,50'), 1250.5));
  it('«12.500,50» → 12500.5', () => assert.equal(parse('12.500,50'), 12500.5));
  it('«1.250.000,99» → 1250000.99', () => assert.equal(parse('1.250.000,99'), 1250000.99));
});

describe('parseCurrencyInput — texto com símbolos de moeda', () => {
  it('«Kz 1.250,50» → 1250.5', () => assert.equal(parse('Kz 1.250,50'), 1250.5));
  it('«1.250,50 Kz» → 1250.5', () => assert.equal(parse('1.250,50 Kz'), 1250.5));
});

describe('parseCurrencyInput — segurança (nunca negativo)', () => {
  it('«-500» → 0 (clamp a zero)', () => assert.equal(parse('-500'), 0));
});
