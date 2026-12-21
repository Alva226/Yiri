import { useState, type FormEvent } from 'react';
import { checkInvitation } from '../lib/api';
import { friendlyError } from '../lib/errors';
import { normalizePhone, phoneToLogin } from '../lib/format';
import { go } from '../lib/router';
import { supabase } from '../lib/supabase';
import type { ProfileKind } from '../lib/types';

export function Welcome() {
  return (
    <div className="auth-page">
      <div className="auth-hero">
        <div className="logo-big">YIRI</div>
        <p className="tagline">Le réseau des habitants de Somgandé</p>
      </div>
      <div className="card auth-card">
        <p>
          Les nouvelles du quartier, les voisins, les artisans et commerçants d'à côté : tout au même endroit, sans se
          perdre dans les groupes WhatsApp.
        </p>
        <p className="muted small">Pendant la phase pilote, YIRI est ouvert sur invitation.</p>
        <button className="btn btn-primary btn-block" onClick={() => go('/inscription')}>
          J'ai un code d'invitation
        </button>
        <button className="btn btn-light btn-block" onClick={() => go('/connexion')}>
          Se connecter
        </button>
      </div>
      <LegalLinks />
    </div>
  );
}

export function Login() {
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const digits = normalizePhone(phone);
    if (!digits) {
      setError('Numéro invalide. Exemple : 70 12 34 56');
      return;
    }
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.auth.signInWithPassword({ email: phoneToLogin(digits), password });
    if (err) {
      setError(friendlyError(err));
      setBusy(false);
    } else {
      go('/');
    }
  }

  return (
    <div className="auth-page">
      <a className="logo-small" href="#/">
        YIRI
      </a>
      <form className="card auth-card" onSubmit={submit}>
        <h1>Se connecter</h1>
        <label className="field">
          <span>Numéro de téléphone</span>
          <input
            className="input"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="70 12 34 56"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            required
          />
        </label>
        <label className="field">
          <span>Mot de passe</span>
          <input
            className="input"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </label>
        {error && <p className="form-error">{error}</p>}
        <button className="btn btn-primary btn-block" disabled={busy}>
          {busy ? 'Connexion…' : 'Se connecter'}
        </button>
        <p className="muted small center">
          Mot de passe oublié ? Demande à l'administrateur de YIRI de le réinitialiser.
        </p>
      </form>
      <p className="center">
        <a href="#/inscription">Pas encore de compte ? J'ai un code d'invitation</a>
      </p>
    </div>
  );
}

export function Signup() {
  const [code, setCode] = useState(() => new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('code') ?? '');
  const [zoneName, setZoneName] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [kind, setKind] = useState<ProfileKind>('citoyen');
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function verifyCode(e: FormEvent) {
    e.preventDefault();
    const clean = code.trim().toUpperCase();
    if (!/^[A-Z0-9]{8}$/.test(clean)) {
      setError('Le code compte 8 caractères (lettres et chiffres).');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const zone = await checkInvitation(clean);
      if (!zone) setError("Ce code n'est pas valable : déjà utilisé, expiré ou mal tapé.");
      else {
        setCode(clean);
        setZoneName(zone);
      }
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const digits = normalizePhone(phone);
    if (name.trim().length < 2) return setError('Indique ton nom (au moins 2 lettres).');
    if (!digits) return setError('Numéro invalide. Exemple : 70 12 34 56');
    if (password.length < 8) return setError('Le mot de passe doit contenir au moins 8 caractères.');
    if (!accepted) return setError('Tu dois accepter la charte et la politique de confidentialité.');
    setBusy(true);
    setError(null);
    const { data, error: err } = await supabase.auth.signUp({
      email: phoneToLogin(digits),
      password,
      options: { data: { invite_code: code, display_name: name.trim(), kind, accepted_terms: true } },
    });
    if (err) {
      setError(friendlyError(err));
      setBusy(false);
      return;
    }
    if (!data.session) {
      // Arrive seulement si la confirmation par e-mail est restée active dans Supabase.
      setError("Compte créé, mais la connexion automatique a échoué. Contacte l'administrateur.");
      setBusy(false);
      return;
    }
    go('/');
  }

  if (!zoneName) {
    return (
      <div className="auth-page">
        <a className="logo-small" href="#/">
          YIRI
        </a>
        <form className="card auth-card" onSubmit={verifyCode}>
          <h1>Ton code d'invitation</h1>
          <p className="muted">Un voisin ou l'équipe YIRI t'a donné un code de 8 caractères.</p>
          <input
            className="input input-code"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="EX. K7M2QX9P"
            maxLength={8}
            autoCapitalize="characters"
            autoComplete="off"
            required
          />
          {error && <p className="form-error">{error}</p>}
          <button className="btn btn-primary btn-block" disabled={busy}>
            {busy ? 'Vérification…' : 'Continuer'}
          </button>
        </form>
        <p className="center">
          <a href="#/connexion">J'ai déjà un compte</a>
        </p>
      </div>
    );
  }

  return (
    <div className="auth-page">
      <a className="logo-small" href="#/">
        YIRI
      </a>
      <form className="card auth-card" onSubmit={submit}>
        <h1>Créer ton compte</h1>
        <p className="ok-line">✓ Code valable pour {zoneName}</p>
        <label className="field">
          <span>Ton nom (visible par les voisins)</span>
          <input className="input" value={name} maxLength={50} onChange={(e) => setName(e.target.value)} required />
        </label>
        <label className="field">
          <span>Numéro de téléphone (sert à te connecter, jamais affiché)</span>
          <input
            className="input"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="70 12 34 56"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            required
          />
        </label>
        <label className="field">
          <span>Mot de passe (8 caractères minimum)</span>
          <input
            className="input"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </label>
        <fieldset className="field">
          <span>Tu rejoins YIRI comme…</span>
          <div className="segmented">
            <button type="button" className={kind === 'citoyen' ? 'selected' : ''} onClick={() => setKind('citoyen')}>
              Habitant
            </button>
            <button type="button" className={kind === 'service' ? 'selected' : ''} onClick={() => setKind('service')}>
              Artisan / commerçant
            </button>
          </div>
        </fieldset>
        <label className="check">
          <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
          <span>
            J'ai lu et j'accepte la{' '}
            <a href="#/charte" target="_blank">
              charte d'utilisation
            </a>{' '}
            et la{' '}
            <a href="#/confidentialite" target="_blank">
              politique de confidentialité
            </a>
            .
          </span>
        </label>
        {error && <p className="form-error">{error}</p>}
        <button className="btn btn-primary btn-block" disabled={busy}>
          {busy ? 'Création…' : 'Créer mon compte'}
        </button>
      </form>
    </div>
  );
}

export function LegalLinks() {
  return (
    <p className="legal-links">
      <a href="#/charte">Charte d'utilisation</a> · <a href="#/confidentialite">Confidentialité</a>
    </p>
  );
}
