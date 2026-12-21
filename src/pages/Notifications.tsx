import { useEffect, useState } from 'react';
import { fetchNotifications, markNotificationsRead, type AppNotification } from '../lib/api';
import { friendlyError } from '../lib/errors';
import { timeAgo } from '../lib/format';
import { Empty, ErrorBox, Spinner } from '../components/ui';

export function Notifications({ onRead }: { onRead: () => void }) {
  const [list, setList] = useState<AppNotification[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchNotifications()
      .then((l) => {
        setList(l);
        if (l.some((n) => !n.read_at)) markNotificationsRead().then(onRead).catch(() => {});
      })
      .catch((e) => setError(friendlyError(e)));
  }, [onRead]);

  return (
    <div className="page">
      <h1 className="page-title">🔔 Notifications</h1>
      {error && <ErrorBox message={error} />}
      {!list && !error && <Spinner />}
      {list && list.length === 0 && <Empty>Rien de nouveau pour l'instant.</Empty>}
      {list?.map((n) => {
        const content = (
          <>
            <div className="notif-title">
              <strong>{n.title}</strong>
              <span className="muted small">{timeAgo(n.created_at)}</span>
            </div>
            <p>{n.body}</p>
          </>
        );
        return n.link ? (
          <a key={n.id} className={`card notif${n.read_at ? '' : ' unread'}`} href={n.link}>
            {content}
          </a>
        ) : (
          <div key={n.id} className={`card notif${n.read_at ? '' : ' unread'}`}>
            {content}
          </div>
        );
      })}
    </div>
  );
}
