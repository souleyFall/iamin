import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ErrorNote } from '../components/ErrorNote';
import { NextStep } from '../components/NextStep';
import { Icon } from '../components/Icon';
import { Lcd } from '../components/Lcd';
import { useI18n } from '../lib/i18n';
import { initialOf, isOpenStatus } from '../lib/labels';
import { useTournamentCtx } from './tournament-context';

/** Le pointage : qui est là ? Seuls les présents sont tirés au sort. */
export function CheckIn() {
  const { tournament, isHolder, act } = useTournamentCtx();
  const { t, tn } = useI18n();
  const navigate = useNavigate();
  // L'enchaînement vers le tirage ne s'arme qu'après un pointage fait ici : ouvrir l'onglet pour regarder ne doit pas emporter ailleurs.
  const [armed, setArmed] = useState(false);
  const open = isOpenStatus(tournament.status);
  const canWrite = isHolder && open;
  const accepted = tournament.registrations.filter((r) => r.status === 'ACCEPTED');
  // Un joueur en liste d'attente se pointe lui-même (D41) : on montre ceux qui sont déjà là.
  const waiting = tournament.registrations.filter(
    (r) => r.status === 'WAITLIST' && r.presence === 'PRESENT',
  );
  const present = accepted.filter((r) => r.presence === 'PRESENT').length;
  const absent = accepted.filter((r) => r.presence === 'ABSENT').length;
  const unknown = accepted.length - present - absent;
  const setPresence = (id: string, presence: 'PRESENT' | 'ABSENT' | 'UNKNOWN') => {
    setArmed(true);
    act.mutate({ method: 'PATCH', path: `/registrations/${id}`, body: { presence } });
  };
  // Tout le monde est pointé : l'étape est finie, on enchaîne sur le tirage (annulable).
  const done =
    armed &&
    isHolder &&
    tournament.status === 'CHECK_IN' &&
    accepted.length >= 2 &&
    present >= 2 &&
    unknown === 0 &&
    !act.isPending;

  const readouts = [
    { value: present, label: tn('check.present', present), color: undefined },
    { value: absent, label: tn('check.absent', absent), color: undefined },
    {
      value: unknown,
      label: t('check.toCheck'),
      color: unknown > 0 ? 'var(--accent)' : undefined,
    },
  ];

  return (
    <div className="page page-wide" style={{ paddingTop: 12 }}>
      <div className="screen" role="group" aria-label={t('check.counters')}>
        {readouts.map((r) => (
          <div className="readout" key={r.label}>
            <Lcd value={r.value} color={r.color} />
            <div className="readout-label">{r.label}</div>
          </div>
        ))}
      </div>

      {/* En haut, sous les compteurs : visible sans faire défiler la liste des joueurs. */}
      {done && (
        <NextStep
          message={t('check.allDone')}
          label={t('next.toDraw')}
          onGo={() => void navigate('../tirage')}
          onStay={() => setArmed(false)}
        />
      )}

      {tournament.status === 'REGISTRATION' && (
        <div className="card">
          <p>{t('check.openHint')}</p>
          <button
            className="btn btn-primary"
            type="button"
            disabled={!isHolder || act.isPending}
            onClick={() => act.mutate({ method: 'PATCH', path: '', body: { status: 'CHECK_IN' } })}
          >
            {t('check.open')}
          </button>
        </div>
      )}

      {accepted.length === 0 && <p className="muted">{t('check.none')}</p>}
      <ul className="list-cols">
        {accepted.map((r) => (
          <li key={r.id} className="player-row">
            <span className="avatar">{initialOf(r.platoName)}</span>
            <span className="player-name">{r.platoName}</span>
            <div
              className="toggle"
              role="group"
              aria-label={t('check.presenceOf', { name: r.platoName })}
            >
              <button
                type="button"
                className={r.presence === 'PRESENT' ? 'on-ok' : undefined}
                aria-pressed={r.presence === 'PRESENT'}
                disabled={!canWrite || act.isPending}
                onClick={() => setPresence(r.id, r.presence === 'PRESENT' ? 'UNKNOWN' : 'PRESENT')}
              >
                <Icon name="check" size={16} stroke={2.5} />
                {t('check.present')}
              </button>
              <button
                type="button"
                className={r.presence === 'ABSENT' ? 'on-bad' : undefined}
                aria-pressed={r.presence === 'ABSENT'}
                aria-label={t('check.absentAria')}
                disabled={!canWrite || act.isPending}
                onClick={() => setPresence(r.id, r.presence === 'ABSENT' ? 'UNKNOWN' : 'ABSENT')}
              >
                <Icon name="close" size={18} stroke={2.5} />
              </button>
            </div>
          </li>
        ))}
      </ul>
      {waiting.length > 0 && (
        <section aria-labelledby="check-waitlist">
          <h2 id="check-waitlist" className="section-title" style={{ marginTop: 20 }}>
            {t('check.waitlistTitle')}
          </h2>
          <p className="hint" style={{ marginTop: 0 }}>
            {t('check.waitlistHint')}
          </p>
          <ul className="list-cols">
            {waiting.map((r) => (
              <li key={r.id} className="player-row">
                <span className="avatar">{initialOf(r.platoName)}</span>
                <span className="player-name">{r.platoName}</span>
                {/* Une seule action : retirer une marque posée par erreur. */}
                <button
                  type="button"
                  className="on-ok"
                  aria-pressed
                  aria-label={t('check.presenceOf', { name: r.platoName })}
                  disabled={!canWrite || act.isPending}
                  onClick={() => setPresence(r.id, 'UNKNOWN')}
                >
                  <Icon name="check" size={16} stroke={2.5} />
                  {t('check.present')}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <ErrorNote error={act.error} />

      {tournament.status === 'CHECK_IN' && (
        <>
          <p className="hint" style={{ textAlign: 'center' }}>
            {t('check.drawHint')}
          </p>
          <Link className="key key-wide" to="../tirage">
            {tn('check.validate', present)}
          </Link>
        </>
      )}
    </div>
  );
}
