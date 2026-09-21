/**
 * printer-coverage.test.mjs — Cobertura das funções puras de printer.js
 * (columnsForPaperWidth, pxForPaperWidth, describeError, androidVersion,
 *  capabilities)
 */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadModule, resetModuleGlobals } from '../helpers/coverage-loader.mjs';

let Printer;

function loadPrinter() {
  resetModuleGlobals();
  loadModule('printer.js');
  Printer = globalThis.Printer;
}

describe('Printer.coverage — columnsForPaperWidth', () => {
  beforeEach(loadPrinter);

  it('58mm → 32 columns', () => assert.equal(Printer.columnsForPaperWidth('58'), 32));
  it('80mm → 48 columns', () => assert.equal(Printer.columnsForPaperWidth('80'), 48));
  it('unknown → 32 (default)', () => assert.equal(Printer.columnsForPaperWidth('unknown'), 32));
  it('empty → 32', () => assert.equal(Printer.columnsForPaperWidth(''), 32));
});

describe('Printer.coverage — pxForPaperWidth', () => {
  beforeEach(loadPrinter);

  it('58mm → 384px', () => assert.equal(Printer.pxForPaperWidth('58'), 384));
  it('80mm → 576px', () => assert.equal(Printer.pxForPaperWidth('80'), 576));
  it('unknown → 384 (default)', () => assert.equal(Printer.pxForPaperWidth('xx'), 384));
});

describe('Printer.coverage — describeError', () => {
  beforeEach(loadPrinter);

  it('BT_PERM_DENIED', () => {
    const msg = Printer.describeError(new Error('BT_PERM_DENIED'));
    assert.ok(msg.includes('Bluetooth'));
  });
  it('NO_BLUETOOTH_API', () => {
    const msg = Printer.describeError(new Error('NO_BLUETOOTH_API'));
    assert.ok(msg.includes('indisponível'));
  });
  it('NO_USB_API', () => {
    const msg = Printer.describeError(new Error('NO_USB_API'));
    assert.ok(msg.includes('USB'));
  });
  it('BT_TIMEOUT:BT_CONNECT', () => {
    const msg = Printer.describeError(new Error('BT_TIMEOUT:BT_CONNECT'));
    assert.ok(msg.includes('10s'));
  });
  it('BT_TIMEOUT:BT_WRITE', () => {
    const msg = Printer.describeError(new Error('BT_TIMEOUT:BT_WRITE'));
    assert.ok(msg.includes('papel'));
  });
  it('BT_TIMEOUT:generic', () => {
    const msg = Printer.describeError(new Error('BT_TIMEOUT:SOMETHING'));
    assert.ok(msg.includes('demorou'));
  });
  it('Falha ao enviar dados', () => {
    const msg = Printer.describeError(new Error('Falha ao enviar dados'));
    assert.ok(msg.includes('Ligação'));
  });
  it('Não foi possível ligar via Bluetooth', () => {
    const msg = Printer.describeError(new Error('Não foi possível ligar via Bluetooth'));
    assert.ok(msg.includes('Ligação'));
  });
  it('Dispositivo USB não encontrado', () => {
    const msg = Printer.describeError(new Error('Dispositivo USB não encontrado'));
    assert.ok(msg.includes('USB não encontrado'));
  });
  it('Volte a emparelhar', () => {
    const msg = Printer.describeError(new Error('Volte a emparelhar'));
    assert.ok(msg.includes('Volte a emparelhar'));
  });
  it('generic error → message passthrough', () => {
    const msg = Printer.describeError(new Error('something else'));
    assert.equal(msg, 'something else');
  });
  it('null → empty string', () => {
    const msg = Printer.describeError(null);
    assert.equal(msg, '');
  });
  it('undefined → empty string', () => {
    const msg = Printer.describeError(undefined);
    assert.equal(msg, '');
  });
  it('string input', () => {
    const msg = Printer.describeError('BT_PERM_DENIED');
    assert.ok(msg.includes('Bluetooth'));
  });
});

describe('Printer.coverage — androidVersion', () => {
  beforeEach(() => {
    resetModuleGlobals();
    globalThis.navigator = { userAgent: 'Mozilla/5.0 (Linux; Android 12; Pixel 5)' };
    loadModule('printer.js');
    Printer = globalThis.Printer;
  });

  it('Android 12 detected', () => assert.equal(Printer.androidVersion(), 12));
});

describe('Printer.coverage — androidVersion (no Android)', () => {
  beforeEach(() => {
    resetModuleGlobals();
    globalThis.navigator = { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' };
    loadModule('printer.js');
    Printer = globalThis.Printer;
  });

  it('non-Android → 0', () => assert.equal(Printer.androidVersion(), 0));
});

describe('Printer.coverage — capabilities', () => {
  beforeEach(loadPrinter);

  it('returns object with expected keys', () => {
    const caps = Printer.capabilities();
    assert.equal(typeof caps.bluetoothSerial, 'boolean');
    assert.equal(typeof caps.webBluetooth, 'boolean');
    assert.equal(typeof caps.webUsb, 'boolean');
    assert.equal(caps.systemPrint, true);
  });
});
