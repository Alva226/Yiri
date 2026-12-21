import { useCallback, useEffect, useState } from 'react';
import {
  awardMatch,
  cancelCompetition,
  fetchCompetition,
  fetchMyInvitations,
  joinCompetition,
  leaveCompetition,
  startCompetition,
  type Competition,
  type CompetitionMatch,
  type CompetitionPlayer,
} from '../lib/api';
import { isAdmin, useAuth } from '../lib/auth';
import { friendlyError } from '../lib/errors';
import { prettyPhone, shortDate } from '../lib/format';
import { inviteLink, whatsappShareUrl } from '../lib/invite';
import { back, go } from '../lib/router';
import { Avatar, Empty, ErrorBox, Spinner, toast } from '../components/ui';

const STATUS_LABEL: Record<Competition['status'], string> = {
  inscriptions: 'Inscriptions ouvertes',
  en_cours: 'En cours',
  terminee: 'Terminé',
  annulee: 'Annulé',
};

export function Tournament({ id }: { id: string }) {
  const { profile, zone } = useAuth();
  const uid = profile!.id;
  const admin = isAdmin(profile);
  const [comp, setComp] = useState<Competition | null | undefined>(undefined);
  const [players, setPlayers] = useState<CompetitionPlayer[]>([]);
  const [matches, setMatches] = useState<CompetitionMatch[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [freeCode, setFreeCode] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await fetchCompetition(id);
      setComp(r.competition);
      setPlayers(r.players);
      setMatches(r.matches);
      setError(null);
    } catch (e) {
      setError(friendlyError(e));
    }
  }, [id]);

  useEffect(() => {
    load();
    const t = window.setInterval(() => document.visibilityState === 'visible' && load(), 8000);
    return () => window.clearInterval(t);
  }, [load]);

  useEffect(() => {
    fetchMyInvitations()
      .then((codes) => setFreeCode(codes.find((c) => c.used_count < c.max_uses)?.code ?? null))
      .catch(() => setFreeCode(null));
  }, []);

  async function run(fn: () => Promise<void>, done: string) {
    setBusy(true);
    try {
      await fn();
      toast(done);
      await load();
    } catch (e) {
      toast(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  if (error && comp === undefined) return <div className="page"><ErrorBox message={error} onRetry={load} /></div>;
  if (comp === undefined) return <div className="page"><Spinner /></div>;
  if (comp === null)
    return (
      <div className="page">
        <Empty>Ce tournoi n'existe plus.</Empty>
      </div>
    );

  const c = comp;
  const joined = players.some((p) => p.player_id === uid);
  const full = players.length >= c.max_players;
  const deadlinePassed = !!c.registration_deadline && new Date(c.registration_deadline).getTime() < Date.now();
  const canJoin = c.status === 'inscriptions' && !joined && !full && !deadlinePassed;
  const myMatch = matches.find((m) => m.status === 'a_jouer' && (m.player_a === uid || m.player_b === uid));
  const iWon = c.status === 'terminee' && c.winner_id === uid;
  const zoneName = zone?.name ?? 'Somgandé';

  const tournamentLink = `${window.location.origin}/#/jeux/tournoi/${c.id}`;
  const shareText =
    `🏆 Tournoi de Ludo gratuit à ${zoneName} : « ${c.title} »\n🎁 À gagner : ${c.prize}\n\n` +
    (freeCode
      ? `Pas encore sur YIRI ? Inscris-toi avec mon code ${freeCode} : ${inviteLink(freeCode)}\nPuis rejoins le tournoi : ${tournamentLink}`
      : `Inscris-toi ici : ${tournamentLink}`);
  const winnerMessage = `Bonjour, j'ai gagné le tournoi « ${c.title} » sur YIRI (${profile!.display_name}). Comment récupérer mon lot ?`;

  // Regroupe les matchs par tour.
  const rounds = new Map<number, CompetitionMatch[]>();
  for (const m of matches) rounds.set(m.round, [...(rounds.get(m.round) ?? []), m]);
  // Un tour qui ne contient qu'un seul vrai match (sans exemption) est forcément la finale.
  const roundTitle = (r: number, list: CompetitionMatch[]) =>
    list.length === 1 && list[0]!.player_b ? 'Finale' : `Tour ${r}`;

  return (
    <div className="page">
      <button className="link-btn back-link" onClick={() => back('/jeux')}>
        ← Jeux
      </button>

      <section className="card tournament-head">
        <span className={`badge status-${c.status}`}>{STATUS_LABEL[c.status]}</span>
        <h1>🏆 {c.title}</h1>
        <p className="prize">🎁 À gagner : <strong>{c.prize}</strong></p>
        {c.description && <p className="pre">{c.description}</p>}
        <p className="muted small">
          {players.length}/{c.max_players} inscrits
          {c.registration_deadline && ` · inscriptions jusqu'au ${shortDate(c.registration_deadline)}`}
          {c.status === 'en_cours' && ` · tour ${c.current_round} en cours`}
          {' · participation gratuite'}
        </p>

        {iWon && (
          <div className="winner-box">
            <p>
              <strong>🏆 Vous avez gagné !</strong> Contactez l'équipe YIRI pour recevoir vos cadeaux : {c.prize}.
            </p>
            {c.contact_phone && (
              <a
                className="btn btn-whatsapp btn-block"
                href={`https://wa.me/${c.contact_phone.replace('+', '')}?text=${encodeURIComponent(winnerMessage)}`}
                target="_blank"
                rel="noopener"
              >
                Contacter l'équipe YIRI ({prettyPhone(c.contact_phone)})
              </a>
            )}
          </div>
        )}
        {c.status === 'terminee' && !iWon && (
          <p className="winner-line">
            🏆 Vainqueur : <strong>{c.winner?.display_name ?? '—'}</strong>
          </p>
        )}

        {myMatch && myMatch.game_id && (
          <a className="btn btn-primary btn-block" href={`#/jeux/partie/${myMatch.game_id}`}>
            🎲 Jouer mon match contre{' '}
            {(myMatch.player_a === uid ? myMatch.b : myMatch.a)?.display_name ?? 'ton adversaire'}
          </a>
        )}

        {c.status === 'inscriptions' && (
          <>
            {joined ? (
              <div className="joined-row">
                <span className="ok-line">✓ Tu es inscrit</span>
                <button className="btn btn-light btn-sm" disabled={busy} onClick={() => run(() => leaveCompetition(c.id), 'Désinscription faite.')}>
                  Me désinscrire
                </button>
              </div>
            ) : canJoin ? (
              <>
                <label className="check">
                  <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
                  <span>J'ai lu le règlement ci-dessous et je l'accepte.</span>
                </label>
                <button
                  className="btn btn-primary btn-block"
                  disabled={!accepted || busy}
                  onClick={() => run(() => joinCompetition(c.id), 'Inscription confirmée. Bonne chance !')}
                >
                  Je m'inscris
                </button>
              </>
            ) : (
              <p className="muted">{full ? 'Le tournoi est complet.' : 'Les inscriptions sont closes.'}</p>
            )}
            <a className="btn btn-whatsapp btn-block" href={whatsappShareUrl(shareText)} target="_blank" rel="noopener">
              Partager le tournoi sur WhatsApp
            </a>
          </>
        )}

        {admin && c.status === 'inscriptions' && (
          <div className="admin-box">
            <button
              className="btn btn-primary btn-block"
              disabled={busy || players.length < 2}
              onClick={() => {
                if (window.confirm(`Lancer le tournoi avec ${players.length} joueurs ? Les inscriptions seront fermées.`))
                  run(() => startCompetition(c.id), 'Tournoi lancé : les matchs du tour 1 sont prêts.');
              }}
            >
              Lancer le tournoi ({players.length} joueur{players.length > 1 ? 's' : ''})
            </button>
          </div>
        )}
        {admin && (c.status === 'inscriptions' || c.status === 'en_cours') && (
          <button
            className="link-btn danger-link"
            disabled={busy}
            onClick={() => {
              if (window.confirm('Annuler ce tournoi ? Les parties en cours continueront en amical.'))
                run(() => cancelCompetition(c.id), 'Tournoi annulé.');
            }}
          >
            Annuler le tournoi
          </button>
        )}
      </section>

      {rounds.size > 0 && (
        <>
          <h2 className="section-title outside">Tableau</h2>
          {[...rounds.entries()].map(([r, list]) => (
            <section key={r} className="card round">
              <h3>{roundTitle(r, list)}</h3>
              {list.map((m) => (
                <MatchLine key={m.id} match={m} uid={uid} admin={admin && c.status === 'en_cours'} onAward={(w) =>
                  run(() => awardMatch(m.id, w), 'Match tranché.')
                } />
              ))}
            </section>
          ))}
        </>
      )}

      <h2 className="section-title outside">Inscrits ({players.length})</h2>
      <section className="card players">
        {players.length === 0 && <p className="muted">Personne pour l'instant. Sois le premier !</p>}
        {players.map((p) => (
          <a key={p.player_id} className="player-chip" href={`#/membre/${p.player_id}`}>
            <Avatar id={p.player_id} name={p.player?.display_name ?? '?'} path={p.player?.avatar_path ?? null} size={28} />
            <span className={p.eliminated_round ? 'out' : ''}>{p.player?.display_name ?? 'Compte supprimé'}</span>
            {p.player_id === c.winner_id && <span>🏆</span>}
          </a>
        ))}
      </section>

      <details className="card reglement">
        <summary>Règlement du tournoi</summary>
        <p className="pre">{c.reglement}</p>
      </details>

      {c.status !== 'inscriptions' && (
        <button className="btn btn-light btn-block" onClick={() => go('/jeux')}>
          Retour aux jeux
        </button>
      )}
    </div>
  );
}

function MatchLine({
  match: m,
  uid,
  admin,
  onAward,
}: {
  match: CompetitionMatch;
  uid: string;
  admin: boolean;
  onAward: (winnerId: string) => void;
}) {
  const name = (ref: CompetitionMatch['a'], id: string | null) =>
    id === uid ? 'Toi' : ref?.display_name ?? (id ? 'Compte supprimé' : '—');
  if (!m.player_b) {
    return (
      <div className="match-line">
        <span>
          <strong>{name(m.a, m.player_a)}</strong> <span className="muted">— qualifié d'office</span>
        </span>
      </div>
    );
  }
  const aWon = m.winner_id && m.winner_id === m.player_a;
  const bWon = m.winner_id && m.winner_id === m.player_b;
  return (
    <div className="match-line">
      <span className={aWon ? 'won' : bWon ? 'lost' : ''}>{name(m.a, m.player_a)}{aWon && ' ✓'}</span>
      <span className="muted small">vs</span>
      <span className={bWon ? 'won' : aWon ? 'lost' : ''}>{name(m.b, m.player_b)}{bWon && ' ✓'}</span>
      {m.game_id && (
        <a className="btn btn-light btn-sm" href={`#/jeux/partie/${m.game_id}`}>
          {m.status === 'a_jouer' ? 'Voir' : 'Partie'}
        </a>
      )}
      {admin && m.status === 'a_jouer' && m.player_a && m.player_b && (
        <span className="award">
          Trancher :
          <button
            className="link-btn"
            onClick={() => window.confirm(`Déclarer ${m.a?.display_name} vainqueur de ce match ?`) && onAward(m.player_a!)}
          >
            {m.a?.display_name}
          </button>
          <button
            className="link-btn"
            onClick={() => window.confirm(`Déclarer ${m.b?.display_name} vainqueur de ce match ?`) && onAward(m.player_b!)}
          >
            {m.b?.display_name}
          </button>
        </span>
      )}
    </div>
  );
}
