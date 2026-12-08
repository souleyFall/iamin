import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { setCsrfToken } from '../api/client';
import type { Role, User } from '../api/types';
import { AuthProvider } from '../auth/session';

/** Super admins (créent les groupes), invitations d'admins et page du lien d'invitation. */

const user = (role: Role): User => ({
  id: 'u-me',
  username: 'chef',
  platoUsername: 'chef_plato',
  role,
  mfaEnabled: role === 'PLATFORM_OWNER',
});

type Handler = (body: unknown) => { status?: number; body?: unknown };
let handlers: Record<string, Handler>;
let calls: { key: string; body: unknown }[];

beforeEach(() => {
  calls = [];
  handlers = {};
  setCsrfToken(undefined);
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init: RequestInit = {}) => {
      const key = `${init.method ?? 'GET'} ${new URL(url).pathname}`;
      const body = typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
      calls.push({ key, body });
      const handler = handlers[key];
      if (!handler) {
        return Promise.resolve(
          new Response(JSON.stringify({ message: `non géré : ${key}` }), { status: 404 }),
        );
      }
      const out = handler(body);
      return Promise.resolve(
        new Response(out.body === undefined ? null : JSON.stringify(out.body), {
          status: out.status ?? 200,
        }),
      );
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

function renderApp(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

const loggedInAs = (role: Role, groups: unknown[] = []) => {
  handlers['GET /auth/me'] = () => ({
    body: {
      user: user(role),
      csrfToken: 'csrf-1',
      elevatedUntil: new Date(Date.now() + 600_000).toISOString(),
    },
  });
  handlers['GET /groups'] = () => ({ body: groups });
};

describe('le propriétaire valide les super admins', () => {
  it('crée un lien, l’affiche une seule fois, puis ne montre que son existence', async () => {
    loggedInAs('PLATFORM_OWNER');
    let pending: unknown[] = [];
    handlers['GET /creator-invitations'] = () => ({ body: pending });
    handlers['POST /creator-invitations'] = () => {
      pending = [
        {
          id: 'i1',
          platoUsername: 'Karim_77',
          createdAt: '2026-11-23T10:00:00Z',
          expiresAt: '2099-01-01T00:00:00Z',
        },
      ];
      return {
        status: 201,
        body: {
          id: 'i1',
          groupId: null,
          groupRole: null,
          platoUsername: 'Karim_77',
          expiresAt: '2099-01-01T00:00:00Z',
          url: 'https://i-am-in.test/invitation/jeton-secret',
        },
      };
    };
    const u = renderApp('/super-admins');
    // Le pseudo Plato est obligatoire pour un super admin : sans lui, le formulaire ne part pas.
    const pseudo = await screen.findByLabelText<HTMLInputElement>('Pseudo Plato de la personne');
    expect(pseudo.required).toBe(true);
    await u.type(pseudo, 'Karim_77');
    await u.click(screen.getByRole('button', { name: 'Créer un lien d’invitation' }));
    // Le lien d'un super admin mène droit à la création du compte.
    expect(
      await screen.findByText('https://i-am-in.test/invitation/jeton-secret?nouveau'),
    ).toBeTruthy();
    expect(calls.find((c) => c.key === 'POST /creator-invitations')?.body).toEqual({
      platoUsername: 'Karim_77',
    });
    expect(await screen.findByText(/En attente · 1/)).toBeTruthy();
    expect(screen.getByText('Karim_77')).toBeTruthy();
  });

  it('refuse l’écran à un compte qui n’est pas le propriétaire', async () => {
    loggedInAs('GROUP_CREATOR');
    handlers['GET /groups'] = () => ({ body: [] });
    renderApp('/super-admins');
    expect(await screen.findByText(/crée ton premier groupe/)).toBeTruthy();
    expect(calls.some((c) => c.key.includes('creator-invitations'))).toBe(false);
  });

  it('le propriétaire est dirigé vers les super admins quand il n’y a aucun groupe', async () => {
    loggedInAs('PLATFORM_OWNER');
    handlers['GET /overview'] = () => ({
      body: {
        generatedAt: '2026-11-29T12:00:00Z',
        accounts: { total: 0, superAdmins: 0, admins: 0 },
        active: { online: 0, week: 0, month: 0 },
        tournaments: { total: 0, REGISTRATION: 0, CHECK_IN: 0, STARTED: 0, FINISHED: 0 },
        registrations: { total: 0, accepted: 0, waitlist: 0, pending: 0, players: 0 },
        groups: [],
        people: [],
      },
    });
    renderApp('/');
    expect(await screen.findByText(/c’est lui qui crée les groupes/)).toBeTruthy();
    // « main » : la barre latérale a aussi son entrée « Super admins ».
    const link = within(screen.getByRole('main')).getByRole('link', {
      name: 'Inviter un super admin',
    });
    expect(link.getAttribute('href')).toBe('/super-admins');
  });
});

describe('un super admin crée ses groupes', () => {
  it('propose de créer le premier groupe, puis envoie le nom', async () => {
    loggedInAs('GROUP_CREATOR');
    handlers['POST /groups'] = () => ({
      status: 201,
      body: { group: { id: 'g9', name: 'Les Cracks' } },
    });
    const u = renderApp('/');
    await u.click(await screen.findByRole('link', { name: 'Créer un groupe' }));
    await u.type(await screen.findByLabelText('Nom du groupe'), '  Les Cracks ');
    handlers['GET /groups'] = () => ({
      body: [{ id: 'g9', name: 'Les Cracks', myRole: 'SUPER_ADMIN', memberCount: 1 }],
    });
    handlers['GET /groups/g9'] = () => ({
      body: {
        id: 'g9',
        name: 'Les Cracks',
        myRole: 'SUPER_ADMIN',
        members: [{ userId: 'u-me', username: 'chef', platoUsername: 'c', role: 'SUPER_ADMIN' }],
      },
    });
    handlers['GET /invitations'] = () => ({ body: [] });
    handlers['GET /groups/g9/invitations'] = () => ({ body: [] });
    await u.click(screen.getByRole('button', { name: 'Créer le groupe' }));
    await waitFor(() =>
      expect(calls.find((c) => c.key === 'POST /groups')?.body).toEqual({ name: 'Les Cracks' }),
    );
    // Il atterrit sur son groupe, où il invite ses admins.
    expect(await screen.findByRole('button', { name: 'Créer un lien d’invitation' })).toBeTruthy();
  });

  it('crée un groupe depuis « Moi », et plus depuis l’écran Groupe', async () => {
    loggedInAs('GROUP_CREATOR', [{ id: 'g1', name: 'G', myRole: 'SUPER_ADMIN', memberCount: 1 }]);
    handlers['GET /groups/g1'] = () => ({
      body: { id: 'g1', name: 'G', myRole: 'SUPER_ADMIN', members: [] },
    });
    handlers['GET /groups/g1/invitations'] = () => ({ body: [] });
    const u = renderApp('/groupe');
    await screen.findByRole('button', { name: 'Créer un lien d’invitation' });
    expect(screen.queryByRole('link', { name: 'Créer un groupe' })).toBeNull();

    await u.click(screen.getByRole('link', { name: 'Moi' }));
    const create = await screen.findByRole('link', { name: 'Créer un groupe' });
    // Il n'est pas dans la barre latérale : visible aussi sur ordinateur.
    expect(create.closest('.nav-twin')).toBeNull();
    await u.click(create);
    // Le retour ramène là d'où l'on vient.
    expect((await screen.findByRole('link', { name: 'Retour' })).getAttribute('href')).toBe('/moi');
  });

  it('un simple admin ne trouve pas la création de groupe dans « Moi »', async () => {
    loggedInAs('MEMBER', [{ id: 'g1', name: 'G', myRole: 'ADMIN', memberCount: 2 }]);
    renderApp('/moi');
    await screen.findByRole('heading', { name: 'Moi' });
    expect(screen.queryByRole('link', { name: 'Créer un groupe' })).toBeNull();
  });

  it('un simple admin ne voit ni la création de groupe ni les invitations', async () => {
    loggedInAs('MEMBER', [{ id: 'g1', name: 'G', myRole: 'ADMIN', memberCount: 2 }]);
    handlers['GET /groups/g1'] = () => ({
      body: { id: 'g1', name: 'G', myRole: 'ADMIN', members: [] },
    });
    renderApp('/groupe');
    expect(await screen.findByRole('heading', { name: 'Groupe' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Créer un groupe' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Créer un lien d’invitation' })).toBeNull();
    // Un compte non super admin n'atteint pas l'écran de création.
    expect(calls.some((c) => c.key === 'POST /groups')).toBe(false);
  });
});

describe('la page du lien d’invitation', () => {
  it('crée un compte avec le jeton du lien', async () => {
    handlers['GET /auth/me'] = () => ({ status: 401 });
    handlers['POST /invitations/accept'] = () => ({
      status: 201,
      body: { user: user('GROUP_CREATOR'), csrfToken: 'csrf-2' },
    });
    handlers['GET /groups'] = () => ({ body: [] });
    // Le lien impose un pseudo : le champ est pré-rempli et verrouillé, on ne le tape pas.
    handlers['POST /invitations/preview'] = () => ({ body: { platoUsername: 'chef_plato' } });
    const u = renderApp('/invitation/le-jeton-du-lien');
    await u.click(await screen.findByRole('link', { name: /Pas encore de compte/ }));
    await u.type(await screen.findByLabelText('Identifiant'), 'chef');
    await waitFor(() =>
      expect(screen.getByLabelText<HTMLInputElement>('Pseudo Plato').value).toBe('chef_plato'),
    );
    expect(screen.getByLabelText<HTMLInputElement>('Pseudo Plato').readOnly).toBe(true);
    await u.type(screen.getByLabelText('Mot de passe'), 'un-mot-de-passe-de-test');
    await u.click(screen.getByRole('button', { name: 'Créer mon compte' }));
    expect(await screen.findByText(/crée ton premier groupe/)).toBeTruthy();
    expect(calls.find((c) => c.key === 'POST /invitations/accept')?.body).toEqual({
      token: 'le-jeton-du-lien',
      username: 'chef',
      password: 'un-mot-de-passe-de-test',
      platoUsername: 'chef_plato',
    });
  });

  it('affiche l’erreur de l’API pour un lien expiré', async () => {
    handlers['GET /auth/me'] = () => ({ status: 401 });
    handlers['POST /invitations/accept'] = () => ({
      status: 400,
      body: { message: 'Invitation invalide ou expirée' },
    });
    const u = renderApp('/invitation/perime');
    await u.click(await screen.findByRole('link', { name: /Pas encore de compte/ }));
    await u.type(await screen.findByLabelText('Identifiant'), 'chef');
    await u.type(screen.getByLabelText('Pseudo Plato'), 'chef_plato');
    await u.type(screen.getByLabelText('Mot de passe'), 'un-mot-de-passe-de-test');
    await u.click(screen.getByRole('button', { name: 'Créer mon compte' }));
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Invitation invalide ou expirée',
    );
  });

  it('non connecté, demande de se connecter puis ramène à l’invitation', async () => {
    handlers['GET /auth/me'] = () => ({ status: 401 });
    handlers['POST /auth/login'] = () => ({ body: { user: user('MEMBER'), csrfToken: 'csrf-3' } });
    handlers['GET /groups'] = () => ({ body: [] });
    const u = renderApp('/invitation/jeton');
    expect(await screen.findByText(/Connecte-toi pour l’utiliser/)).toBeTruthy();
    await u.type(screen.getByLabelText('Identifiant'), 'chef');
    await u.type(screen.getByLabelText('Mot de passe'), 'un-mot-de-passe-de-test');
    await u.click(screen.getByRole('button', { name: 'Se connecter' }));
    expect(await screen.findByRole('button', { name: 'Utiliser l’invitation' })).toBeTruthy();
  });

  it('un lien de super admin ouvre directement la création du compte', async () => {
    handlers['GET /auth/me'] = () => ({ status: 401 });
    renderApp('/invitation/jeton?nouveau');
    expect(await screen.findByRole('button', { name: 'Créer mon compte' })).toBeTruthy();
  });

  it('connecté, utilise l’invitation avec le compte actuel (join)', async () => {
    loggedInAs('MEMBER', [{ id: 'g1', name: 'G', myRole: 'ADMIN', memberCount: 2 }]);
    handlers['POST /invitations/join'] = () => ({ body: { groupId: null } });
    handlers['GET /groups/g1/tournaments'] = () => ({ body: [] });
    const u = renderApp('/invitation/jeton');
    await u.click(await screen.findByRole('button', { name: 'Utiliser l’invitation' }));
    await waitFor(() =>
      expect(calls.find((c) => c.key === 'POST /invitations/join')?.body).toEqual({
        token: 'jeton',
      }),
    );
  });
});
