import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { AuthProvider } from '../auth/session';

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(new Response('{}', { status: 401 }))),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe('sans compte', () => {
  it('la connexion mène à la page qui donne les contacts Plato et Discord', async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={['/connexion']}>
          <AuthProvider>
            <App />
          </AuthProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const u = userEvent.setup();
    await u.click(await screen.findByRole('link', { name: 'Créer un compte' }));
    const plato = await screen.findByRole('link', { name: 'M’ajouter sur Plato' });
    expect(plato.getAttribute('href')).toBe('https://platoapp.com/link/1sil86v7vwie6');
    expect(screen.getByText('souley___')).toBeTruthy();
  });
});
