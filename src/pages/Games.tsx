import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  fetchActiveGames,
  fetchMyFinishedGames,
  fetchMyInvitations,
  fetchNeighbors,
  ludoAccept,
  ludoCreate,
  ludoLeaderboard,
  type LeaderRow,
  type Neighbor,
} from '../lib/api';
import { useAuth } from '../lib/auth';
import { friendlyError } from '../lib/errors';
import { timeAgo } from '../lib/format';
import { inviteLink, whatsappShareUrl } from '../lib/invite';
import { COLORS, homeCount, myColor, type LudoGame } from '../lib/ludo';
import { go } from '../lib/router';
import { Avatar, Empty, ErrorBox, Modal, Spinner, toast } from '../components/ui';

export function Games() {
  const { profile, zone } = useAuth();
  const uid = profile!.id;
  const zoneName = zone?.name ?? 'Somgandé';
  const [active, setActive] = useState<LudoGame[] | null>(null);
  const [finished, setFinished] = useState<LudoGame[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [freeCode, setFreeCode] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    fetchMyInvitations()
      .then((codes) => setFreeCode(codes.find((c) => c.used_count < c.max_uses)?.code ?? null))
      .catch(() => setFreeCode(null));
  }, []);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [a, f] = await Promise.all([fetchActiveGames(profile!.home_zone_id), fetchMyFinishedGames(uid)]);
      setActive(a);
      setFinished(f);
    } catch (e) {
      setError(friendlyError(e));
    }
  }, [profile, uid]);

  useEffect(() => {
    load();
    const t = window.setInterval(load, 15000);
    return () => window.clearInterval(t);
  }, [load]);

  async function accept(g: LudoGame) {
    try {
      await ludoAccept(g.id);
      go(`/jeux/partie/${g.id}`);
    } catch (e) {
      toast(friendlyError(e));
      load();
    }
  }

  const outsiderText = freeCode
    ? `Je te défie au Ludo sur YIRI, l'appli des habitants de ${zoneName} 🎲\n\n` +
      `Inscris-toi avec ce code : ${freeCode}\n${inviteLink(freeCode)}\n\n` +
      `Ensuite va dans l'onglet Jeux, je t'attends !`
    : '';

  const list = active ?? [];
  const isMyTurn = (g: LudoGame) => g.status === 'en_cours' && g.turn !== null && myColor(g, uid) === g.turn;
  const mineInProgress = list.filter((g) => g.status === 'en_cours' && myColor(g, uid));
  const myTurn = mineInProgress.filter(isMyTurn);
  const theirTurn = mineInProgress.filter((g) => !isMyTurn(g));
  const forMe = list.filter((g) => g.status === 'ouvert' && g.created_by !== uid && (!g.invited_id || g.invited_id === uid));
  const myOpen = list.filter((g) => g.status === 'ouvert' && g.created_by === uid);
  const others = list.filter((g) => g.status === 'en_cours' && !myColor(g, uid)).slice(0, 5);

  return (
    <div className="page">
      <h1 className="page-title">🎲 Ludo de {zoneName}</h1>
      <div className="card games-actions">
        <button className="btn btn-primary btn-block" onClick={() => setCreating(true)}>
          Lancer un défi
        </button>
        {freeCode ? (
          <a className="btn btn-light btn-block" href={whatsappShareUrl(outsiderText)} target="_blank" rel="noopener">
            Défier un ami qui n'est pas encore sur YIRI
          </a>
        ) : (
          freeCode === null && (
            <p className="muted small center">
              Pour défier quelqu'un qui n'est pas inscrit, il te faut un code d'invitation libre.
            </p>
          )
        )}
      </div>

      {error && <ErrorBox message={error} onRetry={load} />}
      {!active && !error && <Spinner />}

      {myTurn.length > 0 && <Section title="À toi de jouer" games={myTurn} uid={uid} highlight />}

      {forMe.length > 0 && (
        <>
          <h2 className="section-title outside">Défis à relever</h2>
          {forMe.map((g) => (
            <div key={g.id} className="card game-row">
              <Avatar id={g.rouge?.id ?? g.created_by} name={g.rouge?.display_name ?? '?'} path={g.rouge?.avatar_path ?? null} />
              <div className="game-info">
                <strong>{g.rouge?.display_name ?? 'Un voisin'}</strong>
                {g.invited_id === uid ? ' te défie' : ' cherche un adversaire'}
                {g.message && <p className="game-message">« {g.message} »</p>}
                <span className="muted small">{timeAgo(g.created_at)}</span>
              </div>
              <button className="btn btn-primary btn-sm" onClick={() => accept(g)}>
                Accepter
              </button>
            </div>
          ))}
        </>
      )}

      {theirTurn.length > 0 && <Section title="En attente de ton adversaire" games={theirTurn} uid={uid} />}
      {myOpen.length > 0 && <Section title="Tes défis lancés" games={myOpen} uid={uid} />}

      {active && list.length === 0 && finished.length === 0 && (
        <Empty>
          <p>Aucune partie pour l'instant. Lance le premier défi du quartier !</p>
        </Empty>
      )}

      <Leaderboard uid={uid} />

      {others.length > 0 && <Section title="Ça joue dans le quartier" games={others} uid={uid} />}
      {finished.length > 0 && <Section title="Tes dernières parties" games={finished} uid={uid} />}

      {creating && <NewChallenge zoneId={profile!.home_zone_id} uid={uid} onClose={() => setCreating(false)} />}
    </div>
  );
}

function Section({ title, games, uid, highlight }: { title: string; games: LudoGame[]; uid: string; highlight?: boolean }) {
  return (
    <>
      <h2 className="section-title outside">{title}</h2>
      {games.map((g) => (
        <GameRow key={g.id} game={g} uid={uid} highlight={highlight} />
      ))}
    </>
  );
}

function GameRow({ game: g, uid, highlight }: { game: LudoGame; uid: string; highlight?: boolean }) {
  const mine = myColor(g, uid);
  const rouge = g.rouge?.display_name ?? 'Compte supprimé';
  const jaune = g.jaune?.display_name ?? (g.status === 'ouvert' ? g.invited?.display_name ?? 'Adversaire à trouver' : 'Compte supprimé');
  let status = '';
  if (g.status === 'ouvert') status = g.invited ? `En attente de ${g.invited.display_name}` : "En attente d'un adversaire";
  else if (g.status === 'en_cours') status = g.turn === mine ? 'À toi de jouer' : `Au tour de ${g.turn === 'rouge' ? rouge : jaune}`;
  else if (g.status === 'termine') status = g.winner === uid ? '🏆 Gagné' : mine ? 'Perdu' : 'Terminée';

  return (
    <a className={`card game-row${highlight ? ' game-row-hot' : ''}`} href={`#/jeux/partie/${g.id}`}>
      <div className="game-vs">
        <span className="dot" style={{ background: COLORS.rouge.fill }} />
        <strong>{mine === 'rouge' ? 'Toi' : rouge}</strong>
        <span className="muted small">{homeCount(g, 'rouge')}/4</span>
        <span className="vs">vs</span>
        <span className="dot" style={{ background: COLORS.jaune.fill }} />
        <strong>{mine === 'jaune' ? 'Toi' : jaune}</strong>
        {g.status !== 'ouvert' && <span className="muted small">{homeCount(g, 'jaune')}/4</span>}
      </div>
      <div className="game-status">
        <span className={g.turn === mine && g.status === 'en_cours' ? 'hot' : 'muted'}>{status}</span>
        <span className="muted small">{timeAgo(g.last_action_at)}</span>
      </div>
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
    setBusy(true);
    setError(null);
    try {
      const id = await ludoCreate(target || null, message);
      onClose();
      go(`/jeux/partie/${id}`);
    } catch (err) {
      setError(friendlyError(err));
      setBusy(false);
    }
  }

  return (
    <Modal title="Lancer un défi" onClose={onClose}>
      <form onSubmit={submit}>
        <label className="field">
          <span>Qui veux-tu défier ?</span>
          <select className="input" value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="">Tout le quartier (le premier qui accepte)</option>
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
            placeholder="Ex. : Qui me bat ce soir ?"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
        </label>
        {error && <p className="form-error">{error}</p>}
        <button className="btn btn-primary btn-block" disabled={busy}>
          {busy ? 'Création…' : 'Lancer le défi'}
        </button>
      </form>
    </Modal>
  );
}
