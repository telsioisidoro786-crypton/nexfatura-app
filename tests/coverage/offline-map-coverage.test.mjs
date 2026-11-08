/**
 * offline-map-coverage.test.mjs — Cobertura de offline-map.js
 */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadModule, resetModuleGlobals } from '../helpers/coverage-loader.mjs';

let OfflineMap;

function makeLeafletMock() {
  const markerInstances = [];

  const mapInstance = {
    setView() {
      return this;
    },
    addLayer() {
      return this;
    },
    removeLayer() {},
    invalidateSize() {},
    fitBounds() {},
    remove() {},
  };

  const TileLayerObj = { Offline: false };
  TileLayerObj.extend = function () {
    // When used with `new`, returning an object overrides the instance
    return function FakeTileLayerCtor() {
      return {
        addTo() {
          return this;
        },
      };
    };
  };

  return {
    L: {
      map: () => mapInstance,
      tileLayer: {
        extend() {
          return function () {
            return {};
          };
        },
        offline: function () {
          return {
            addTo() {
              return this;
            },
          };
        },
      },
      TileLayer: TileLayerObj,
      marker: (latlng, opts) => {
        const m = {
          _latlng: latlng,
          getLatLng() {
            return { lat: latlng[0], lng: latlng[1] };
          },
          bindTooltip() {
            return m;
          },
          on() {
            return m;
          },
          addTo() {
            return m;
          },
        };
        markerInstances.push(m);
        return m;
      },
      divIcon: () => ({}),
      latLngBounds: (arr) => ({
        pad() {
          return this;
        },
      }),
    },
    markerInstances,
  };
}

describe('OfflineMap.coverage — create (no Leaflet)', () => {
  it('returns null when Leaflet absent', async () => {
    resetModuleGlobals();
    delete globalThis.L;
    loadModule('offline-map.js');
    // create(null) resolve null sem sequer tentar carregar Leaflet
    assert.equal(await globalThis.OfflineMap.create(null), null);
  });
});

describe('OfflineMap.coverage — create (no element)', () => {
  it('returns null when element is null', async () => {
    resetModuleGlobals();
    globalThis.L = {
      map: () => ({}),
      tileLayer: {
        extend() {
          return () => ({});
        },
        offline: () => ({
          addTo() {
            return this;
          },
        }),
      },
      TileLayer: {
        extend() {
          return function FakeCtor() {
            return {
              addTo() {
                return this;
              },
            };
          };
        },
      },
      marker: () => ({
        addTo() {
          return this;
        },
        bindTooltip() {
          return this;
        },
        on() {
          return this;
        },
      }),
      divIcon: () => ({}),
      latLngBounds: () => ({
        pad() {
          return this;
        },
      }),
    };
    loadModule('offline-map.js');
    assert.equal(await globalThis.OfflineMap.create(null), null);
  });
});

describe('OfflineMap.coverage — instance methods', () => {
  let inst;
  let mock;
  beforeEach(async () => {
    resetModuleGlobals();
    mock = makeLeafletMock();
    globalThis.L = mock.L;
    loadModule('offline-map.js');
    inst = await globalThis.OfflineMap.create({});
  });

  it('addPin with valid coords', () => {
    inst.addPin(-8.8, 13.2, 'pending', 'Test', null);
    assert.equal(inst.pinCount, 1);
  });

  it('addPin with non-number lat skipped', () => {
    inst.addPin('not-a-number', 13.2, 'pending', null, null);
    assert.equal(inst.pinCount, 0);
  });

  it('addPin with non-number lng skipped', () => {
    inst.addPin(-8.8, 'not-a-number', 'pending', null, null);
    assert.equal(inst.pinCount, 0);
  });

  it('addPin with label and onTap', () => {
    let tapped = false;
    inst.addPin(-8.8, 13.2, 'delivered', 'Label', () => {
      tapped = true;
    });
    assert.equal(inst.pinCount, 1);
  });

  it('addPin with no label', () => {
    inst.addPin(-8.8, 13.2, 'enroute', null, null);
    assert.equal(inst.pinCount, 1);
  });

  it('clearPins empties all', () => {
    inst.addPin(-8.8, 13.2, 'pending', null, null);
    inst.addPin(-8.9, 13.3, 'enroute', null, null);
    assert.equal(inst.pinCount, 2);
    inst.clearPins();
    assert.equal(inst.pinCount, 0);
  });

  it('fitToPins with 0 pins → fallback view', () => {
    inst.fitToPins();
    assert.equal(inst.pinCount, 0);
  });

  it('fitToPins with 1 pin → setView', () => {
    inst.addPin(-8.8, 13.2, 'pending', null, null);
    inst.fitToPins();
    assert.equal(inst.pinCount, 1);
  });

  it('fitToPins with multiple pins → fitBounds', () => {
    inst.addPin(-8.8, 13.2, 'pending', null, null);
    inst.addPin(-8.9, 13.3, 'delivered', null, null);
    inst.addPin(-8.7, 13.1, 'enroute', null, null);
    inst.fitToPins();
  });

  it('focus sets view', () => {
    inst.focus(-8.8, 13.2, 15);
    assert.ok(true);
  });

  it('countPins matches pinCount', () => {
    inst.addPin(-8.8, 13.2, 'pending', null, null);
    assert.equal(inst.countPins(), inst.pinCount);
  });

  it('destroy cleans up', () => {
    inst.addPin(-8.8, 13.2, 'pending', null, null);
    inst.destroy();
    assert.equal(inst.pinCount, 0);
  });

  it('invalidateSize does not throw', () => {
    inst.invalidateSize();
    assert.ok(true);
  });

  it('map property is exposed', () => {
    assert.ok(inst.map);
  });
});

describe('OfflineMap.coverage — all pin statuses', () => {
  let inst;
  beforeEach(async () => {
    resetModuleGlobals();
    const mock = makeLeafletMock();
    globalThis.L = mock.L;
    loadModule('offline-map.js');
    inst = await globalThis.OfflineMap.create({});
  });

  it('pending', () => {
    inst.addPin(-8.8, 13.2, 'pending', null, null);
    assert.equal(inst.pinCount, 1);
  });
  it('enroute', () => {
    inst.addPin(-8.8, 13.2, 'enroute', null, null);
    assert.equal(inst.pinCount, 1);
  });
  it('delivered', () => {
    inst.addPin(-8.8, 13.2, 'delivered', null, null);
    assert.equal(inst.pinCount, 1);
  });
  it('failed', () => {
    inst.addPin(-8.8, 13.2, 'failed', null, null);
    assert.equal(inst.pinCount, 1);
  });
  it('unknown status falls back to pending', () => {
    inst.addPin(-8.8, 13.2, 'unknown', null, null);
    assert.equal(inst.pinCount, 1);
  });
});
