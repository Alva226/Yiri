import { useEffect, useState, type ReactNode } from 'react';
import { initials } from '../lib/format';
import { photoUrl } from '../lib/supabase';
import type { AuthorSummary, MemberRole, ProfileKind } from '../lib/types';

// ------------------------------------------------------------------ avatar
const PALETTE = ['#1877F2', '#E4572E', '#17A2B8', '#7B61FF', '#2E9E5B', '#D9822B', '#C2185B'];

function colorFor(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length]!;
}

export function Avatar({ id, name, path, size = 40 }: { id: string; name: string; path: string | null; size?: number }) {
  const style = { width: size, height: size, fontSize: size * 0.4 };
  if (path) return <img className="avatar" style={style} src={photoUrl(path)} alt="" loading="lazy" />;
  return (
    <span className="avatar" style={{ ...style, background: colorFor(id) }} aria-hidden>
      {initials(name)}
    </span>
  );
}

export function Badges({ kind, role, category }: { kind: ProfileKind; role: MemberRole; category?: string | null }) {
  return (
    <>
      {kind === 'service' && <span className="badge badge-service">{category || 'Service'}</span>}
      {role === 'admin' && <span className="badge badge-admin">Admin</span>}
      {role === 'moderateur' && <span className="badge badge-admin">Modérateur</span>}
    </>
  );
}

export function AuthorLine({ author }: { author: AuthorSummary }) {
  return (
    <a className="author-name" href={`#/membre/${author.id}`}>
      {author.display_name}
    </a>
  );
}

// ------------------------------------------------------------------ fenêtre
export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [onClose]);
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Fermer">
            ✕
          </button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

/** Menu « … » : une liste d'actions dans une feuille qui monte du bas. */
export interface MenuAction {
  label: string;
  onClick: () => void;
  danger?: boolean;
}

export function ActionSheet({ actions, onClose }: { actions: MenuAction[]; onClose: () => void }) {
  return (
    <div className="modal-backdrop sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        {actions.map((a) => (
          <button
            key={a.label}
            className={`sheet-item${a.danger ? ' danger' : ''}`}
            onClick={() => {
              onClose();
              a.onClick();
            }}
          >
            {a.label}
          </button>
        ))}
        <button className="sheet-item sheet-cancel" onClick={onClose}>
          Annuler
        </button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ messages éphémères
type ToastListener = (msg: string) => void;
const listeners = new Set<ToastListener>();

export function toast(message: string): void {
  listeners.forEach((l) => l(message));
}

export function ToastHost() {
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => {
    let timer: number | undefined;
    const l: ToastListener = (msg) => {
      setMessage(msg);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setMessage(null), 3500);
    };
    listeners.add(l);
    return () => {
      listeners.delete(l);
      window.clearTimeout(timer);
    };
  }, []);
  if (!message) return null;
  return (
    <div className="toast" role="status">
      {message}
    </div>
  );
}

// ------------------------------------------------------------------ divers
export function Spinner({ label }: { label?: string }) {
  return (
    <div className="spinner-wrap">
      <span className="spinner" aria-hidden />
      {label && <span>{label}</span>}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="error-box">
      <p>{message}</p>
      {onRetry && (
        <button className="btn btn-light" onClick={onRetry}>
          Réessayer
        </button>
      )}
    </div>
  );
}

export function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}
