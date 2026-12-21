import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  fetchActiveGames,
  fetchCompetitions,
  fetchMyFinishedGames,
  fetchMyInvitations,
  fetchNeighbors,
  fetchTodayCount,
  fetchZoneResults,
  ludoAccept,
  ludoCancel,
  ludoCreate,
  ludoLeaderboard,
  type Competition,
  type LeaderRow,
  type Neighbor,
} from '../lib/api';
import { isAdmin, useAuth } from '../lib/auth';
import { friendlyError } from '../lib/errors';
import { timeAgo } from '../lib/format';
import { inviteLink, whatsappShareUrl } from '../lib/invite';
import { COLORS, homeCount, myColor, type LudoGame } from '../lib/ludo';
import { go } from '../lib/router';
import { Avatar, ErrorBox, Modal, Spinner, toast } from '../components/ui';

const REFRESH_MS = 5000;
/** Une session ouverte depuis plus longtemps n'est plus proposée aux autres. */
const OPEN_MAX_AGE_MS = 6 * 3600 * 1000;

/** Tableau de bord des rencontres : lancer une session, rejoindre celle d'un voisin, suivre le quartier. */
export function Games() {
  const { profile, zone } = useAuth();
  const uid = profile!.id;
  const zoneId = profile!.home_zone_id;
  const zoneName = zone?.name ?? 'Somgandé';
  const [active, setActive] = useState<LudoGame[] | null>(null);
  const [results, setResults] = useState<LudoGame[]>([]);
  const [mineFinished, setMineFinished] = useState<LudoGame[]>([]);
  const [today, setToday] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [launching, setLaunching] = useState(false);
  const [joining, setJoining] = useState<string | null>(null);
  const [freeCode, setFreeCode] = useState<string | null | undefined>(undefined);
  const [competitions, setCompetitions] = useState<Competition[]>([]);

  useEffect(() => {
    fetchMyInvitations()
      .then((codes) => setFreeCode(codes.find((c) => c.used_count < c.max_uses)?.code ?? null))
      .catch(() => setFreeCode(null));
  }, []);

  const load = useCallback(async () => {
    try {
      const [a, r, m, t] = await Promise.all([
        fetchActiveGames(zoneId),
        fetchZoneResults(zoneId),
        fetchMyFinishedGames(uid),
        fetchTodayCount(zoneId),
      ]);
      fetchCompetitions(zoneId)
        .then(setCompetitions)
        .catch(() => setCompetitions([]));
      setActive(a);
      setResults(r);
      setMineFinished(m);
      setToday(t);
      setError(null);
    } catch (e) {
      setError(friendlyError(e));
    }
  }, [zoneId, uid]);

  // Rafraîchi toutes les 5 s tant que l'écran est affiché.
  useEffect(() => {
    load();
    const t = window.setInterval(() => {
      if (document.visibilityState === 'visible') load();
    }, REFRESH_MS);
    return () => window.clearInterval(t);
  }, [load]);

  async function launch() {
    setLaunching(true);
    try {
      const id = await ludoCreate(null, '');
      go(`/jeux/partie/${id}`);
    } catch (e) {
      toast(friendlyError(e));
      setLaunching(false);
    }
  }

  async function join(g: LudoGame) {
    setJoining(g.id);
    try {
      await ludoAccept(g.id);
      go(`/jeux/partie/${g.id}`);
    } catch (e) {
      const msg = friendlyError(e);
      toast(msg.includes("n'est plus disponible") ? "Trop tard : quelqu'un a déjà rejoint cette session." : msg);
      setJoining(null);
      load();
    }
  }

  async function cancel(g: LudoGame) {
    try {
      await ludoCancel(g.id);
      toast('Session fermée.');
      load();
    } catch (e) {
      toast(friendlyError(e));
    }
  }

  const list = active ?? [];
  const now = Date.now();
  const isMyTurn = (g: LudoGame) => g.status === 'en_cours' && g.turn !== null && myColor(g, uid) === g.turn;
  const myTurn = list.filter(isMyTurn);
  const directForMe = list.filter((g) => g.status === 'ouvert' && g.invited_id === uid);
  const myOpen = list.filter((g) => g.status === 'ouvert' && g.created_by === uid);
  const openSessions = list.filter(
    (g) =>
      g.status === 'ouvert' &&
      g.created_by !== uid &&
      !g.invited_id &&
      now - new Date(g.created_at).getTime() < OPEN_MAX_AGE_MS,
  );
  const inProgress = list.filter((g) => g.status === 'en_cours' && !isMyTurn(g));
  const allInProgress = list.filter((g) => g.status === 'en_cours').length;

  const outsiderText = freeCode
    ? `Je te défie au Ludo sur YIRI, l'appli des habitants de ${zoneName} 🎲\n\n` +
      `Inscris-toi avec ce code : ${freeCode}\n${inviteLink(freeCode)}\n\n` +
      `Ensuite va dans l'onglet Jeux, je t'attends !`
    : '';

  return (
    <div className="page">
      <h1 className="page-title">🎲 Ludo de {zoneName}</h1>

      <Tournaments list={competitions} admin={isAdmin(profile)} />

      <section className="card launch-card">
        <button className="btn btn-primary btn-block launch-btn" onClick={launch} disabled={launching || myOpen.length > 0}>
          {launching ? 'Ouverture…' : '▶ Lancer une session'}
        </button>
        <p className="muted small center">
          {myOpen.length > 0
            ? 'Ta session est ouverte : le premier voisin disponible va te rejoindre.'
            : 'Ta session apparaît chez tous les voisins ; le premier qui la rejoint joue contre toi.'}
        </p>
        <div className="launch-secondary">
          <button className="btn btn-light btn-sm" onClick={() => setCreating(true)}>
            Défier un voisin précis
          </button>
          {freeCode && (
            <a className="btn btn-light btn-sm" href={whatsappShareUrl(outsiderText)} target="_blank" rel="noopener">
              Inviter un ami pas encore inscrit
            </a>
          )}
        </div>
      </section>

      <div className="stats-row">
        <Stat n={openSessions.length} label={openSessions.length > 1 ? 'sessions ouvertes' : 'session ouverte'} />
        <Stat n={allInProgress} label={allInProgress > 1 ? 'parties en cours' : 'partie en cours'} />
        <Stat n={today} label="aujourd'hui" />
      </div>

      {error && <ErrorBox message={error} onRetry={load} />}
      {!active && !error && <Spinner />}

      {myTurn.length > 0 && (
        <>
          <h2 className="section-title outside">⏰ À toi de jouer</h2>
          {myTurn.map((g) => (
            <MatchRow key={g.id} game={g} uid={uid} hot />
          ))}
        </>
      )}

      {directForMe.length > 0 && (
        <>
          <h2 className="section-title outside">Défis pour toi</h2>
          {directForMe.map((g) => (
            <SessionCard key={g.id} game={g} label="te défie" action="Accepter" busy={joining === g.id} onJoin={() => join(g)} />
          ))}
        </>
      )}

      <h2 className="section-title outside">Sessions ouvertes</h2>
      {myOpen.map((g) => (
        <div key={g.id} className="card session-card mine">
          <span className="waiting-dot" aria-hidden />
          <div className="session-info">
            <strong>Ta session</strong>
            <span className="muted small">
              {g.invited ? `réservée à ${g.invited.display_name}` : 'en attente d’un adversaire'} · {timeAgo(g.created_at)}
            </span>
          </div>
          <a className="btn btn-light btn-sm" href={`#/jeux/partie/${g.id}`}>
            Ouvrir
          </a>
          <button className="btn btn-light btn-sm" onClick={() => cancel(g)}>
            Fermer
          </button>
        </div>
      ))}
      {openSessions.map((g) => (
        <SessionCard key={g.id} game={g} label="attend un adversaire" busy={joining === g.id} onJoin={() => join(g)} />
      ))}
      {active && openSessions.length === 0 && myOpen.length === 0 && (
        <p className="muted center empty-line">Aucune session ouverte pour l'instant. Lance la tienne !</p>
      )}

      {inProgress.length > 0 && (
        <>
          <h2 className="section-title outside">Rencontres en cours</h2>
          {inProgress.map((g) => (
            <MatchRow key={g.id} game={g} uid={uid} />
          ))}
        </>
      )}

      {results.length > 0 && (
        <>
          <h2 className="section-title outside">Derniers résultats</h2>
          <div className="card results">
            {results.map((g) => (
              <ResultLine key={g.id} game={g} uid={uid} />
            ))}
          </div>
        </>
      )}

      <Leaderboard uid={uid} />

      {mineFinished.length > 0 && (
        <>
          <h2 className="section-title outside">Tes dernières parties</h2>
          <div className="card results">
            {mineFinished.map((g) => (
              <ResultLine key={g.id} game={g} uid={uid} />
            ))}
          </div>
        </>
      )}

      {creating && <NewChallenge zoneId={zoneId} uid={uid} onClose={() => setCreating(false)} />}
    </div>
  );
}

function Tournaments({ list, admin }: { list: Competition[]; admin: boolean }) {
  const live = list.filter((c) => c.status === 'inscriptions' || c.status === 'en_cours');
  const past = list.filter((c) => c.status === 'terminee').slice(0, 3);
  if (live.length === 0 && past.length === 0 && !admin) return null;
  return (
    <>
      {live.map((c) => {
        const n = c.competition_players?.[0]?.count ?? 0;
        return (
          <a key={c.id} className="card tournament-banner" href={`#/jeux/tournoi/${c.id}`}>
            <div className="tb-top">
              <span className="tb-icon">🏆</span>
              <div>
                <strong>{c.title}</strong>
                <div className="small">🎁 {c.prize}</div>
              </div>
            </div>
            <div className="tb-bottom">
              <span>
                {c.status === 'inscriptions' ? `Inscriptions ouvertes · ${n}/${c.max_players}` : `En cours · tour ${c.current_round}`}
              </span>
              <span className="tb-cta">{c.status === 'inscriptions' ? "S'inscrire ›" : 'Voir le tableau ›'}</span>
            </div>
          </a>
        );
      })}
      {past.map((c) => (
        <a key={c.id} className="card tournament-past" href={`#/jeux/tournoi/${c.id}`}>
          🏆 <strong>{c.title}</strong> — gagné par {c.winner?.display_name ?? '—'}
        </a>
      ))}
      {admin && (
        <a className="btn btn-light btn-block create-tournament" href="#/jeux/tournoi/nouveau">
          ＋ Créer un tournoi
        </a>
      )}
    </>
  );
}

function Stat({ n, label }: { n: number; label: string }) {
  return (
    <div className="stat">
      <strong>{n}</strong>
      <span>{label}</span>
    </div>
  );
}

function SessionCard({
  game: g,
  label,
  action = 'Rejoindre',
  busy,
  onJoin,
}: {
  game: LudoGame;
  label: string;
  action?: string;
  busy: boolean;
  onJoin: () => void;
}) {
  return (
    <div className="card session-card">
      <a href={`#/membre/${g.created_by}`}>
        <Avatar id={g.created_by} name={g.rouge?.display_name ?? '?'} path={g.rouge?.avatar_path ?? null} size={44} />
      </a>
      <div className="session-info">
        <span>
          <strong>{g.rouge?.display_name ?? 'Un voisin'}</strong> {label}
        </span>
        {g.message && <span className="game-message">« {g.message} »</span>}
        <span className="muted small">depuis {timeAgo(g.created_at).replace('il y a ', '')}</span>
      </div>
      <button className="btn btn-primary" onClick={onJoin} disabled={busy}>
        {busy ? '…' : action}
      </button>
    </div>
  );
}

function MatchRow({ game: g, uid, hot }: { game: LudoGame; uid: string; hot?: boolean }) {
  const mine = myColor(g, uid);
  const rouge = mine === 'rouge' ? 'Toi' : g.rouge?.display_name ?? 'Compte supprimé';
  const jaune = mine === 'jaune' ? 'Toi' : g.jaune?.display_name ?? 'Compte supprimé';
  const turnName = g.turn === 'rouge' ? rouge : jaune;
  return (
    <a className={`card match-row${hot ? ' hot' : ''}`} href={`#/jeux/partie/${g.id}`}>
      <div className="match-side">
        <span className="dot" style={{ background: COLORS.rouge.fill }} />
        <span className="match-name">{rouge}</span>
      </div>
      <div className="match-score">
        <strong>
          {homeCount(g, 'rouge')} – {homeCount(g, 'jaune')}
        </strong>
        <span className="muted small">{hot ? 'à toi !' : mine ? `tour de ${turnName}` : 'regarder'}</span>
      </div>
      <div className="match-side right">
        <span className="match-name">{jaune}</span>
        <span className="dot" style={{ background: COLORS.jaune.fill }} />
      </div>
    </a>
  );
}

function ResultLine({ game: g, uid }: { game: LudoGame; uid: string }) {
  const rougeWon = g.winner === g.player_rouge;
  const name = (ref: LudoGame['rouge'], id: string | null) => (id === uid ? 'Toi' : ref?.display_name ?? 'Compte supprimé');
  const winner = rougeWon ? name(g.rouge, g.player_rouge) : name(g.jaune, g.player_jaune);
  const loser = rougeWon ? name(g.jaune, g.player_jaune) : name(g.rouge, g.player_rouge);
  const score = rougeWon
    ? `${homeCount(g, 'rouge')}–${homeCount(g, 'jaune')}`
    : `${homeCount(g, 'jaune')}–${homeCount(g, 'rouge')}`;
  return (
    <a className="result-line" href={`#/jeux/partie/${g.id}`}>
      <span>
        🏆 <strong>{winner}</strong> {winner === 'Toi' ? 'bats' : 'bat'} {loser}
        {g.end_reason === 'abandon' && <span className="muted"> (abandon)</span>}
        {g.end_reason === 'forfait' && <span className="muted"> (forfait)</span>}
      </span>
      <span className="muted small">
        {score} · {g.finished_at ? timeAgo(g.finished_at) : ''}
      </span>
    </a>
  );
}

function Leaderboard({ uid }: { uid: string }) {
  const [period, setPeriod] = useState<'mois' | 'tout'>('mois');
  const [rows, setRows] = useState<LeaderRow[] | null>(null);

  useEffect(() => {
    const start = new Date();
    start.setDate(1);
    start.setHours(0, 0, 0, 0);
    setRows(null);
    ludoLeaderboard(period === 'mois' ? start.toISOString() : null)
      .then(setRows)
      .catch(() => setRows([]));
  }, [period]);

  const medals = ['🥇', '🥈', '🥉'];
  return (
    <section className="card leaderboard">
      <div className="leaderboard-head">
        <h2 className="section-title">Classement</h2>
        <div className="segmented small-seg">
          <button className={period === 'mois' ? 'selected' : ''} onClick={() => setPeriod('mois')}>
            Ce mois
          </button>
          <button className={period === 'tout' ? 'selected' : ''} onClick={() => setPeriod('tout')}>
            Depuis le début
          </button>
        </div>
      </div>
      {!rows && <Spinner />}
      {rows && rows.length === 0 && <p className="muted">Pas encore de partie terminée sur cette période.</p>}
      {rows?.slice(0, 10).map((r, i) => (
        <a key={r.player_id} className={`leader-row${r.player_id === uid ? ' me' : ''}`} href={`#/membre/${r.player_id}`}>
          <span className="rank">{medals[i] ?? i + 1}</span>
          <Avatar id={r.player_id} name={r.display_name} path={r.avatar_path} size={32} />
          <span className="leader-name">{r.display_name}</span>
          <span className="leader-score">
            <strong>{r.wins}</strong> victoire{r.wins > 1 ? 's' : ''}
            <span className="muted small"> / {r.games}</span>
          </span>
        </a>
      ))}
      <p className="muted small">Une partie abandonnée avant 20 coups ne compte pas.</p>
    </section>
  );
}

function NewChallenge({ zoneId, uid, onClose }: { zoneId: string; uid: string; onClose: () => void }) {
  const [neighbors, setNeighbors] = useState<Neighbor[] | null>(null);
  const [target, setTarget] = useState<string>('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchNeighbors(zoneId, uid)
      .then(setNeighbors)
      .catch(() => setNeighbors([]));
  }, [zoneId, uid]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!target) {
      setError('Choisis le voisin à défier.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const id = await ludoCreate(target, message);
      onClose();
      go(`/jeux/partie/${id}`);
    } catch (err) {
      setError(friendlyError(err));
      setBusy(false);
    }
  }

  return (
    <Modal title="Défier un voisin précis" onClose={onClose}>
      <form onSubmit={submit}>
        <label className="field">
          <span>Qui veux-tu défier ?</span>
          <select className="input" value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="">Choisir…</option>
            {neighbors?.map((n) => (
              <option key={n.id} value={n.id}>
                {n.display_name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Un petit mot (facultatif)</span>
          <input
            className="input"
            maxLength={140}
            placeholder="Ex. : Revanche de samedi ?"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
        </label>
        {error && <p className="form-error">{error}</p>}
        <button className="btn btn-primary btn-block" disabled={busy}>
          {busy ? 'Envoi…' : 'Envoyer le défi'}
        </button>
      </form>
    </Modal>
  );
}
