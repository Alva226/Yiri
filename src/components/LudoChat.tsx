import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { deleteLudoMessage, fetchLudoMessages, sendLudoMessage, type LudoMessage } from '../lib/api';
import { friendlyError } from '../lib/errors';
import { COLORS, type LudoColor, type LudoGame } from '../lib/ludo';
import { ReportDialog } from './ReportDialog';
import { ActionSheet, toast, type MenuAction } from './ui';

const POLL_MS = 3000;
const QUICK = ['Bien joué ! 👏', 'Bonne chance 🍀', 'Ah, la chance 😅', 'Dépêche-toi 😄', 'Je reviens vite', 'Revanche ?'];

function hhmm(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

interface Props {
  game: LudoGame;
  uid: string;
  names: Record<LudoColor, string>;
}

/** Discussion privée entre les deux joueurs d'une partie. */
export function LudoChat({ game, uid, names }: Props) {
  const [messages, setMessages] = useState<LudoMessage[]>([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [unread, setUnread] = useState(0);
  const [menuFor, setMenuFor] = useState<LudoMessage | null>(null);
  const [reporting, setReporting] = useState<LudoMessage | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const visible = useRef(false);
  const loaded = useRef(false);
  const last = useRef<string | undefined>(undefined);

  const colorOf = (authorId: string): LudoColor | null =>
    authorId === game.player_rouge ? 'rouge' : authorId === game.player_jaune ? 'jaune' : null;
  const nameOf = (authorId: string): string => {
    const c = colorOf(authorId);
    if (c) return names[c];
    return game.invited?.id === authorId ? game.invited.display_name : 'Joueur';
  };

  const poll = useCallback(async () => {
    try {
      const fresh = await fetchLudoMessages(game.id, last.current);
      if (fresh.length === 0) return;
      last.current = fresh[fresh.length - 1]!.created_at;
      setMessages((cur) => [...cur, ...fresh.filter((m) => !cur.some((c) => c.id === m.id))]);
      const incoming = fresh.filter((m) => m.author_id !== uid).length;
      if (loaded.current && incoming > 0 && !visible.current) setUnread((n) => n + incoming);
    } catch {
      // Réseau instable : on réessaiera au prochain tour.
    } finally {
      loaded.current = true;
    }
  }, [game.id, uid]);

  useEffect(() => {
    poll();
    if (game.status === 'annule') return;
    const t = window.setInterval(poll, POLL_MS);
    return () => window.clearInterval(t);
  }, [poll, game.status]);

  // La discussion est-elle à l'écran ? Sinon on compte les messages non lus.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const obs = new IntersectionObserver(([entry]) => {
      visible.current = !!entry?.isIntersecting;
      if (visible.current) setUnread(0);
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [messages.length]);

  async function send(body: string) {
    const clean = body.trim();
    if (!clean || sending) return;
    setSending(true);
    try {
      await sendLudoMessage(game.id, clean);
      setText('');
      await poll();
    } catch (e) {
      toast(friendlyError(e));
    } finally {
      setSending(false);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    send(text);
  }

  async function remove(m: LudoMessage) {
    try {
      await deleteLudoMessage(m.id);
      setMessages((cur) => cur.filter((x) => x.id !== m.id));
    } catch (e) {
      toast(friendlyError(e));
    }
  }

  const actions: MenuAction[] = menuFor
    ? menuFor.author_id === uid
      ? [{ label: 'Supprimer mon message', onClick: () => remove(menuFor), danger: true }]
      : [{ label: 'Signaler ce message', onClick: () => setReporting(menuFor), danger: true }]
    : [];

  const closed = game.status === 'annule';

  return (
    <>
      <section ref={box} className="card ludo-chat">
        <h2 className="section-title">💬 Discussion</h2>
        <div ref={list} className="chat-list">
          {messages.length === 0 && <p className="muted small center">Aucun message. Lance la conversation !</p>}
          {messages.map((m) => {
            const mine = m.author_id === uid;
            const c = colorOf(m.author_id);
            return (
              <div key={m.id} className={`chat-msg${mine ? ' mine' : ''}`}>
                {!mine && (
                  <span className="chat-author" style={{ color: c ? COLORS[c].fill : undefined }}>
                    {nameOf(m.author_id)}
                  </span>
                )}
                <button className="chat-bubble" onClick={() => setMenuFor(m)} aria-label="Options du message">
                  {m.body}
                  <span className="chat-time">
                    {hhmm(m.created_at)}
                    {m.status === 'masque' && ' · masqué'}
                  </span>
                </button>
              </div>
            );
          })}
        </div>

        {!closed && (
          <>
            <div className="chips scroll quick">
              {QUICK.map((q) => (
                <button key={q} type="button" className="chip" disabled={sending} onClick={() => send(q)}>
                  {q}
                </button>
              ))}
            </div>
            <form className="comment-form" onSubmit={submit}>
              <input
                className="input"
                placeholder="Écrire à ton adversaire…"
                maxLength={300}
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
              <button className="btn btn-primary btn-sm" disabled={!text.trim() || sending}>
                {sending ? '…' : 'Envoyer'}
              </button>
            </form>
          </>
        )}
        <p className="muted small">Conversation privée entre vous deux. Un message signalé est masqué et transmis à la modération.</p>
      </section>

      {unread > 0 && (
        <button
          className="chat-pill"
          onClick={() => {
            box.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            setUnread(0);
          }}
        >
          💬 {unread} nouveau{unread > 1 ? 'x' : ''} message{unread > 1 ? 's' : ''}
        </button>
      )}

      {menuFor && <ActionSheet actions={actions} onClose={() => setMenuFor(null)} />}
      {reporting && (
        <ReportDialog
          target={{ ludo_message_id: reporting.id }}
          what="le message"
          onSent={() => setMessages((cur) => cur.filter((x) => x.id !== reporting.id))}
          onClose={() => setReporting(null)}
        />
      )}
    </>
  );
}
