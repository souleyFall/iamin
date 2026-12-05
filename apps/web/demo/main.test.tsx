import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { API_URL } from '../src/api/client';
import { Demo, installDemo } from './demo';

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  localStorage.clear();
});

function open(saved?: string) {
  if (saved) localStorage.setItem('iamin-lang', saved);
  window.history.pushState({}, '', '/demo');
  installDemo();
  render(<Demo />);
}

describe('la démo', () => {
  it.each([
    ['fr', 'Coupe des clans', /Démo : rien n’est enregistré/, 'Recommencer', 'Tournois'],
    ['en', 'Clan Cup', /Demo: nothing is saved/, 'Restart', 'Tournaments'],
    ['es', 'Copa de clanes', /Demo: no se guarda nada/, 'Reiniciar', 'Torneos'],
  ])('affiche l’application et les exemples en %s', async (lang, example, banner, again, tab) => {
    open(lang);
    expect(await screen.findByText(example)).toBeTruthy();
    expect(screen.getByText(banner)).toBeTruthy();
    expect(screen.getByRole('button', { name: again })).toBeTruthy();
    expect(screen.getByRole('link', { name: tab })).toBeTruthy();
  });

  it('suit la langue du navigateur quand rien n’est choisi', async () => {
    open(); // le navigateur des tests est réglé en anglais
    expect(await screen.findByText('Clan Cup')).toBeTruthy();
  });

  it('traduit les refus du serveur de la démo', async () => {
    open('es');
    const reply = await fetch(`${API_URL}/overview`, {
      headers: { 'accept-language': 'es' },
    });
    expect(await reply.json()).toEqual({ message: 'No disponible en la demo.' });
  });
});
