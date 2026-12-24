import { useI18n } from '../lib/i18n';

/**
 * « Match pour la 3e place : oui / non ». Proposé seulement à partir de 4 places d'une élimination
 * classique (il faut des demi-finales) ; l'appelant décide de l'afficher. Non par défaut (D43).
 */
export function ThirdPlaceChoice({
  value,
  onChange,
  disabled = false,
}: {
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  const { t } = useI18n();
  return (
    <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
      <legend>{t('third.label')}</legend>
      <div className="segmented">
        <button
          type="button"
          aria-pressed={!value}
          disabled={disabled}
          onClick={() => onChange(false)}
        >
          {t('third.no')}
        </button>
        <button
          type="button"
          aria-pressed={value}
          disabled={disabled}
          onClick={() => onChange(true)}
        >
          {t('third.yes')}
        </button>
      </div>
      <p className="hint">{value ? t('third.hintYes') : t('third.hintNo')}</p>
    </fieldset>
  );
}
