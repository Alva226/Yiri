import { useCallback, useEffect, useState } from 'react';
import { fetchPostsByAuthor, fetchProfile, ludoCreate, resetPassword, setBanned, setRole } from '../lib/api';
import { isAdmin, useAuth } from '../lib/auth';
import { friendlyError } from '../lib/errors';
import { prettyPhone, shortDate } from '../lib/format';
import { back, go } from '../lib/router';
import type { PostCard as Post, Profile } from '../lib/types';
import { PostCard } from '../components/PostCard';
import { ReportDialog } from '../components/ReportDialog';
import { ActionSheet, Avatar, Badges, Empty, ErrorBox, Modal, Spinner, toast, type MenuAction } from '../components/ui';

export function MemberPage({ id }: { id: string }) {
  const { profile: me } = useAuth();
  const [member, setMember] = useState<Profile | null | undefined>(undefined);
  const [posts, setPosts] = useState<Post[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [resetting, setResetting] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [m, p] = await Promise.all([fetchProfile(id), fetchPostsByAuthor(id)]);
      setMember(m);
      setPosts(p);
    } catch (e) {
      setError(friendlyError(e));
    }
  }, [id]);

  useEffect(() => {
    if (id === me?.id) go('/moi');
    else load();
  }, [id, me, load]);

  if (error) return <div className="page"><ErrorBox message={error} onRetry={load} /></div>;
  if (member === undefined) return <div className="page"><Spinner /></div>;
  if (member === null) return <div className="page"><Empty>Ce membre n'existe plus.</Empty></div>;

  const m = member;

  async function adminAction(fn: () => Promise<void>, done: string) {
    try {
      await fn();
      toast(done);
      load();
    } catch (e) {
      toast(friendlyError(e));
    }
  }

  const actions: MenuAction[] = [{ label: 'Signaler ce profil', onClick: () => setReporting(true) }];
  if (isAdmin(me) && m.role !== 'admin') {
    actions.push(
      m.role === 'moderateur'
        ? { label: 'Retirer le rôle de modérateur', onClick: () => adminAction(() => setRole(m.id, 'membre'), 'Rôle retiré.') }
        : { label: 'Nommer modérateur', onClick: () => adminAction(() => setRole(m.id, 'moderateur'), `${m.display_name} est modérateur.`) },
    );
    actions.push({ label: 'Réinitialiser son mot de passe', onClick: () => setResetting(true) });
    actions.push(
      m.is_banned
        ? { label: 'Réintégrer ce membre', onClick: () => adminAction(() => setBanned(m.id, false), 'Membre réintégré.') }
        : {
            label: 'Suspendre ce membre',
            danger: true,
            onClick: () => {
              if (window.confirm(`Suspendre ${m.display_name} ? Il ne pourra plus rien voir ni publier.`))
                adminAction(() => setBanned(m.id, true), 'Membre suspendu.');
            },
          },
    );
  }

  const phoneDigits = m.contact_phone?.replace('+', '');

  return (
    <div className="page">
      <button className="link-btn back-link" onClick={() => back()}>
        ← Retour
      </button>
      <section className="card profile-head">
        <Avatar id={m.id} name={m.display_name} path={m.avatar_path} size={88} />
        <h1>{m.display_name}</h1>
        <div className="badges-row">
          <Badges kind={m.kind} role={m.role} category={m.service_category} />
          {m.is_banned && <span className="badge badge-danger">Suspendu</span>}
        </div>
        {m.bio && <p className="bio">{m.bio}</p>}
        <p className="muted small">Membre depuis le {shortDate(m.created_at)}</p>
        <div className="report-actions center-actions">
          {!m.is_banned && (
            <button
              className="btn btn-primary btn-sm"
              onClick={async () => {
                try {
                  const id = await ludoCreate(m.id, '');
                  go(`/jeux/partie/${id}`);
                } catch (e) {
                  toast(friendlyError(e));
                }
              }}
            >
              🎲 Défier au Ludo
            </button>
          )}
          <button className="btn btn-light btn-sm" onClick={() => setMenu(true)}>
            ⋯ Options
          </button>
        </div>
      </section>

      {m.kind === 'service' && (m.service_description || m.service_prices || m.service_area || m.contact_phone) && (
        <section className="card service-card">
          <h2 className="section-title">{m.service_category || 'Service'}</h2>
          {m.service_description && <p>{m.service_description}</p>}
          {m.service_prices && (
            <p>
              <strong>Tarifs : </strong>
              {m.service_prices}
            </p>
          )}
          {m.service_area && (
            <p>
              <strong>Zone : </strong>
              {m.service_area}
            </p>
          )}
          {m.contact_phone && phoneDigits && (
            <div className="contact-row">
              <a className="btn btn-primary" href={`tel:${m.contact_phone}`}>
                📞 Appeler {prettyPhone(m.contact_phone)}
              </a>
              <a className="btn btn-whatsapp" href={`https://wa.me/${phoneDigits}`} target="_blank" rel="noopener">
                WhatsApp
              </a>
            </div>
          )}
        </section>
      )}

      <h2 className="section-title outside">Publications</h2>
      {posts.length === 0 && <p className="muted center">Aucune publication.</p>}
      {posts.map((p) => (
        <PostCard
          key={p.id}
          post={p}
          onChange={(u) => setPosts((cur) => (u ? cur.map((x) => (x.id === p.id ? u : x)) : cur.filter((x) => x.id !== p.id)))}
        />
      ))}

      {menu && <ActionSheet actions={actions} onClose={() => setMenu(false)} />}
      {reporting && <ReportDialog target={{ profile_id: m.id }} what="ce profil" onClose={() => setReporting(false)} />}
      {resetting && <ResetPassword member={m} onClose={() => setResetting(false)} />}
    </div>
  );
}

function ResetPassword({ member, onClose }: { member: Profile; onClose: () => void }) {
  const [password, setPassword] = useState(() => {
    const words = ['baobab', 'karite', 'tamarin', 'mangue', 'zamne', 'nere', 'bissap', 'gombo'];
    const w = words[Math.floor(Math.random() * words.length)];
    return `${w}-${Math.floor(1000 + Math.random() * 9000)}`;
  });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function submit() {
    setBusy(true);
    try {
      await resetPassword(member.id, password);
      setDone(true);
    } catch (e) {
      toast(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Réinitialiser le mot de passe" onClose={onClose}>
      {done ? (
        <>
          <p>
            Nouveau mot de passe de <strong>{member.display_name}</strong> :
          </p>
          <p className="code-display">{password}</p>
          <p className="muted small">Transmets-le-lui en main propre ou par appel, et conseille-lui de le changer.</p>
          <button className="btn btn-primary btn-block" onClick={onClose}>
            Terminé
          </button>
        </>
      ) : (
        <>
          <p className="muted">À utiliser quand un membre a oublié son mot de passe.</p>
          <input className="input" value={password} onChange={(e) => setPassword(e.target.value)} />
          <button className="btn btn-primary btn-block" disabled={busy || password.length < 8} onClick={submit}>
            {busy ? '…' : 'Valider ce mot de passe'}
          </button>
        </>
      )}
    </Modal>
  );
}
