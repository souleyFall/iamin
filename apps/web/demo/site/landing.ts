import '@fontsource/barlow/400.css';
import '@fontsource/barlow/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/barlow-condensed/800.css';
import '../../src/styles/tokens.css';
import './landing.css';
import { isLocale, type Locale } from '../../src/lib/i18n';
import { readPref, writePref } from '../../src/lib/storage';
import { applyLanguage, pickLanguage, TEXTS } from './landing-text';

/** La même préférence que l'application : la démo s'ouvre dans la langue choisie ici. */
const STORAGE_KEY = 'iamin-lang';
let lang: Locale = pickLanguage(location.search, readPref(STORAGE_KEY), navigator.languages);

const done = document.getElementById('copie');

function show(next: Locale) {
  lang = next;
  applyLanguage(next);
  if (done) done.textContent = '';
}

if (import.meta.env.MODE === 'iamin') {
  for (const link of document.querySelectorAll<HTMLElement>('.lp-app')) link.hidden = false;
}
show(lang);
// Un lien `?lang=` vaut un choix : il doit suivre jusque dans la démo.
if (new URLSearchParams(location.search).has('lang')) writePref(STORAGE_KEY, lang);

for (const button of document.querySelectorAll<HTMLElement>('[data-lang]')) {
  button.addEventListener('click', () => {
    const next = button.dataset.lang;
    if (!isLocale(next)) return;
    writePref(STORAGE_KEY, next);
    // Sans quoi un rechargement reviendrait à la langue du lien d'arrivée.
    history.replaceState(null, '', location.pathname);
    show(next);
  });
}

document.getElementById('copier')?.addEventListener('click', () => {
  const name = document.getElementById('pseudo')?.textContent ?? '';
  const say = (text: string) => {
    if (done) done.textContent = text;
  };
  navigator.clipboard.writeText(name).then(
    () => say(TEXTS[lang].copied),
    () => say(TEXTS[lang].copyRefused),
  );
});
