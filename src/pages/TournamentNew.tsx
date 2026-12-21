import { useState, type FormEvent } from 'react';
import { createCompetition } from '../lib/api';
import { isAdmin, useAuth } from '../lib/auth';
import { friendlyError } from '../lib/errors';
import { normalizePhone } from '../lib/format';
import { back, go } from '../lib/router';
import { Empty } from '../components/ui';

const DEFAULT_REGLEMENT = `Règlement du tournoi « {titre} »

1. Organisateur : [nom ou structure de l'organisateur], via l'application YIRI.
2. Participation gratuite et sans obligation d'achat, réservée aux membres de YIRI inscrits à {quartier}.
3. Déroulement : élimination directe. À chaque tour, les joueurs encore en lice sont tirés au sort deux par deux ; si leur nombre est impair, un joueur tiré au sort est qualifié d'office. Les parties se jouent dans l'application et le dé est tiré par le serveur.
4. Un joueur qui ne joue pas pendant 24 heures peut perdre son match par forfait. L'organisateur peut trancher un match bloqué.
5. Lot : {lot}. Il est remis par l'équipe YIRI au gagnant, qui la contacte après la finale. Le lot n'est ni échangeable, ni remboursable, ni convertible en argent.
6. Toute triche, insulte ou utilisation de plusieurs comptes entraîne l'exclusion du tournoi.
7. [À compléter : âge minimum des participants, traitement des données personnelles, droit applicable.]`;

export function TournamentNew() {
  const { profile, zone } = useAuth();
  const [title, setTitle] = useState('');
  const [prize, setPrize] = useState('');
  const [description, setDescription] = useState('');
  const [maxPlayers, setMaxPlayers] = useState(16);
  const [deadline, setDeadline] = useState('');
  const [phone, setPhone] = useState('');
  const [reglement, setReglement] = useState(DEFAULT_REGLEMENT);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isAdmin(profile)) return <div className="page"><Empty>Réservé à l'administrateur.</Empty></div>;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (title.trim().length < 3) return setError('Donne un titre au tournoi (3 caractères au moins).');
    if (prize.trim().length < 2) return setError('Indique le lot à gagner.');
    let contact: string | null = null;
    if (phone.trim()) {
      const d = normalizePhone(phone);
      if (!d) return setError('Numéro WhatsApp invalide. Exemple : 70 12 34 56');
      contact = `+226${d}`;
    }
    const finalReglement = reglement
      .replaceAll('{titre}', title.trim())
      .replaceAll('{lot}', prize.trim())
      .replaceAll('{quartier}', zone?.name ?? 'Somgandé');
    setBusy(true);
    setError(null);
    try {
      const id = await createCompetition({
        title: title.trim(),
        prize: prize.trim(),
        description,
        reglement: finalReglement,
        maxPlayers,
        deadline: deadline ? new Date(`${deadline}T23:59:00`).toISOString() : null,
        contactPhone: contact,
      });
      go(`/jeux/tournoi/${id}`);
    } catch (err) {
      setError(friendlyError(err));
      setBusy(false);
    }
  }

  return (
    <div className="page">
      <button className="link-btn back-link" onClick={() => back('/jeux')}>
        ← Jeux
      </button>
      <form className="card" onSubmit={submit}>
        <h1>Créer un tournoi</h1>
        <label className="field">
          <span>Titre</span>
          <input className="input" maxLength={80} placeholder="Ex. : Tournoi de Noël de Somgandé" value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className="field">
          <span>Lot à gagner</span>
          <input className="input" maxLength={200} placeholder="Ex. : un pagne offert par Moussa Couture" value={prize} onChange={(e) => setPrize(e.target.value)} />
        </label>
        <label className="field">
          <span>Présentation (facultatif)</span>
          <textarea className="input" rows={3} maxLength={1000} value={description} onChange={(e) => setDescription(e.target.value)} />
        </label>
        <div className="grid-2">
          <label className="field">
            <span>Nombre de places</span>
            <select className="input" value={maxPlayers} onChange={(e) => setMaxPlayers(Number(e.target.value))}>
              {[4, 8, 16, 32, 64].map((n) => (
                <option key={n} value={n}>
                  {n} joueurs
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Inscriptions jusqu'au</span>
            <input className="input" type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
          </label>
        </div>
        <label className="field">
          <span>Ton numéro WhatsApp (pour que le gagnant te contacte)</span>
          <input className="input" type="tel" inputMode="tel" placeholder="70 12 34 56" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </label>
        <label className="field">
          <span>Règlement</span>
          <textarea className="input" rows={12} maxLength={5000} value={reglement} onChange={(e) => setReglement(e.target.value)} />
          <small className="muted">
            {'{titre}'}, {'{lot}'} et {'{quartier}'} seront remplacés automatiquement. Complète les passages entre crochets.
          </small>
        </label>
        {error && <p className="form-error">{error}</p>}
        <button className="btn btn-primary btn-block" disabled={busy}>
          {busy ? 'Création…' : 'Créer le tournoi'}
        </button>
        <p className="muted small">
          Les inscriptions s'ouvrent tout de suite. C'est toi qui lances le tournoi quand tu le décides, depuis sa page.
        </p>
      </form>
    </div>
  );
}
