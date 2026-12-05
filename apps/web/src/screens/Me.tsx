import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/session';
import { Icon, type IconName } from '../components/Icon';
import { LanguagePicker } from '../components/LanguagePicker';
import { PrivacyLink } from '../components/PrivacyLink';
import { useI18n } from '../lib/i18n';
import { initialOf } from '../lib/labels';
import { useTheme } from '../lib/theme';

/** Une ligne du menu : une icône, un libellé, un chevron ; toute la ligne est le lien. */
function Row({
  to,
  icon,
  label,
  note,
}: {
  to: string;
  icon: IconName;
  label: string;
  note?: string;
}) {
  return (
    <Link className="me-row" to={to}>
      <Icon name={icon} />
      <span className="me-row-text">
        <span>{label}</span>
        {note && <small>{note}</small>}
      </span>
      <span className="me-row-next">
        <Icon name="next" size={18} />
      </span>
    </Link>
  );
}

/**
 * L'écran « Moi », en trois temps séparés par de l'air : qui je suis, ce que je peux faire, puis le
 * réglage du thème. La déconnexion et les mentions restent discrètes, en bas.
 */
export function Me() {
  const { user, logout } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();
  const [theme, toggleTheme] = useTheme();
  const role =
    user?.role === 'PLATFORM_OWNER'
      ? t('role.ownerTag')
      : user?.role === 'GROUP_CREATOR'
        ? t('role.creatorTag')
        : null;

  return (
    <>
      <header className="topbar" style={{ justifyContent: 'space-between' }}>
        <h1 className="title" style={{ padding: '4px 4px 0' }}>
          {t('me.title')}
        </h1>
        <LanguagePicker />
      </header>
      <div className="page me">
        <div className="me-id">
          <span className="avatar me-avatar" aria-hidden="true">
            {initialOf(user?.username ?? '')}
          </span>
          <div className="me-id-text">
            <b>{user?.username}</b>
            <span className="muted">{t('me.plato', { name: user?.platoUsername ?? '' })}</span>
            {role && <span className="tag tag-live">{role}</span>}
          </div>
        </div>

        <div className="me-menu">
          {user?.role === 'GROUP_CREATOR' && (
            <Row to="/groupe/nouveau" icon="plus" label={t('group.create')} />
          )}
          {/* Déjà dans la barre latérale : ces lignes ne s'affichent que sur téléphone. */}
          <div className="nav-twin">
            {user?.role === 'PLATFORM_OWNER' && (
              <>
                <Row to="/super-admins" icon="userPlus" label={t('me.inviteSuperAdmin')} />
                <Row to="/retours" icon="inbox" label={t('me.feedbackInbox')} />
                <Row to="/tickets" icon="shield" label={t('tickets.title')} />
              </>
            )}
            <Row
              to="/securite"
              icon="shield"
              label={t('me.security')}
              note={user?.mfaEnabled ? undefined : t('me.securityMfa')}
            />
          </div>
          <Row to="/avis" icon="message" label={t('me.giveFeedback')} />
        </div>

        <div className="me-setting">
          <span id="me-theme">{t('me.theme')}</span>
          <div className="segmented" role="group" aria-labelledby="me-theme">
            <button
              type="button"
              aria-pressed={theme === 'dark'}
              onClick={() => theme !== 'dark' && toggleTheme()}
            >
              {t('me.themeDark')}
            </button>
            <button
              type="button"
              aria-pressed={theme === 'light'}
              onClick={() => theme !== 'light' && toggleTheme()}
            >
              {t('me.themeLight')}
            </button>
          </div>
        </div>

        <button
          type="button"
          className="me-logout"
          onClick={() => void logout().then(() => navigate('/connexion', { replace: true }))}
        >
          {t('common.logout')}
        </button>

        <footer className="me-foot">
          <PrivacyLink />
          <p>{t('common.disclaimer')}</p>
        </footer>
      </div>
    </>
  );
}
