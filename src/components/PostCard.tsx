import { useState } from 'react';
import { deletePost, moderatePost, toggleLike, updatePost } from '../lib/api';
import { isAdmin, isModerator, useAuth } from '../lib/auth';
import { friendlyError } from '../lib/errors';
import { timeAgo } from '../lib/format';
import { go } from '../lib/router';
import { CATEGORY_LABELS, type PostCard as Post, type PostCategory } from '../lib/types';
import { PhotoGrid } from './PhotoGrid';
import { ReportDialog } from './ReportDialog';
import { ActionSheet, AuthorLine, Avatar, Badges, Modal, toast, type MenuAction } from './ui';

interface Props {
  post: Post;
  onChange: (post: Post | null) => void;
  detail?: boolean;
}

export function PostCard({ post, onChange, detail = false }: Props) {
  const { profile } = useAuth();
  const [menu, setMenu] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [editing, setEditing] = useState(false);
  const [liking, setLiking] = useState(false);

  const mine = profile?.id === post.author_id;
  const body = post.body ?? '';
  const long = !detail && body.length > 420;

  async function like() {
    if (liking) return;
    setLiking(true);
    // Réponse immédiate à l'écran, corrigée par la base ensuite.
    const optimistic = { ...post, liked_by_me: !post.liked_by_me, like_count: post.like_count + (post.liked_by_me ? -1 : 1) };
    onChange(optimistic);
    try {
      const res = await toggleLike(post.id);
      onChange({ ...optimistic, liked_by_me: res.liked, like_count: res.like_count });
    } catch (e) {
      onChange(post);
      toast(friendlyError(e));
    } finally {
      setLiking(false);
    }
  }

  async function remove() {
    if (!window.confirm('Supprimer définitivement cette publication ?')) return;
    try {
      await deletePost(post, mine);
      toast('Publication supprimée.');
      onChange(null);
    } catch (e) {
      toast(friendlyError(e));
    }
  }

  async function moderate(action: 'masquer' | 'retablir') {
    try {
      await moderatePost(post.id, action);
      onChange({ ...post, status: action === 'masquer' ? 'masque' : 'visible' });
      toast(action === 'masquer' ? 'Publication masquée.' : 'Publication rétablie.');
    } catch (e) {
      toast(friendlyError(e));
    }
  }

  const actions: MenuAction[] = [];
  if (mine) {
    actions.push({ label: 'Modifier', onClick: () => setEditing(true) });
    actions.push({ label: 'Supprimer', onClick: remove, danger: true });
  } else {
    actions.push({ label: 'Signaler cette publication', onClick: () => setReporting(true) });
  }
  if (isModerator(profile) && !mine) {
    if (post.status === 'visible') actions.push({ label: 'Masquer (modération)', onClick: () => moderate('masquer'), danger: true });
    else actions.push({ label: 'Rétablir (modération)', onClick: () => moderate('retablir') });
  }
  if (isAdmin(profile) && !mine) actions.push({ label: 'Supprimer définitivement', onClick: remove, danger: true });

  return (
    <article className={`card post${post.status === 'masque' ? ' post-hidden' : ''}`}>
      {post.status === 'masque' && (
        <div className="hidden-banner">Masquée par la modération — visible seulement par toi et les modérateurs.</div>
      )}
      <header className="post-head">
        <a href={`#/membre/${post.author.id}`} aria-label={post.author.display_name}>
          <Avatar id={post.author.id} name={post.author.display_name} path={post.author.avatar_path} />
        </a>
        <div className="post-meta">
          <div className="post-author">
            <AuthorLine author={post.author} />
            <Badges kind={post.author.kind} role={post.author.role} category={post.author.service_category} />
          </div>
          <div className="post-sub">
            <a href={`#/publication/${post.id}`}>{timeAgo(post.created_at)}</a>
            {post.category !== 'general' && <span className="chip-mini">{CATEGORY_LABELS[post.category]}</span>}
          </div>
        </div>
        <button className="icon-btn" onClick={() => setMenu(true)} aria-label="Options">
          ⋯
        </button>
      </header>

      {body && (
        <div className="post-body">
          {long ? (
            <>
              {body.slice(0, 380).trimEnd()}…{' '}
              <a href={`#/publication/${post.id}`} className="more">
                Voir plus
              </a>
            </>
          ) : (
            body
          )}
        </div>
      )}

      <PhotoGrid photos={post.photos} />

      {(post.like_count > 0 || post.comment_count > 0) && (
        <div className="post-stats">
          <span>{post.like_count > 0 && `👍 ${post.like_count}`}</span>
          <a href={`#/publication/${post.id}`}>
            {post.comment_count > 0 && `${post.comment_count} commentaire${post.comment_count > 1 ? 's' : ''}`}
          </a>
        </div>
      )}

      <footer className="post-actions">
        <button className={`action${post.liked_by_me ? ' active' : ''}`} onClick={like} disabled={post.status !== 'visible'}>
          👍 J'aime
        </button>
        <button className="action" onClick={() => go(`/publication/${post.id}`)}>
          💬 Commenter
        </button>
      </footer>

      {menu && <ActionSheet actions={actions} onClose={() => setMenu(false)} />}
      {reporting && <ReportDialog target={{ post_id: post.id }} what="la publication" onClose={() => setReporting(false)} />}
      {editing && <EditPost post={post} onClose={() => setEditing(false)} onSaved={onChange} />}
    </article>
  );
}

function EditPost({ post, onClose, onSaved }: { post: Post; onClose: () => void; onSaved: (p: Post) => void }) {
  const [body, setBody] = useState(post.body ?? '');
  const [category, setCategory] = useState<PostCategory>(post.category);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (!body.trim() && post.photos.length === 0) {
      setError('Écris un texte ou garde au moins une photo.');
      return;
    }
    setBusy(true);
    try {
      await updatePost(post.id, body, category);
      onSaved({ ...post, body: body.trim() || null, category });
      onClose();
    } catch (e) {
      setError(friendlyError(e));
      setBusy(false);
    }
  }

  return (
    <Modal title="Modifier la publication" onClose={onClose}>
      <CategoryPicker value={category} onChange={setCategory} />
      <textarea className="input" rows={6} maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} />
      {error && <p className="form-error">{error}</p>}
      <button className="btn btn-primary btn-block" disabled={busy} onClick={save}>
        {busy ? 'Enregistrement…' : 'Enregistrer'}
      </button>
    </Modal>
  );
}

export function CategoryPicker({ value, onChange }: { value: PostCategory; onChange: (c: PostCategory) => void }) {
  return (
    <div className="chips">
      {(Object.keys(CATEGORY_LABELS) as PostCategory[]).map((c) => (
        <button key={c} type="button" className={`chip${value === c ? ' selected' : ''}`} onClick={() => onChange(c)}>
          {CATEGORY_LABELS[c]}
        </button>
      ))}
    </div>
  );
}
