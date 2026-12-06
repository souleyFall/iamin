import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, Navigate } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../auth/session';
import { ConfirmButton } from '../components/ConfirmButton';
import { ElevationPrompt, useElevated } from '../components/Elevation';
import { ErrorNote } from '../components/ErrorNote';
import { Icon } from '../components/Icon';
import { useI18n } from '../lib/i18n';

interface ResetTicket {
  id: string;
  status: 'OPEN' | 'ISSUED';
  createdAt: string;
  user: { username: string; platoUsername: string };
}

/** Propriétaire de la plateforme : traiter les demandes de mot de passe oublié. */
export function ResetTickets() {
  const { user } = useAuth();
  // Aucune requête pour un autre compte : l'API la refuserait de toute façon.
  if (user?.role !== 'PLATFORM_OWNER') return <Navigate to="/" replace />;
  return <Tickets />;
}

function Tickets() {
  const { t, date } = useI18n();
  const elevated = useElevated();
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: ['reset-tickets'] });
  const list = useQuery({
    queryKey: ['reset-tickets'],
    queryFn: () => api<ResetTicket[]>('GET', '/reset-tickets'),
  });
  // Le lien n'est connu qu'à l'émission : il reste en mémoire de l'écran, jamais stocké.
  const issue = useMutation({
    mutationFn: (id: string) => api<{ url: string }>('POST', `/reset-tickets/${id}/issue`),
    onSuccess: refresh,
  });
  const close = useMutation({
    mutationFn: (id: string) => api('POST', `/reset-tickets/${id}/close`),
    onSuccess: refresh,
  });

  return (
    <>
      <header className="topbar">
        <Link className="icon-btn flat" to="/moi" aria-label={t('common.back')}>
          <Icon name="back" size={24} />
        </Link>
        <h1 className="title">{t('tickets.title')}</h1>
      </header>
      <div className="page page-wide">
        <ElevationPrompt reason={t('tickets.reason')} />
        <p className="hint">{t('tickets.check')}</p>
        <ErrorNote error={list.error ?? issue.error ?? close.error} />
        {list.data?.length === 0 && <p className="muted">{t('tickets.empty')}</p>}
        <ul className="rows cards-grid">
          {(list.data ?? []).map((ticket) => (
            <li key={ticket.id} className="card" style={{ display: 'grid', gap: 8 }}>
              <span className="row-head">
                <b>{ticket.user.username}</b>
                {ticket.status === 'ISSUED' && <span className="tag">{t('tickets.issued')}</span>}
              </span>
              <span>{t('tickets.plato', { name: ticket.user.platoUsername })}</span>
              <span className="muted" style={{ fontSize: 13 }}>
                {t('tickets.askedOn', {
                  date: date(ticket.createdAt, { day: 'numeric', month: 'short', year: 'numeric' }),
                })}
              </span>
              {issue.data && issue.variables === ticket.id && (
                <div className="field">
                  <label htmlFor={`link-${ticket.id}`}>{t('tickets.link')}</label>
                  <input
                    id={`link-${ticket.id}`}
                    className="input"
                    readOnly
                    value={issue.data.url}
                    onFocus={(e) => e.target.select()}
                  />
                  <p className="hint">{t('tickets.once')}</p>
                </div>
              )}
              <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-sm btn-accent"
                  disabled={!elevated || issue.isPending}
                  onClick={() => issue.mutate(ticket.id)}
                >
                  {t(ticket.status === 'ISSUED' ? 'tickets.reissue' : 'tickets.issue')}
                </button>
                <ConfirmButton
                  confirmLabel={t('tickets.closeConfirm')}
                  disabled={!elevated}
                  onConfirm={() => close.mutate(ticket.id)}
                >
                  {t('tickets.close')}
                </ConfirmButton>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
