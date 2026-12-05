// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { translateDemo } from './messages';

const source = readFileSync(new URL('./server.ts', import.meta.url), 'utf8');
// Les messages levés par le serveur ; une valeur variable est remplacée par un nombre.
const raised = [...source.matchAll(/refuse\(\s*\d{3},\s*(['`])(.+?)\1/g)].map((m) =>
  (m[2] ?? '').replace(/\$\{\w+\}/g, '6'),
);

describe('messages de la démo', () => {
  it('traduit chaque refus du serveur en anglais et en espagnol', () => {
    expect(raised.length).toBeGreaterThan(30);
    const missing = [...raised, 'Pas disponible dans la démo.'].filter(
      (m) => translateDemo(m, 'en') === m || translateDemo(m, 'es') === m,
    );
    expect(missing).toEqual([]);
  });
});
