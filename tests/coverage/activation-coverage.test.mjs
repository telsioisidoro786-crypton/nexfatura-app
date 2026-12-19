/** Cobertura de activation.js e telemetry.js (v1.18). */
import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadModule, resetModuleGlobals } from '../helpers/coverage-loader.mjs';
import qrcode from 'qrcode-generator';

let Activation, Telemetry;
let storage;

function fakeStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}

function load() {
  resetModuleGlobals();
  storage = fakeStorage();
  globalThis.window = globalThis;
  globalThis.localStorage = storage;
  globalThis.document = {
    getElementById: () => null,
    createElement: () => ({ style: {}, addEventListener() {}, remove() {} }),
    body: { appendChild() {} },
  };
  globalThis.dispatchEvent = () => {};
  globalThis.CustomEvent = class {};
  globalThis.QrGenerator = qrcode; // v1.27.8
  loadModule('activation.js');
  loadModule('telemetry.js');
  Activation = globalThis.Activation;
  Telemetry = globalThis.Telemetry;
}

describe('Activation.coverage', () => {
  beforeEach(load);
  afterEach(() => { delete globalThis.document; delete globalThis.CustomEvent; });

  it('gera installationId estável', () => {
    const a = Activation.installationId();
    const b = Activation.installationId();
    assert.equal(a, b);
    assert.match(a, /^[0-9a-f-]{36}$/i);
  });

  it('sem token não está ativo', () => {
    assert.equal(Activation.isActive(), false);
  });

  it('v1.27.8 — QR do ID do dispositivo é gerado com qrcode-generator', () => {
    assert.equal(typeof Activation.deviceIdQr, 'function');
    assert.equal(typeof Activation.showDeviceIdQr, 'function');
    assert.equal(typeof Activation.scanActivationQr, 'function');
    const qr = Activation.deviceIdQr();
    assert.equal(typeof qr, 'string');
    assert.match(qr, /^data:image\/(png|gif);base64,/);
    assert.ok(qr.length > 500);
  });

  it('v1.26.2 — assinatura falsa NÃO ativa (isActive exige verifyToken no boot)', async () => {
    const payload = Buffer.from(JSON.stringify({
      installationId: Activation.installationId(),
      validUntil: '2030-01-01',
    })).toString('base64url');
    storage.setItem('nexfatura_activation_token', payload + '.sig');
    // Sem WebCrypto no ambiente de teste, verifyToken() falha → isActive() falha.
    // Isto é a correção da vulnerabilidade: token modificado no storage não ativa.
    assert.equal(await Activation.verifyToken(), false);
    assert.equal(Activation.isActive(), false);
    assert.equal(Activation.info().validUntil, '2030-01-01');

    const expirado = Buffer.from(JSON.stringify({
      installationId: Activation.installationId(),
      validUntil: '2020-01-01',
    })).toString('base64url');
    storage.setItem('nexfatura_activation_token', expirado + '.sig');
    assert.equal(Activation.isActive(), false);
  });

  it('v1.27.8 — token para qualquer dispositivo (ID vazio) ativa e permanece ativo', async () => {
    // Token real assinado pelo painel, sem installationId (válido até 2027-12-31).
    const TOKEN = 'eyJhcHAiOiJOZXhGYXR1cmEiLCJ0eXBlIjoiYWN0aXZhdGlvbiIsInYiOjIsImxpY2Vuc2VJZCI6MTAsImluc3RhbGxhdGlvbklkIjoiIiwidmFsaWRVbnRpbCI6IjIwMjctMTItMzEifQ.9Mbrd8vtC4xcFFHNABah1d47vR6zbVDl_TQegO2JCB32jiWzfltDG2vq9xkVgTkUNT248KMWMLorYTvLIuSpAg';
    const r = await Activation.importActivationFile(TOKEN);
    assert.equal(r.ok, true);
    assert.equal(Activation.info().installationId, '');
    assert.equal(Activation.info().licenseId, 10);
    assert.equal(await Activation.verifyToken(), true);
    // O bug antigo fazia isActive() devolver false aqui → overlay reaparecia no boot.
    assert.equal(Activation.isActive(), true);
  });

  it('v1.27.9 — scanner ML Kit chamado com (options, success, failure)', async () => {
    let args = null;
    globalThis.cordova = {
      plugins: {
        mlkit: {
          barcodeScanner: {
            scan: (...a) => { args = a; },
          },
        },
      },
    };
    try {
      const promessa = Activation.scanActivationQr();
      assert.ok(args, 'scan não foi chamado');
      assert.equal(args.length, 3);
      assert.equal(args[0].barcodeFormats.QRCode, true);
      assert.equal(typeof args[1], 'function');
      assert.equal(typeof args[2], 'function');
      // O resultado nativo ia parar ao handler de erro (→ "[object Object]").
      args[1]({ text: 'TOKEN-LIDO', format: 'QR_CODE' });
      assert.equal(await promessa, 'TOKEN-LIDO');
    } finally {
      delete globalThis.cordova;
    }
  });

  it('v1.28 — registo da instalação envia o token assinado ao painel', async () => {
    storage.setItem('nexfatura_activation_token', 'corpo.assinatura');
    let chamada = null;
    const fetchOriginal = globalThis.fetch;
    globalThis.fetch = (url, opts) => {
      chamada = { url, body: JSON.parse(opts.body) };
      return Promise.resolve({ json: () => Promise.resolve({ ok: true }) });
    };
    globalThis.getSettings = async () => ({ companyName: 'Loja Teste', companyNIF: '123' });
    try {
      const r = await Activation.registerInstallation();
      assert.equal(r.ok, true);
      assert.match(chamada.url, /\/api\/activation\/register$/);
      assert.equal(chamada.body.token, 'corpo.assinatura');
      assert.equal(chamada.body.installationId, Activation.installationId());
      assert.equal(chamada.body.businessName, 'Loja Teste');
    } finally {
      globalThis.fetch = fetchOriginal;
      delete globalThis.getSettings;
    }
  });

  it('endpoint por omissão e override', () => {
    assert.equal(Activation.endpoint(), 'http://127.0.0.1:8787');
    Activation.setEndpoint('http://192.168.1.10:8787/');
    assert.equal(Activation.endpoint(), 'http://192.168.1.10:8787');
  });

  it('deactivate remove o token', () => {
    storage.setItem('nexfatura_activation_token', 'x.y');
    Activation.deactivate();
    assert.equal(Activation.token(), null);
  });
});

describe('Telemetry.coverage', () => {
  beforeEach(load);

  it('send() não envia quando inativo', async () => {
    const r = await Telemetry.send();
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'inativo');
  });

  it('init() arranca sem erro', async () => {
    assert.equal(await Telemetry.init({ intervalMs: 60000 }), true);
  });
});
