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
import { detectLocale, I18nProvider, isLocale, type Locale, useI18n } from '../src/lib/i18n';
import { readPref } from '../src/lib/storage';
import { translateDemo } from './messages';
import { seedDemo } from './seed';
import { createDemoServer, STORAGE_KEY } from './server';

export const DEMO_BASE = '/demo';

const BAR = {
  fr: { home: '← Accueil', note: 'Démo : rien n’est enregistré', again: 'Recommencer' },
  en: { home: '← Home', note: 'Demo: nothing is saved', again: 'Restart' },
  es: { home: '← Inicio', note: 'Demo: no se guarda nada', again: 'Reiniciar' },
} as const;

/** La langue au premier affichage, comme l'application : le choix gardé, sinon le navigateur. */
function startLocale(): Locale {
  const saved = readPref('iamin-lang');
  return isLocale(saved) ? saved : (detectLocale(navigator.languages) ?? 'fr');
}

/** Remplace `fetch` pour les seules adresses de l'API : le reste (pages, polices) passe tel quel. */
export function installDemo(): void {
  const server = createDemoServer(sessionStorage);
  if (sessionStorage.getItem(STORAGE_KEY) === null) seedDemo(server, startLocale());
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
    // Les refus suivent la langue de l'écran, comme ceux de l'API.
    const asked = headers.get('accept-language');
    const { message } = (reply.body ?? {}) as { message?: string };
    const answer =
      reply.status >= 400 && message && isLocale(asked)
        ? { message: translateDemo(message, asked) }
        : reply.body;
    return Promise.resolve(
      new Response(reply.status === 204 ? null : JSON.stringify(answer), {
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

function DemoBar() {
  const text = BAR[useI18n().locale];
  return (
    <div className="demo-bar">
      <a href="/">{text.home}</a>
      <span>{text.note}</span>
      <button type="button" onClick={restart}>
        {text.again}
      </button>
    </div>
  );
}

export function Demo() {
  return (
    <StrictMode>
      <QueryClientProvider client={client}>
        <I18nProvider>
          <DemoBar />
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
