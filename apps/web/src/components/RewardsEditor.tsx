import { CURRENCY_SYMBOL, MAX_REWARD_AMOUNT, type Currency, type RewardRule } from '@iamin/engine';
import { useI18n } from '../lib/i18n';

/**
 * Le barème des récompenses (D44) : combien de joueurs gagnent, et pour chacun la monnaie (💎 pips
 * ou 🪎 coins) et le montant. `max` vient du moteur (`maxRewardPlaces`) : 2 en élimination sans match
 * pour la 3e place, 4 avec, tout le classement en ligue. La liste est toujours 1, 2, 3… sans trou.
 */
export function RewardsEditor({
  value,
  max,
  needsThird = false,
  onChange,
  disabled = false,
}: {
  value: RewardRule[];
  max: number;
  /** Élimination sans 3e place : on dit pourquoi on s'arrête à 2. */
  needsThird?: boolean;
  onChange: (rules: RewardRule[]) => void;
  disabled?: boolean;
}) {
  const { t } = useI18n();
  const count = Math.min(value.length, max);

  function setCount(next: number) {
    const n = Math.max(0, Math.min(max, Number.isFinite(next) ? Math.trunc(next) : 0));
    const last = value[value.length - 1];
    const rules = Array.from(
      { length: n },
      (_, i): RewardRule =>
        value[i] ?? {
          place: i + 1,
          currency: last?.currency ?? 'PIPS',
          amount: last?.amount ?? 10,
        },
    );
    onChange(rules);
  }
  const patch = (i: number, change: Partial<RewardRule>) =>
    onChange(value.map((rule, j) => (j === i ? { ...rule, ...change } : rule)));

  return (
    <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
      <legend>{t('rewards.label')}</legend>
      <label htmlFor="reward-count">{t('rewards.count')}</label>
      <input
        id="reward-count"
        className="input"
        type="number"
        inputMode="numeric"
        min={0}
        max={max}
        value={count}
        disabled={disabled}
        onChange={(e) => setCount(Number(e.target.value))}
      />
      <p className="hint">{needsThird ? t('rewards.needThird') : t('rewards.hint')}</p>
      {value.slice(0, count).map((rule, i) => (
        <div key={rule.place} className="reward-row" style={{ display: 'flex', gap: 8 }}>
          <span style={{ minWidth: 72, alignSelf: 'center' }}>
            {t('rewards.place', { n: rule.place })}
          </span>
          <div
            className="segmented"
            role="group"
            aria-label={t('rewards.place', { n: rule.place })}
          >
            {(['PIPS', 'COINS'] as const satisfies readonly Currency[]).map((currency) => (
              <button
                key={currency}
                type="button"
                aria-pressed={rule.currency === currency}
                disabled={disabled}
                onClick={() => patch(i, { currency })}
              >
                {t(currency === 'PIPS' ? 'rewards.pips' : 'rewards.coins')}
              </button>
            ))}
          </div>
          <input
            className="input"
            type="number"
            inputMode="numeric"
            min={1}
            max={MAX_REWARD_AMOUNT}
            aria-label={t('rewards.amount', { n: rule.place })}
            value={rule.amount}
            disabled={disabled}
            onChange={(e) => patch(i, { amount: Number(e.target.value) })}
          />
        </div>
      ))}
    </fieldset>
  );
}

/** « 💎 100 » : ce que remporte une place. */
export const rewardLabel = (r: { currency: Currency; amount: number }): string =>
  `${CURRENCY_SYMBOL[r.currency]} ${r.amount}`;
