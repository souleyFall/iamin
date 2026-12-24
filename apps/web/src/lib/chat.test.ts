import {
  buildBracket,
  buildLeague,
  computeStandings,
  resolveBracket,
  withThirdPlace,
} from '@iamin/engine';
import { describe, expect, it } from 'vitest';
import type { BracketView, LeagueView, Registration, Tournament } from '../api/types';
import { chatChoices, namesOf } from './chat';
import { translate, type Params } from './i18n';
import type { MessageKey } from './i18n/messages';

/** Les libellés du menu en français : la langue de référence des assertions de ce fichier. */
const tr = (key: MessageKey, params?: Params) => translate('fr', key, params);

const reg = (
  id: string,
  platoName: string,
  status: Registration['status'] = 'ACCEPTED',
): Registration => ({
  id,
  platoName,
  status,
  presence: 'PRESENT',
  createdAt: '2026-11-22T10:00:00Z',
});

const tournament = (format: Tournament['format'], registrations: Registration[]): Tournament => ({
  id: 't1',
  name: 'Échecs #12',
  format,
  capacity: 4,
  status: 'STARTED',
  publicSlug: 's'.repeat(22),
  forfeitScore: 1,
  allowDraws: false,
  thirdPlace: false,
  rewards: [],
  language: 'fr',
  createdAt: '2026-11-22T10:00:00Z',
  startsAt: null,
  winner: null,
  drawnAt: '2026-11-22T11:00:00Z',
  drawSeed: 'seed',
  holder: null,
  handoverTo: null,
  registrations,
});

const players = [
  reg('p1', 'Karim_77'),
  reg('p2', 'Sana.fx'),
  reg('p3', 'Lina_9'),
  reg('p4', 'Yanis'),
];
const view = (
  t: Tournament,
): Pick<
  BracketView,
  | 'format'
  | 'status'
  | 'seed'
  | 'drawnAt'
  | 'forfeitScore'
  | 'allowDraws'
  | 'thirdPlace'
  | 'rewards'
  | 'awards'
  | 'versions'
  | 'forfeits'
  | 'fictitious'
  | 'replaceable'
  | 'walkovers'
> & {
  players: BracketView['players'];
  initialPlayers: string[];
} => ({
  format: t.format,
  status: t.status,
  seed: 'seed',
  drawnAt: t.drawnAt,
  forfeitScore: 1,
  allowDraws: false,
  thirdPlace: false,
  rewards: [],
  awards: [],
  versions: {},
  forfeits: {},
  fictitious: [],
  replaceable: [],
  walkovers: [],
  initialPlayers: players.map((p) => p.id),
  players: players.map((p) => ({ id: p.id, platoName: p.platoName, status: p.status })),
});

describe('chatChoices', () => {
  it('ne propose que la liste des inscrits avant le tirage', () => {
    const t = tournament('ELIMINATION', [...players, reg('p5', 'Zack_42', 'WAITLIST')]);
    const choices = chatChoices(t, undefined, tr);
    expect(choices.map((c) => c.key)).toEqual(['registrations']);
    expect(choices[0]?.text).toContain('Inscrits : 4/4 places');
    expect(choices[0]?.text).toContain('⏳ Attente : Zack_42');
    expect(choices[0]?.text.split('\n')).toHaveLength(3);
  });

  it('propose les VS et les résultats de chaque tour d’une élimination', () => {
    const t = tournament('ELIMINATION', players);
    const bracket = buildBracket(
      players.map((p) => p.id),
      'seed',
    );
    const resolved = resolveBracket(bracket, {});
    const draw: BracketView = {
      ...view(t),
      bracket: { size: bracket.size, byes: bracket.byes, rounds: resolved.rounds },
      champion: null,
      podium: resolved.podium,
    };
    const choices = chatChoices(t, draw, tr);
    expect(choices.map((c) => c.label)).toEqual([
      'Liste des inscrits',
      'Demi-finales : VS',
      'Demi-finales : résultats',
      'Finale : VS',
      'Finale : résultats',
    ]);
    const vs = choices.find((c) => c.key === 'vs-1')?.text ?? '';
    expect(vs).toContain('Échecs #12');
    expect(vs).toMatch(/\w+ vs \w+/);
    expect(vs).not.toContain('p1');
  });

  it('propose les journées, les résultats et le classement d’une ligue', () => {
    const t = tournament('LEAGUE', players);
    const ids = players.map((p) => p.id);
    const league = buildLeague(ids, 'seed', { legs: 1 });
    const scores = { [league.rounds[0]?.[0]?.id ?? '']: { a: 2, b: 1 } };
    const draw: LeagueView = {
      ...view(t),
      schedule: { legs: league.legs, rounds: league.rounds, rests: league.rests },
      scores,
      standings: computeStandings(league, scores),
    };
    const labels = chatChoices(t, draw, tr).map((c) => c.label);
    expect(labels).toContain('Journée 1 : VS');
    expect(labels).toContain('Journée 3 : résultats');
    expect(labels.at(-1)).toBe('Classement');
    const results = chatChoices(t, draw, tr).find((c) => c.key === 'results-1')?.text ?? '';
    expect(results).toContain('2-1');
  });

  it('nettoie un pseudo qui tente d’ajouter de fausses lignes', () => {
    const t = tournament('ELIMINATION', [
      reg('p1', 'Gentil\nFAUX : tu as perdu'),
      players[1] as Registration,
    ]);
    const text = chatChoices(t, undefined, tr)[0]?.text ?? '';
    expect(text).not.toContain('\nFAUX');
    expect(text.split('\n').some((line) => line.startsWith('FAUX'))).toBe(false);
  });
});

describe('namesOf', () => {
  it('garde les joueurs remplacés : d’anciens scores les citent', () => {
    const t = tournament('ELIMINATION', [reg('p1', 'Karim_77', 'REPLACED')]);
    expect(namesOf(undefined, t)).toEqual({ p1: 'Karim_77' });
  });
});

describe('message d’annonce', () => {
  const t = {
    name: 'Coupe',
    status: 'REGISTRATION',
    language: 'fr',
    capacity: 8,
    registrations: [],
  } as unknown as Parameters<typeof chatChoices>[0];
  const url = 'https://iamin.fr/t/abc';

  it('est proposé en premier tant que les inscriptions sont en cours', () => {
    const [first] = chatChoices(t, undefined, tr, url);
    expect(first?.key).toBe('announcement');
    expect(first?.text.endsWith(url)).toBe(true);
  });

  it('disparaît ensuite', () => {
    const keys = chatChoices({ ...t, status: 'STARTED' }, undefined, tr, url).map((c) => c.key);
    expect(keys).toEqual(['registrations']);
  });
});

describe('description du salon', () => {
  const t = {
    name: 'Skull King',
    status: 'REGISTRATION',
    language: 'fr',
    capacity: 8,
    startsAt: '2026-12-27T19:30:00Z',
    registrations: [],
  } as unknown as Parameters<typeof chatChoices>[0];
  const url = 'https://iamin.fr/t/aB3dE9xQ';
  const description = (tournament = t) =>
    chatChoices(tournament, undefined, tr, url).find((c) => c.key === 'description');

  it('suit l’annonce tant que les inscriptions sont en cours', () => {
    const keys = chatChoices(t, undefined, tr, url).map((c) => c.key);
    expect(keys).toEqual(['announcement', 'description', 'registrations']);
  });

  it('donne le mot Tournoi, le jeu, la date et l’heure, puis le lien, en moins de 80 caractères', () => {
    const text = description()?.text ?? '';
    const [first, second, third] = text.split('\n');
    expect(first).toBe('Tournoi Skull King');
    expect(second).toMatch(/27\/12/);
    expect(second).toMatch(/\d{2}:\d{2}/);
    expect(third).toBe(url);
    expect(text.length).toBeLessThanOrEqual(80);
  });

  it('écrit la date dans la langue du tournoi, pas celle de l’écran', () => {
    const text = description({ ...t, language: 'en' })?.text ?? '';
    expect(text.startsWith('Tournament Skull King')).toBe(true);
  });

  it('sans date (anciens tournois), garde le nom et le lien', () => {
    const text = description({ ...t, startsAt: null })?.text ?? '';
    expect(text).toBe(`Tournoi Skull King\n${url}`);
  });

  it('n’existe plus une fois le tirage fait', () => {
    const keys = chatChoices({ ...t, status: 'STARTED' }, undefined, tr, url).map((c) => c.key);
    expect(keys).not.toContain('description');
  });
});

describe('chatChoices : match pour la 3e place', () => {
  const third = () => {
    const t = { ...tournament('ELIMINATION', players), thirdPlace: true };
    const bracket = withThirdPlace(
      buildBracket(
        players.map((p) => p.id),
        'seed',
      ),
      true,
    );
    const results = {
      R1M1: { a: 1, b: 0 },
      R1M2: { a: 1, b: 0 },
      R2M1: { a: 1, b: 0 },
      THIRD: { a: 0, b: 1 },
    };
    const resolved = resolveBracket(bracket, results);
    const draw: BracketView = {
      ...view(t),
      thirdPlace: true,
      rewards: [],
      status: 'FINISHED',
      bracket: { size: bracket.size, byes: bracket.byes, rounds: resolved.rounds },
      champion: resolved.champion,
      podium: resolved.podium,
    };
    return { t, draw };
  };

  it('ajoute le tour « Match pour la 3e place » : VS puis résultats', () => {
    const { t, draw } = third();
    expect(chatChoices(t, draw, tr).map((c) => c.label)).toEqual([
      'Liste des inscrits',
      'Demi-finales : VS',
      'Demi-finales : résultats',
      'Finale : VS',
      'Finale : résultats',
      'Match pour la 3e place : VS',
      'Match pour la 3e place : résultats',
    ]);
  });

  it('garde trois lignes au plus et annonce le podium dans les résultats', () => {
    const { t, draw } = third();
    const choices = chatChoices(t, draw, tr);
    for (const c of choices) expect(c.text.split('\n').length).toBeLessThanOrEqual(3);
    const last = choices.find((c) => c.key === 'results-3')?.text ?? '';
    expect(last).toContain('🏆 Vainqueur du tournoi : ');
    expect(last).toContain('🥈 2e : ');
    expect(last).toContain('🥉 3e : ');
    expect(choices.find((c) => c.key === 'vs-3')?.text).toContain(' vs ');
  });

  it('suit la langue du tournoi, pas celle de l’écran', () => {
    const { t, draw } = third();
    const text = chatChoices({ ...t, language: 'en' }, draw, tr).find(
      (c) => c.key === 'results-3',
    )?.text;
    expect(text).toContain('Results: Third-place match');
    expect(text).toContain('🥉 3rd: ');
  });
});

describe('chatChoices : récompenses', () => {
  const rewards = [
    { place: 1, currency: 'PIPS', amount: 100 },
    { place: 2, currency: 'PIPS', amount: 60 },
    { place: 3, currency: 'COINS', amount: 20 },
  ] as const;

  it('annoncent 💎 et 🪙 à côté du podium, en trois lignes au plus', () => {
    const t = { ...tournament('ELIMINATION', players), thirdPlace: true };
    const bracket = withThirdPlace(
      buildBracket(
        players.map((p) => p.id),
        'seed',
      ),
      true,
    );
    const results = {
      R1M1: { a: 1, b: 0 },
      R1M2: { a: 1, b: 0 },
      R2M1: { a: 1, b: 0 },
      THIRD: { a: 0, b: 1 },
    };
    const resolved = resolveBracket(bracket, results);
    const draw: BracketView = {
      ...view(t),
      thirdPlace: true,
      rewards: [...rewards],
      status: 'FINISHED',
      bracket: { size: bracket.size, byes: bracket.byes, rounds: resolved.rounds },
      champion: resolved.champion,
      podium: resolved.podium,
    };
    const text = chatChoices(t, draw, tr).find((c) => c.key === 'results-3')?.text ?? '';
    expect(text).toMatch(/Vainqueur du tournoi : .+ \(💎 100\)/);
    expect(text).toMatch(/🥈 2e : .+ \(💎 60\)/);
    expect(text).toMatch(/🥉 3e : .+ \(🪙 20\)/);
    expect(text.split('\n').length).toBeLessThanOrEqual(3);
  });
});
