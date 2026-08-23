/**
 * offline-map.js — NexFatura (Mini-PDV Offline) — v5.3
 * Mapa embutido baseado em Leaflet (biblioteca local, sem CDN) com cache de
 * tiles em IndexedDB para funcionamento offline:
 *  - Cada tile visto com internet fica guardado na base NexFaturaTilesDB;
 *  - Sem internet, os tiles já visitados são servidos da cache;
 *  - Tiles nunca vistos mostram um padrão neutro (sem quebrar o mapa).
 * API pública:
 *   var m = OfflineMap.create(elementoHtml)
 *   m.addPin(lat, lng, estado, rótulo, aoTocar)
 *   m.fitToPins() / m.focus(lat, lng, zoom) / m.invalidateSize()
 *   m.pinCount / m.destroy()
 * Pins são desenhados com CSS (divIcon) — não precisa de imagens.
 */
(function (window) {
  'use strict';

  var OfflineMap = {};

  var HAS_L = typeof window.L !== 'undefined';
  var DB_NAME = 'NexFaturaTilesDB';
  var STORE = 'tiles';
  var TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
  var FALLBACK_VIEW = [-8.8368, 13.2344]; // Luanda — vista por omissão
  var FALLBACK_ZOOM = 11;

  // -----------------------------------------------------------------------
  // Cache de tiles em IndexedDB
  // -----------------------------------------------------------------------
  var cacheDb = null;

  function openCache() {
    if (cacheDb) return Promise.resolve(cacheDb);
    return new Promise(function (resolve) {
      if (!window.indexedDB) { resolve(null); return; }
      try {
        var req = window.indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = function (e) {
          e.target.result.createObjectStore(STORE);
        };
        req.onsuccess = function (e) { cacheDb = e.target.result; resolve(cacheDb); };
        req.onerror = function () { resolve(null); };
      } catch (e) { resolve(null); }
    });
  }

  function tileGet(key) {
    return openCache().then(function (db) {
      if (!db) return null;
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(STORE, 'readonly');
          var req = tx.objectStore(STORE).get(key);
          req.onsuccess = function () { resolve(req.result || null); };
          req.onerror = function () { resolve(null); };
        } catch (e) { resolve(null); }
      });
    });
  }

  function tilePut(key, blob) {
    return openCache().then(function (db) {
      if (!db || !blob) return;
      try {
        var tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put(blob, key);
      } catch (e) { /* cache é best-effort */ }
    });
  }

  /** TileLayer com cache: 1º tenta a cache, depois a rede (e guarda). */
  function registerOfflineTileLayer() {
    if (!HAS_L || L.TileLayer.Offline) return;

    L.TileLayer.Offline = L.TileLayer.extend({
      createTile: function (coords, done) {
        var layer = this;
        var tile = document.createElement('img');
        tile.alt = '';

        var key = this._tileCoordsToKey(coords);

        tileGet(key).then(function (blob) {
          if (blob) {
            // Cache hit — funciona 100% offline.
            tile.src = URL.createObjectURL(blob);
            setTimeout(function () { done(null, tile); }, 0);
            return;
          }
          // Cache miss — tenta rede; se conseguir, guarda para a próxima.
          fetch(layer.getTileUrl(coords))
            .then(function (resp) {
              if (!resp.ok) throw new Error('tile http ' + resp.status);
              return resp.blob();
            })
            .then(function (b) {
              tilePut(key, b);
              tile.src = URL.createObjectURL(b);
              done(null, tile);
            })
            .catch(function () {
              // Offline e sem cache — tile transparente; o CSS mostra padrão de grelha.
              tile.src = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
              done(new Error('tile indisponível'), tile);
            });
        });

        return tile;
      }
    });

    L.tileLayer.offline = function (url, opts) {
      opts = opts || {};
      opts.url = url; // guardado para clareza; getTileUrl usa template própria
      return new L.TileLayer.Offline(url, opts);
    };
  }

  // -----------------------------------------------------------------------
  // Pins por estado (CSS puro, sem imagens)
  // -----------------------------------------------------------------------
  var PIN_CLASS_BY_STATUS = {
    pending: 'delivery-pin-pending',
    enroute: 'delivery-pin-enroute',
    delivered: 'delivery-pin-delivered',
    failed: 'delivery-pin-failed'
  };

  function makePinIcon(status) {
    var cls = PIN_CLASS_BY_STATUS[status] || PIN_CLASS_BY_STATUS.pending;
    return L.divIcon({
      className: '',
      html: '<span class="delivery-pin ' + cls + '"></span>',
      iconSize: [22, 22],
      iconAnchor: [11, 11]
    });
  }

  // -----------------------------------------------------------------------
  // Criação do mapa
  // -----------------------------------------------------------------------
  OfflineMap.create = function (el) {
    if (!HAS_L || !el) {
      console.warn('OfflineMap: Leaflet ausente ou elemento inválido.');
      return null;
    }
    registerOfflineTileLayer();

    var map = L.map(el, {
      zoomControl: true,
      attributionControl: true,
      tap: true
    }).setView(FALLBACK_VIEW, FALLBACK_ZOOM);

    L.tileLayer.offline(TILE_URL, {
      maxZoom: 18,
      attribution: '&copy; OpenStreetMap'
    }).addTo(map);

    var pins = [];
    var inst = {
      map: map,

      addPin: function (lat, lng, status, label, onTap) {
        if (typeof lat !== 'number' || typeof lng !== 'number') return;
        var marker = L.marker([lat, lng], { icon: makePinIcon(status) }).addTo(map);
        if (label) marker.bindTooltip(label, { direction: 'top', offset: [0, -10] });
        if (onTap) marker.on('click', function () { onTap(); });
        pins.push(marker);
      },

      clearPins: function () {
        pins.forEach(function (m) { map.removeLayer(m); });
        pins = [];
      },

      fitToPins: function () {
        if (pins.length === 0) { map.setView(FALLBACK_VIEW, FALLBACK_ZOOM); return; }
        if (pins.length === 1) {
          map.setView(pins[0].getLatLng(), 15);
          return;
        }
        map.fitBounds(L.latLngBounds(pins.map(function (m) { return m.getLatLng(); })).pad(0.3));
      },

      focus: function (lat, lng, zoom) {
        map.setView([lat, lng], zoom || 16);
      },

      invalidateSize: function () {
        setTimeout(function () { map.invalidateSize(); }, 60);
      },

      get pinCount() { return pins.length; },
      // Compatibilidade ES5: também como método.
      countPins: function () { return pins.length; },

      destroy: function () {
        pins = [];
        map.remove();
      }
    };

    return inst;
  };

  window.OfflineMap = OfflineMap;
})(window);
