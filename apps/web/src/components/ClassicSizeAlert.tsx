import type { ReactNode } from 'react';
import { useI18n } from '../lib/i18n';

/**
 * Le nombre ne convient pas à une élimination classique : on dit pourquoi, et on propose en dessous
 * les façons d'en sortir (ajuster le nombre, ou passer en personnalisée).
 */
export function ClassicSizeAlert({ count, children }: { count: number; children?: ReactNode }) {
  const { t } = useI18n();
  return (
    <div className="notice notice-bad classic-size" role="alert">
      <p>{t('classic.why', { n: count })}</p>
      {children}
    </div>
  );
}
