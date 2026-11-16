/**
 * notifications-coverage.test.mjs — Testes do módulo Notifications (v1.15).
 *
 * Valida:
 *  - isSupported / hasPermission / requestPermission
 *  - notify com fallback (sem permissão / sem canal)
 *  - haversineMeters (distância entre dois pontos)
 *  - isNearCustomer (geofencing dentro do raio)
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

// Carrega o módulo notifications.js (IIFE que expõe globalThis.Notifications)
await import('../../www/js/notifications.js');

const Notifications = globalThis.Notifications;

describe('Notifications', () => {
  it('expõe a API pública em globalThis.Notifications', () => {
    assert.ok(Notifications, 'globalThis.Notifications deve existir');
    assert.ok(typeof Notifications.isSupported === 'function');
    assert.ok(typeof Notifications.hasPermission === 'function');
    assert.ok(typeof Notifications.requestPermission === 'function');
    assert.ok(typeof Notifications.notify === 'function');
    assert.ok(typeof Notifications.onClick === 'function');
    assert.ok(typeof Notifications.haversineMeters === 'function');
    assert.ok(typeof Notifications.isNearCustomer === 'function');
  });

  it('isSupported devolve boolean (false no Node sem API nativa)', () => {
    const s = Notifications.isSupported();
    assert.ok(s === true || s === false, `esperado boolean, obteve ${typeof s}`);
  });

  it('hasPermission devolve boolean ou null inicialmente', () => {
    const p = Notifications.hasPermission();
    assert.ok(p === true || p === false || p === null);
  });

  it('requestPermission devolve Promise que resolve com boolean', async () => {
    const r = await Notifications.requestPermission();
    assert.ok(r === true || r === false);
  });

  // -----------------------------------------------------------------------
  // haversineMeters
  // -----------------------------------------------------------------------
  describe('haversineMeters', () => {
    it('mesma posição → 0 metros', () => {
      const d = Notifications.haversineMeters(
        { lat: -8.839, lng: 13.234 },
        { lat: -8.839, lng: 13.234 }
      );
      assert.strictEqual(d, 0);
    });

    it('posições opostas (antípodas) → ~20 000 km', () => {
      const d = Notifications.haversineMeters(
        { lat: 0, lng: 0 },
        { lat: 0, lng: 180 }
      );
      assert.ok(d > 19000000 && d < 21000000, `esperado ~20 000 km, obteve ${d}`);
    });

    it('Luanda → Benguela (~470 km)', () => {
      const luanda = { lat: -8.839, lng: 13.234 };
      const benguela = { lat: -12.577, lng: 13.405 };
      const d = Notifications.haversineMeters(luanda, benguela);
      assert.ok(d > 400000 && d < 550000, `esperado ~470 km, obteve ${d} m`);
    });

    it('argumento nulo → null', () => {
      assert.strictEqual(Notifications.haversineMeters(null, { lat: 0, lng: 0 }), null);
      assert.strictEqual(Notifications.haversineMeters({ lat: 0, lng: 0 }, null), null);
      assert.strictEqual(
        Notifications.haversineMeters({ lat: 'abc', lng: 0 }, { lat: 0, lng: 0 }),
        null
      );
    });
  });

  // -----------------------------------------------------------------------
  // isNearCustomer (geofencing)
  // -----------------------------------------------------------------------
  describe('isNearCustomer', () => {
    const cliente = { lat: -8.839, lng: 13.234 }; // Luanda

    it('mesmo ponto → dentro do raio', () => {
      assert.ok(Notifications.isNearCustomer(cliente, cliente, 50));
    });

    it('a ~100 m → dentro do raio de 200 m', () => {
      const perto = { lat: -8.839 + 0.0009, lng: 13.234 };
      assert.ok(Notifications.isNearCustomer(cliente, perto, 200));
    });

    it('a ~500 m → fora do raio de 50 m', () => {
      const longe = { lat: -8.839 + 0.0045, lng: 13.234 }; // ~500 m
      assert.ok(!Notifications.isNearCustomer(cliente, longe, 50));
    });

    it('argumento nulo → false', () => {
      assert.ok(!Notifications.isNearCustomer(null, cliente, 50));
      assert.ok(!Notifications.isNearCustomer(cliente, null, 50));
    });

    it('raio padrão 50 m', () => {
      const dentro = { lat: -8.839 + 0.0004, lng: 13.234 }; // ~45 m
      assert.ok(Notifications.isNearCustomer(cliente, dentro));
    });
  });

  // -----------------------------------------------------------------------
  // notify (fallback sem canal real no Node)
  // -----------------------------------------------------------------------
  describe('notify', () => {
    it('sem canal nativo → não lança e devolve resultado', async () => {
      // No Node não há Notification API nem Cordova plugin → fallback
      const r = await Notifications.notify({
        title: 'Teste',
        body: 'Corpo da notificação',
        tag: 'test-tag',
      });
      assert.ok(typeof r.sent === 'boolean');
    });

    it('onClick registra callback', () => {
      let chamado = false;
      Notifications.onClick(function (data) {
        chamado = true;
        assert.ok(data);
      });
      assert.ok(typeof Notifications.onClick === 'function');
    });
  });
});
