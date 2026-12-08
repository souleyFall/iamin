import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { applyLanguage, pickLanguage, TEXTS } from './site/landing-text';

const html = readFileSync('demo/site/index.html', 'utf8');
const text = (selector: string) => document.querySelector(selector)?.textContent?.trim();

beforeEach(() => {
  localStorage.clear();
  document.documentElement.innerHTML = new DOMParser().parseFromString(
    html,
    'text/html',
  ).documentElement.innerHTML;
});

describe('la page de présentation', () => {
  it('a un texte dans les trois langues pour chaque élément marqué', () => {
    const keys = [...document.querySelectorAll<HTMLElement>('[data-t]')].map((e) => e.dataset.t!);
    expect(keys.length).toBeGreaterThan(10);
    for (const lang of ['fr', 'en', 'es'] as const) {
      expect(keys.filter((k) => !(k in TEXTS[lang]))).toEqual([]);
    }
  });

  it('change les textes, la langue de la page et la vidéo', () => {
    applyLanguage('en');
    expect(document.documentElement.lang).toBe('en');
    expect(text('.lp-free strong')).toBe('100% free');
    expect(document.querySelector('video source')?.getAttribute('src')).toBe(
      '/presentation-en.mp4',
    );
    expect(document.querySelector('video')?.getAttribute('poster')).toBe('/presentation-en.jpg');
    expect(document.querySelector('[data-lang="en"]')?.getAttribute('aria-pressed')).toBe('true');
    applyLanguage('es');
    expect(text('.lp-free strong')).toBe('100 % gratis');
  });

  it('propose de créer un compte, caché hors d’iamin.fr', () => {
    const link = document.querySelector<HTMLAnchorElement>('a[href="/creer-un-compte"]');
    expect(link?.hidden).toBe(true);
    expect(link?.classList.contains('lp-app')).toBe(true);
  });

  it('choisit : le lien, puis le choix gardé, puis le navigateur, puis le français', () => {
    expect(pickLanguage('?lang=es', 'en', ['fr'])).toBe('es');
    expect(pickLanguage('?lang=de', 'en', ['fr'])).toBe('en');
    expect(pickLanguage('', null, ['es-MX'])).toBe('es');
    expect(pickLanguage('', null, ['de'])).toBe('fr');
  });
});
