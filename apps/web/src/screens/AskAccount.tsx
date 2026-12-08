import { useState } from 'react';
import { Link } from 'react-router-dom';
import { LanguagePicker } from '../components/LanguagePicker';
import { PrivacyLink } from '../components/PrivacyLink';
import { copyText } from '../lib/chat';
import { DISCORD_NAME, PLATO_FRIEND_LINK } from '../lib/contact';
import { useI18n } from '../lib/i18n';

/** Pas d'inscription libre : un compte se demande, puis arrive par un lien d'invitation. */
export function AskAccount() {
  const { t } = useI18n();
  const [state, setState] = useState<'idle' | 'copied' | 'refused'>('idle');

  return (
    <main className="login">
      <LanguagePicker className="lang-corner" />
      <div className="logo">i-am-in</div>
      <section className="panel">
        <h1 className="section-title">{t('ask.title')}</h1>
        <p>{t('ask.text')}</p>
        <a className="key key-wide" href={PLATO_FRIEND_LINK} rel="noopener">
          {t('ask.plato')}
        </a>
        <p>
          {t('ask.discord')} <code>{DISCORD_NAME}</code>
        </p>
        <button
          type="button"
          className="btn"
          onClick={() =>
            void copyText(DISCORD_NAME).then((ok) => setState(ok ? 'copied' : 'refused'))
          }
        >
          {t('ask.copy')}
        </button>
        <p role="status" className="hint">
          {state === 'copied' && t('copy.done')}
          {state === 'refused' && t('copy.refused')}
        </p>
        <Link to="/connexion">{t('common.back')}</Link>
      </section>
      <p className="notice-standalone">
        {t('common.disclaimer')} <PrivacyLink />
      </p>
    </main>
  );
}
