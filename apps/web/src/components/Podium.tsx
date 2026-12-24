import type { Award, Podium as PodiumPlaces } from '../api/types';
import { useI18n } from '../lib/i18n';
import { rewardLabel } from './RewardsEditor';

/**
 * Le podium d'une élimination terminée : 🥇 1er, 🥈 2e, et 🥉 3e seulement s'il existe (il faut un
 * match pour la 3e place, joué). Une place vide n'est pas affichée : jamais d'ex æquo inventé.
 * Les récompenses dues (D44) s'affichent à côté de chaque place, et la 4e place seulement si elle
 * est récompensée.
 */
export function Podium({
  podium,
  nameOf,
  awards = [],
}: {
  podium: PodiumPlaces;
  nameOf: (id: string | null) => string;
  awards?: Award[];
}) {
  const { t } = useI18n();
  const prize = (place: number) => {
    const award = awards.find((a) => a.place === place);
    return award ? ` · ${rewardLabel(award)}` : '';
  };
  const rows = [
    { medal: '🥇', id: podium.first, text: 'podium.first', place: 1 },
    { medal: '🥈', id: podium.second, text: 'podium.second', place: 2 },
    { medal: '🥉', id: podium.third, text: 'podium.third', place: 3 },
  ] as const;
  const fourth = awards.find((a) => a.place === 4);
  return (
    <ol className="podium" aria-label={t('podium.title')} style={{ listStyle: 'none', padding: 0 }}>
      {rows.map(
        (row) =>
          row.id !== null && (
            <li key={row.medal}>
              <span aria-hidden="true">{row.medal}</span> {t(row.text, { name: nameOf(row.id) })}
              {prize(row.place)}
            </li>
          ),
      )}
      {fourth && (
        <li>
          {t('podium.place', { n: 4, name: nameOf(fourth.playerId) })}
          {prize(4)}
        </li>
      )}
    </ol>
  );
}

/** Les récompenses d'une ligue : une ligne par place récompensée, une fois le classement final. */
export function AwardsList({
  awards,
  nameOf,
}: {
  awards: Award[];
  nameOf: (id: string | null) => string;
}) {
  const { t } = useI18n();
  if (awards.length === 0) return null;
  return (
    <ul className="awards" aria-label={t('awards.title')} style={{ listStyle: 'none', padding: 0 }}>
      {awards.map((a) => (
        <li key={a.place}>
          {t('podium.place', { n: a.place, name: nameOf(a.playerId) })} · {rewardLabel(a)}
        </li>
      ))}
    </ul>
  );
}
