/**
 * db-coverage.test.mjs — Cobertura do módulo db.js (DbUpgrades)
 */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadModule, resetModuleGlobals } from '../helpers/coverage-loader.mjs';

let DbUpgrades;

function loadDb() {
  resetModuleGlobals();
  loadModule('vendor/dexie.min.js');
  loadModule('db.js');
  DbUpgrades = globalThis.DbUpgrades;
}

describe('DbUpgrades.coverage — module loaded', () => {
  beforeEach(loadDb);

  it('DbUpgrades object exists', () => {
    assert.ok(DbUpgrades);
    assert.equal(typeof DbUpgrades.ensureSettingsRow, 'function');
    assert.equal(typeof DbUpgrades.ensureAdminUser, 'function');
    assert.equal(typeof DbUpgrades.backfillMinStock, 'function');
    assert.equal(typeof DbUpgrades.patchMissingSettings, 'function');
  });
});
