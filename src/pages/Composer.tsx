import { useEffect, useRef, useState } from 'react';
import { createPost } from '../lib/api';
import { useAuth } from '../lib/auth';
import { friendlyError } from '../lib/errors';
import { back, go } from '../lib/router';
import type { PostCategory } from '../lib/types';
import { CategoryPicker } from '../components/PostCard';
import { Avatar, toast, useOnline } from '../components/ui';

const DRAFT_KEY = 'yiri.draft';
const MAX_PHOTOS = 4;

export function Composer() {
  const { profile, zone } = useAuth();
  const online = useOnline();
  const [body, setBody] = useState(() => localStorage.getItem(DRAFT_KEY) ?? '');
  const [category, setCategory] = useState<PostCategory>(profile?.kind === 'service' ? 'service' : 'general');
  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  // Le brouillon survit à une coupure de réseau ou à une fermeture de l'appli.
  useEffect(() => {
    localStorage.setItem(DRAFT_KEY, body);
  }, [body]);

  useEffect(() => {
    const urls = files.map((f) => URL.createObjectURL(f));
    setPreviews(urls);
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, [files]);

  function pick(list: FileList | null) {
    if (!list) return;
    const images = Array.from(list).filter((f) => f.type.startsWith('image/'));
    const next = [...files, ...images].slice(0, MAX_PHOTOS);
    if (files.length + images.length > MAX_PHOTOS) toast(`${MAX_PHOTOS} photos au maximum.`);
    setFiles(next);
    if (input.current) input.current.value = '';
  }

  async function publish() {
    if (!body.trim() && files.length === 0) {
      setError('Écris un texte ou ajoute une photo.');
      return;
    }
    if (!online) {
      setError("Pas de connexion. Ton texte est gardé : publie dès que le réseau revient.");
      return;
    }
    setError(null);
    setProgress('Publication…');
    try {
      const id = await createPost(category, body, files, setProgress);
      localStorage.removeItem(DRAFT_KEY);
      toast('Publié !');
      go(`/publication/${id}`);
    } catch (e) {
      setError(friendlyError(e));
      setProgress(null);
    }
  }

  const busy = progress !== null;

  return (
    <div className="page">
      <div className="topbar-inline">
        <button className="link-btn" onClick={() => back()} disabled={busy}>
          ← Annuler
        </button>
        <strong>Nouvelle publication</strong>
        <button className="btn btn-primary btn-sm" onClick={publish} disabled={busy}>
          Publier
        </button>
      </div>

      <div className="card composer">
        <div className="composer-who">
          <Avatar id={profile!.id} name={profile!.display_name} path={profile!.avatar_path} />
          <div>
            <strong>{profile!.display_name}</strong>
            <div className="muted small">Visible par les membres de {zone?.name ?? 'Somgandé'}</div>
          </div>
        </div>

        <CategoryPicker value={category} onChange={setCategory} />

        <textarea
          className="composer-text"
          placeholder={`Quoi de neuf à ${zone?.name ?? 'Somgandé'} ?`}
          maxLength={2000}
          rows={6}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          disabled={busy}
          autoFocus
        />
        <div className="counter">{body.length} / 2000</div>

        {previews.length > 0 && (
          <div className="preview-grid">
            {previews.map((src, i) => (
              <div key={src} className="preview">
                <img src={src} alt="" />
                {!busy && (
                  <button
                    className="preview-remove"
                    onClick={() => setFiles(files.filter((_, j) => j !== i))}
                    aria-label="Retirer la photo"
                  >
                    ✕
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => pick(e.target.files)} />
        <button
          className="btn btn-light btn-block"
          onClick={() => input.current?.click()}
          disabled={busy || files.length >= MAX_PHOTOS}
        >
          📷 Ajouter des photos ({files.length}/{MAX_PHOTOS})
        </button>

        {category === 'annonce' && (
          <p className="hint">
            Pour une information importante (coupure, travaux, événement), indique la source : mairie, ONEA, SONABEL,
            constat personnel…
          </p>
        )}

        {progress && <p className="progress">{progress}</p>}
        {error && <p className="form-error">{error}</p>}
      </div>
    </div>
  );
}
