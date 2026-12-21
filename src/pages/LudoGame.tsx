import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { fetchGame, ludoAccept, ludoCancel, ludoClaimForfeit, ludoCreate, ludoMove, ludoResign, ludoRoll } from '../lib/api';
import { useAuth } from '../lib/auth';
import { friendlyError } from '../lib/errors';
import { timeAgo } from '../lib/format';
import { whatsappShareUrl } from '../lib/invite';
import { COLORS, describeEvent, homeCount, legalTokens, myColor, other, type LudoColor, type LudoGame as Game } from '../lib/ludo';
import { back, go } from '../lib/router';
import { Die, LudoBoard } from '../components/LudoBoard';
import { LudoChat } from '../components/LudoChat';
import { Avatar, Empty, ErrorBox, Spinner, toast } from '../components/ui';

const POLL_MS = 2500;

export function LudoGame({ id }: { id: string }) {
  const { profile } = useAuth();
  const uid = profile!.id;
  const [game, setGame] = useState<Game | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [rolling, setRolling] = useState(false);
  const refs = useRef<Pick<Game, 'rouge' | 'jaune' | 'invited'>>({});

  const keepRefs = useCallback((g: Game): Game => {
    // Les actions renvoient la partie sans les noms des joueurs : on les garde.
    if (g.rouge !== undefined) refs.current = { rouge: g.rouge, jaune: g.jaune, invited: g.invited };
    return { ...refs.current, ...g, rouge: g.rouge ?? refs.current.rouge, jaune: g.jaune ?? refs.current.jaune };
  }, []);

  const load = useCallback(async () => {
    try {
      const g = await fetchGame(id);
      setGame(g ? keepRefs(g) : null);
      setError(null);
    } catch (e) {
      setError(friendlyError(e));
    }
  }, [id, keepRefs]);

  useEffect(() => {
    load();
  }, [load]);

  // Quand un voisin rejoint ma session : petite vibration et message.
  const prevStatus = useRef<string | null>(null);
  useEffect(() => {
    if (!game) return;
    if (prevStatus.current === 'ouvert' && game.status === 'en_cours' && game.created_by === uid) {
      navigator.vibrate?.([120, 60, 120]);
      toast(`${game.jaune?.display_name ?? 'Un voisin'} a rejoint ta session : à vous de jouer !`);
    }
    prevStatus.current = game.status;
  }, [game, uid]);

  const mine = game ? myColor(game, uid) : null;
  const myTurn = !!game && game.status === 'en_cours' && mine !== null && game.turn === mine;

  // Tant qu'on attend l'adversaire (ou qu'on regarde), on rafraîchit toutes les 2,5 s.
  useEffect(() => {
    if (!game || game.status === 'termine' || game.status === 'annule' || myTurn) return;
    const t = window.setInterval(load, POLL_MS);
    return () => window.clearInterval(t);
  }, [game, myTurn, load]);

  const act = useCallback(
    async (fn: () => Promise<Game>) => {
      setBusy(true);
      try {
        const g = keepRefs(await fn());
        setGame(g);
        return g;
      } catch (e) {
        toast(friendlyError(e));
        load();
        return null;
      } finally {
        setBusy(false);
      }
    },
    [keepRefs, load],
  );

  async function roll() {
    if (!game) return;
    setRolling(true);
    const g = await act(() => ludoRoll(game.id));
    window.setTimeout(() => setRolling(false), 350);
    if (!g || !mine) return;
    if (g.last_event?.type === 'passe') {
      toast(`${g.last_event.dice} : aucun pion ne peut bouger, la main passe.`);
      return;
    }
    // Un seul coup possible : on le joue tout seul après un court instant.
    const legal = legalTokens(g, mine);
    if (legal.length === 1) window.setTimeout(() => act(() => ludoMove(g.id, legal[0]!)), 700);
  }

  function pick(token: number) {
    if (!game || busy) return;
    act(() => ludoMove(game.id, token));
  }

  async function accept() {
    if (!game) return;
    await act(() => ludoAccept(game.id));
    load();
  }

  async function cancel() {
    if (!game) return;
    try {
      await ludoCancel(game.id);
      toast('Défi annulé.');
      go('/jeux');
    } catch (e) {
      toast(friendlyError(e));
    }
  }

  async function resign() {
    if (!game || !window.confirm('Abandonner la partie ? Ton adversaire gagnera.')) return;
    await act(() => ludoResign(game.id));
  }

  async function claim() {
    if (!game) return;
    await act(() => ludoClaimForfeit(game.id));
  }

  async function rematch() {
    if (!game || !mine) return;
    const opponentId = mine === 'rouge' ? game.player_jaune : game.player_rouge;
    try {
      const nid = await ludoCreate(opponentId, 'Revanche !');
      go(`/jeux/partie/${nid}`);
    } catch (e) {
      toast(friendlyError(e));
    }
  }

  if (error && game === undefined) return <div className="page"><ErrorBox message={error} onRetry={load} /></div>;
  if (game === undefined) return <div className="page"><Spinner /></div>;
  if (game === null)
    return (
      <div className="page">
        <Empty>
          <p>Cette partie n'existe plus.</p>
          <button className="btn btn-light" onClick={() => go('/jeux')}>
            Retour aux jeux
          </button>
        </Empty>
      </div>
    );

  const names: Record<LudoColor, string> = {
    rouge: game.rouge?.display_name ?? 'Rouge',
    jaune: game.jaune?.display_name ?? game.invited?.display_name ?? 'Jaune',
  };
  const movable = myTurn && game.dice ? legalTokens(game, mine!) : [];
  const opponentIdle =
    game.status === 'en_cours' && mine && game.turn !== mine &&
    Date.now() - new Date(game.last_action_at).getTime() > 24 * 3600 * 1000;
  // Discussion : les deux joueurs, ou le lanceur et la personne défiée tant que le défi attend.
  const participant = [game.player_rouge, game.player_jaune, game.invited_id].includes(uid);
  const canChat =
    participant && game.status !== 'annule' && !(game.status === 'ouvert' && !game.invited_id);
  const shareText =
    `Je t'attends pour une partie de Ludo sur YIRI 🎲\n${window.location.origin}/#/jeux/partie/${game.id}`;

  let banner: ReactNode = null;
  if (game.status === 'ouvert') {
    if (game.created_by === uid) {
      banner = (
        <>
          <p className="waiting-line">
            <span className="waiting-dot" aria-hidden />
            {game.invited
              ? `Défi envoyé à ${game.invited.display_name}. La partie commence dès qu'il accepte.`
              : 'Session ouverte à tout le quartier : en attente d’un adversaire…'}
          </p>
          <p className="muted small">Tu peux quitter cet écran : tu seras prévenu ici et dans l'onglet Jeux.</p>
          <div className="report-actions">
            <a className="btn btn-whatsapp btn-sm" href={whatsappShareUrl(shareText)} target="_blank" rel="noopener">
              Prévenir par WhatsApp
            </a>
            <button className="btn btn-light btn-sm" onClick={cancel}>
              {game.invited ? 'Annuler le défi' : 'Fermer la session'}
            </button>
          </div>
        </>
      );
    } else if (!game.invited_id || game.invited_id === uid) {
      banner = (
        <>
          <p>
            <strong>{names.rouge}</strong> {game.invited_id === uid ? 'te défie' : 'a ouvert une session et attend un adversaire'}.
            {game.message && <> « {game.message} »</>}
          </p>
          <div className="report-actions">
            <button className="btn btn-primary" onClick={accept} disabled={busy}>
              {game.invited_id === uid ? 'Accepter le défi' : 'Rejoindre la session'}
            </button>
            {game.invited_id === uid && (
              <button className="btn btn-light" onClick={cancel}>
                Refuser
              </button>
            )}
          </div>
        </>
      );
    } else {
      banner = <p>Défi réservé à {game.invited?.display_name ?? 'un autre membre'}.</p>;
    }
  } else if (game.status === 'en_cours') {
    if (myTurn) banner = <p className="turn-me">{game.dice ? 'Choisis le pion à avancer.' : 'À toi : lance le dé !'}</p>;
    else if (mine) banner = <p>Au tour de <strong>{names[other(mine)]}</strong>… ({timeAgo(game.last_action_at)})</p>;
    else banner = <p>Tu regardes la partie. Au tour de <strong>{names[game.turn!]}</strong>.</p>;
  } else if (game.status === 'termine') {
    const winnerName = game.winner === game.player_rouge ? names.rouge : names.jaune;
    banner = (
      <>
        <p className="game-over">
          {game.winner === uid ? '🏆 Tu as gagné !' : `${winnerName} a gagné.`}
          {game.end_reason === 'abandon' && ' (abandon)'}
          {game.end_reason === 'forfait' && ' (forfait)'}
        </p>
        {mine && !game.competition_id && (
          <button className="btn btn-primary" onClick={rematch}>
            Revanche
          </button>
        )}
      </>
    );
  } else {
    banner = <p>Ce défi a été annulé.</p>;
  }

  return (
    <div className="page ludo-page">
      <button className="link-btn back-link" onClick={() => back('/jeux')}>
        ← Jeux
      </button>

      <div className="ludo-players">
        {(['rouge', 'jaune'] as LudoColor[]).map((c) => {
          const ref = c === 'rouge' ? game.rouge : game.jaune ?? game.invited;
          const active = game.status === 'en_cours' && game.turn === c;
          return (
            <div key={c} className={`ludo-player${active ? ' active' : ''}`} style={{ borderColor: COLORS[c].fill }}>
              <Avatar id={ref?.id ?? c} name={ref?.display_name ?? '?'} path={ref?.avatar_path ?? null} size={30} />
              <div>
                <strong>{mine === c ? 'Toi' : ref?.display_name ?? 'En attente…'}</strong>
                <div className="small" style={{ color: COLORS[c].fill }}>
                  {COLORS[c].label} · 🏠 {homeCount(game, c)}/4
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {game.competition_id && (
        <a className="card tournament-match" href={`#/jeux/tournoi/${game.competition_id}`}>
          🏆 {game.message ?? 'Match de tournoi'} <span className="muted small">— voir le tableau ›</span>
        </a>
      )}
      <div className="card ludo-banner">{banner}</div>

      <div className="ludo-board-wrap">
        <LudoBoard game={game} movable={movable} mine={mine} onPick={pick} />
      </div>

      {game.status === 'en_cours' && (
        <div className="ludo-controls">
          <Die value={game.dice ?? (game.last_event?.dice ?? null)} rolling={rolling} color={game.turn ? COLORS[game.turn].fill : undefined} />
          {myTurn && !game.dice ? (
            <button className="btn btn-primary roll-btn" onClick={roll} disabled={busy}>
              🎲 Lancer le dé
            </button>
          ) : (
            <p className="muted small event-line">{describeEvent(game.last_event, names, mine)}</p>
          )}
        </div>
      )}
      {game.status === 'en_cours' && myTurn && !game.dice && game.last_event && (
        <p className="muted small center">{describeEvent(game.last_event, names, mine)}</p>
      )}

      {canChat && <LudoChat game={game} uid={uid} names={names} />}

      <details className="card ludo-rules">
        <summary>Règles</summary>
        <ul>
          <li>Il faut un 6 pour sortir un pion de la base.</li>
          <li>On rejoue après un 6, après avoir mangé un pion adverse ou après avoir rentré un pion.</li>
          <li>Arriver sur la case d'un pion adverse le renvoie à sa base, sauf sur les cases étoilées et les cases de départ.</li>
          <li>Pour rentrer à la maison, il faut le nombre exact.</li>
          <li>Le premier qui rentre ses 4 pions gagne. Sans coup joué pendant 24 h, l'autre joueur peut réclamer la victoire.</li>
        </ul>
      </details>

      {game.status === 'en_cours' && mine && (
        <div className="report-actions center-actions">
          {opponentIdle && (
            <button className="btn btn-primary btn-sm" onClick={claim} disabled={busy}>
              Réclamer la victoire
            </button>
          )}
          <button className="btn btn-light btn-sm" onClick={resign} disabled={busy}>
            Abandonner
          </button>
        </div>
      )}
    </div>
  );
}
