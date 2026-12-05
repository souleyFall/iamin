import '@fontsource/barlow/400.css';
import '@fontsource/barlow/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/barlow-condensed/800.css';
import '../../src/styles/tokens.css';
import './landing.css';

const copy = document.getElementById('copier');
const done = document.getElementById('copie');
copy?.addEventListener('click', () => {
  const name = document.getElementById('pseudo')?.textContent ?? '';
  const say = (text: string) => {
    if (done) done.textContent = text;
  };
  navigator.clipboard.writeText(name).then(
    () => say('Copié'),
    () => say('Copie refusée : sélectionnez le pseudo'),
  );
});
