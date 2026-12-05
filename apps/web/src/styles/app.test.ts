// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(resolve(__dirname, 'app.css'), 'utf8');

describe('barre d’onglets', () => {
  // `.tabs` défile en largeur (`overflow-x: auto`) dans une colonne flex : sans cette règle, sa
  // hauteur minimale vaut 0 et une page longue l'écrase jusqu'à la rendre invisible.
  it('ne se laisse pas écraser par une page longue', () => {
    const rule = /^\.tabs \{([^}]*)\}/m.exec(css)?.[1];
    expect(rule).toMatch(/flex-shrink:\s*0;/);
  });
});
