import { useCallback, useEffect, useState } from 'react';
import { fetchMyInvitations } from '../lib/api';
import { useAuth } from '../lib/auth';
import { friendlyError } from '../lib/errors';
import { shortDate } from '../lib/format';
import { copyText, inviteMessage, whatsappShareUrl } from '../lib/invite';
import type { MyInvitation } from '../lib/types';
import { Empty, ErrorBox, Spinner, toast } from '../components/ui';

export function Invite() {
  const { zone } = useAuth();
  const zoneName = zone?.name ?? 'Somgandé';
  const [list, setList] = useState<MyInvitation[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setList(await fetchMyInvitations());
    } catch (e) {
      setError(friendlyError(e));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const now = Date.now();
  const free = (list ?? []).filter(
    (i) => i.used_count < i.max_uses && (!i.expires_at || new Date(i.expires_at).getTime() > now),
  );
  const used = (list ?? []).filter((i) => i.used_count >= i.max_uses);

  async function copy(code: string) {
    const ok = await copyText(inviteMessage(code, zoneName));
    toast(ok ? 'Invitation copiée : colle-la dans un message.' : `Ton code : ${code}`);
  }

  return (
    <div className="page">
      <h1 className="page-title">Inviter des voisins</h1>
      <div className="card">
        <p>
          YIRI grandit par la confiance : chaque membre invite les voisins qu'il connaît. Envoie un code à une personne
          de {zoneName} ; il ne sert qu'une fois.
        </p>
        <p className="muted small">
          Le compte de la personne restera relié au tien. Invite des gens dont tu es sûr : si quelqu'un abuse, la
          modération verra par qui il est entré.
        </p>
      </div>

      {error && <ErrorBox message={error} onRetry={load} />}
      {!list && !error && <Spinner />}

      {list && free.length === 0 && (
        <Empty>
          <p>Tu n'as pas de code disponible pour le moment.</p>
          <p className="small">
            De nouveaux codes arrivent dès que les tiens sont utilisés, dans la limite de 10 invitations par mois.
          </p>
        </Empty>
      )}

      {free.map((inv) => (
        <div key={inv.code} className="card invite">
          <div className="invite-top">
            <span className="code-display small">{inv.code}</span>
            {inv.expires_at && <span className="muted small">valable jusqu'au {shortDate(inv.expires_at)}</span>}
          </div>
          <div className="report-actions">
            <a
              className="btn btn-whatsapp btn-sm"
              href={whatsappShareUrl(inviteMessage(inv.code, zoneName))}
              target="_blank"
              rel="noopener"
            >
              Envoyer par WhatsApp
            </a>
            <button className="btn btn-light btn-sm" onClick={() => copy(inv.code)}>
              Copier le message
            </button>
          </div>
        </div>
      ))}

      {used.length > 0 && (
        <>
          <h2 className="section-title outside">Voisins que tu as invités</h2>
          <div className="card">
            {used.map((inv) => (
              <p key={inv.code} className="invited-line">
                ✓ <strong>{inv.used_by_name ?? 'Compte supprimé'}</strong>
                <span className="muted small"> — code {inv.code}</span>
              </p>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
