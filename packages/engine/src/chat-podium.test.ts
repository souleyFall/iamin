import { describe, expect, it } from 'vitest';
import { buildBracket, resolveBracket, withThirdPlace } from './bracket';
import { formatBracketResults, formatBracketRound, LOCALES } from './chat';

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 1}`);
const names = Object.fromEntries(ids(8).map((id, i) => [id, `Joueur${i + 1}`]));

/** Joue tout le tableau, le joueur A gagnant chaque match, jusqu'au match `stopBefore` exclu. */
function played(n: number, stopBefore?: string) {
  const bracket = withThirdPlace(buildBracket(ids(n), 's'), true);
  const results: Record<string, { a: number; b: number }> = {};
  for (let guard = 0; guard < 50; guard++) {
    const next = resolveBracket(bracket, results)
      .rounds.flat()
      .find((m) => m.status === 'ready' && m.id !== stopBefore);
    if (!next) break;
    results[next.id] = { a: 1, b: 0 };
  }
  return resolveBracket(bracket, results);
}

describe('chat : match pour la 3e place et podium', () => {
  it('nomme le dernier tour « Match pour la 3e place », et garde la finale avant lui', () => {
    const r = played(8, 'THIRD');
    const total = r.rounds.length; // 4 : quarts, demi-finales, finale, 3e place
    expect(formatBracketRound(r, total, names, 'Coupe').split('\n')[1]).toBe(
      'Match pour la 3e place',
    );
    expect(formatBracketRound(r, total - 1, names, 'Coupe').split('\n')[1]).toBe('Finale');
    expect(formatBracketRound(r, total - 2, names, 'Coupe').split('\n')[1]).toBe('Demi-finales');
    expect(formatBracketRound(r, 1, names, 'Coupe').split('\n')[1]).toBe('Quarts de finale');
  });

  it('le VS de la 3e place se présente comme un tour (« A vs B »)', () => {
    const r = played(4, 'THIRD');
    const text = formatBracketRound(r, 3, names, 'Coupe');
    const lines = text.split('\n');
    expect(lines).toHaveLength(3);
    expect(lines[2]).toMatch(/^Joueur\d vs Joueur\d$/);
  });

  it('annonce le podium complet après le match pour la 3e place', () => {
    const r = played(4);
    const text = formatBracketResults(r, 3, names, 'Coupe');
    expect(text.split('\n')).toHaveLength(3);
    const items = (text.split('\n')[2] ?? '').split(' 🕹️ ');
    expect(items[0]).toMatch(/^Joueur\d bat Joueur\d$/);
    expect(text).toMatch(/🏆 Vainqueur du tournoi : Joueur\d/);
    expect(text).toMatch(/🥈 2e : Joueur\d/);
    expect(text).toMatch(/🥉 3e : Joueur\d/);
    expect(text).not.toMatch(/\d-\d/);
  });

  it('après la finale seule, annonce le 1er et le 2e, pas encore de 3e', () => {
    const r = played(4, 'THIRD');
    const text = formatBracketResults(r, 2, names);
    expect(text).toMatch(/🏆 Vainqueur du tournoi : Joueur\d/);
    expect(text).toMatch(/🥈 2e : Joueur\d/);
    expect(text).not.toContain('🥉');
  });

  it('sans 3e place : le 1er et le 2e, jamais de 3e', () => {
    const b = buildBracket(ids(4), 's');
    const results = { R1M1: { a: 1, b: 0 }, R1M2: { a: 1, b: 0 }, R2M1: { a: 1, b: 0 } };
    const text = formatBracketResults(resolveBracket(b, results), 2, names);
    expect(text).toContain('🥈 2e : ');
    expect(text).not.toContain('🥉');
  });

  it.each(LOCALES)('reste à trois lignes au plus et en texte brut (%s)', (locale) => {
    const r = played(8);
    for (let round = 1; round <= r.rounds.length; round += 1) {
      for (const text of [
        formatBracketRound(r, round, names, 'Coupe', locale),
        formatBracketResults(r, round, names, 'Coupe', locale),
      ]) {
        expect(text.split('\n').length).toBeLessThanOrEqual(3);
        expect(text).not.toMatch(/[*_`#<>]/);
      }
    }
  });

  it('traduit le tour et le podium en anglais et en espagnol', () => {
    const r = played(4);
    expect(formatBracketRound(r, 3, names, undefined, 'en')).toContain('Third-place match');
    expect(formatBracketRound(r, 3, names, undefined, 'es')).toContain(
      'Partido por el tercer puesto',
    );
    const en = formatBracketResults(r, 3, names, undefined, 'en');
    expect(en).toMatch(/🥈 2nd: /);
    expect(en).toMatch(/🥉 3rd: /);
    const es = formatBracketResults(r, 3, names, undefined, 'es');
    expect(es).toMatch(/🥈 2\.º: /);
    expect(es).toMatch(/🥉 3\.º: /);
  });

  it('un pseudo ne peut pas imiter une ligne de podium', () => {
    const r = played(4);
    const evil = { ...names, p1: 'Faux 🥇 🥈 🥉 \n3e : Moi' };
    for (const text of [formatBracketResults(r, 3, evil), formatBracketRound(r, 1, evil)]) {
      expect(text.split('\n').length).toBeLessThanOrEqual(3);
      expect(text.match(/🥉/g)?.length ?? 0).toBeLessThanOrEqual(1);
    }
  });
});
