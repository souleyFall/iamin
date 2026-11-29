import { useI18n } from '../lib/i18n';
import { Icon } from './Icon';

/** Le gagnant d'un tournoi terminé (D33) : rien tant qu'il n'y en a pas. */
export function WinnerLine({ name, className }: { name: string | null; className?: string }) {
  const { t } = useI18n();
  if (name === null) return null;
  return (
    <span className={className ? `winner-line ${className}` : 'winner-line'}>
      <Icon name="trophy" size={18} />
      <span>{t('winner.line', { name })}</span>
    </span>
  );
}
