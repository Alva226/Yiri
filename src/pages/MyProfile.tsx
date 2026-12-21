import { useEffect, useRef, useState, type FormEvent } from 'react';
import { deleteMyAccount, removePhotos, updateMyProfile, uploadAvatar } from '../lib/api';
import { useAuth } from '../lib/auth';
import { friendlyError } from '../lib/errors';
import { normalizePhone } from '../lib/format';
import { supabase } from '../lib/supabase';
import { SERVICE_CATEGORIES, type ProfileKind } from '../lib/types';
import { Avatar, Modal, toast } from '../components/ui';

type InstallPrompt = Event & { prompt: () => Promise<void> };
let deferredInstall: InstallPrompt | null = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstall = e as InstallPrompt;
});

export function MyProfile() {
  const { profile, zone, refreshProfile, signOut } = useAuth();
  const p = profile!;
  const [name, setName] = useState(p.display_name);
  const [bio, setBio] = useState(p.bio ?? '');
  const [kind, setKind] = useState<ProfileKind>(p.kind);
  const [category, setCategory] = useState(p.service_category ?? '');
  const [description, setDescription] = useState(p.service_description ?? '');
  const [prices, setPrices] = useState(p.service_prices ?? '');
  const [area, setArea] = useState(p.service_area ?? '');
  const [contact, setContact] = useState(p.contact_phone ? p.contact_phone.replace('+226', '') : '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [canInstall, setCanInstall] = useState(deferredInstall !== null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onPrompt = () => setCanInstall(true);
    window.addEventListener('beforeinstallprompt', onPrompt);
    return () => window.removeEventListener('beforeinstallprompt', onPrompt);
  }, []);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (name.trim().length < 2) return setError('Ton nom doit contenir au moins 2 lettres.');
    let contactPhone: string | null = null;
    if (kind === 'service' && contact.trim()) {
      const digits = normalizePhone(contact);
      if (!digits) return setError('Numéro de contact invalide.');
      contactPhone = `+226${digits}`;
    }
    setSaving(true);
    setError(null);
    try {
      await updateMyProfile({
        display_name: name.trim(),
        bio: bio.trim() || null,
        kind,
        service_category: kind === 'service' ? category || null : null,
        service_description: kind === 'service' ? description.trim() || null : null,
        service_prices: kind === 'service' ? prices.trim() || null : null,
        service_area: kind === 'service' ? area.trim() || null : null,
        contact_phone: contactPhone,
      });
      await refreshProfile();
      toast('Profil enregistré.');
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setSaving(false);
    }
  }

  async function changeAvatar(file: File | undefined) {
    if (!file) return;
    setAvatarBusy(true);
    try {
      const old = p.avatar_path;
      const path = await uploadAvatar(file);
      await updateMyProfile({ avatar_path: path });
      if (old) await removePhotos([old]).catch(() => {});
      await refreshProfile();
      toast('Photo de profil mise à jour.');
    } catch (err) {
      toast(friendlyError(err));
    } finally {
      setAvatarBusy(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  }

  async function install() {
    if (!deferredInstall) return;
    await deferredInstall.prompt();
    deferredInstall = null;
    setCanInstall(false);
  }

  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const standalone = window.matchMedia('(display-mode: standalone)').matches;

  return (
    <div className="page">
      <section className="card profile-head">
        <button className="avatar-edit" onClick={() => fileInput.current?.click()} disabled={avatarBusy}>
          <Avatar id={p.id} name={p.display_name} path={p.avatar_path} size={88} />
          <span className="avatar-edit-label">{avatarBusy ? '…' : '📷'}</span>
        </button>
        <input ref={fileInput} type="file" accept="image/*" hidden onChange={(e) => changeAvatar(e.target.files?.[0])} />
        <h1>{p.display_name}</h1>
        <p className="muted small">
          {zone?.name ?? 'Somgandé'} · {p.role === 'admin' ? 'Administrateur' : p.role === 'moderateur' ? 'Modérateur' : 'Membre'}
        </p>
      </section>

      <a className="card invite-cta" href="#/inviter">
        <span className="invite-cta-icon" aria-hidden>
          🤝
        </span>
        <span>
          <strong>Inviter des voisins</strong>
          <span className="muted small"> — tes codes à envoyer par WhatsApp</span>
        </span>
        <span aria-hidden>›</span>
      </a>

      {!standalone && (canInstall || isIos) && (
        <section className="card install-card">
          <strong>Installer YIRI sur ton téléphone</strong>
          {canInstall ? (
            <button className="btn btn-primary btn-block" onClick={install}>
              Installer l'application
            </button>
          ) : (
            <p className="muted small">Sur iPhone : touche « Partager » puis « Sur l'écran d'accueil ».</p>
          )}
        </section>
      )}

      <form className="card" onSubmit={save}>
        <h2 className="section-title">Mon profil</h2>
        <label className="field">
          <span>Nom affiché</span>
          <input className="input" value={name} maxLength={50} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="field">
          <span>Présentation (facultatif)</span>
          <textarea className="input" rows={3} maxLength={300} value={bio} onChange={(e) => setBio(e.target.value)} />
        </label>
        <fieldset className="field">
          <span>Type de profil</span>
          <div className="segmented">
            <button type="button" className={kind === 'citoyen' ? 'selected' : ''} onClick={() => setKind('citoyen')}>
              Habitant
            </button>
            <button type="button" className={kind === 'service' ? 'selected' : ''} onClick={() => setKind('service')}>
              Artisan / commerçant
            </button>
          </div>
        </fieldset>

        {kind === 'service' && (
          <div className="service-fields">
            <p className="muted small">Ces informations apparaissent dans l'annuaire du quartier.</p>
            <label className="field">
              <span>Activité</span>
              <select className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="">Choisir…</option>
                {SERVICE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Ce que tu proposes</span>
              <textarea
                className="input"
                rows={3}
                maxLength={500}
                placeholder="Ex. : couture homme et femme, retouches, tenues de cérémonie"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </label>
            <label className="field">
              <span>Tarifs indicatifs</span>
              <input
                className="input"
                maxLength={300}
                placeholder="Ex. : retouche à partir de 500 F"
                value={prices}
                onChange={(e) => setPrices(e.target.value)}
              />
            </label>
            <label className="field">
              <span>Où te trouver</span>
              <input
                className="input"
                maxLength={120}
                placeholder="Ex. : près du marché, à côté de la pharmacie"
                value={area}
                onChange={(e) => setArea(e.target.value)}
              />
            </label>
            <label className="field">
              <span>Numéro de contact public (facultatif)</span>
              <input
                className="input"
                type="tel"
                inputMode="tel"
                placeholder="70 12 34 56"
                value={contact}
                onChange={(e) => setContact(e.target.value)}
              />
              <small className="muted">Visible par les membres pour t'appeler ou t'écrire sur WhatsApp.</small>
            </label>
          </div>
        )}

        {error && <p className="form-error">{error}</p>}
        <button className="btn btn-primary btn-block" disabled={saving}>
          {saving ? 'Enregistrement…' : 'Enregistrer'}
        </button>
      </form>

      <section className="card settings">
        <button className="settings-item" onClick={() => setChangingPassword(true)}>
          Changer mon mot de passe
        </button>
        <a className="settings-item" href="#/charte">
          Charte d'utilisation
        </a>
        <a className="settings-item" href="#/confidentialite">
          Politique de confidentialité
        </a>
        <button className="settings-item" onClick={signOut}>
          Se déconnecter
        </button>
        <button className="settings-item danger" onClick={() => setDeleting(true)}>
          Supprimer mon compte
        </button>
      </section>

      {changingPassword && <ChangePassword onClose={() => setChangingPassword(false)} />}
      {deleting && <DeleteAccount onClose={() => setDeleting(false)} />}
    </div>
  );
}

function ChangePassword({ onClose }: { onClose: () => void }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (password.length < 8) return setError('8 caractères minimum.');
    if (password !== confirm) return setError('Les deux mots de passe ne correspondent pas.');
    setBusy(true);
    const { error: err } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (err) setError(friendlyError(err));
    else {
      toast('Mot de passe changé.');
      onClose();
    }
  }

  return (
    <Modal title="Changer mon mot de passe" onClose={onClose}>
      <form onSubmit={submit}>
        <label className="field">
          <span>Nouveau mot de passe</span>
          <input className="input" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        <label className="field">
          <span>Confirmer</span>
          <input className="input" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </label>
        {error && <p className="form-error">{error}</p>}
        <button className="btn btn-primary btn-block" disabled={busy}>
          {busy ? '…' : 'Changer'}
        </button>
      </form>
    </Modal>
  );
}

function DeleteAccount({ onClose }: { onClose: () => void }) {
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    try {
      await deleteMyAccount();
    } catch (e) {
      setError(friendlyError(e));
      setBusy(false);
    }
  }

  return (
    <Modal title="Supprimer mon compte" onClose={onClose}>
      <p>
        Ton profil, tes publications, tes photos et tes commentaires seront effacés. Cette action est <strong>définitive</strong>.
      </p>
      <p className="muted small">Pour confirmer, écris SUPPRIMER ci-dessous.</p>
      <input className="input" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      {error && <p className="form-error">{error}</p>}
      <button className="btn btn-danger btn-block" disabled={confirm.trim().toUpperCase() !== 'SUPPRIMER' || busy} onClick={submit}>
        {busy ? 'Suppression…' : 'Supprimer définitivement'}
      </button>
    </Modal>
  );
}
