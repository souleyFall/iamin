import { type Composition, defaultComposition, type MatchSpec } from '@iamin/engine';
import { useId } from 'react';
import { useI18n } from '../lib/i18n';
import type { MessageKey } from '../lib/i18n/messages';
import { phaseName } from '../lib/labels';
import { Icon } from './Icon';

/** Les trois sortes de matchs : une ligne chacune, quel que soit le nombre de joueurs. */
const KINDS: readonly (MatchSpec & { label: MessageKey })[] = [
  { size: 2, qualifiers: 1, label: 'phases.kind.duel' },
  { size: 3, qualifiers: 1, label: 'phases.kind.trio' },
  { size: 3, qualifiers: 2, label: 'phases.kind.trioTwo' },
];

const seats = (matches: MatchSpec[]) => matches.reduce((n, m) => n + m.size, 0);
const through = (matches: MatchSpec[]) => matches.reduce((n, m) => n + m.qualifiers, 0);

/** La suite préremplie d'une phase complète : rien après la finale. */
const following = (matches: MatchSpec[]): Composition =>
  through(matches) > 1 ? defaultComposition(through(matches)) : [];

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
 * Composer le parcours : pour chaque phase, combien de matchs de chaque sorte. La phase suivante
 * apparaît, préremplie, dès que tous les joueurs de la précédente sont placés.
 */
export function PhaseComposer({ players, value, onChange, disabled, firstPhase = 1 }: Props) {
  const { t, tn } = useI18n();
  const id = useId();

  function setCount(index: number, kind: MatchSpec, count: number, entrants: number) {
    const current = value[index] ?? [];
    const matches = KINDS.flatMap((k) => {
      const same = k.size === kind.size && k.qualifiers === kind.qualifiers;
      const n = same
        ? count
        : current.filter((m) => m.size === k.size && m.qualifiers === k.qualifiers).length;
      return Array.from({ length: n }, () => ({ size: k.size, qualifiers: k.qualifiers }));
    });
    const complete = seats(matches) === entrants;
    onChange([...value.slice(0, index), matches, ...(complete ? following(matches) : [])]);
  }

  return (
    <div className="phases">
      {value.map((matches, i) => {
        const entrants = i === 0 ? players : through(value[i - 1] ?? []);
        const placed = seats(matches);
        const complete = placed === entrants;
        const isFinal = complete && matches.length === 1 && matches[0]?.qualifiers === 1;
        const number = firstPhase + i;
        const title = phaseName(number, isFinal ? number : number + 1, t);
        return (
          <div className="phase-card" key={number} role="group" aria-labelledby={`${id}-${number}`}>
            <h3 className="phase-title" id={`${id}-${number}`}>
              {title}
            </h3>
            {KINDS.map((kind) => {
              const label = t(kind.label);
              const count = matches.filter(
                (m) => m.size === kind.size && m.qualifiers === kind.qualifiers,
              ).length;
              return (
                <div className="phase-line" key={kind.label}>
                  <span>{label}</span>
                  <button
                    type="button"
                    className="step-btn"
                    aria-label={t('phases.less', { kind: label })}
                    disabled={disabled || count === 0}
                    onClick={() => setCount(i, kind, count - 1, entrants)}
                  >
                    <Icon name="minus" stroke={2.5} />
                  </button>
                  <output className="bots-count tabular" aria-label={label}>
                    {count}
                  </output>
                  <button
                    type="button"
                    className="step-btn"
                    aria-label={t('phases.more', { kind: label })}
                    disabled={disabled || placed + kind.size > entrants}
                    onClick={() => setCount(i, kind, count + 1, entrants)}
                  >
                    <Icon name="plus" stroke={2.5} />
                  </button>
                </div>
              );
            })}
            <p className={complete ? 'phase-total' : 'phase-total is-short'}>
              <span>{t('phases.placed', { n: placed, total: entrants })}</span>
              {complete && <span>→ {tn('phases.through', through(matches))}</span>}
            </p>
          </div>
        );
      })}
    </div>
  );
}
