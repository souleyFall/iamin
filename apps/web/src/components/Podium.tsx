import type { Podium as PodiumPlaces } from '../api/types';
import { useI18n } from '../lib/i18n';

/**
 * Le podium d'une élimination terminée : 🥇 1er, 🥈 2e, et 🥉 3e seulement s'il existe (il faut un
 * match pour la 3e place, joué). Une place vide n'est pas affichée : jamais d'ex æquo inventé.
 */
export function Podium({
  podium,
  nameOf,
}: {
  podium: PodiumPlaces;
  nameOf: (id: string | null) => string;
}) {
  const { t } = useI18n();
  const rows = [
    { medal: '🥇', id: podium.first, text: 'podium.first' },
    { medal: '🥈', id: podium.second, text: 'podium.second' },
    { medal: '🥉', id: podium.third, text: 'podium.third' },
  ] as const;
  return (
    <ol className="podium" aria-label={t('podium.title')} style={{ listStyle: 'none', padding: 0 }}>
      {rows.map(
        (row) =>
          row.id !== null && (
            <li key={row.medal}>
              <span aria-hidden="true">{row.medal}</span> {t(row.text, { name: nameOf(row.id) })}
            </li>
          ),
      )}
    </ol>
  );
}
