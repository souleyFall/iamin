import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../auth/session';
import { ErrorNote } from '../components/ErrorNote';
import { LanguagePicker } from '../components/LanguagePicker';
import { PrivacyLink } from '../components/PrivacyLink';
import { useI18n } from '../lib/i18n';

/** Page du lien à usage unique (`/reinitialisation/<jeton>`) : choisir un nouveau mot de passe. */
export function ResetPassword() {
  const { token = '' } = useParams();
  const { refresh } = useAuth();
  const { t } = useI18n();
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [mismatch, setMismatch] = useState(false);
  const change = useMutation({
    mutationFn: () => api('POST', '/auth/reset', { token, newPassword: password }),
    // Le serveur a fermé les sessions du compte : l'interface relit qui est connecté.
    onSuccess: () => refresh(),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    setMismatch(password !== confirmation);
    if (password === confirmation) change.mutate();
  }

  return (
    <main className="login">
      <LanguagePicker className="lang-corner" />
      <div className="logo">i-am-in</div>
      <form className="panel" onSubmit={submit}>
        <h1 className="section-title">{t('reset.newTitle')}</h1>
        {change.isSuccess ? (
          <p className="notice notice-ok" role="status">
            {t('reset.done')}
          </p>
        ) : (
          <>
            <p className="hint">{t('reset.newHint')}</p>
            <div className="field">
              <label htmlFor="password">{t('reset.newTitle')}</label>
              <input
                id="password"
                className="input"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                minLength={12}
                maxLength={128}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="confirmation">{t('reset.confirm')}</label>
              <input
                id="confirmation"
                className="input"
                type="password"
                value={confirmation}
                onChange={(e) => setConfirmation(e.target.value)}
                autoComplete="new-password"
                required
              />
            </div>
            {mismatch && (
              <p className="error" role="alert">
                {t('reset.mismatch')}
              </p>
            )}
            <ErrorNote error={change.error} />
            <button className="key key-wide" type="submit" disabled={change.isPending}>
              {t('reset.submit')}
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
