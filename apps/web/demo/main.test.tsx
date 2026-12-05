import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Demo, installDemo } from './demo';

afterEach(() => {
  cleanup();
  sessionStorage.clear();
});

describe('la démo', () => {
  it('affiche l’application avec les tournois d’exemple, sous un bandeau', async () => {
    window.history.pushState({}, '', '/demo');
    installDemo();
    render(<Demo />);
    expect(await screen.findByText('Coupe des clans')).toBeTruthy();
    expect(screen.getByText(/Démo : rien n’est enregistré/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Recommencer' })).toBeTruthy();
    // En français même sur un navigateur réglé en anglais (celui des tests).
    expect(screen.getByRole('link', { name: 'Tournois' })).toBeTruthy();
  });
});
