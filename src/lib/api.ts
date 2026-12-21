import { supabase } from './supabase';
import { compressImage } from './images';
import type { LudoGame, PlayerRef } from './ludo';
import type {
  Comment,
  Invitation,
  MemberAdmin,
  MemberRole,
  MyInvitation,
  ModerationItem,
  PostCard,
  PostCategory,
  Profile,
  ReportReason,
  Zone,
} from './types';

const PAGE_SIZE = 15;
const AUTHOR_FIELDS = 'id, display_name, kind, avatar_path, service_category, role';
// Colonnes lisibles par les membres (les autres sont réservées à l'admin).
const PROFILE_FIELDS =
  'id, display_name, kind, home_zone_id, role, is_banned, bio, avatar_path, service_category, ' +
  'service_description, service_prices, service_area, contact_phone, created_at';

function check<T>(res: { data: T; error: unknown }): T {
  if (res.error) throw res.error;
  return res.data;
}

async function currentUserId(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const id = data.session?.user.id;
  if (!id) throw new Error('NON_AUTORISE');
  return id;
}

// ------------------------------------------------------------------ profils
export async function fetchProfile(id: string): Promise<Profile | null> {
  return check(await supabase.from('profiles').select(PROFILE_FIELDS).eq('id', id).maybeSingle()) as unknown as Profile | null;
}

export async function fetchZone(id: string): Promise<Zone | null> {
  return check(await supabase.from('zones').select('id, name, slug, level').eq('id', id).maybeSingle()) as Zone | null;
}

export type ProfileUpdate = Partial<
  Pick<
    Profile,
    | 'display_name'
    | 'kind'
    | 'bio'
    | 'avatar_path'
    | 'service_category'
    | 'service_description'
    | 'service_prices'
    | 'service_area'
    | 'contact_phone'
  >
>;

export async function updateMyProfile(fields: ProfileUpdate): Promise<void> {
  const uid = await currentUserId();
  check(await supabase.from('profiles').update(fields).eq('id', uid));
}

export async function uploadAvatar(file: File): Promise<string> {
  const uid = await currentUserId();
  const img = await compressImage(file, 400);
  const path = `${uid}/${crypto.randomUUID()}.${img.ext}`;
  check(
    await supabase.storage.from('photos').upload(path, img.blob, {
      contentType: img.blob.type,
      cacheControl: '31536000',
    }),
  );
  return path;
}

export async function removePhotos(paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  await supabase.storage.from('photos').remove(paths);
}

export async function fetchServices(zoneId: string): Promise<Profile[]> {
  return check(
    await supabase
      .from('profiles')
      .select(PROFILE_FIELDS)
      .eq('home_zone_id', zoneId)
      .eq('kind', 'service')
      .eq('is_banned', false)
      .order('display_name'),
  ) as unknown as Profile[];
}

export async function fetchMembers(): Promise<MemberAdmin[]> {
  return check(await supabase.rpc('admin_members')) as MemberAdmin[];
}

// ------------------------------------------------------------------ fil
export async function fetchFeed(zoneId: string, before?: string): Promise<PostCard[]> {
  let q = supabase
    .from('post_cards')
    .select('*')
    .eq('zone_id', zoneId)
    .order('created_at', { ascending: false })
    .limit(PAGE_SIZE);
  if (before) q = q.lt('created_at', before);
  return check(await q) as PostCard[];
}

export const FEED_PAGE_SIZE = PAGE_SIZE;

export async function fetchPostsByAuthor(authorId: string): Promise<PostCard[]> {
  return check(
    await supabase
      .from('post_cards')
      .select('*')
      .eq('author_id', authorId)
      .order('created_at', { ascending: false })
      .limit(10),
  ) as PostCard[];
}

export async function fetchPost(id: string): Promise<PostCard | null> {
  return check(await supabase.from('post_cards').select('*').eq('id', id).maybeSingle()) as PostCard | null;
}

export type Progress = (message: string) => void;

export async function createPost(
  category: PostCategory,
  body: string,
  files: File[],
  onProgress: Progress = () => {},
): Promise<string> {
  const uid = await currentUserId();
  const uploaded: { path: string; width: number; height: number }[] = [];
  try {
    for (let i = 0; i < files.length; i++) {
      onProgress(files.length > 1 ? `Préparation de la photo ${i + 1}/${files.length}…` : 'Préparation de la photo…');
      const img = await compressImage(files[i]!);
      const path = `${uid}/${crypto.randomUUID()}.${img.ext}`;
      onProgress(files.length > 1 ? `Envoi de la photo ${i + 1}/${files.length}…` : 'Envoi de la photo…');
      check(
        await supabase.storage.from('photos').upload(path, img.blob, {
          contentType: img.blob.type,
          cacheControl: '31536000',
        }),
      );
      uploaded.push({ path, width: img.width, height: img.height });
    }
    onProgress('Publication…');
    const id = check(
      await supabase.rpc('create_post', { p_category: category, p_body: body, p_photos: uploaded }),
    ) as string;
    return id;
  } catch (err) {
    // Rien ne doit rester orphelin dans le stockage si la publication échoue.
    await removePhotos(uploaded.map((u) => u.path)).catch(() => {});
    throw err;
  }
}

export async function updatePost(id: string, body: string, category: PostCategory): Promise<void> {
  check(await supabase.from('posts').update({ body: body.trim() || null, category }).eq('id', id));
}

export async function deletePost(post: PostCard, mine: boolean): Promise<void> {
  if (mine) await removePhotos(post.photos.map((p) => p.path)).catch(() => {});
  check(await supabase.from('posts').delete().eq('id', post.id));
}

export async function toggleLike(postId: string): Promise<{ liked: boolean; like_count: number }> {
  return check(await supabase.rpc('toggle_like', { p_post: postId })) as { liked: boolean; like_count: number };
}

// ------------------------------------------------------------------ commentaires
export async function fetchComments(postId: string): Promise<Comment[]> {
  return check(
    await supabase
      .from('comments')
      .select(`id, post_id, body, status, created_at, author:profiles!comments_author_id_fkey(${AUTHOR_FIELDS})`)
      .eq('post_id', postId)
      .order('created_at', { ascending: true })
      .limit(200),
  ) as unknown as Comment[];
}

export async function addComment(postId: string, body: string): Promise<void> {
  check(await supabase.from('comments').insert({ post_id: postId, body: body.trim() }));
}

export async function deleteComment(id: string): Promise<void> {
  check(await supabase.from('comments').delete().eq('id', id));
}

// ------------------------------------------------------------------ signalements
export type ReportTarget =
  | { post_id: string }
  | { comment_id: string }
  | { profile_id: string }
  | { ludo_message_id: string };

export async function sendReport(target: ReportTarget, reason: ReportReason, details: string): Promise<void> {
  check(await supabase.from('reports').insert({ ...target, reason, details: details.trim() || null }));
}

// ------------------------------------------------------------------ modération
export async function fetchModerationQueue(): Promise<ModerationItem[]> {
  return check(await supabase.rpc('moderation_queue')) as ModerationItem[];
}

export async function moderatePost(id: string, action: 'masquer' | 'retablir'): Promise<void> {
  check(await supabase.rpc('moderate_post', { p_post: id, p_action: action }));
}

export async function moderateComment(id: string, action: 'masquer' | 'retablir'): Promise<void> {
  check(await supabase.rpc('moderate_comment', { p_comment: id, p_action: action }));
}

export async function resolveReport(id: string, status: 'traite' | 'rejete'): Promise<void> {
  check(await supabase.rpc('resolve_report', { p_report: id, p_status: status }));
}

export async function setBanned(profileId: string, banned: boolean): Promise<void> {
  check(await supabase.rpc('set_member_banned', { p_profile: profileId, p_banned: banned }));
}

export async function setRole(profileId: string, role: MemberRole): Promise<void> {
  check(await supabase.rpc('set_member_role', { p_profile: profileId, p_role: role }));
}

export async function resetPassword(profileId: string, password: string): Promise<void> {
  check(await supabase.rpc('admin_reset_password', { p_profile: profileId, p_password: password }));
}

export async function createInvitations(
  count: number,
  maxUses: number,
  note: string,
  validDays: number,
): Promise<Invitation[]> {
  return check(
    await supabase.rpc('admin_create_invitations', {
      p_count: count,
      p_max_uses: maxUses,
      p_note: note,
      p_valid_days: validDays,
    }),
  ) as Invitation[];
}

export async function fetchInvitations(): Promise<Invitation[]> {
  return check(await supabase.rpc('admin_invitations')) as Invitation[];
}

// ------------------------------------------------------------------ parrainage
export async function fetchMyInvitations(): Promise<MyInvitation[]> {
  return check(await supabase.rpc('my_invitations')) as MyInvitation[];
}

export async function fetchInvitesPerMember(zoneId: string): Promise<number> {
  const row = check(
    await supabase.from('zones').select('invites_per_member').eq('id', zoneId).maybeSingle(),
  ) as { invites_per_member: number } | null;
  return row?.invites_per_member ?? 0;
}

export async function setInvitesPerMember(count: number): Promise<void> {
  check(await supabase.rpc('admin_set_invites_per_member', { p_count: count }));
}

export async function revokeInvitation(code: string): Promise<void> {
  check(await supabase.from('invitations').delete().eq('code', code));
}

export async function checkInvitation(code: string): Promise<string | null> {
  return check(await supabase.rpc('check_invitation', { p_code: code })) as string | null;
}

export async function deleteMyAccount(): Promise<void> {
  const uid = await currentUserId();
  const { data } = await supabase.storage.from('photos').list(uid, { limit: 1000 });
  if (data?.length) await removePhotos(data.map((f) => `${uid}/${f.name}`)).catch(() => {});
  check(await supabase.rpc('delete_my_account'));
  await supabase.auth.signOut();
}

// ------------------------------------------------------------------ Ludo
const GAME_FIELDS =
  '*, rouge:profiles!ludo_games_player_rouge_fkey(id, display_name, avatar_path), ' +
  'jaune:profiles!ludo_games_player_jaune_fkey(id, display_name, avatar_path), ' +
  'invited:profiles!ludo_games_invited_id_fkey(id, display_name, avatar_path)';

export interface Neighbor {
  id: string;
  display_name: string;
  avatar_path: string | null;
}

export interface LeaderRow {
  player_id: string;
  display_name: string;
  avatar_path: string | null;
  wins: number;
  games: number;
}

export async function fetchActiveGames(zoneId: string): Promise<LudoGame[]> {
  return check(
    await supabase
      .from('ludo_games')
      .select(GAME_FIELDS)
      .eq('zone_id', zoneId)
      .in('status', ['ouvert', 'en_cours'])
      .order('last_action_at', { ascending: false })
      .limit(100),
  ) as unknown as LudoGame[];
}

export async function fetchMyFinishedGames(uid: string): Promise<LudoGame[]> {
  return check(
    await supabase
      .from('ludo_games')
      .select(GAME_FIELDS)
      .eq('status', 'termine')
      .or(`player_rouge.eq.${uid},player_jaune.eq.${uid}`)
      .order('finished_at', { ascending: false })
      .limit(10),
  ) as unknown as LudoGame[];
}

/** Derniers résultats du quartier (toutes parties terminées). */
export async function fetchZoneResults(zoneId: string): Promise<LudoGame[]> {
  return check(
    await supabase
      .from('ludo_games')
      .select(GAME_FIELDS)
      .eq('zone_id', zoneId)
      .eq('status', 'termine')
      .order('finished_at', { ascending: false })
      .limit(10),
  ) as unknown as LudoGame[];
}

/** Nombre de parties lancées aujourd'hui dans le quartier (hors défis annulés). */
export async function fetchTodayCount(zoneId: string): Promise<number> {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const { count, error } = await supabase
    .from('ludo_games')
    .select('id', { count: 'exact', head: true })
    .eq('zone_id', zoneId)
    .neq('status', 'annule')
    .gte('created_at', start.toISOString());
  if (error) return 0;
  return count ?? 0;
}

export async function fetchGame(id: string): Promise<LudoGame | null> {
  return check(
    await supabase.from('ludo_games').select(GAME_FIELDS).eq('id', id).maybeSingle(),
  ) as unknown as LudoGame | null;
}

/** Nombre de parties qui attendent une action de ma part (mon tour, ou défi reçu). */
export async function fetchLudoAttention(uid: string): Promise<number> {
  const { data, error } = await supabase
    .from('ludo_games')
    .select('status, turn, player_rouge, player_jaune, invited_id')
    .in('status', ['ouvert', 'en_cours'])
    .or(`player_rouge.eq.${uid},player_jaune.eq.${uid},invited_id.eq.${uid}`);
  if (error || !data) return 0;
  return data.filter(
    (g) =>
      (g.status === 'ouvert' && g.invited_id === uid) ||
      (g.status === 'en_cours' &&
        ((g.turn === 'rouge' && g.player_rouge === uid) || (g.turn === 'jaune' && g.player_jaune === uid))),
  ).length;
}

export async function fetchNeighbors(zoneId: string, exceptId: string): Promise<Neighbor[]> {
  return check(
    await supabase
      .from('profiles')
      .select('id, display_name, avatar_path')
      .eq('home_zone_id', zoneId)
      .eq('is_banned', false)
      .neq('id', exceptId)
      .order('display_name')
      .limit(500),
  ) as Neighbor[];
}

export async function ludoCreate(invitedId: string | null, message: string): Promise<string> {
  return check(
    await supabase.rpc('ludo_create', { p_invited: invitedId, p_message: message.trim() || null }),
  ) as string;
}

export async function ludoAccept(id: string): Promise<LudoGame> {
  return check(await supabase.rpc('ludo_accept', { p_game: id })) as LudoGame;
}

export async function ludoCancel(id: string): Promise<void> {
  check(await supabase.rpc('ludo_cancel', { p_game: id }));
}

export async function ludoRoll(id: string): Promise<LudoGame> {
  return check(await supabase.rpc('ludo_roll', { p_game: id })) as LudoGame;
}

export async function ludoMove(id: string, token: number): Promise<LudoGame> {
  return check(await supabase.rpc('ludo_move', { p_game: id, p_token: token })) as LudoGame;
}

export async function ludoResign(id: string): Promise<LudoGame> {
  return check(await supabase.rpc('ludo_resign', { p_game: id })) as LudoGame;
}

export async function ludoClaimForfeit(id: string): Promise<LudoGame> {
  return check(await supabase.rpc('ludo_claim_forfeit', { p_game: id })) as LudoGame;
}

export async function ludoLeaderboard(since: string | null): Promise<LeaderRow[]> {
  return check(await supabase.rpc('ludo_leaderboard', { p_since: since })) as LeaderRow[];
}

// ------------------------------------------------------------------ messagerie de jeu
export interface LudoMessage {
  id: string;
  game_id: string;
  author_id: string;
  body: string;
  status: 'visible' | 'masque';
  created_at: string;
}

export async function fetchLudoMessages(gameId: string, after?: string): Promise<LudoMessage[]> {
  let q = supabase
    .from('ludo_messages')
    .select('id, game_id, author_id, body, status, created_at')
    .eq('game_id', gameId)
    .order('created_at', { ascending: true })
    .limit(200);
  if (after) q = q.gt('created_at', after);
  return check(await q) as LudoMessage[];
}

export async function sendLudoMessage(gameId: string, body: string): Promise<void> {
  check(await supabase.from('ludo_messages').insert({ game_id: gameId, body: body.trim() }));
}

export async function deleteLudoMessage(id: string): Promise<void> {
  check(await supabase.from('ludo_messages').delete().eq('id', id));
}

export async function moderateLudoMessage(id: string, action: 'masquer' | 'retablir'): Promise<void> {
  check(await supabase.rpc('moderate_ludo_message', { p_message: id, p_action: action }));
}

// ------------------------------------------------------------------ tournois
export type CompetitionStatus = 'inscriptions' | 'en_cours' | 'terminee' | 'annulee';

export interface Competition {
  id: string;
  zone_id: string;
  title: string;
  description: string | null;
  prize: string;
  reglement: string;
  contact_phone: string | null;
  max_players: number;
  registration_deadline: string | null;
  status: CompetitionStatus;
  current_round: number;
  winner_id: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  competition_players?: { count: number }[];
  winner?: PlayerRef | null;
}

export interface CompetitionPlayer {
  player_id: string;
  joined_at: string;
  eliminated_round: number | null;
  player: PlayerRef | null;
}

export interface CompetitionMatch {
  id: string;
  round: number;
  player_a: string | null;
  player_b: string | null;
  game_id: string | null;
  winner_id: string | null;
  status: 'a_jouer' | 'terminee';
  a: PlayerRef | null;
  b: PlayerRef | null;
}

const PLAYER_REF = 'id, display_name, avatar_path';

export async function fetchCompetitions(zoneId: string): Promise<Competition[]> {
  return check(
    await supabase
      .from('competitions')
      .select(`*, competition_players(count), winner:profiles!competitions_winner_id_fkey(${PLAYER_REF})`)
      .eq('zone_id', zoneId)
      .order('created_at', { ascending: false })
      .limit(20),
  ) as unknown as Competition[];
}

export async function fetchCompetition(id: string): Promise<{
  competition: Competition | null;
  players: CompetitionPlayer[];
  matches: CompetitionMatch[];
}> {
  const [c, p, m] = await Promise.all([
    supabase
      .from('competitions')
      .select(`*, winner:profiles!competitions_winner_id_fkey(${PLAYER_REF})`)
      .eq('id', id)
      .maybeSingle(),
    supabase
      .from('competition_players')
      .select(`player_id, joined_at, eliminated_round, player:profiles!competition_players_player_id_fkey(${PLAYER_REF})`)
      .eq('competition_id', id)
      .order('joined_at'),
    supabase
      .from('competition_matches')
      .select(
        `id, round, player_a, player_b, game_id, winner_id, status, ` +
          `a:profiles!competition_matches_player_a_fkey(${PLAYER_REF}), b:profiles!competition_matches_player_b_fkey(${PLAYER_REF})`,
      )
      .eq('competition_id', id)
      .order('round')
      .order('created_at'),
  ]);
  return {
    competition: check(c) as unknown as Competition | null,
    players: check(p) as unknown as CompetitionPlayer[],
    matches: check(m) as unknown as CompetitionMatch[],
  };
}

export interface NewCompetition {
  title: string;
  prize: string;
  description: string;
  reglement: string;
  maxPlayers: number;
  deadline: string | null;
  contactPhone: string | null;
}

export async function createCompetition(c: NewCompetition): Promise<string> {
  return check(
    await supabase.rpc('admin_create_competition', {
      p_title: c.title,
      p_prize: c.prize,
      p_description: c.description,
      p_reglement: c.reglement,
      p_max_players: c.maxPlayers,
      p_deadline: c.deadline,
      p_contact_phone: c.contactPhone,
    }),
  ) as string;
}

export async function joinCompetition(id: string): Promise<void> {
  check(await supabase.rpc('competition_join', { p_comp: id }));
}

export async function leaveCompetition(id: string): Promise<void> {
  check(await supabase.rpc('competition_leave', { p_comp: id }));
}

export async function startCompetition(id: string): Promise<void> {
  check(await supabase.rpc('admin_start_competition', { p_comp: id }));
}

export async function cancelCompetition(id: string): Promise<void> {
  check(await supabase.rpc('admin_cancel_competition', { p_comp: id }));
}

export async function awardMatch(matchId: string, winnerId: string): Promise<void> {
  check(await supabase.rpc('admin_award_match', { p_match: matchId, p_winner: winnerId }));
}

// ------------------------------------------------------------------ notifications
export interface AppNotification {
  id: string;
  title: string;
  body: string;
  link: string | null;
  read_at: string | null;
  created_at: string;
}

export async function fetchNotifications(): Promise<AppNotification[]> {
  return check(
    await supabase
      .from('notifications')
      .select('id, title, body, link, read_at, created_at')
      .order('created_at', { ascending: false })
      .limit(60),
  ) as AppNotification[];
}

export async function countUnreadNotifications(): Promise<number> {
  const { count, error } = await supabase
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .is('read_at', null);
  if (error) return 0;
  return count ?? 0;
}

export async function markNotificationsRead(): Promise<void> {
  check(await supabase.from('notifications').update({ read_at: new Date().toISOString() }).is('read_at', null));
}
