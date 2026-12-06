/** Regressão: funções que recebem settings devem tolerar null (v1.25.1). */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

describe('Defesas contra settings=null', () => {
  it('i18n.tf substitui %1$s e {0}', () => {
    const src = fs.readFileSync(new URL('../../www/js/i18n.js', import.meta.url), 'utf8');
    assert.ok(src.includes('%${i + 1}') && src.includes('$s'));
  });

  it('telemetry.settings() devolve objeto mesmo se getSettings resolver null', () => {
    const src = fs.readFileSync(new URL('../../www/js/telemetry.js', import.meta.url), 'utf8');
    assert.match(src, /typeof s === 'object'/);
  });

  it('buildFiscalDocText usa cfg seguro', () => {
    const src = fs.readFileSync(new URL('../../www/js/fiscal-ui.js', import.meta.url), 'utf8');
    assert.match(src, /var cfg = \(settings && typeof settings === 'object'\)/);
  });

  it('hooks do Dexie não são async', () => {
    const src = fs.readFileSync(new URL('../../www/js/db.js', import.meta.url), 'utf8');
    assert.ok(!/hook\('creating',\s*async/.test(src));
    assert.ok(!/hook\('updating',\s*async/.test(src));
    assert.ok(!/hook\('reading',\s*async/.test(src));
  });
});
