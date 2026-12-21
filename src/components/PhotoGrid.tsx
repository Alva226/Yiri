import { useState } from 'react';
import { photoUrl } from '../lib/supabase';
import type { Photo } from '../lib/types';

export function PhotoGrid({ photos }: { photos: Photo[] }) {
  const [open, setOpen] = useState<number | null>(null);
  if (photos.length === 0) return null;
  return (
    <>
      <div className={`photo-grid n${photos.length}`}>
        {photos.map((p, i) => (
          <button key={p.path} className="photo-cell" onClick={() => setOpen(i)} aria-label={`Voir la photo ${i + 1}`}>
            <img
              src={photoUrl(p.path)}
              alt=""
              loading="lazy"
              width={p.width ?? undefined}
              height={p.height ?? undefined}
            />
          </button>
        ))}
      </div>
      {open !== null && <Lightbox photos={photos} start={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function Lightbox({ photos, start, onClose }: { photos: Photo[]; start: number; onClose: () => void }) {
  const [i, setI] = useState(start);
  const prev = () => setI((v) => (v - 1 + photos.length) % photos.length);
  const next = () => setI((v) => (v + 1) % photos.length);
  return (
    <div className="lightbox" onClick={onClose}>
      <img src={photoUrl(photos[i]!.path)} alt="" onClick={(e) => e.stopPropagation()} />
      <button className="lightbox-close" onClick={onClose} aria-label="Fermer">
        ✕
      </button>
      {photos.length > 1 && (
        <>
          <button
            className="lightbox-nav left"
            onClick={(e) => {
              e.stopPropagation();
              prev();
            }}
            aria-label="Photo précédente"
          >
            ‹
          </button>
          <button
            className="lightbox-nav right"
            onClick={(e) => {
              e.stopPropagation();
              next();
            }}
            aria-label="Photo suivante"
          >
            ›
          </button>
          <span className="lightbox-count">
            {i + 1} / {photos.length}
          </span>
        </>
      )}
    </div>
  );
}
