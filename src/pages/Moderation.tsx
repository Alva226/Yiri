import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  createInvitations,
  fetchInvitations,
  fetchInvitesPerMember,
  fetchMembers,
  fetchModerationQueue,
  moderateComment,
  moderateLudoMessage,
  moderatePost,
  resolveReport,
  revokeInvitation,
  setBanned,
  setInvitesPerMember,
} from '../lib/api';
import { copyText, inviteMessage, whatsappShareUrl } from '../lib/invite';
import { isAdmin, useAuth } from '../lib/auth';
import { friendlyError } from '../lib/errors';
import { shortDate, timeAgo } from '../lib/format';
import { REASON_LABELS, type Invitation, type MemberAdmin, type ModerationItem } from '../lib/types';
import { Avatar, Badges, Empty, ErrorBox, Spinner, toast } from '../components/ui';

type Tab = 'signalements' | 'invitations' | 'membres';

export function Moderation() {
  const { profile } = useAuth();
  const admin = isAdmin(profile);
  const [tab, setTab] = useState<Tab>('signalements');

  return (
    <div className="page">
      <h1 className="page-title">Modération</h1>
      <div className="tabs">
        <button className={tab === 'signalements' ? 'selected' : ''} onClick={() => setTab('signalements')}>
          Signalements
        </button>
        {admin && (
          <button className={tab === 'invitations' ? 'selected' : ''} onClick={() => setTab('invitations')}>
            Invitations
          </button>
        )}
        {admin && (
          <button className={tab === 'membres' ? 'selected' : ''} onClick={() => setTab('membres')}>
            Membres
          </button>
        )}
      </div>
      {tab === 'signalements' && <Reports />}
      {tab === 'invitations' && admin && <Invitations zoneId={profile!.home_zone_id} />}
      {tab === 'membres' && admin && <Members />}
    </div>
  );
}

// ------------------------------------------------------------------ signalements
function Reports() {
  const { profile } = useAuth();
  const [items, setItems] = useState<ModerationItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setItems(await fetchModerationQueue());
    } catch (e) {
      setError(friendlyError(e));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function act(fn: () => Promise<void>, msg: string) {
    try {
      await fn();
      toast(msg);
      load();
    } catch (e) {
      toast(friendlyError(e));
    }
  }

  if (error) return <ErrorBox message={error} onRetry={load} />;
  if (!items) return <Spinner />;
  if (items.length === 0) return <Empty>Aucun signalement en attente. 👌</Empty>;

  // Un seul bloc par contenu signalé, même s'il a plusieurs signalements.
  const groups = new Map<string, ModerationItem[]>();
  for (const it of items) groups.set(it.target_id, [...(groups.get(it.target_id) ?? []), it]);

  return (
    <>
      {[...groups.values()].map((group) => {
        const first = group[0]!;
        const link =
          first.target_type === 'publication'
            ? `#/publication/${first.target_id}`
            : first.target_type === 'profil'
              ? `#/membre/${first.target_id}`
              : null;
        return (
          <div key={first.target_id} className="card report">
            <div className="report-head">
              <span className="badge">{first.target_type === 'message' ? 'message de jeu' : first.target_type}</span>
              <span className={`badge ${first.target_status === 'masque' || first.target_status === 'banni' ? 'badge-danger' : ''}`}>
                {first.target_status}
              </span>
              <span className="muted small">
                {group.length} signalement{group.length > 1 ? 's' : ''}
              </span>
            </div>
            <p className="report-target">
              <strong>{first.target_author_name}</strong> : {first.target_text ? `« ${first.target_text.slice(0, 280)} »` : '(photo seule)'}
            </p>
            <ul className="report-reasons">
              {group.map((r) => (
                <li key={r.report_id}>
                  {REASON_LABELS[r.reason]} — par {r.reporter_name}, {timeAgo(r.created_at)}
                  {r.details && <em> : {r.details}</em>}
                </li>
              ))}
            </ul>
            <div className="report-actions">
              {link && (
                <a className="btn btn-light btn-sm" href={link}>
                  Voir
                </a>
              )}
              {first.target_type === 'publication' && (
                <>
                  <button className="btn btn-danger btn-sm" onClick={() => act(() => moderatePost(first.target_id, 'masquer'), 'Publication masquée.')}>
                    Masquer
                  </button>
                  <button className="btn btn-light btn-sm" onClick={() => act(() => moderatePost(first.target_id, 'retablir'), 'Publication laissée en ligne.')}>
                    Laisser en ligne
                  </button>
                </>
              )}
              {first.target_type === 'commentaire' && (
                <>
                  <button className="btn btn-danger btn-sm" onClick={() => act(() => moderateComment(first.target_id, 'masquer'), 'Commentaire masqué.')}>
                    Masquer
                  </button>
                  <button className="btn btn-light btn-sm" onClick={() => act(() => moderateComment(first.target_id, 'retablir'), 'Commentaire laissé en ligne.')}>
                    Laisser en ligne
                  </button>
                </>
              )}
              {first.target_type === 'message' && (
                <>
                  <button className="btn btn-danger btn-sm" onClick={() => act(() => moderateLudoMessage(first.target_id, 'masquer'), 'Message masqué.')}>
                    Garder masqué
                  </button>
                  <button className="btn btn-light btn-sm" onClick={() => act(() => moderateLudoMessage(first.target_id, 'retablir'), 'Message rétabli.')}>
                    Rétablir
                  </button>
                  <a className="btn btn-light btn-sm" href={`#/membre/${first.target_author_id}`}>
                    Voir l'auteur
                  </a>
                </>
              )}
              {first.target_type === 'profil' && (
                <>
                  {isAdmin(profile) && (
                    <button
                      className="btn btn-danger btn-sm"
                      onClick={() => {
                        if (window.confirm(`Suspendre ${first.target_author_name} ?`))
                          act(() => setBanned(first.target_id, true), 'Membre suspendu.');
                      }}
                    >
                      Suspendre
                    </button>
                  )}
                  <button
                    className="btn btn-light btn-sm"
                    onClick={() => act(async () => { for (const r of group) await resolveReport(r.report_id, 'rejete'); }, 'Signalement classé.')}
                  >
                    Classer sans suite
                  </button>
                </>
              )}
            </div>
          </div>
        );
      })}
    </>
  );
}

// ------------------------------------------------------------------ invitations
function ParrainageSetting({ zoneId }: { zoneId: string }) {
  const [value, setValue] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetchInvitesPerMember(zoneId)
      .then(setValue)
      .catch(() => setValue(null));
  }, [zoneId]);

  async function save(n: number) {
    setBusy(true);
    try {
      await setInvitesPerMember(n);
      setValue(n);
      toast(n === 0 ? 'Parrainage coupé.' : `Chaque membre a maintenant ${n} code${n > 1 ? 's' : ''}.`);
    } catch (e) {
      toast(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card">
      <h2 className="section-title">Parrainage par les membres</h2>
      <p className="muted small">
        Nombre de codes que chaque membre peut envoyer à ses voisins. Un code utilisé est remplacé, dans la limite de 10
        invitations par membre et par mois. 0 coupe le parrainage.
      </p>
      <div className="chips">
        {[0, 1, 2, 3, 5, 10].map((n) => (
          <button key={n} className={`chip${value === n ? ' selected' : ''}`} disabled={busy} onClick={() => save(n)}>
            {n === 0 ? 'Coupé' : n}
          </button>
        ))}
      </div>
    </div>
  );
}

function Invitations({ zoneId }: { zoneId: string }) {
  const [list, setList] = useState<Invitation[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [count, setCount] = useState(5);
  const [maxUses, setMaxUses] = useState(1);
  const [days, setDays] = useState(30);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      setList(await fetchInvitations());
    } catch (e) {
      setError(friendlyError(e));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function generate(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const created = await createInvitations(count, maxUses, note, days);
      toast(`${created.length} code${created.length > 1 ? 's' : ''} créé${created.length > 1 ? 's' : ''}.`);
      setNote('');
      load();
    } catch (err) {
      toast(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  async function copy(code: string) {
    toast((await copyText(inviteMessage(code))) ? "Message d'invitation copié." : code);
  }

  async function revoke(code: string) {
    if (!window.confirm(`Révoquer le code ${code} ? Il ne pourra plus servir.`)) return;
    try {
      await revokeInvitation(code);
      load();
    } catch (e) {
      toast(friendlyError(e));
    }
  }

  const now = Date.now();

  return (
    <>
      <ParrainageSetting zoneId={zoneId} />
      <form className="card" onSubmit={generate}>
        <h2 className="section-title">Créer des codes</h2>
        <div className="grid-2">
          <label className="field">
            <span>Nombre de codes</span>
            <input className="input" type="number" min={1} max={50} value={count} onChange={(e) => setCount(Number(e.target.value))} />
          </label>
          <label className="field">
            <span>Personnes par code</span>
            <input className="input" type="number" min={1} max={500} value={maxUses} onChange={(e) => setMaxUses(Number(e.target.value))} />
          </label>
          <label className="field">
            <span>Valable (jours)</span>
            <input className="input" type="number" min={1} max={365} value={days} onChange={(e) => setDays(Number(e.target.value))} />
          </label>
          <label className="field">
            <span>Note (pour qui ?)</span>
            <input className="input" maxLength={100} placeholder="Ex. : voisins rue 12" value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
        </div>
        <button className="btn btn-primary btn-block" disabled={busy}>
          {busy ? 'Création…' : 'Créer'}
        </button>
        <p className="muted small">
          Un code « 1 personne » est plus sûr. Un code partagé (ex. 30 personnes) est pratique pour une réunion de quartier,
          mais tu ne sais plus qui a invité qui.
        </p>
      </form>

      {error && <ErrorBox message={error} onRetry={load} />}
      {!list && !error && <Spinner />}
      {list?.map((inv) => {
        const expired = inv.expires_at !== null && new Date(inv.expires_at).getTime() < now;
        const full = inv.used_count >= inv.max_uses;
        return (
          <div key={inv.code} className={`card invite${expired || full ? ' invite-off' : ''}`}>
            <div className="invite-top">
              <span className="code-display small">{inv.code}</span>
              <span className="muted small">
                {inv.used_count}/{inv.max_uses} utilisé{inv.max_uses > 1 ? 's' : ''}
                {inv.expires_at && ` · ${expired ? 'expiré' : 'jusqu\'au ' + shortDate(inv.expires_at)}`}
              </span>
            </div>
            <p className="muted small">
              {inv.created_by_name ? `Émis par ${inv.created_by_name}` : 'Code de départ'}
              {inv.note && inv.note !== 'Parrainage' && ` · ${inv.note}`}
            </p>
            {!expired && !full && (
              <div className="report-actions">
                <a
                  className="btn btn-whatsapp btn-sm"
                  href={whatsappShareUrl(inviteMessage(inv.code))}
                  target="_blank"
                  rel="noopener"
                >
                  Envoyer par WhatsApp
                </a>
                <button className="btn btn-light btn-sm" onClick={() => copy(inv.code)}>
                  Copier
                </button>
                <button className="btn btn-light btn-sm" onClick={() => revoke(inv.code)}>
                  Révoquer
                </button>
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}

// ------------------------------------------------------------------ membres
function Members() {
  const [members, setMembers] = useState<MemberAdmin[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setMembers(await fetchMembers());
    } catch (e) {
      setError(friendlyError(e));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (error) return <ErrorBox message={error} onRetry={load} />;
  if (!members) return <Spinner />;

  return (
    <>
      <p className="muted">{members.length} membre{members.length > 1 ? 's' : ''} à Somgandé.</p>
      {members.map((m) => (
        <a key={m.id} className="card member-row" href={`#/membre/${m.id}`}>
          <Avatar id={m.id} name={m.display_name} path={m.avatar_path} />
          <div>
            <strong>{m.display_name}</strong> <Badges kind={m.kind} role={m.role} category={m.service_category} />
            {m.is_banned && <span className="badge badge-danger">Suspendu</span>}
            <div className="muted small">
              Inscrit le {shortDate(m.created_at)}
              {m.invited_by_name ? ` · invité par ${m.invited_by_name}` : ''}
              {m.invitees > 0 ? ` · ${m.invitees} filleul${m.invitees > 1 ? 's' : ''}` : ''}
            </div>
          </div>
        </a>
      ))}
    </>
  );
}
