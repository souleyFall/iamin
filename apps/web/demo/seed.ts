/** Les tournois d'exemple, un par moment de la vie d'un tournoi. Écrits en passant par le serveur. */
import { defaultComposition } from '@iamin/engine';
import type { DrawView, Tournament } from '../src/api/types';
import { isPhasesView } from '../src/api/types';
import { type DemoServer, GROUP_ID } from './server';

const NAMES = [
  'naruto',
  'sakura',
  'kakashi',
  'hinata',
  'sasuke',
  'itachi',
  'gaara',
  'temari',
  'shikamaru',
];

/** Noms des exemples : ce sont des données, écrites dans la langue du premier affichage. */
const EXAMPLES = {
  fr: ['Ligue du mercredi', 'Coupe des clans', 'Tournoi du samedi', 'Soirée débutants'],
  en: ['Wednesday League', 'Clan Cup', 'Saturday Tournament', 'Beginners’ Night'],
  es: ['Liga del miércoles', 'Copa de clanes', 'Torneo del sábado', 'Noche de principiantes'],
} as const;
const NEWCOMER = { fr: 'nouveau_ninja', en: 'new_ninja', es: 'ninja_novato' } as const;

export function seedDemo(server: DemoServer, locale: keyof typeof EXAMPLES = 'fr'): void {
  const [leagueName, runningName, checkName, openName] = EXAMPLES[locale];
  const call = <T>(method: string, path: string, body?: unknown): T => {
    const reply = server(method, path, body);
    if (reply.status >= 400) throw new Error(JSON.stringify(reply.body));
    return reply.body as T;
  };
  const base = `/groups/${GROUP_ID}/tournaments`;

  function tournament(name: string, format: string, capacity: number, players: number) {
    const t = call<Tournament>('POST', base, { name, format, capacity });
    const path = `${base}/${t.id}`;
    for (const player of NAMES.slice(0, players)) {
      call('POST', `${path}/registrations`, { name: player });
    }
    return { path, slug: t.publicSlug };
  }

  function checkIn(path: string) {
    call('PATCH', path, { status: 'CHECK_IN' });
    for (const r of call<Tournament>('GET', path).registrations) {
      call('PATCH', `${path}/registrations/${r.id}`, { presence: 'PRESENT' });
    }
  }

  // Terminé : une ligue à quatre.
  const league = tournament(leagueName, 'LEAGUE', 4, 4);
  checkIn(league.path);
  call('POST', `${league.path}/draw`, {});
  for (const m of call<{ schedule: { rounds: { id: string }[][] } }>(
    'GET',
    `${league.path}/draw`,
  ).schedule.rounds.flat()) {
    call('PUT', `${league.path}/matches/${m.id}/result`, { a: 2, b: 1 });
  }

  // En jeu : des matchs à trois, le premier déjà joué.
  const running = tournament(runningName, 'CUSTOM', 9, 9);
  checkIn(running.path);
  call('POST', `${running.path}/draw`, { composition: defaultComposition(9) });
  const view = call<DrawView>('GET', `${running.path}/draw`);
  const first = isPhasesView(view) ? view.phases[0]?.[0] : undefined;
  if (first) {
    const qualified = first.slots.slice(0, first.qualifiers).map((s) => s.playerId);
    call('PUT', `${running.path}/matches/${first.id}/result`, { qualified });
  }

  // Au pointage : prêt pour le tirage.
  const check = tournament(checkName, 'ELIMINATION', 8, 8);
  call('PATCH', check.path, { status: 'CHECK_IN' });
  for (const r of call<Tournament>('GET', check.path).registrations.slice(0, 5)) {
    call('PATCH', `${check.path}/registrations/${r.id}`, { presence: 'PRESENT' });
  }

  // Inscriptions ouvertes, avec une demande à valider.
  const open = tournament(openName, 'ELIMINATION', 8, 5);
  call('POST', `/public/tournaments/${open.slug}/registrations`, { name: NEWCOMER[locale] });
}
