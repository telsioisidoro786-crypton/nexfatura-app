/**
 * printer-escpos-coverage.test.mjs — v1.17.0
 * Cobre a API real do plugin BTPrinter e os comandos ESC/POS gerados.
 */
import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadModule, resetModuleGlobals } from '../helpers/coverage-loader.mjs';

let EscposPrinter;
let chamadas;

function fakePlugin() {
  chamadas = [];
  const api = {
    status: (ok) => ok && ok(),
    list: (ok) => ok && ok(['IMPRESSORA-01', 'POS-58']),
    connect: function (ok, err, nome) {
      chamadas.push(['connect', nome]);
      ok && ok();
    },
    disconnect: (ok) => ok && ok(),
    print: function (ok, err, texto) {
      chamadas.push(['print', texto]);
      ok && ok();
    },
    printPOSCommand: function (ok, err, hex) {
      chamadas.push(['pos', hex]);
      ok && ok();
    },
  };
  return api;
}

function load() {
  resetModuleGlobals();
  globalThis.window = globalThis;
  globalThis.BTPrinter = fakePlugin();
  globalThis.PrintQueue = { enqueue: (fn) => fn() };
  loadModule('printer-escpos.js');
  EscposPrinter = globalThis.EscposPrinter;
}

describe('EscposPrinter.coverage — API real do plugin', () => {
  beforeEach(load);
  afterEach(() => {
    delete globalThis.BTPrinter;
    delete globalThis.PrintQueue;
  });

  it('isAvailable() true com print/printPOSCommand/connect/list', () => {
    assert.equal(EscposPrinter.isAvailable(), true);
  });

  it('isAvailable() false quando falta printPOSCommand', () => {
    delete globalThis.BTPrinter.printPOSCommand;
    assert.equal(EscposPrinter.isAvailable(), false);
  });

  it('list() devolve objectos com nome e transport escpos-bluetooth', async () => {
    const lista = await EscposPrinter.list();
    assert.equal(lista.length, 2);
    assert.equal(lista[0].name, 'IMPRESSORA-01');
    assert.equal(lista[0].identifier, 'IMPRESSORA-01');
    assert.equal(lista[0].transport, 'escpos-bluetooth');
  });

  it('print() conecta pelo nome (callback primeiro), envia texto e corta', async () => {
    await EscposPrinter.configure({ enabled: true });
    await EscposPrinter.print({ name: 'POS-58', identifier: 'POS-58' }, 'RECIBO\nTOTAL 100 Kz');
    assert.equal(chamadas[0][0], 'connect');
    assert.equal(chamadas[0][1], 'POS-58');
    assert.equal(chamadas[1][0], 'print');
    assert.ok(chamadas[1][1].includes('TOTAL'));
    const corte = chamadas.find((c) => c[0] === 'pos');
    assert.equal(corte[1], '1D 56 42 00');
  });

  it('print() funciona sem flag escposEnabled (v1.21)', async () => {
    await EscposPrinter.configure({ enabled: false });
    const r = await EscposPrinter.print({ identifier: 'POS-58' }, 'x');
    assert.equal(r, undefined); // resolve sem erro; a seleção da impressora autoriza
  });
});

describe('EscposPrinter.coverage — comandos ESC/POS', () => {
  beforeEach(load);

  it('cmdInit/cmdCut/cmdFeed produzem bytes corretos', () => {
    assert.equal(EscposPrinter.cmdInit(), '\x1b@');
    assert.equal(EscposPrinter.cmdCut(), '\x1dVB\x00');
    assert.equal(EscposPrinter.cmdFeed(3), '\x1b\x64\x03');
  });

  it('cmdQrCode gera 4 comandos GS ( k com dados', () => {
    const cmds = EscposPrinter.cmdQrCode('FT 2026/1');
    assert.equal(cmds.length, 4);
    assert.deepEqual(cmds[0].slice(0, 5), [0x1d, 0x28, 0x6b, 0x0b, 0x00]);
    assert.equal(cmds[2][5], 0x31);
    assert.equal(cmds[2][6], 0x43);
    assert.ok(cmds[2].length > 8);
  });

  it('cmdBarcode gera GS h + GS k CODE128', () => {
    const cmds = EscposPrinter.cmdBarcode('12345678');
    assert.equal(cmds.length, 2);
    assert.deepEqual(cmds[0], [0x1d, 0x68, 0x28]);
    assert.equal(cmds[1][0], 0x1d);
    assert.equal(cmds[1][1], 0x6b);
    assert.equal(cmds[1][2], 0x49);
    assert.equal(cmds[1][3], 8);
  });

  it('buildReceipt inclui init, centro, linhas e corte', () => {
    const texto = EscposPrinter.buildReceipt(['NexFatura', 'TOTAL 100']);
    assert.ok(texto.startsWith('\x1b@\x1ba\x01'));
    assert.ok(texto.includes('NexFatura\n'));
    assert.ok(texto.includes('\x1dVB\x00'));
  });
});
