import { decidedByForfeits, type PhaseResult, type ResolvedPhaseMatch } from '@iamin/engine';
import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../lib/i18n';
import { ConfirmButton } from './ConfirmButton';
import { ErrorNote } from './ErrorNote';
import { Icon } from './Icon';

interface Props {
  title: string;
  match: ResolvedPhaseMatch;
  nameOf: (id: string | null) => string;
  /** Joueurs fictifs : on ne les qualifie pas à la main, et ils ne déclarent pas forfait. */
  ghosts: readonly string[];
  pending: boolean;
  error: Error | null;
  onSave: (result: PhaseResult) => void;
  onDelete: (() => void) | null;
  onClose: () => void;
}

/**
 * Élimination personnalisée : on touche les qualifiés, exactement le nombre prévu, puis on valide.
 * Un forfait qui suffit à décider le match l'enregistre aussitôt.
 */
export function QualifierSheet(p: Props) {
  const { t } = useI18n();
  const players = p.match.slots.flatMap((s) => (s.playerId === null ? [] : [s.playerId]));
  const [picked, setPicked] = useState<string[]>(p.match.qualified);
  const [forfeits, setForfeits] = useState<string[]>(p.match.forfeits);
  const [forfeiting, setForfeiting] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const wanted = p.match.qualifiers;
  const isGhost = (id: string) => p.ghosts.includes(id);
  const mayForfeit = players.filter((id) => !isGhost(id) && !forfeits.includes(id));
  const canForfeit = forfeits.length < players.length - wanted && mayForfeit.length > 1;

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') p.onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
    // Une seule installation : `onClose` ne change pas de sens pendant que la feuille est ouverte.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggle = (id: string) =>
    setPicked((now) => (now.includes(id) ? now.filter((x) => x !== id) : [...now, id]));
  /** Dans l'ordre du match, quel que soit l'ordre des gestes. */
  const inOrder = (ids: string[]) => players.filter((id) => ids.includes(id));

  function forfeit(id: string) {
    const next = inOrder([...forfeits, id]);
    const decided = decidedByForfeits(p.match, next, isGhost);
    setForfeits(next);
    setPicked((now) => now.filter((x) => x !== id));
    setForfeiting(false);
    if (decided) p.onSave({ qualified: decided, forfeits: next });
  }

  return (
    <>
      <div className="dim" onClick={p.onClose} aria-hidden="true" />
      <div
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label={t('qualifiers.title') + ' ' + p.title}
      >
        <div className="sheet-grip" />
        <div className="row-head">
          <div>
            <h2 className="title">{p.title}</h2>
            <p className="subtitle">{t('qualifiers.title')}</p>
          </div>
          <button
            ref={closeRef}
            type="button"
            className="icon-btn"
            aria-label={t('common.close')}
            onClick={p.onClose}
          >
            <Icon name="close" size={20} stroke={2.5} />
          </button>
        </div>

        {!forfeiting ? (
          <>
            <p className="muted" aria-live="polite">
              {t('qualifiers.count', { n: picked.length, total: wanted })}
            </p>
            <div className="winner-pick">
              {players.map((id) => {
                const on = picked.includes(id);
                const out = forfeits.includes(id);
                return (
                  <button
                    key={id}
                    type="button"
                    className={`winner-btn${on ? ' is-current' : ''}`}
                    aria-pressed={on}
                    disabled={p.pending || out || isGhost(id) || (!on && picked.length >= wanted)}
                    onClick={() => toggle(id)}
                  >
                    {on && <Icon name="check" size={22} stroke={2.5} />}
                    <span>{p.nameOf(id)}</span>
                    {out && (
                      <span className="tag tag-bad" aria-hidden="true">
                        {t('match.state.forfeit')}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            <ErrorNote error={p.error} />
            <button
              type="button"
              className="key key-wide"
              disabled={p.pending || picked.length !== wanted}
              onClick={() => p.onSave({ qualified: inOrder(picked), forfeits })}
            >
              {t('qualifiers.save')}
            </button>
            <div className="actions">
              {canForfeit && (
                <button
                  type="button"
                  className="btn btn-danger"
                  style={{ flex: 'none', height: 56 }}
                  onClick={() => setForfeiting(true)}
                >
                  {t('score.forfeit')}
                </button>
              )}
              {forfeits.length > 0 && (
                <button type="button" className="btn" onClick={() => setForfeits([])}>
                  {t('qualifiers.clearForfeits')}
                </button>
              )}
            </div>
            {p.onDelete && (
              <ConfirmButton
                confirmLabel={t('winner.delete')}
                disabled={p.pending}
                onConfirm={p.onDelete}
              >
                {t('winner.delete')}
              </ConfirmButton>
            )}
          </>
        ) : (
          <>
            <p>{t('qualifiers.forfeitWho')}</p>
            <div className="winner-pick">
              {mayForfeit.map((id) => (
                <button
                  key={id}
                  type="button"
                  className="btn btn-danger"
                  disabled={p.pending}
                  onClick={() => forfeit(id)}
                >
                  {t('score.forfeitOf', { name: p.nameOf(id) })}
                </button>
              ))}
            </div>
            <ErrorNote error={p.error} />
            <button type="button" className="btn" onClick={() => setForfeiting(false)}>
              {t('winner.back')}
            </button>
          </>
        )}
      </div>
    </>
  );
}
