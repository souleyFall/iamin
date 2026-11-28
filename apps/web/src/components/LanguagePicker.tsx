import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { LOCALES, useI18n } from '../lib/i18n';
import { Icon } from './Icon';

/**
 * Choix de la langue de l'interface, en haut de l'écran : un bouton avec le globe et le code de la
 * langue, qui déroule la liste. Chaque langue s'écrit dans sa propre langue (« Español », pas
 * « Spanish ») : on la retrouve même sans lire la langue actuelle. Le choix reste sur l'appareil.
 *
 * Au clavier : Entrée ouvre, les flèches parcourent, Échap ferme et rend la main au bouton.
 */
export function LanguagePicker({ className }: { className?: string }) {
  const { locale, setLocale, t } = useI18n();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const items = useRef<(HTMLButtonElement | null)[]>([]);
  const current = LOCALES.findIndex((l) => l.code === locale);

  // À l'ouverture, on se place sur la langue active ; un appui ailleurs referme.
  useEffect(() => {
    if (!open) return;
    items.current[current]?.focus();
    const outside = (e: Event) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open, current]);

  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };

  function onKeyDown(event: KeyboardEvent) {
    if (!open) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    if (event.key === 'Tab') {
      setOpen(false);
      return;
    }
    const from = items.current.indexOf(document.activeElement as HTMLButtonElement);
    const last = LOCALES.length - 1;
    const to =
      event.key === 'ArrowDown'
        ? from >= last
          ? 0
          : from + 1
        : event.key === 'ArrowUp'
          ? from <= 0
            ? last
            : from - 1
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? last
              : null;
    if (to !== null) {
      event.preventDefault();
      items.current[to]?.focus();
    }
  }

  return (
    <div
      className={className ? `lang-menu ${className}` : 'lang-menu'}
      ref={root}
      onKeyDown={onKeyDown}
    >
      <button
        ref={trigger}
        type="button"
        className="lang-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${t('common.language')} : ${LOCALES[current]?.label ?? ''}`}
        onClick={() => setOpen((value) => !value)}
      >
        <Icon name="globe" size={20} />
        <span aria-hidden="true">{locale.toUpperCase()}</span>
        <Icon name="down" size={16} />
      </button>
      {open && (
        <div className="lang-list" role="menu" aria-label={t('common.language')}>
          {LOCALES.map((l, i) => (
            <button
              key={l.code}
              ref={(node) => {
                items.current[i] = node;
              }}
              type="button"
              role="menuitemradio"
              aria-checked={locale === l.code}
              tabIndex={-1}
              lang={l.code}
              onClick={() => {
                setLocale(l.code);
                close();
              }}
            >
              <span>{l.label}</span>
              {locale === l.code && <Icon name="check" size={18} stroke={2.5} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
