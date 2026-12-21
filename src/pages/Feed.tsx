import { useCallback, useEffect, useState } from 'react';
import { FEED_PAGE_SIZE, fetchFeed } from '../lib/api';
import { useAuth } from '../lib/auth';
import { friendlyError } from '../lib/errors';
import { go } from '../lib/router';
import type { PostCard as Post } from '../lib/types';
import { PostCard } from '../components/PostCard';
import { Avatar, Empty, ErrorBox, Spinner, useOnline } from '../components/ui';

const cacheKey = (zone: string) => `yiri.feed.${zone}`;

export function Feed() {
  const { profile, zone } = useAuth();
  const online = useOnline();
  const zoneId = profile!.home_zone_id;
  const [posts, setPosts] = useState<Post[]>(() => {
    const cached = localStorage.getItem(cacheKey(zoneId));
    return cached ? (JSON.parse(cached) as Post[]) : [];
  });
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const fresh = await fetchFeed(zoneId);
      setPosts(fresh);
      setHasMore(fresh.length === FEED_PAGE_SIZE);
      setStale(false);
      localStorage.setItem(cacheKey(zoneId), JSON.stringify(fresh));
    } catch (e) {
      setError(friendlyError(e));
      setStale(true);
    } finally {
      setLoading(false);
    }
  }, [zoneId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (online && stale) load();
  }, [online, stale, load]);

  async function loadMore() {
    const last = posts[posts.length - 1];
    if (!last) return;
    setMore(true);
    try {
      const next = await fetchFeed(zoneId, last.created_at);
      setPosts((cur) => [...cur, ...next.filter((n) => !cur.some((c) => c.id === n.id))]);
      setHasMore(next.length === FEED_PAGE_SIZE);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setMore(false);
    }
  }

  function replace(id: string, updated: Post | null) {
    setPosts((cur) => (updated ? cur.map((p) => (p.id === id ? updated : p)) : cur.filter((p) => p.id !== id)));
  }

  return (
    <div className="page">
      <div className="card composer-prompt" onClick={() => go('/publier')}>
        <Avatar id={profile!.id} name={profile!.display_name} path={profile!.avatar_path} />
        <div className="fake-input">Quoi de neuf à {zone?.name ?? 'Somgandé'} ?</div>
        <span className="composer-photo" aria-hidden>
          📷
        </span>
      </div>

      <div className="feed-toolbar">
        <span>Fil de {zone?.name ?? 'Somgandé'}</span>
        <span>
          <a className="link-btn" href="#/inviter">
            🤝 Inviter
          </a>
          <button className="link-btn" onClick={load} disabled={loading}>
            {loading ? 'Actualisation…' : '↻ Actualiser'}
          </button>
        </span>
      </div>

      {stale && posts.length > 0 && (
        <div className="notice">Hors connexion : tu vois les dernières publications chargées.</div>
      )}
      {error && posts.length === 0 && <ErrorBox message={error} onRetry={load} />}
      {loading && posts.length === 0 && <Spinner label="Chargement du fil…" />}
      {!loading && !error && posts.length === 0 && (
        <Empty>
          <p>Personne n'a encore publié à {zone?.name ?? 'Somgandé'}.</p>
          <button className="btn btn-primary" onClick={() => go('/publier')}>
            Écrire la première publication
          </button>
        </Empty>
      )}

      {posts.map((p) => (
        <PostCard key={p.id} post={p} onChange={(u) => replace(p.id, u)} />
      ))}

      <a className="fab" href="#/publier" aria-label="Publier">
        ＋
      </a>

      {posts.length > 0 && hasMore && !stale && (
        <button className="btn btn-light btn-block" onClick={loadMore} disabled={more}>
          {more ? 'Chargement…' : 'Voir les publications plus anciennes'}
        </button>
      )}
    </div>
  );
}
