import { useCallback, useEffect, useMemo, useState } from 'react';
import { fetchServices } from '../lib/api';
import { useAuth } from '../lib/auth';
import { friendlyError } from '../lib/errors';
import { go } from '../lib/router';
import type { Profile } from '../lib/types';
import { Avatar, Empty, ErrorBox, Spinner } from '../components/ui';

export function Directory() {
  const { profile, zone } = useAuth();
  const [services, setServices] = useState<Profile[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  const load = useCallback(async () => {
    setError(null);
    try {
      setServices(await fetchServices(profile!.home_zone_id));
    } catch (e) {
      setError(friendlyError(e));
    }
  }, [profile]);

  useEffect(() => {
    load();
  }, [load]);

  const categories = useMemo(
    () => Array.from(new Set((services ?? []).map((s) => s.service_category || 'Autre'))).sort(),
    [services],
  );

  const shown = (services ?? []).filter((s) => {
    if (filter && (s.service_category || 'Autre') !== filter) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return [s.display_name, s.service_category, s.service_description, s.service_area]
      .filter(Boolean)
      .some((v) => v!.toLowerCase().includes(q));
  });

  return (
    <div className="page">
      <h1 className="page-title">Artisans et commerces de {zone?.name ?? 'Somgandé'}</h1>
      <input
        className="input search"
        type="search"
        placeholder="Chercher : couture, mécanicien, soudure…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {categories.length > 1 && (
        <div className="chips scroll">
          <button className={`chip${filter === null ? ' selected' : ''}`} onClick={() => setFilter(null)}>
            Tous
          </button>
          {categories.map((c) => (
            <button key={c} className={`chip${filter === c ? ' selected' : ''}`} onClick={() => setFilter(c)}>
              {c}
            </button>
          ))}
        </div>
      )}

      {error && <ErrorBox message={error} onRetry={load} />}
      {!error && services === null && <Spinner />}
      {services && shown.length === 0 && (
        <Empty>
          {services.length === 0 ? (
            <>
              <p>Aucun artisan ou commerçant inscrit pour l'instant.</p>
              {profile?.kind === 'service' ? (
                <button className="btn btn-primary" onClick={() => go('/moi')}>
                  Compléter ma fiche service
                </button>
              ) : (
                <a className="btn btn-light" href="#/inviter">
                  Inviter un artisan que je connais
                </a>
              )}
            </>
          ) : (
            <p>Aucun résultat.</p>
          )}
        </Empty>
      )}

      {shown.map((s) => (
        <a key={s.id} className="card service-row" href={`#/membre/${s.id}`}>
          <Avatar id={s.id} name={s.display_name} path={s.avatar_path} size={52} />
          <div className="service-info">
            <strong>{s.display_name}</strong>
            <span className="badge badge-service">{s.service_category || 'Service'}</span>
            {s.service_description && <p className="service-desc">{s.service_description}</p>}
            {s.service_area && <p className="muted small">📍 {s.service_area}</p>}
          </div>
        </a>
      ))}
    </div>
  );
}
