import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { addComment, deleteComment, fetchComments, fetchPost, moderateComment } from '../lib/api';
import { isAdmin, isModerator, useAuth } from '../lib/auth';
import { friendlyError } from '../lib/errors';
import { timeAgo } from '../lib/format';
import { back, go } from '../lib/router';
import type { Comment, PostCard as Post } from '../lib/types';
import { PostCard } from '../components/PostCard';
import { ReportDialog } from '../components/ReportDialog';
import { ActionSheet, AuthorLine, Avatar, Badges, Empty, ErrorBox, Spinner, toast, type MenuAction } from '../components/ui';

export function PostPage({ id }: { id: string }) {
  const { profile } = useAuth();
  const [post, setPost] = useState<Post | null | undefined>(undefined);
  const [comments, setComments] = useState<Comment[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [p, c] = await Promise.all([fetchPost(id), fetchComments(id)]);
      setPost(p);
      setComments(c);
    } catch (e) {
      setError(friendlyError(e));
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  async function send(e: FormEvent) {
    e.preventDefault();
    if (!text.trim() || sending) return;
    setSending(true);
    try {
      await addComment(id, text);
      setText('');
      await load();
    } catch (err) {
      toast(friendlyError(err));
    } finally {
      setSending(false);
    }
  }

  if (error) return <div className="page"><ErrorBox message={error} onRetry={load} /></div>;
  if (post === undefined) return <div className="page"><Spinner /></div>;
  if (post === null)
    return (
      <div className="page">
        <Empty>
          <p>Cette publication n'existe plus ou a été masquée.</p>
          <button className="btn btn-light" onClick={() => go('/')}>
            Retour au fil
          </button>
        </Empty>
      </div>
    );

  return (
    <div className="page">
      <button className="link-btn back-link" onClick={() => back()}>
        ← Retour
      </button>
      <PostCard
        post={post}
        detail
        onChange={(u) => {
          if (u) setPost(u);
          else go('/');
        }}
      />

      <section className="card comments">
        <h2 className="section-title">Commentaires</h2>
        {comments.length === 0 && <p className="muted">Aucun commentaire pour l'instant.</p>}
        {comments.map((c) => (
          <CommentRow
            key={c.id}
            comment={c}
            mine={c.author.id === profile?.id}
            onChanged={load}
          />
        ))}
        {post.status === 'visible' && (
          <form className="comment-form" onSubmit={send}>
            <Avatar id={profile!.id} name={profile!.display_name} path={profile!.avatar_path} size={32} />
            <input
              className="input"
              placeholder="Écrire un commentaire…"
              maxLength={1000}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            <button className="btn btn-primary btn-sm" disabled={!text.trim() || sending}>
              {sending ? '…' : 'Envoyer'}
            </button>
          </form>
        )}
      </section>
    </div>
  );
}

function CommentRow({ comment, mine, onChanged }: { comment: Comment; mine: boolean; onChanged: () => void }) {
  const { profile } = useAuth();
  const [menu, setMenu] = useState(false);
  const [reporting, setReporting] = useState(false);

  async function remove() {
    if (!window.confirm('Supprimer ce commentaire ?')) return;
    try {
      await deleteComment(comment.id);
      onChanged();
    } catch (e) {
      toast(friendlyError(e));
    }
  }

  async function moderate(action: 'masquer' | 'retablir') {
    try {
      await moderateComment(comment.id, action);
      onChanged();
    } catch (e) {
      toast(friendlyError(e));
    }
  }

  const actions: MenuAction[] = [];
  if (mine) actions.push({ label: 'Supprimer', onClick: remove, danger: true });
  else actions.push({ label: 'Signaler ce commentaire', onClick: () => setReporting(true) });
  if (isModerator(profile) && !mine) {
    if (comment.status === 'visible') actions.push({ label: 'Masquer (modération)', onClick: () => moderate('masquer'), danger: true });
    else actions.push({ label: 'Rétablir (modération)', onClick: () => moderate('retablir') });
  }
  if (isAdmin(profile) && !mine) actions.push({ label: 'Supprimer définitivement', onClick: remove, danger: true });

  return (
    <div className={`comment${comment.status === 'masque' ? ' post-hidden' : ''}`}>
      <a href={`#/membre/${comment.author.id}`}>
        <Avatar id={comment.author.id} name={comment.author.display_name} path={comment.author.avatar_path} size={32} />
      </a>
      <div className="comment-bubble">
        <div className="comment-author">
          <AuthorLine author={comment.author} />
          <Badges kind={comment.author.kind} role={comment.author.role} category={comment.author.service_category} />
        </div>
        <div className="comment-body">{comment.body}</div>
        <div className="comment-meta">
          {timeAgo(comment.created_at)}
          {comment.status === 'masque' && ' · masqué par la modération'}
        </div>
      </div>
      <button className="icon-btn small" onClick={() => setMenu(true)} aria-label="Options">
        ⋯
      </button>
      {menu && <ActionSheet actions={actions} onClose={() => setMenu(false)} />}
      {reporting && (
        <ReportDialog target={{ comment_id: comment.id }} what="le commentaire" onClose={() => setReporting(false)} />
      )}
    </div>
  );
}
