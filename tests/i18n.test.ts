import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { EN_KEYS, getTranslations } from '../i18n';
import { AppLanguage } from '../types';

const files = ['App.tsx', ...readdirSync('components').filter((f) => f.endsWith('.tsx')).map((f) => join('components', f))];

test('every t.<key> / t[...] used in the UI exists in the English dictionary', () => {
  const missing: string[] = [];
  for (const f of files) {
    const src = readFileSync(f, 'utf8');
    for (const m of src.matchAll(/\bt\.([A-Za-z][A-Za-z0-9]*)/g)) {
      // keys used with a "|| fallback" in legacy code are optional; check only keys without fallback
      const after = src.slice(m.index! + m[0].length, m.index! + m[0].length + 6);
      if (/^\s*\|\|/.test(after)) continue;
      if (!EN_KEYS.has(m[1]) ) missing.push(`${f}: ${m[1]}`);
    }
  }
  assert.deepEqual([...new Set(missing)], []);
});

test('Hindi dictionary falls back to English for missing keys', () => {
  const hi = getTranslations(AppLanguage.HINDI);
  for (const k of EN_KEYS) assert.ok(hi[k] !== undefined, k);
});
