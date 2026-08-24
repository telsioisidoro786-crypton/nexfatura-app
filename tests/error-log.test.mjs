/**
 * error-log.test.mjs — Log de erros persistente (www/js/app.js, v1.7)
 * Regressão do anel em localStorage: limite máximo, dedupe de repetidos,
 * campos de contexto e API App.getErrorLog/pushErrorLog/clearErrorLog.
 */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createSandbox, loadModule } from './helpers/env.mjs';

const sandbox = createSandbox();
loadModule(sandbox, 'app.js');
const App = sandbox.window.App;

describe('error log — anel persistente', () => {
  beforeEach(() => App.clearErrorLog());

  it('push + get devolve a entrada com contexto', () => {
    App.pushErrorLog('Falha X', new Error('boom').stack);
    const log = App.getErrorLog();
    assert.equal(log.length, 1);
    assert.equal(log[0].kind, 'manual');
    assert.match(log[0].message, /Falha X/);
    assert.ok(log[0].at); // carimbado
    // v1.7.1 — compara com a FONTE DA VERDADE em vez de versão hardcoded
    // (o bump 1.6.0→1.7.0 partia este teste sem motivo real).
    assert.equal(log[0].version, App.updateConfig.version);
  });

  it('erro repetido <60s faz dedupe incrementando count', () => {
    App.pushErrorLog('Mesmo erro');
    App.pushErrorLog('Mesmo erro');
    App.pushErrorLog('Outro erro');
    const log = App.getErrorLog();
    assert.equal(log.length, 2);
    const dup = log.find((e) => e.message.includes('Mesmo erro'));
    assert.equal(dup.count, 2);
  });

  it('anel corta em 50 entradas (mais antigas descartadas)', () => {
    for (let i = 0; i < 55; i++) App.pushErrorLog('Erro #' + i);
    const log = App.getErrorLog();
    assert.equal(log.length, 50);
    assert.match(log[log.length - 1].message, /Erro #54/); // mais recente no fim
    assert.ok(!log.some((e) => e.message.includes('Erro #0'))); // antigo saiu
  });

  it('clearErrorLog esvazia o registo', () => {
    App.pushErrorLog('algo');
    App.clearErrorLog();
    assert.equal(App.getErrorLog().length, 0);
  });
});
