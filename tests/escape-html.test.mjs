/**
 * escape-html.test.mjs — App.escapeHtml (www/js/app.js, v1.7.1 Sprint 3)
 * Regressão da injeção em atributos: o helper antigo (truque
 * textContent→innerHTML) não escapava aspas — um nome de fornecedor com
 * `"` saía de value="..." e injetava atributos à vontade.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSandbox, loadModule } from './helpers/env.mjs';

const sandbox = createSandbox();
loadModule(sandbox, 'app.js');
const escapeHtml = sandbox.window.App.escapeHtml;

describe('escapeHtml — função pura com aspas (Sprint 3)', () => {
  it('escapa aspas duplas — injeção em value="…" está morta', () => {
    const evil = 'x" onfocus="alert(1)" autofocus="';
    const out = escapeHtml(evil);
    assert.ok(!out.includes('"'), 'nenhuma aspa crua pode sobreviver');
    assert.equal(out, 'x&quot; onfocus=&quot;alert(1)&quot; autofocus=&quot;');
  });

  it('preserva o comportamento antigo: < > & escapados', () => {
    assert.equal(escapeHtml('<b class="x">&'), '&lt;b class=&quot;x&quot;&gt;&amp;');
  });

  it('escapa aspa simples e backtick (defesa em profundidade)', () => {
    assert.equal(escapeHtml("'`"), '&#39;&#96;');
  });

  it('«&» é escapado PRIMEIRO — entidades pré-existentes não duplam mal', () => {
    // &amp; vira &amp;amp; (texto literal «&amp;»), nunca se corrompe em &
    assert.equal(escapeHtml('&amp;'), '&amp;amp;');
  });

  it('entradas degeneradas: null/undefined → vazio; número → dígitos', () => {
    assert.equal(escapeHtml(null), '');
    assert.equal(escapeHtml(undefined), '');
    assert.equal(escapeHtml(42), '42');
  });

  it('texto normal passa intocado', () => {
    assert.equal(escapeHtml('Fornecedor Kimbo Ltda'), 'Fornecedor Kimbo Ltda');
  });
});
