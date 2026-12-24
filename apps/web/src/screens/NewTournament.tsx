import { classicAlternatives, maxRewardPlaces, type RewardRule } from '@iamin/engine';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../api/client';
import { keys } from '../api/queries';
import type { Tournament, TournamentFormat, TournamentLanguage } from '../api/types';
import { ClassicSizeAlert } from '../components/ClassicSizeAlert';
import { ErrorNote } from '../components/ErrorNote';
import { Icon } from '../components/Icon';
import { RewardsEditor } from '../components/RewardsEditor';
import { ThirdPlaceChoice } from '../components/ThirdPlaceChoice';
import { useCurrentGroup } from '../groups/current';
import { deviceTimeZone, localInputToIso } from '../lib/datetime';
import { LOCALES, useI18n } from '../lib/i18n';

export function NewTournament() {
  const { current, loading } = useCurrentGroup();
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const client = useQueryClient();
  const [name, setName] = useState('');
  const [format, setFormat] = useState<TournamentFormat>('ELIMINATION');
  const [capacity, setCapacity] = useState(16);
  // Matchs nuls (ligue seulement) : selon le jeu, une égalité est possible ou non. Non par défaut.
  const [allowDraws, setAllowDraws] = useState(false);
  // Par défaut : la langue de l'écran de l'admin, le plus souvent celle de son groupe.
  const [language, setLanguage] = useState<TournamentLanguage>(locale);
  // Match pour la 3e place (élimination classique, 4 places au moins). Non par défaut.
  const [thirdPlace, setThirdPlace] = useState(false);
  // Récompenses (D44) : aucune par défaut ; l'admin choisit combien de joueurs gagnent et combien.
  const [rewardRules, setRewardRules] = useState<RewardRule[]>([]);
  const [when, setWhen] = useState('');
  const startsAt = localInputToIso(when);
  const groupId = current?.id;
  // Élimination classique : on signale tout de suite un nombre qui ne tombe pas juste.
  const unfit =
    format === 'ELIMINATION' && Number.isInteger(capacity) && capacity >= 2 && capacity <= 256
      ? classicAlternatives(capacity)
      : null;

  // La question n'a de sens qu'avec des demi-finales ; sous 4 places elle disparaît, et la réponse
  // n'est jamais envoyée (l'API la refuserait).
  const askThird = format === 'ELIMINATION' && Number.isInteger(capacity) && capacity >= 4;

  // Le barème tient dans les places du format : 2 en élimination (4 avec la 3e place), tout le
  // classement en ligue. Si le choix du dessus le réduit, on coupe les lignes en trop.
  const validSize = Number.isInteger(capacity) && capacity >= 2;
  const maxRewards = validSize
    ? maxRewardPlaces({ format, capacity, thirdPlace: askThird && thirdPlace })
    : 0;
  const rewards = rewardRules.slice(0, maxRewards);

  const create = useMutation({
    mutationFn: () =>
      api<Tournament>('POST', `/groups/${groupId ?? ''}/tournaments`, {
        name: name.trim(),
        format,
        capacity,
        language,
        allowDraws: format === 'LEAGUE' && allowDraws,
        thirdPlace: askThird && thirdPlace,
        rewards,
        startsAt: startsAt ?? undefined,
      }),
    onSuccess: async (created) => {
      await client.invalidateQueries({ queryKey: keys.scope(groupId ?? '') });
      void navigate(`/tournois/${created.id}/inscrits`);
    },
  });

  if (loading) {
    return (
      <p className="page muted" role="status">
        {t('common.loading')}
      </p>
    );
  }
  if (!current || current.myRole === null) return <Navigate to="/" replace />;

  const fieldError = create.error instanceof ApiError ? create.error.fields : {};

  function submit(event: FormEvent) {
    event.preventDefault();
    create.mutate();
  }

  return (
    <>
      <header className="topbar">
        <Link className="icon-btn flat" to="/" aria-label={t('common.back')}>
          <Icon name="back" size={24} />
        </Link>
        <h1 className="title">{t('new.title')}</h1>
      </header>
      <form className="page" onSubmit={submit}>
        <div className="field">
          <label htmlFor="name">{t('new.name')}</label>
          <input
            id="name"
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('new.namePlaceholder')}
            maxLength={80}
            required
          />
          {fieldError.name && <p className="error">{fieldError.name}</p>}
        </div>

        <div className="field">
          <label htmlFor="when">{t('when.label')}</label>
          <input
            id="when"
            className="input"
            type="datetime-local"
            value={when}
            onChange={(e) => setWhen(e.target.value)}
            required
          />
          <p className="hint">{t('when.hint', { zone: deviceTimeZone() })}</p>
          {fieldError.startsAt && <p className="error">{fieldError.startsAt}</p>}
        </div>

        <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend>{t('new.format')}</legend>
          <div className="segmented">
            <button
              type="button"
              aria-pressed={format !== 'LEAGUE'}
              onClick={() => setFormat((now) => (now === 'LEAGUE' ? 'ELIMINATION' : now))}
            >
              {t('format.elimination')}
            </button>
            <button
              type="button"
              aria-pressed={format === 'LEAGUE'}
              onClick={() => setFormat('LEAGUE')}
            >
              {t('format.league')}
            </button>
          </div>
          {format === 'LEAGUE' && <p className="hint">{t('new.leagueHint')}</p>}
        </fieldset>

        {format !== 'LEAGUE' && (
          <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
            <legend>{t('format.kind')}</legend>
            <div className="segmented">
              {(['ELIMINATION', 'CUSTOM'] as const).map((kind) => (
                <button
                  key={kind}
                  type="button"
                  aria-pressed={format === kind}
                  onClick={() => setFormat(kind)}
                >
                  {t(kind === 'CUSTOM' ? 'format.kind.custom' : 'format.kind.classic')}
                </button>
              ))}
            </div>
            <p className="hint">
              {t(format === 'CUSTOM' ? 'new.customHint' : 'new.eliminationHint')}
            </p>
          </fieldset>
        )}

        {format === 'LEAGUE' ? (
          <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
            <legend>{t('new.draws.label')}</legend>
            <div className="segmented">
              <button type="button" aria-pressed={!allowDraws} onClick={() => setAllowDraws(false)}>
                {t('new.draws.no')}
              </button>
              <button type="button" aria-pressed={allowDraws} onClick={() => setAllowDraws(true)}>
                {t('new.draws.yes')}
              </button>
            </div>
            <p className="hint">{allowDraws ? t('new.draws.hintYes') : t('new.draws.hintNo')}</p>
          </fieldset>
        ) : (
          format === 'ELIMINATION' && <p className="hint">{t('new.draws.knockout')}</p>
        )}

        <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend>{t('lang.label')}</legend>
          <div className="segmented">
            {LOCALES.map((l) => (
              <button
                key={l.code}
                type="button"
                lang={l.code}
                aria-pressed={language === l.code}
                onClick={() => setLanguage(l.code)}
              >
                {l.label}
              </button>
            ))}
          </div>
          <p className="hint">{t('lang.hint')}</p>
        </fieldset>

        <div className="field">
          <label htmlFor="capacity">{t('new.capacity')}</label>
          <input
            id="capacity"
            className="input"
            type="number"
            inputMode="numeric"
            min={2}
            max={format === 'LEAGUE' ? 32 : 256}
            value={capacity}
            onChange={(e) => setCapacity(Number(e.target.value))}
            required
          />
          <p className="hint">{t('new.capacityHint')}</p>
          {unfit && (
            <ClassicSizeAlert count={capacity}>
              <div className="classic-actions">
                {[unfit.lower, unfit.upper].map((n) => (
                  <button key={n} type="button" className="btn" onClick={() => setCapacity(n)}>
                    {t('classic.setPlaces', { n })}
                  </button>
                ))}
                <button type="button" className="btn" onClick={() => setFormat('CUSTOM')}>
                  {t('classic.toCustom')}
                </button>
              </div>
            </ClassicSizeAlert>
          )}
          {fieldError.capacity && <p className="error">{fieldError.capacity}</p>}
        </div>

        {askThird && <ThirdPlaceChoice value={thirdPlace} onChange={setThirdPlace} />}

        {maxRewards > 0 && (
          <RewardsEditor
            value={rewards}
            max={maxRewards}
            needsThird={format === 'ELIMINATION' && !(askThird && thirdPlace)}
            onChange={setRewardRules}
          />
        )}

        <ErrorNote error={Object.keys(fieldError).length === 0 ? create.error : null} />
        <button
          className="key key-wide"
          type="submit"
          disabled={
            create.isPending || name.trim().length < 2 || startsAt === null || unfit !== null
          }
        >
          {t('new.submit')}
        </button>
        <p className="hint">{t('new.holderHint')}</p>
      </form>
    </>
  );
}
