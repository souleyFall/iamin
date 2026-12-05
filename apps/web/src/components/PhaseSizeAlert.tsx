import type { ReactNode } from 'react';
import { useI18n } from '../lib/i18n';

/** Élimination personnalisée : aucun parcours uniforme ne tombe juste avec ce nombre. */
export function PhaseSizeAlert({ count, children }: { count: number; children: ReactNode }) {
  const { t } = useI18n();
  return (
    <div className="notice notice-bad classic-size" role="alert">
      <p>{t('phases.unfit', { n: count })}</p>
      {children}
    </div>
  );
}
