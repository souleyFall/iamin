import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import { ErrorNote } from '../components/ErrorNote';
import { LanguagePicker } from '../components/LanguagePicker';
import { PrivacyLink } from '../components/PrivacyLink';
import { useI18n } from '../lib/i18n';

/** « Mot de passe oublié » : crée un ticket. La réponse ne dit jamais si le compte existe. */
export function ForgotPassword() {
  const { t } = useI18n();
  const [username, setUsername] = useState('');
  const ask = useMutation({
    mutationFn: () => api('POST', '/auth/reset-requests', { username: username.trim() }),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    ask.mutate();
  }

  return (
    <main className="login">
      <LanguagePicker className="lang-corner" />
      <div className="logo">i-am-in</div>
      <form className="panel" onSubmit={submit}>
        <h1 className="section-title">{t('reset.askTitle')}</h1>
        {ask.isSuccess ? (
          <p className="notice notice-ok" role="status">
            {t('reset.asked')}
          </p>
        ) : (
          <>
            <p className="hint">{t('reset.askHint')}</p>
            <div className="field">
              <label htmlFor="username">{t('login.username')}</label>
              <input
                id="username"
                className="input"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={64}
                required
              />
            </div>
            <ErrorNote error={ask.error} />
            <button className="key key-wide" type="submit" disabled={ask.isPending}>
              {t('reset.ask')}
            </button>
          </>
        )}
        <Link className="btn" to="/connexion">
          {t('reset.toLogin')}
        </Link>
      </form>
      <p className="notice-standalone">
        {t('common.disclaimer')} <PrivacyLink />
      </p>
    </main>
  );
}
