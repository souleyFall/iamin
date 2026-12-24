import { classicAlternatives, maxRewardPlaces, type RewardRule } from '@iamin/engine';
import { useHref } from 'react-router-dom';
import { useState, type FormEvent } from 'react';
import type { Registration, TournamentFormat, TournamentLanguage } from '../api/types';
import { ClassicSizeAlert } from '../components/ClassicSizeAlert';
import { ConfirmButton } from '../components/ConfirmButton';
import { ErrorNote } from '../components/ErrorNote';
import { RewardsEditor } from '../components/RewardsEditor';
import { ThirdPlaceChoice } from '../components/ThirdPlaceChoice';
import { When } from '../components/When';
import { copyText } from '../lib/chat';
import { deviceTimeZone, isoToLocalInput, localInputToIso } from '../lib/datetime';
import { LOCALES, useI18n } from '../lib/i18n';
import { initialOf, isOpenStatus } from '../lib/labels';
import { useTournamentCtx } from './tournament-context';

/** La date annoncée aux joueurs : le détenteur la change quand le tournoi est reporté. */
function Schedule({
  startsAt,
  canChange,
  onSave,
}: {
  startsAt: string | null;
  canChange: boolean;
  onSave: (startsAt: string) => void;
}) {
  const { t } = useI18n();
  const [value, setValue] = useState(() => isoToLocalInput(startsAt));
  const iso = localInputToIso(value);
  const changed = iso !== null && value !== isoToLocalInput(startsAt);
  return (
    <div className="field">
      <span className="section-title" style={{ fontSize: 18 }}>
        {t('when.label')}
      </span>
      <p>
        <When value={startsAt} />
      </p>
      {canChange && (
        <>
          <input
            className="input"
            type="datetime-local"
            aria-label={t('when.label')}
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
          <p className="hint">{t('when.hint', { zone: deviceTimeZone() })}</p>
          <button
            type="button"
            className="btn"
            disabled={!changed}
            onClick={() => {
              if (iso !== null) onSave(iso);
            }}
          >
            {t('when.save')}
          </button>
        </>
      )}
    </div>
  );
}

/** Le lien à donner aux joueurs : inscription, puis suivi en direct. */
function ShareLink({
  slug,
  language,
  canChange,
  onLanguage,
  draws,
  startsAt,
  onStartsAt,
}: {
  slug: string;
  startsAt: string | null;
  onStartsAt: (startsAt: string) => void;
  language: TournamentLanguage;
  canChange: boolean;
  onLanguage: (language: TournamentLanguage) => void;
  /** Ligue seulement : les matchs nuls, modifiables tant que le tirage n'est pas fait. */
  draws: { value: boolean; canChange: boolean; onChange: (value: boolean) => void } | null;
}) {
  const { t } = useI18n();
  const [copied, setCopied] = useState<boolean | null>(null);
  // `useHref` ajoute le chemin sous lequel l'application est servie (la démo vit sous `/demo`).
  const url = `${window.location.origin}${useHref(`/t/${slug}`)}`;
  return (
    <div className="panel desk-a">
      <h2 className="section-title">{t('reg.shareTitle')}</h2>
      <code style={{ overflowWrap: 'anywhere' }}>{url}</code>
      <button
        type="button"
        className="btn btn-accent"
        onClick={() => void copyText(url).then(setCopied)}
      >
        {t('reg.copyLink')}
      </button>
      {copied === true && (
        <p className="notice notice-ok" role="status">
          {t('reg.linkCopied')}
        </p>
      )}
      {copied === false && (
        <p className="notice notice-bad" role="status">
          {t('reg.copyRefused')}
        </p>
      )}
      <Schedule
        key={startsAt ?? ''}
        startsAt={startsAt}
        canChange={canChange}
        onSave={onStartsAt}
      />
      <div className="field">
        <span className="section-title" style={{ fontSize: 18 }}>
          {t('lang.label')}
        </span>
        <div className="segmented" role="group" aria-label={t('lang.label')}>
          {LOCALES.map((l) => (
            <button
              key={l.code}
              type="button"
              lang={l.code}
              aria-pressed={language === l.code}
              disabled={!canChange}
              onClick={() => onLanguage(l.code)}
            >
              {l.label}
            </button>
          ))}
        </div>
        <p className="hint">{t('lang.hint')}</p>
      </div>
      {draws && (
        <div className="field">
          <span className="section-title" style={{ fontSize: 18 }}>
            {t('new.draws.label')}
          </span>
          <div className="segmented" role="group" aria-label={t('new.draws.label')}>
            <button
              type="button"
              aria-pressed={!draws.value}
              disabled={!draws.canChange}
              onClick={() => draws.onChange(false)}
            >
              {t('new.draws.no')}
            </button>
            <button
              type="button"
              aria-pressed={draws.value}
              disabled={!draws.canChange}
              onClick={() => draws.onChange(true)}
            >
              {t('new.draws.yes')}
            </button>
          </div>
          <p className="hint">{draws.value ? t('new.draws.hintYes') : t('new.draws.hintNo')}</p>
        </div>
      )}
    </div>
  );
}

/**
 * Le détenteur change le nombre de places après la création : les plus anciens de la liste
 * d'attente remontent tout de suite, sans se réinscrire (D40). Tant que le tirage n'est pas fait,
 * comme le reste de la liste des joueurs.
 */
function Places({
  capacity,
  format,
  accepted,
  waiting,
  pending,
  onSave,
}: {
  capacity: number;
  format: TournamentFormat;
  accepted: number;
  waiting: number;
  pending: boolean;
  onSave: (capacity: number) => void;
}) {
  const { t, tn } = useI18n();
  const [value, setValue] = useState(String(capacity));
  const next = Number(value);
  const valid = Number.isInteger(next) && next >= 2 && next <= 256;
  // En élimination classique, le nombre doit être 2, 4, 8, 16… : on le dit avant le clic (D37).
  const unfit = format === 'ELIMINATION' && valid ? classicAlternatives(next) : null;
  const changed = valid && !unfit && next !== capacity;
  // Ce qui se passera en validant : autant de joueurs remontent qu'il y a de places libres.
  const promoted = valid && !unfit ? Math.min(waiting, Math.max(0, next - accepted)) : 0;
  return (
    <div className="field">
      <label htmlFor="places">{t('reg.places.label')}</label>
      <input
        id="places"
        className="input"
        type="number"
        inputMode="numeric"
        min={2}
        max={256}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        disabled={pending}
      />
      {unfit ? (
        <ClassicSizeAlert count={next}>
          <div className="classic-actions">
            {[unfit.lower, unfit.upper].map((n) => (
              <button key={n} type="button" className="btn" onClick={() => setValue(String(n))}>
                {t('classic.setPlaces', { n })}
              </button>
            ))}
          </div>
        </ClassicSizeAlert>
      ) : (
        <p className="hint">
          {promoted > 0 ? tn('reg.places.promote', promoted) : t('new.capacityHint')}
        </p>
      )}
      <button
        type="button"
        className="btn"
        disabled={!changed || pending}
        onClick={() => onSave(next)}
      >
        {t('reg.places.save')}
      </button>
    </div>
  );
}

/** Le barème des récompenses, réglé comme les places jusqu'au tirage (D44). */
function Rewards({
  rewards,
  max,
  needsThird,
  pending,
  onSave,
}: {
  rewards: RewardRule[];
  max: number;
  needsThird: boolean;
  pending: boolean;
  onSave: (rewards: RewardRule[]) => void;
}) {
  const { t } = useI18n();
  const [draft, setDraft] = useState(rewards);
  const changed = JSON.stringify(draft) !== JSON.stringify(rewards);
  return (
    <div className="field">
      <RewardsEditor
        value={draft}
        max={max}
        needsThird={needsThird}
        onChange={setDraft}
        disabled={pending}
      />
      <button
        type="button"
        className="btn"
        disabled={!changed || pending}
        onClick={() => onSave(draft)}
      >
        {t('rewards.save')}
      </button>
    </div>
  );
}

export function Registrations() {
  const { tournament, isHolder, act } = useTournamentCtx();
  const { t } = useI18n();
  const [name, setName] = useState('');
  const open = isOpenStatus(tournament.status);
  const canWrite = isHolder && open;
  const by = (s: string): Registration[] => tournament.registrations.filter((r) => r.status === s);
  const pending = by('PENDING');
  const accepted = by('ACCEPTED');
  const waitlist = by('WAITLIST');
  const remove = (id: string) => act.mutate({ method: 'DELETE', path: `/registrations/${id}` });
  // Un réglage qui réduit les places récompensables (moins de places, 3e place retirée) coupe aussi
  // les lignes du barème en trop : l'API refuse un état incohérent (D44).
  function withTrimmedRewards(change: { capacity?: number; thirdPlace?: boolean }) {
    const max = maxRewardPlaces({ ...tournament, ...change });
    return tournament.rewards.length > max
      ? { ...change, rewards: tournament.rewards.slice(0, max) }
      : change;
  }

  function add(event: FormEvent) {
    event.preventDefault();
    act.mutate(
      { method: 'POST', path: '/registrations', body: { name: name.trim() } },
      { onSuccess: () => setName('') },
    );
  }

  return (
    <div className="page page-wide desk-grid" style={{ paddingTop: 12 }}>
      <ShareLink
        slug={tournament.publicSlug}
        startsAt={tournament.startsAt}
        onStartsAt={(startsAt) => act.mutate({ method: 'PATCH', path: '', body: { startsAt } })}
        language={tournament.language}
        canChange={isHolder}
        onLanguage={(language) => act.mutate({ method: 'PATCH', path: '', body: { language } })}
        draws={
          tournament.format === 'LEAGUE'
            ? {
                value: tournament.allowDraws,
                canChange: canWrite,
                onChange: (allowDraws) =>
                  act.mutate({ method: 'PATCH', path: '', body: { allowDraws } }),
              }
            : null
        }
      />

      <div className="desk-main">
        {!open && <p className="card">{t('reg.frozen')}</p>}
        <section aria-labelledby="pending-title">
          <h2 id="pending-title" className="section-title">
            {t('reg.pendingTitle', { n: pending.length })}
          </h2>
          {pending.length === 0 && <p className="muted">{t('reg.pendingNone')}</p>}
          <ul>
            {pending.map((r) => (
              <li key={r.id} className="player-row">
                <span className="avatar">{initialOf(r.platoName)}</span>
                <span className="player-name">{r.platoName}</span>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!canWrite || act.isPending}
                  aria-label={t('reg.approveAria', { name: r.platoName })}
                  onClick={() =>
                    act.mutate({ method: 'POST', path: `/registrations/${r.id}/accept` })
                  }
                >
                  {t('reg.approve')}
                </button>
                <ConfirmButton
                  confirmLabel={t('reg.refuse')}
                  disabled={!canWrite || act.isPending}
                  onConfirm={() => remove(r.id)}
                >
                  {t('reg.refuse')}
                </ConfirmButton>
              </li>
            ))}
          </ul>
          <p className="hint">{t('reg.comparePlato')}</p>
        </section>

        <section aria-labelledby="accepted-title">
          <h2 id="accepted-title" className="section-title">
            {t('reg.acceptedTitle', { n: accepted.length, cap: tournament.capacity })}
          </h2>
          <ul>
            {accepted.map((r) => (
              <li key={r.id} className="player-row">
                <span className="avatar">{initialOf(r.platoName)}</span>
                <span className="player-name">{r.platoName}</span>
                {open && (
                  <ConfirmButton
                    confirmLabel={t('reg.remove')}
                    disabled={!canWrite || act.isPending}
                    onConfirm={() => remove(r.id)}
                  >
                    {t('reg.remove')}
                  </ConfirmButton>
                )}
              </li>
            ))}
          </ul>
          {canWrite && (
            <Places
              key={tournament.capacity}
              capacity={tournament.capacity}
              format={tournament.format}
              accepted={accepted.length}
              waiting={waitlist.length}
              pending={act.isPending}
              onSave={(capacity) =>
                act.mutate({
                  method: 'PATCH',
                  path: '',
                  // Sous 4 places il n'y a plus de demi-finales : l'option s'éteint avec le réglage.
                  body: withTrimmedRewards(
                    capacity < 4 && tournament.thirdPlace
                      ? { capacity, thirdPlace: false }
                      : { capacity },
                  ),
                })
              }
            />
          )}
          {canWrite && tournament.format === 'ELIMINATION' && tournament.capacity >= 4 && (
            <ThirdPlaceChoice
              value={tournament.thirdPlace}
              disabled={act.isPending}
              onChange={(thirdPlace) =>
                act.mutate({ method: 'PATCH', path: '', body: withTrimmedRewards({ thirdPlace }) })
              }
            />
          )}
          {canWrite && tournament.format !== 'CUSTOM' && (
            <Rewards
              key={JSON.stringify(tournament.rewards) + tournament.capacity + tournament.thirdPlace}
              rewards={tournament.rewards}
              max={maxRewardPlaces(tournament)}
              needsThird={tournament.format === 'ELIMINATION' && !tournament.thirdPlace}
              pending={act.isPending}
              onSave={(rewards) => act.mutate({ method: 'PATCH', path: '', body: { rewards } })}
            />
          )}
        </section>

        {waitlist.length > 0 && (
          <section aria-labelledby="waitlist-title">
            <h2 id="waitlist-title" className="section-title">
              {t('reg.waitlistTitle', { n: waitlist.length })}
            </h2>
            <ul>
              {waitlist.map((r, i) => (
                <li key={r.id} className="player-row">
                  <span className="avatar">{i + 1}</span>
                  <span className="player-name">{r.platoName}</span>
                  {open && (
                    <ConfirmButton
                      confirmLabel={t('reg.remove')}
                      disabled={!canWrite || act.isPending}
                      onConfirm={() => remove(r.id)}
                    >
                      {t('reg.remove')}
                    </ConfirmButton>
                  )}
                </li>
              ))}
            </ul>
            <p className="hint">{t('reg.waitlistHint')}</p>
          </section>
        )}
      </div>

      {canWrite && (
        <form className="panel desk-b" onSubmit={add}>
          <div className="field">
            <label htmlFor="add-player">{t('reg.addTitle')}</label>
            <input
              id="add-player"
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('reg.addPlaceholder')}
              autoComplete="off"
              maxLength={40}
            />
          </div>
          <button
            className="btn btn-primary"
            type="submit"
            disabled={act.isPending || name.trim() === ''}
          >
            {t('reg.add')}
          </button>
        </form>
      )}
      <ErrorNote error={act.error} />
    </div>
  );
}
