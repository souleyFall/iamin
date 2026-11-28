import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { I18nProvider } from '../lib/i18n';
import { LanguagePicker } from './LanguagePicker';

/** Le menu de langue : un bouton avec le globe, qui déroule les trois langues. */
function setup() {
  render(
    <I18nProvider defaultLocale="fr">
      <LanguagePicker />
      <p>ailleurs</p>
    </I18nProvider>,
  );
  return userEvent.setup();
}
const trigger = () => screen.getByRole('button', { name: /^(Langue|Language|Idioma) :/ });

describe('<LanguagePicker> (menu déroulant)', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it('fermé, ne montre que le code de la langue ; la liste n’est pas là', () => {
    setup();
    expect(trigger().textContent).toBe('FR');
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
    expect(trigger().getAttribute('aria-label')).toBe('Langue : Français');
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('s’ouvre sur la langue active, et un choix ferme le menu en rendant la main au bouton', async () => {
    const user = setup();
    await user.click(trigger());
    expect(trigger().getAttribute('aria-expanded')).toBe('true');
    expect(screen.getAllByRole('menuitemradio').map((i) => i.textContent)).toEqual([
      'Français',
      'English',
      'Español',
    ]);
    expect(document.activeElement?.textContent).toBe('Français');
    await user.click(screen.getByRole('menuitemradio', { name: 'Español' }));
    expect(screen.queryByRole('menu')).toBeNull();
    expect(trigger().textContent).toBe('ES');
    expect(localStorage.getItem('iamin-lang')).toBe('es');
    expect(document.activeElement).toBe(trigger());
  });

  it('se pilote au clavier : flèches, Entrée, Échap', async () => {
    const user = setup();
    trigger().focus();
    await user.keyboard('{Enter}');
    await user.keyboard('{ArrowDown}');
    expect(document.activeElement?.textContent).toBe('English');
    await user.keyboard('{ArrowUp}{ArrowUp}');
    expect(document.activeElement?.textContent).toBe('Español'); // boucle
    await user.keyboard('{Home}');
    expect(document.activeElement?.textContent).toBe('Français');
    await user.keyboard('{End}{Enter}');
    expect(trigger().textContent).toBe('ES');

    await user.keyboard('{Enter}');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(trigger());
    expect(trigger().textContent).toBe('ES');
  });

  it('un appui ailleurs referme sans rien changer', async () => {
    const user = setup();
    await user.click(trigger());
    await user.click(screen.getByText('ailleurs'));
    expect(screen.queryByRole('menu')).toBeNull();
    expect(trigger().textContent).toBe('FR');
    expect(localStorage.getItem('iamin-lang')).toBeNull();
  });
});
