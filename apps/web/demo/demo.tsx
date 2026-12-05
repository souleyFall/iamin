/**
 * La démo : l'application telle quelle (`../src/App`), dont les appels à l'API sont servis par un
 * serveur en mémoire. Les données vivent dans l'onglet.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { BrowserRouter } from 'react-router-dom';
import { API_URL } from '../src/api/client';
import { App } from '../src/App';
import { AuthProvider } from '../src/auth/session';
import { ErrorBoundary } from '../src/components/ErrorBoundary';
import { I18nProvider } from '../src/lib/i18n';
import { seedDemo } from './seed';
import { createDemoServer, STORAGE_KEY } from './server';

export const DEMO_BASE = '/demo';

/** Remplace `fetch` pour les seules adresses de l'API : le reste (pages, polices) passe tel quel. */
export function installDemo(): void {
  const server = createDemoServer(sessionStorage);
  if (sessionStorage.getItem(STORAGE_KEY) === null) seedDemo(server);
  const real = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    if (!url.startsWith(`${API_URL}/`)) return real(input, init);
    const headers = new Headers(init?.headers);
    const reply = server(
      init?.method ?? 'GET',
      url.slice(API_URL.length),
      typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
      headers.get('x-player-token') ?? undefined,
    );
    return Promise.resolve(
      new Response(reply.status === 204 ? null : JSON.stringify(reply.body), {
        status: reply.status,
        headers: { 'content-type': 'application/json' },
      }),
    );
  };
  // Pas de direct sans serveur : les pages se rafraîchissent d'elles-mêmes.
  Reflect.deleteProperty(window, 'EventSource');
}

function restart() {
  sessionStorage.removeItem(STORAGE_KEY);
  window.location.assign(DEMO_BASE);
}

const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

export function Demo() {
  return (
    <StrictMode>
      <div className="demo-bar">
        <a href="/">← Accueil</a>
        <span>Démo : rien n’est enregistré</span>
        <button type="button" onClick={restart}>
          Recommencer
        </button>
      </div>
      <QueryClientProvider client={client}>
        <I18nProvider defaultLocale="fr">
          <ErrorBoundary>
            <BrowserRouter basename={DEMO_BASE}>
              <AuthProvider>
                <App />
              </AuthProvider>
            </BrowserRouter>
          </ErrorBoundary>
        </I18nProvider>
      </QueryClientProvider>
    </StrictMode>
  );
}
