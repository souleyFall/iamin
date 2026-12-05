import { type Composition, defaultComposition, type MatchSpec, phaseOptions } from '@iamin/engine';
import { useId } from 'react';
import { useI18n } from '../lib/i18n';
import { phaseName } from '../lib/labels';

const SIZES = [2, 3, 4] as const;
const QUALIFIERS = [1, 2, 3] as const;

const through = (matches: MatchSpec[]) => matches.reduce((n, m) => n + m.qualifiers, 0);

/** Le réglage commun d'une phase ; `null` pour une phase mélangée (tirage d'avant D38). */
const specOf = (matches: MatchSpec[]): MatchSpec | null => {
  const [head] = matches;
  return head && matches.every((m) => m.size === head.size && m.qualifiers === head.qualifiers)
    ? head
    : null;
};

interface Props {
  /** Joueurs qui entrent dans la première phase composée. */
  players: number;
  value: Composition;
  onChange: (next: Composition) => void;
  disabled?: boolean;
  /** Numéro de la première phase composée (2 ou plus quand on modifie après le tirage). */
  firstPhase?: number;
}

/**
 * Composer le parcours : pour chaque phase, la taille des matchs et le nombre de qualifiés. Le nombre
 * de matchs en découle, et la suite se préremplit. Seuls les réglages qui mènent à une finale sont
 * actifs.
 */
export function PhaseComposer({ players, value, onChange, disabled, firstPhase = 1 }: Props) {
  const { t, tn } = useI18n();
  const id = useId();

  function pick(index: number, spec: MatchSpec, entrants: number) {
    const matches = Array.from({ length: entrants / spec.size }, () => ({ ...spec }));
    const left = through(matches);
    onChange([...value.slice(0, index), matches, ...(left > 1 ? defaultComposition(left) : [])]);
  }

  return (
    <div className="phases">
      {value.map((matches, i) => {
        const entrants = i === 0 ? players : through(value[i - 1] ?? []);
        const spec = specOf(matches);
        const options = phaseOptions(entrants);
        const number = firstPhase + i;
        const isFinal = matches.length === 1 && matches[0]?.qualifiers === 1;
        const title = phaseName(number, isFinal ? number : number + 1, t);
        const row = (
          label: string,
          values: readonly number[],
          current: number | undefined,
          optionFor: (n: number) => MatchSpec | undefined,
        ) => (
          <div className="phase-row" role="group" aria-label={label}>
            <span aria-hidden="true">{label}</span>
            <div className="segmented">
              {values.map((n) => {
                const option = optionFor(n);
                return (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={current === n}
                    disabled={disabled || !option}
                    onClick={() => option && pick(i, option, entrants)}
                  >
                    {n}
                  </button>
                );
              })}
            </div>
          </div>
        );
        return (
          <div className="phase-card" key={number} role="group" aria-labelledby={`${id}-${number}`}>
            <h3 className="phase-title" id={`${id}-${number}`}>
              {title}
            </h3>
            <p className="hint">{tn('phases.entrants', entrants)}</p>
            {row(t('phases.size'), SIZES, spec?.size, (size) => {
              const same = options.filter((o) => o.size === size);
              return same.find((o) => o.qualifiers === spec?.qualifiers) ?? same[0];
            })}
            {row(t('phases.qualifiers'), QUALIFIERS, spec?.qualifiers, (q) =>
              options.find((o) => o.size === spec?.size && o.qualifiers === q),
            )}
            {spec && (
              <p className="phase-total">
                {`→ ${tn('phases.matches', matches.length, { size: spec.size })}, ${tn('phases.through', through(matches))}`}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}
