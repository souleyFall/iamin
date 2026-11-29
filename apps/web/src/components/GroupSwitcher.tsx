import { startTransition } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useCurrentGroup } from '../groups/current';
import { useI18n } from '../lib/i18n';

/** Les écrans d'UN tournoi (ou sa création) : ils n'ont plus de sens dans un autre groupe. */
const TIED_TO_GROUP = /^\/(tournois|nouveau)(\/|$)/;

/**
 * Le groupe actif, choisi une fois pour tous les écrans : en haut de la barre latérale sur
 * ordinateur, en haut de l'écran sur téléphone, hors des onglets.
 */
export function GroupSwitcher() {
  const { groups, current, select } = useCurrentGroup();
  const { t } = useI18n();
  const location = useLocation();
  const navigate = useNavigate();
  if (!current) return null;

  function change(groupId: string) {
    // Le nouveau groupe et le retour à la liste s'appliquent ensemble : sinon le tournoi ouvert
    // serait demandé, un instant, au nouveau groupe.
    startTransition(() => {
      select(groupId);
      if (TIED_TO_GROUP.test(location.pathname)) void navigate('/');
    });
  }

  return (
    <div className="group-switch">
      <label htmlFor="group-switch">{t('nav.activeGroup')}</label>
      <select
        id="group-switch"
        className="input"
        value={current.id}
        onChange={(e) => change(e.target.value)}
      >
        {groups.map((g) => (
          <option key={g.id} value={g.id}>
            {g.name}
          </option>
        ))}
      </select>
    </div>
  );
}
