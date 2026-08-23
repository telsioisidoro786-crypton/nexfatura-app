/**
 * security.js — NexFatura (Mini-PDV Offline) — v1.5 «Blindagem»
 * Criptografia de PIN (PBKDF2 via WebCrypto) e limitação de tentativas.
 *
 * Formato do hash armazenado em users.pinHash:
 *   - Legado: hex de 16 chars (djb2+FNV em db.js) — verificado e depois
 *     atualizado automaticamente para o formato novo no primeiro login.
 *   - Novo:   'pbkdf2$<iterações>$<salt-base64>$<hash-base64>'
 *     O formato é auto-descritivo: permite evoluir iterações sem migração
 *     de schema (nada de versão nova da base).
 */
(function (window) {
  'use strict';

  var Security = {};

  // OWASP recomenda ≥ 210k p/ PBKDF2-SHA256; 150k equilibra segurança e
  // latência (~150–400 ms) em Androids modestos. Subir em futuras versões:
  // o formato guarda o valor usado por hash, hashes antigos continuam válidos.
  var DEFAULT_ITERATIONS = 150000;
  var SALT_BYTES = 16;

  // -----------------------------------------------------------------------
  // Lockout: 5 tentativas erradas → bloqueio de 15 minutos (por utilizador)
  // -----------------------------------------------------------------------
  var MAX_ATTEMPTS = 5;
  var LOCK_MS = 15 * 60 * 1000;
  var STORE_KEY = 'nexfatura_pin_lock';

  /** Núcleo puro (testável): estado {username: {fails, lockedUntil}} → decisão */
  function evaluateLockout(state, username, now) {
    var entry = state[username];
    if (!entry) {
      return { locked: false, remainingMs: 0, attemptsLeft: MAX_ATTEMPTS, state: state };
    }
    if (entry.lockedUntil && entry.lockedUntil > now) {
      return { locked: true, remainingMs: entry.lockedUntil - now, attemptsLeft: 0, state: state };
    }
    return { locked: false, remainingMs: 0, attemptsLeft: Math.max(0, MAX_ATTEMPTS - (entry.fails || 0)), state: state };
  }

  function readState() {
    try {
      return JSON.parse(localStorage.getItem(STORE_KEY) || '{}') || {};
    } catch (e) {
      return {};
    }
  }

  function writeState(state) {
    localStorage.setItem(STORE_KEY, JSON.stringify(state));
  }

  Security.LOCKOUT_POLICY = { maxAttempts: MAX_ATTEMPTS, lockMinutes: LOCK_MS / 60000 };

  /** Devolve {locked, remainingMin, attemptsLeft} para o utilizador. */
  Security.checkLockout = function (username) {
    var r = evaluateLockout(readState(), String(username || ''), Date.now());
    return {
      locked: r.locked,
      remainingMin: r.locked ? Math.ceil(r.remainingMs / 60000) : 0,
      attemptsLeft: r.attemptsLeft
    };
  };

  /** Registra tentativa falhada; devolve {locked, remainingMin} pós-registo. */
  Security.recordFailure = function (username) {
    var name = String(username || '');
    var now = Date.now();
    var state = readState();
    var r = evaluateLockout(state, name, now);
    if (r.locked) return Security.checkLockout(name);
    var entry = state[name] || { fails: 0 };
    entry.fails = (entry.fails || 0) + 1;
    if (entry.fails >= MAX_ATTEMPTS) {
      entry.lockedUntil = now + LOCK_MS;
      entry.fails = 0; // após cumprir o bloqueio, contador recomeça
    }
    state[name] = entry;
    writeState(state);
    return Security.checkLockout(name);
  };

  /** Limpa o histórico do utilizador (após login bem-sucedido). */
  Security.clearFailures = function (username) {
    var state = readState();
    delete state[String(username || '')];
    writeState(state);
  };

  // -----------------------------------------------------------------------
  // PBKDF2 via WebCrypto
  // -----------------------------------------------------------------------
  function subtle() {
    var c = (window.crypto || (typeof crypto !== 'undefined' ? crypto : null));
    if (!c || !c.subtle) throw new Error('WebCrypto indisponível neste dispositivo.');
    return c.subtle;
  }

  function bytesToB64(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s);
  }

  function b64ToBytes(b64) {
    var s = atob(b64);
    var out = new Uint8Array(s.length);
    for (var j = 0; j < s.length; j++) out[j] = s.charCodeAt(j);
    return out;
  }

  function deriveBits(passwordBytes, saltBytes, iterations) {
    return subtle().importKey('raw', passwordBytes, 'PBKDF2', false, ['deriveBits'])
      .then(function (key) {
        return subtle().deriveBits(
          { name: 'PBKDF2', hash: 'SHA-256', salt: saltBytes, iterations: iterations },
          key, 256
        );
      });
  }

  /**
   * Hash novo (assíncrono). Devolve 'pbkdf2$<iters>$<saltB64>$<hashB64>'.
   */
  Security.hashPin = function (pin) {
    var salt = new Uint8Array(SALT_BYTES);
    (window.crypto || crypto).getRandomValues(salt);
    var enc = new TextEncoder();
    return deriveBits(enc.encode(String(pin)), salt, DEFAULT_ITERATIONS)
      .then(function (bits) {
        return 'pbkdf2$' + DEFAULT_ITERATIONS + '$' + bytesToB64(salt) + '$' +
          bytesToB64(new Uint8Array(bits));
      });
  };

  /**
   * Verificação unificada. Aceita hash legado ou pbkdf2.
   * Devolve Promise<{ ok: bool, needsUpgrade: bool }> — needsUpgrade=true
   * quando validou pelo formato legado (o chamador deve re-gravar com
   * Security.hashPin no próximo save do utilizador).
   */
  Security.verifyPin = function (pin, stored) {
    var p = String(pin);
    var s = String(stored || '');
    if (s.indexOf('pbkdf2$') === 0) {
      var parts = s.split('$');
      var iterations = parseInt(parts[1], 10);
      var salt, expected;
      try {
        salt = b64ToBytes(parts[2]);
        expected = b64ToBytes(parts[3]);
      } catch (e) {
        return Promise.resolve({ ok: false, needsUpgrade: false });
      }
      var enc = new TextEncoder();
      return deriveBits(enc.encode(p), salt, iterations).then(function (bits) {
        var got = new Uint8Array(bits);
        // comparação em tempo constante (evita leak por early-return)
        var diff = got.length ^ expected.length;
        for (var i = 0; i < got.length && i < expected.length; i++) {
          diff |= got[i] ^ expected[i];
        }
        return { ok: diff === 0, needsUpgrade: false };
      }).catch(function () {
        return { ok: false, needsUpgrade: false };
      });
    }
    // Formato legado (djb2+FNV síncrono de db.js)
    var legacyOk = typeof window.hashPin === 'function' && window.hashPin(p) === s;
    return Promise.resolve({ ok: legacyOk, needsUpgrade: legacyOk });
  };

  /**
   * true se o hash corresponde ao PIN inicial «1234» (qualquer formato).
   * Usado para: dica no ecrã de bloqueio + troca obrigatória pós-login.
   */
  Security.isDefaultPinHash = function (stored) {
    var s = String(stored || '');
    if (s.indexOf('pbkdf2$') === 0) {
      return Security.verifyPin(window.DEFAULT_ADMIN_PIN, s).then(function (r) { return r.ok; });
    }
    return Promise.resolve(typeof window.hashPin === 'function' &&
      window.hashPin(window.DEFAULT_ADMIN_PIN) === s);
  };

  window.Security = Security;
})(window);
