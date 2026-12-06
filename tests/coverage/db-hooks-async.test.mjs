/** Teste de regressão: hooks do Dexie não devem devolver Promises. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

describe('db.js — hooks síncronos', () => {
  it('hooks creating/updating/reading não são async', () => {
    const src = fs.readFileSync(new URL('../../www/js/db.js', import.meta.url), 'utf8');
    assert.ok(
      !/hook\('creating',\s*async/.test(src),
      "hook 'creating' não pode ser async (Dexie tenta gravar a Promise)"
    );
    assert.ok(!/hook\('updating',\s*async/.test(src), "hook 'updating' não pode ser async");
    assert.ok(!/hook\('reading',\s*async/.test(src), "hook 'reading' não pode ser async");
  });
});
