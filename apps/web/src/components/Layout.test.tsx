import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { setCsrfToken } from '../api/client';
import type { Role, TournamentSummary } from '../api/types';
import { AuthProvider } from '../auth/session';
import { I18nProvider } from '../lib/i18n';

/** Navigation : le propriétaire n'a ni tournois ni groupes ; les admins changent de groupe partout. */

let bodies: Record<string, unknown>;
let calls: string[];

const groups = [
  { id: 'g1', name: 'Les Stratèges', myRole: 'ADMIN', memberCount: 2 },
  { id: 'g2', name: 'Les Pirates', myRole: 'ADMIN', memberCount: 5 },
];

const tournament = (id: string, name: string): TournamentSummary => ({
  id,
  name,
  format: 'ELIMINATION',
  capacity: 8,
  status: 'REGISTRATION',
  publicSlug: 'x'.repeat(22),
  forfeitScore: 1,
  allowDraws: false,
  thirdPlace: false,
  rewards: [],
  language: 'fr',
  startsAt: null,
  winner: null,
  createdAt: '2026-11-22T10:00:00Z',
  drawnAt: null,
  drawSeed: null,
  holder: null,
  handoverTo: null,
  counts: { pending: 0, accepted: 0, waitlist: 0 },
});

function signedIn(role: Role) {
  bodies['/auth/me'] = {
    user: { id: 'u1', username: 'chef', platoUsername: 'c', role, mfaEnabled: true },
    csrfToken: 'c',
  };
}

beforeEach(() => {
  calls = [];
  localStorage.clear();
  localStorage.setItem('iamin-lang', 'fr');
  setCsrfToken(undefined);
  bodies = {
    '/groups': groups,
    '/groups/g1': { ...groups[0], members: [] },
    '/groups/g2': { ...groups[1], members: [] },
    '/groups/g1/tournaments': [tournament('t1', 'Coupe des stratèges')],
    '/groups/g2/tournaments': [tournament('t2', 'Coupe des pirates')],
    '/groups/g1/tournaments/t1': { ...tournament('t1', 'Coupe des stratèges'), registrations: [] },
    '/overview': {
      generatedAt: '2026-11-29T12:00:00Z',
      accounts: { total: 0, superAdmins: 0, admins: 0 },
      active: { online: 0, week: 0, month: 0 },
      tournaments: { total: 0, REGISTRATION: 0, CHECK_IN: 0, STARTED: 0, FINISHED: 0 },
      registrations: { total: 0, accepted: 0, waitlist: 0, pending: 0, players: 0 },
      groups: [],
      people: [],
    },
    '/overview/tournaments': { total: 0, tournaments: [], nextBefore: null },
  };
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      const path = new URL(url).pathname;
      calls.push(path);
      const body = bodies[path];
      return Promise.resolve(
        new Response(JSON.stringify(body ?? { message: 'non géré' }), {
          status: body === undefined ? 404 : 200,
        }),
      );
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

function renderAt(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <I18nProvider>
        <MemoryRouter initialEntries={[path]}>
          <AuthProvider>
            <App />
          </AuthProvider>
        </MemoryRouter>
      </I18nProvider>
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

const nav = () => screen.getByRole('navigation', { name: 'Navigation' });
const navLinks = () =>
  within(nav())
    .getAllByRole('link')
    .map((a) => a.getAttribute('href'));

describe('propriétaire : le tableau de bord remplace tournois et groupes', () => {
  beforeEach(() => signedIn('PLATFORM_OWNER'));

  it('n’a ni « Tournois » ni « Groupe » dans la navigation, ni menu de groupe', async () => {
    renderAt('/apercu');
    await screen.findByRole('heading', { name: 'Tableau de bord' });
    expect(navLinks()).toEqual([
      '/apercu',
      '/moi',
      '/super-admins',
      '/retours',
      '/tickets',
      '/securite',
    ]);
    expect(screen.queryByRole('combobox', { name: 'Groupe actif' })).toBeNull();
  });

  it.each(['/', '/groupe', '/nouveau', '/tournois/t1'])(
    'arrive sur le tableau de bord depuis %s, avec le choix de la langue',
    async (path) => {
      renderAt(path);
      expect(await screen.findByRole('heading', { name: 'Tableau de bord' })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Langue : Français' })).toBeTruthy();
      expect(calls.some((c) => c.startsWith('/groups/'))).toBe(false);
    },
  );

  it('ne retrouve pas dans « Moi » un second lien vers le tableau de bord', async () => {
    renderAt('/moi');
    await screen.findByRole('heading', { name: 'Moi' });
    const main = screen.getByRole('main');
    expect(within(main).queryByRole('link', { name: 'Tableau de bord' })).toBeNull();
  });
});

describe('Moi : ce que la barre latérale montre déjà n’y est qu’au téléphone', () => {
  // La barre latérale est masquée sous 960 px : ces liens y restent le seul chemin. La classe
  // `nav-twin` les cache sur ordinateur (voir app.css).
  const twin = (name: RegExp) => screen.getByRole('link', { name }).closest('.nav-twin');

  it('propriétaire : super admins, retours et sécurité sont des doublons', async () => {
    signedIn('PLATFORM_OWNER');
    renderAt('/moi');
    await screen.findByRole('heading', { name: 'Moi' });
    for (const name of [/Inviter un super admin/, /Retours des utilisateurs/, /Sécurité du/]) {
      expect(twin(name), String(name)).not.toBeNull();
    }
    // « Donner mon avis » n'est pas dans la barre latérale : il reste partout.
    expect(twin(/Donner mon avis/)).toBeNull();
  });
});

describe('admin : un seul menu de groupe, valable partout', () => {
  beforeEach(() => signedIn('MEMBER'));

  const picker = () => screen.findByRole<HTMLSelectElement>('combobox', { name: 'Groupe actif' });

  it('est hors des écrans et hors des onglets', async () => {
    renderAt('/');
    const select = await picker();
    expect(select.value).toBe('g1');
    expect(screen.getByRole('main').contains(select)).toBe(false);
    expect(nav().contains(select)).toBe(false);
    expect(screen.getAllByRole('combobox')).toHaveLength(1);
    expect(navLinks()).toEqual(['/', '/groupe', '/moi', '/securite']);
  });

  it('change les tournois, et le choix suit sur l’écran Groupe', async () => {
    const user = renderAt('/');
    expect(await screen.findByText('Coupe des stratèges')).toBeTruthy();
    await user.selectOptions(await picker(), 'g2');
    expect(await screen.findByText('Coupe des pirates')).toBeTruthy();
    await user.click(within(nav()).getByRole('link', { name: 'Groupe' }));
    await waitFor(() => expect(calls).toContain('/groups/g2'));
    expect(within(screen.getByRole('main')).getByText('Les Pirates')).toBeTruthy();
    expect((await picker()).value).toBe('g2');
    expect(localStorage.getItem('iamin-group')).toBe('g2');
  });

  it('se change aussi depuis l’écran Groupe', async () => {
    const user = renderAt('/groupe');
    await user.selectOptions(await picker(), 'g2');
    await waitFor(() => expect(calls).toContain('/groups/g2'));
    expect(within(screen.getByRole('main')).getByText('Les Pirates')).toBeTruthy();
  });

  it('depuis un tournoi, revient à la liste du nouveau groupe', async () => {
    const user = renderAt('/tournois/t1/inscrits');
    await screen.findByRole('heading', { name: 'Coupe des stratèges' });
    await user.selectOptions(await picker(), 'g2');
    expect(await screen.findByText('Coupe des pirates')).toBeTruthy();
    // Le tournoi de l'ancien groupe n'est pas demandé au nouveau.
    expect(calls).not.toContain('/groups/g2/tournaments/t1');
  });

  it('n’apparaît pas tant qu’il n’y a aucun groupe', async () => {
    bodies['/groups'] = [];
    renderAt('/');
    await screen.findByText(/Tu n’es membre d’aucun groupe/);
    expect(screen.queryByRole('combobox')).toBeNull();
  });
});
