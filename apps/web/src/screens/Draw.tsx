import {
  assertComposition,
  canFinish,
  classicAlternatives,
  type Composition,
  defaultComposition,
  type MatchSize,
  playableAround,
} from '@iamin/engine';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { isBracketView, isPhasesView, type PhasesView } from '../api/types';
import { ClassicSizeAlert } from '../components/ClassicSizeAlert';
import { ErrorNote } from '../components/ErrorNote';
import { Icon } from '../components/Icon';
import { PhaseComposer } from '../components/PhaseComposer';
import { PhaseSizeAlert } from '../components/PhaseSizeAlert';
import { namesOf } from '../lib/chat';
import { useI18n } from '../lib/i18n';
import { phaseName } from '../lib/labels';
import { useTournamentCtx } from './tournament-context';

/** Le parcours mène-t-il ces joueurs à un seul vainqueur ? */
function leadsToWinner(composition: Composition, players: number): boolean {
  try {
    assertComposition(composition, players);
    return true;
  } catch {
    return false;
  }
}

/**
 * Modifier les phases à venir : possible tant que personne ne sait qui y jouera. On repart du
 * parcours actuel à partir de la phase choisie.
 */
function ChangePhases({ draw, first }: { draw: PhasesView; first: number }) {
  const { act } = useTournamentCtx();
  const { t } = useI18n();
  const shapeFrom = (from: number): Composition =>
    draw.phases
      .slice(from - 1)
      .map((matches) =>
        matches.map((m) => ({ size: m.slots.length as MatchSize, qualifiers: m.qualifiers })),
      );
  const [picked, setPicked] = useState(first);
  const [saved, setSaved] = useState(false);
  const [edited, setEdited] = useState<{ from: number; value: Composition } | null>(null);
  // La première phase modifiable avance quand des résultats arrivent.
  const from = Math.max(picked, first);
  const value = edited?.from === from ? edited.value : shapeFrom(from);
  const entrants = (draw.phases[from - 2] ?? []).reduce((n, m) => n + m.qualifiers, 0);
  const choices = draw.phases.map((_, i) => i + 1).filter((n) => n >= first);

  return (
    <details className="panel fold">
      <summary className="section-title">{t('phases.change.title')}</summary>
      <p className="hint">{t('phases.change.hint')}</p>
      {choices.length > 1 && (
        <div className="field">
          <label htmlFor="phases-from" style={{ fontSize: 16 }}>
            {t('phases.change.from')}
          </label>
          <select
            id="phases-from"
            className="input"
            style={{ height: 44, fontSize: 16 }}
            value={from}
            onChange={(e) => setPicked(Number(e.target.value))}
          >
            {choices.map((n) => (
              <option key={n} value={n}>
                {phaseName(n, draw.phases.length, t)}
              </option>
            ))}
          </select>
        </div>
      )}
      <PhaseComposer
        players={entrants}
        firstPhase={from}
        value={value}
        onChange={(next) => {
          setSaved(false);
          setEdited({ from, value: next });
        }}
      />
      <button
        type="button"
        className="btn btn-accent"
        disabled={act.isPending || !leadsToWinner(value, entrants)}
        onClick={() =>
          act.mutate(
            { method: 'PUT', path: '/phases', body: { from, composition: value } },
            {
              onSuccess: () => {
                setEdited(null);
                setSaved(true);
              },
            },
          )
        }
      >
        {t('phases.change.save')}
      </button>
      {saved && (
        <p className="notice notice-ok" role="status">
          {t('phases.change.saved')}
        </p>
      )}
      <ErrorNote error={act.error} />
    </details>
  );
}

export function Draw() {
  const { tournament, draw, isHolder, act } = useTournamentCtx();
  const { t, tn } = useI18n();
  const navigate = useNavigate();
  const [legs, setLegs] = useState<1 | 2>(1);
  const [wanted, setWanted] = useState(0);
  // La composition retouchée, avec le nombre de joueurs pour lequel elle a été faite.
  const [shape, setShape] = useState<{ players: number; value: Composition } | null>(null);
  const present = tournament.registrations.filter(
    (r) => r.status === 'ACCEPTED' && r.presence === 'PRESENT',
  ).length;

  if (tournament.drawnAt !== null) {
    const names = namesOf(draw, tournament);
    return (
      <div className="page" style={{ paddingTop: 12 }}>
        <h2 className="section-title">{t('draw.doneTitle')}</h2>
        <p className="muted">{t('draw.doneHint')}</p>
        <Link className="key key-wide" to="../jeu">
          {t('draw.seeMatches')}
        </Link>
        {draw && isPhasesView(draw) && isHolder && draw.recomposableFrom != null && (
          <ChangePhases draw={draw} first={draw.recomposableFrom} />
        )}
        {draw && isBracketView(draw) && draw.bracket.byes > 0 && (
          <p>
            {t('draw.bracketLine', {
              players: draw.initialPlayers.length,
              size: draw.bracket.size,
            })}
            <b>{tn('draw.byes', draw.bracket.byes)}</b>
            {t('draw.byesTail')}
          </p>
        )}
        {/* La graine et l'ordre servent à vérifier le tirage : repliés, ils ne gênent pas. */}
        <details className="panel fold">
          <summary className="section-title">{t('draw.details')}</summary>
          <p className="muted">{t('draw.verifiable')}</p>
          <div className="field">
            <span className="section-title" style={{ fontSize: 18 }}>
              {t('draw.seed')}
            </span>
            <code style={{ overflowWrap: 'anywhere' }}>{tournament.drawSeed}</code>
          </div>
          <h3 className="section-title">{t('draw.order')}</h3>
          <ol style={{ margin: 0, paddingInlineStart: 24 }}>
            {(draw?.initialPlayers ?? []).map((id) => (
              <li key={id} style={{ padding: '4px 0', fontSize: 17 }}>
                {names[id] ?? id}
              </li>
            ))}
          </ol>
        </details>
      </div>
    );
  }

  const pending = tournament.registrations.filter((r) => r.status === 'PENDING').length;
  const isLeague = tournament.format === 'LEAGUE';
  // Les fictifs ne remplissent que les places que les joueurs présents laissent libres.
  const free = Math.max(0, tournament.capacity - present);
  const bots = Math.min(wanted, free);
  const waiting = tournament.registrations.filter((r) => r.status === 'WAITLIST').length;
  const isCustom = tournament.format === 'CUSTOM';
  const players = present + bots;
  // Élimination classique : sans nombre qui tombe juste, pas de tirage, mais des façons d'en sortir.
  const unfit =
    tournament.format === 'ELIMINATION' && tournament.status === 'CHECK_IN' && present >= 2
      ? classicAlternatives(players)
      : null;
  // Fictifs qu'il faudrait pour atteindre le nombre au-dessus, si les places libres le permettent.
  const fill = unfit && unfit.upper - present <= free ? unfit.upper - present : null;
  // Personnalisée : certains nombres (7, 10, 11…) ne se partagent pas en matchs identiques.
  const stuck = isCustom && tournament.status === 'CHECK_IN' && present >= 2 && !canFinish(players);
  const around = stuck ? playableAround(players) : null;
  const botsFor = around && around.upper - present <= free ? around.upper - present : null;
  const composing = isCustom && tournament.status === 'CHECK_IN' && present >= 2 && !stuck;
  const reset = shape !== null && shape.players !== players;
  const composition =
    shape && !reset ? shape.value : canFinish(players) ? defaultComposition(players) : [];
  // Le match pour la 3e place demande des demi-finales : 4 joueurs au tirage, fictifs compris.
  const thirdTooSmall = tournament.thirdPlace && tournament.status === 'CHECK_IN' && players < 4;
  const ready =
    tournament.status === 'CHECK_IN' &&
    present >= 2 &&
    isHolder &&
    !unfit &&
    !thirdTooSmall &&
    (!isCustom || leadsToWinner(composition, players));

  return (
    <div className="page" style={{ paddingTop: 12 }}>
      <h2 className="section-title">{t('draw.title')}</h2>
      <div className="panel">
        <p>{tn('draw.presentCount', present)}</p>
        {!isLeague && (
          <div className="field">
            <span className="section-title" style={{ fontSize: 18 }}>
              {t('format.kind')}
            </span>
            <div className="segmented">
              {(['ELIMINATION', 'CUSTOM'] as const).map((format) => (
                <button
                  key={format}
                  type="button"
                  aria-pressed={tournament.format === format}
                  disabled={!isHolder || act.isPending}
                  onClick={() => {
                    if (tournament.format === format) return;
                    // La 3e place n'existe qu'en classique : on l'éteint en passant en personnalisée.
                    const custom = format === 'CUSTOM';
                    const body = {
                      format,
                      ...(custom && tournament.thirdPlace ? { thirdPlace: false } : {}),
                      // Pas de récompenses en personnalisée (D44).
                      ...(custom && tournament.rewards.length > 0 ? { rewards: [] } : {}),
                    };
                    act.mutate({ method: 'PATCH', path: '', body });
                  }}
                >
                  {t(format === 'CUSTOM' ? 'format.kind.custom' : 'format.kind.classic')}
                </button>
              ))}
            </div>
          </div>
        )}
        {!isLeague && !isCustom && present >= 2 && classicAlternatives(players) === null && (
          <p className="muted">
            {t('draw.bracketSize', { size: players })}
            {t('draw.noBye')}
          </p>
        )}
        {isLeague && (
          <div className="field">
            <span className="section-title" style={{ fontSize: 18 }}>
              {t('draw.matches')}
            </span>
            <div className="segmented">
              <button type="button" aria-pressed={legs === 1} onClick={() => setLegs(1)}>
                {t('draw.singleLeg')}
              </button>
              <button type="button" aria-pressed={legs === 2} onClick={() => setLegs(2)}>
                {t('draw.doubleLeg')}
              </button>
            </div>
          </div>
        )}
        {tournament.status === 'CHECK_IN' && present >= 2 && free > 0 && (
          <div className="field">
            <span id="bots-label" className="section-title" style={{ fontSize: 18 }}>
              {t('draw.bots')}
            </span>
            <div className="bots">
              <button
                type="button"
                className="step-btn"
                aria-label={t('draw.botsLess')}
                disabled={!isHolder || bots === 0}
                onClick={() => setWanted(bots - 1)}
              >
                <Icon name="minus" stroke={2.5} />
              </button>
              <output className="bots-count tabular" aria-labelledby="bots-label">
                {bots}
              </output>
              <button
                type="button"
                className="step-btn"
                aria-label={t('draw.botsMore')}
                disabled={!isHolder || bots === free}
                onClick={() => setWanted(bots + 1)}
              >
                <Icon name="plus" stroke={2.5} />
              </button>
              <span className="muted">{tn('draw.freeSpots', free)}</span>
            </div>
            <p className="hint">{t('draw.botsHint')}</p>
            {bots > 0 && waiting > 0 && (
              <p className="notice">{t('draw.botsWaitlist', { n: waiting })}</p>
            )}
          </div>
        )}
        {unfit && (
          <ClassicSizeAlert count={players}>
            {present > unfit.lower && (
              <p>{tn('classic.removeAbsent', present - unfit.lower, { lower: unfit.lower })}</p>
            )}
            {isHolder && (
              <div className="classic-actions">
                {fill !== null && (
                  <button type="button" className="btn" onClick={() => setWanted(fill)}>
                    {tn('classic.addBots', fill)}
                  </button>
                )}
                <button
                  type="button"
                  className="btn"
                  disabled={act.isPending}
                  onClick={() =>
                    act.mutate({
                      method: 'PATCH',
                      path: '',
                      body: {
                        format: 'CUSTOM',
                        ...(tournament.thirdPlace ? { thirdPlace: false } : {}),
                        ...(tournament.rewards.length > 0 ? { rewards: [] } : {}),
                      },
                    })
                  }
                >
                  {t('classic.toCustom')}
                </button>
              </div>
            )}
          </ClassicSizeAlert>
        )}
        {thirdTooSmall && present >= 2 && (
          <div className="notice" role="alert">
            <p>{t('third.needsFour')}</p>
            {isHolder && (
              <div className="classic-actions">
                <button
                  type="button"
                  className="btn"
                  disabled={act.isPending}
                  onClick={() =>
                    act.mutate({ method: 'PATCH', path: '', body: { thirdPlace: false } })
                  }
                >
                  {t('third.remove')}
                </button>
              </div>
            )}
          </div>
        )}
        {around && (
          <PhaseSizeAlert count={players}>
            {present > around.lower && (
              <p>{tn('classic.removeAbsent', present - around.lower, { lower: around.lower })}</p>
            )}
            {isHolder && botsFor !== null && (
              <div className="classic-actions">
                <button type="button" className="btn" onClick={() => setWanted(botsFor)}>
                  {tn('classic.addBots', botsFor)}
                </button>
              </div>
            )}
          </PhaseSizeAlert>
        )}
        {composing && (
          <div className="field">
            <span className="section-title" style={{ fontSize: 18 }}>
              {t('phases.title')}
            </span>
            <p className="hint">{t('phases.hint')}</p>
            {reset && <p className="notice">{t('phases.reset')}</p>}
            <PhaseComposer
              players={players}
              value={composition}
              disabled={!isHolder}
              onChange={(value) => setShape({ players, value })}
            />
          </div>
        )}
        {tournament.status === 'REGISTRATION' && (
          <p className="notice notice-bad">{t('draw.openCheckInFirst')}</p>
        )}
        {present < 2 && tournament.status === 'CHECK_IN' && (
          <p className="notice notice-bad">{t('draw.needTwo')}</p>
        )}
        {pending > 0 && <p className="notice notice-bad">{tn('draw.pending', pending)}</p>}
        <p className="hint">{t('draw.fairHint')}</p>
        <button
          className="key key-wide"
          type="button"
          disabled={!ready || act.isPending}
          onClick={() =>
            act.mutate(
              {
                method: 'POST',
                path: '/draw',
                body: {
                  ...(isLeague ? { legs } : {}),
                  ...(isCustom ? { composition } : {}),
                  ...(bots > 0 ? { fictitious: bots } : {}),
                },
              },
              // Étape suivante sans clic : les matchs du premier tour.
              { onSuccess: () => void navigate('../jeu') },
            )
          }
        >
          {t('draw.do')}
        </button>
        <ErrorNote error={act.error} />
      </div>
    </div>
  );
}
