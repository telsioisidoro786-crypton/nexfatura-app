/**
 * csv.test.mjs — App.csvCell (www/js/app.js, v1.8.1 correção B2)
 * Células de CSV para Excel pt: números com vírgula decimal, null/
 * undefined nunca viram o literal «undefined», strings perigosas escapadas.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSandbox, loadModule } from './helpers/env.mjs';

const sandbox = createSandbox();
loadModule(sandbox, 'app.js');
const csvCell = sandbox.window.App.csvCell;

describe('csvCell — números em formato pt (delimitador «;»)', () => {
  it('inteiro → duas casas e vírgula («1500,00» — antes era «1500» ponto-flutuante cru)', () => {
    assert.equal(csvCell(1500), '1500,00');
  });

  it('decimal com ponto → vírgula («1500,50» — antes o Excel lia como texto/data)', () => {
    assert.equal(csvCell(1500.5), '1500,50');
  });

  it('zero é um valor real, não vazio', () => {
    assert.equal(csvCell(0), '0,00');
  });

  it('NaN/Infinity → célula vazia (nunca lixo no relatório)', () => {
    assert.equal(csvCell(NaN), '');
    assert.equal(csvCell(Infinity), '');
  });
});

describe('csvCell — ausência de valor', () => {
  it('null/undefined/«» → célula vazia (antes imprimia «undefined» literal)', () => {
    assert.equal(csvCell(null), '');
    assert.equal(csvCell(undefined), '');
    assert.equal(csvCell(''), '');
  });
});

describe('csvCell — strings', () => {
  it('texto simples passa limpo', () => {
    assert.equal(csvCell('Concluída'), 'Concluída');
  });

  it('com «;» ou «"» → quoted e aspas duplicadas (RFC 4180)', () => {
    assert.equal(csvCell('a;b'), '"a;b"');
    assert.equal(csvCell('diz "oi"'), '"diz ""oi"""');
  });
});
