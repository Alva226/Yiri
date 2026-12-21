import { useCallback, useEffect, useState } from 'react';
import { useAuth, isModerator } from './lib/auth';
import { countUnreadNotifications, fetchLudoAttention } from './lib/api';
import { isConfigured } from './lib/supabase';
import { useRoute } from './lib/router';
import { Login, Signup, Welcome } from './pages/Auth';
import { Feed } from './pages/Feed';
import { Composer } from './pages/Composer';
import { PostPage } from './pages/PostPage';
import { Directory } from './pages/Directory';
import { MemberPage } from './pages/MemberPage';
import { MyProfile } from './pages/MyProfile';
import { Moderation } from './pages/Moderation';
import { Legal } from './pages/Legal';
import { Invite } from './pages/Invite';
import { Games } from './pages/Games';
import { LudoGame } from './pages/LudoGame';
import { Tournament } from './pages/Tournament';
import { TournamentNew } from './pages/TournamentNew';
import { Notifications } from './pages/Notifications';
import { Spinner, ToastHost, useOnline } from './components/ui';

export default function App() {
  return (
    <>
      <Routes />
      <ToastHost />
    </>
  );
}

function Routes() {
  const route = useRoute();
  const { loading, session, profile, zone, blocked, signOut } = useAuth();
  const online = useOnline();
  const [page, param, param2] = route;
  const attention = useLudoAttention(profile?.id ?? null, route.join('/'));
  const [unread, refreshUnread] = useUnread(profile?.id ?? null, route.join('/'));

  if (!isConfigured) {
    return (
      <div className="auth-page">
        <div className="logo-big">YIRI</div>
        <div className="card auth-card">
          <p>Configuration manquante : VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY ne sont pas définis.</p>
        </div>
      </div>
    );
  }

  if (page === 'charte' || page === 'confidentialite') return <Legal kind={page} />;
  if (loading) return <div className="auth-page"><div className="logo-big">YIRI</div><Spinner /></div>;

  if (!session) {
    if (page === 'connexion') return <Login />;
    if (page === 'inscription') return <Signup />;
    return <Welcome />;
  }

  if (blocked || !profile) {
    return (
      <div className="auth-page">
        <div className="logo-big">YIRI</div>
        <div className="card auth-card">
          {blocked ? (
            <p>Ton compte est suspendu. Si tu penses qu'il s'agit d'une erreur, contacte l'administrateur de YIRI.</p>
          ) : (
            <p>Impossible de charger ton profil. Vérifie ta connexion.</p>
          )}
          <button className="btn btn-light btn-block" onClick={signOut}>
            Se déconnecter
          </button>
        </div>
      </div>
    );
  }

  let content;
  switch (page) {
    case undefined:
    case 'connexion':
    case 'inscription':
      content = <Feed />;
      break;
    case 'publier':
      content = <Composer />;
      break;
    case 'publication':
      content = param ? <PostPage key={param} id={param} /> : <Feed />;
      break;
    case 'annuaire':
      content = <Directory />;
      break;
    case 'membre':
      content = param ? <MemberPage key={param} id={param} /> : <Directory />;
      break;
    case 'moi':
      content = <MyProfile />;
      break;
    case 'inviter':
      content = <Invite />;
      break;
    case 'jeux':
      if (param === 'partie' && param2) content = <LudoGame key={param2} id={param2} />;
      else if (param === 'tournoi' && param2 === 'nouveau') content = <TournamentNew />;
      else if (param === 'tournoi' && param2) content = <Tournament key={param2} id={param2} />;
      else content = <Games />;
      break;
    case 'notifications':
      content = <Notifications onRead={refreshUnread} />;
      break;
    case 'moderation':
      content = isModerator(profile) ? <Moderation /> : <Feed />;
      break;
    default:
      content = <Feed />;
  }

  const current = page ?? '';
  const tab = (name: string, href: string, icon: string, label: string, badge = 0) => (
    <a className={`nav-item${current === name ? ' active' : ''}`} href={href}>
      <span className="nav-icon" aria-hidden>
        {icon}
        {badge > 0 && <span className="nav-badge">{badge}</span>}
      </span>
      <span>{label}</span>
    </a>
  );

  return (
    <div className="shell">
      <header className="topbar">
        <a href="#/" className="topbar-logo">
          YIRI
        </a>
        <span className="topbar-right">
          <span className="topbar-zone">📍 {zone?.name ?? 'Somgandé'}</span>
          <a className="bell" href="#/notifications" aria-label={`Notifications${unread ? ` (${unread} non lues)` : ''}`}>
            🔔
            {unread > 0 && <span className="nav-badge">{unread > 9 ? '9+' : unread}</span>}
          </a>
        </span>
      </header>
      {!online && <div className="offline-bar">Hors connexion</div>}
      <main>{content}</main>
      <nav className="bottom-nav">
        {tab('', '#/', '🏠', 'Fil')}
        {tab('annuaire', '#/annuaire', '🧰', 'Annuaire')}
        {tab('jeux', '#/jeux', '🎲', 'Jeux', attention)}
        {tab('moi', '#/moi', '👤', 'Profil')}
        {isModerator(profile) && tab('moderation', '#/moderation', '🛡️', 'Modération')}
      </nav>
    </div>
  );
}

/** Nombre de parties où c'est à moi de jouer (ou de répondre à un défi). */
function useLudoAttention(uid: string | null, routeKey: string): number {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!uid) return;
    let alive = true;
    const refresh = () => fetchLudoAttention(uid).then((n) => alive && setCount(n));
    refresh();
    const t = window.setInterval(refresh, 30000);
    return () => {
      alive = false;
      window.clearInterval(t);
    };
  }, [uid, routeKey]);
  return count;
}

/** Nombre de notifications non lues, rafraîchi toutes les 30 s et à chaque changement d'écran. */
function useUnread(uid: string | null, routeKey: string): [number, () => void] {
  const [count, setCount] = useState(0);
  const refresh = useCallback(() => {
    if (uid) countUnreadNotifications().then(setCount);
  }, [uid]);
  useEffect(() => {
    if (!uid) return;
    refresh();
    const t = window.setInterval(refresh, 30000);
    return () => window.clearInterval(t);
  }, [uid, routeKey, refresh]);
  return [count, refresh];
}
