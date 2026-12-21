-- =====================================================================
-- YIRI — migration 0003 : Ludo entre voisins (sans argent)
-- Le serveur tire le dé et applique les règles : un joueur ne peut ni
-- choisir son dé, ni jouer un coup interdit, ni jouer à la place de l'autre.
-- Plateau classique de 52 cases ; Rouge part de la case 0, Jaune de la 26.
-- Position relative d'un pion : -1 = à la base, 0..50 = parcours,
-- 51..55 = couloir de la maison, 56 = arrivé.
-- À exécuter une fois dans Supabase > SQL Editor, APRÈS 0002.
-- =====================================================================

create type public.ludo_status as enum ('ouvert', 'en_cours', 'termine', 'annule');
create type public.ludo_color as enum ('rouge', 'jaune');

create table public.ludo_games (
  id uuid primary key default gen_random_uuid(),
  zone_id uuid not null references public.zones(id),
  created_by uuid not null references public.profiles(id) on delete cascade,
  invited_id uuid references public.profiles(id) on delete cascade,
  message text check (char_length(message) <= 140),
  status public.ludo_status not null default 'ouvert',
  player_rouge uuid references public.profiles(id) on delete set null,
  player_jaune uuid references public.profiles(id) on delete set null,
  turn public.ludo_color,
  dice smallint check (dice between 1 and 6),
  tokens jsonb not null default '{"rouge":[-1,-1,-1,-1],"jaune":[-1,-1,-1,-1]}'::jsonb,
  last_event jsonb,
  moves int not null default 0,
  winner uuid references public.profiles(id) on delete set null,
  end_reason text check (end_reason in ('victoire', 'abandon', 'forfait')),
  created_at timestamptz not null default now(),
  started_at timestamptz,
  last_action_at timestamptz not null default now(),
  finished_at timestamptz
);
create index ludo_games_zone_idx on public.ludo_games (zone_id, status, last_action_at desc);
create index ludo_games_rouge_idx on public.ludo_games (player_rouge, status);
create index ludo_games_jaune_idx on public.ludo_games (player_jaune, status);

-- ---------------------------------------------------------------------
-- Règles (fonctions pures)
-- ---------------------------------------------------------------------
create or replace function public.ludo_other(p_color public.ludo_color) returns public.ludo_color
language sql immutable set search_path = '' as $$
  select case when p_color = 'rouge' then 'jaune'::public.ludo_color else 'rouge'::public.ludo_color end
$$;

create or replace function public.ludo_offset(p_color public.ludo_color) returns int
language sql immutable set search_path = '' as $$
  select case when p_color = 'rouge' then 0 else 26 end
$$;

-- Cases protégées : les 4 cases de départ et les 4 étoiles.
create or replace function public.ludo_is_safe(p_square int) returns boolean
language sql immutable set search_path = '' as $$
  select p_square = any (array[0, 8, 13, 21, 26, 34, 39, 47])
$$;

create or replace function public.ludo_can_move(p_pos int, p_dice int) returns boolean
language sql immutable set search_path = '' as $$
  select case
    when p_pos = -1 then p_dice = 6
    when p_pos between 0 and 55 then p_pos + p_dice <= 56
    else false
  end
$$;

create or replace function public.ludo_legal_tokens(p_tokens jsonb, p_color public.ludo_color, p_dice int)
returns int[]
language sql immutable set search_path = '' as $$
  select coalesce(array_agg(i order by i), '{}')
  from generate_series(0, 3) as i
  where public.ludo_can_move((p_tokens -> p_color::text ->> i)::int, p_dice)
$$;

-- Applique un coup supposé légal ; renvoie les pions, le nombre de prises
-- et si le pion vient d'arriver.
create or replace function public.ludo_apply(p_tokens jsonb, p_color public.ludo_color, p_token int, p_dice int)
returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  v_tokens jsonb := p_tokens;
  v_other public.ludo_color := public.ludo_other(p_color);
  v_pos int := (p_tokens -> p_color::text ->> p_token)::int;
  v_new int;
  v_square int;
  v_opp int;
  v_captured int := 0;
  i int;
begin
  v_new := case when v_pos = -1 then 0 else v_pos + p_dice end;
  v_tokens := jsonb_set(v_tokens, array[p_color::text, p_token::text], to_jsonb(v_new));

  if v_new <= 50 then
    v_square := (public.ludo_offset(p_color) + v_new) % 52;
    if not public.ludo_is_safe(v_square) then
      for i in 0..3 loop
        v_opp := (v_tokens -> v_other::text ->> i)::int;
        if v_opp between 0 and 50 and (public.ludo_offset(v_other) + v_opp) % 52 = v_square then
          v_tokens := jsonb_set(v_tokens, array[v_other::text, i::text], to_jsonb(-1));
          v_captured := v_captured + 1;
        end if;
      end loop;
    end if;
  end if;

  return jsonb_build_object('tokens', v_tokens, 'captured', v_captured, 'home', v_new = 56);
end $$;

-- Dé tiré par le serveur (tirage sans biais à partir d'octets aléatoires).
create or replace function public.ludo_random_die() returns int
language plpgsql volatile set search_path = '' as $$
declare
  b int;
begin
  loop
    b := get_byte(extensions.gen_random_bytes(1), 0);
    exit when b < 252;
  end loop;
  return (b % 6) + 1;
end $$;

-- Couleur du joueur connecté dans une partie (null s'il n'y joue pas).
create or replace function public.ludo_my_color(p_game public.ludo_games) returns public.ludo_color
language sql stable set search_path = '' as $$
  select case
    when p_game.player_rouge = auth.uid() then 'rouge'::public.ludo_color
    when p_game.player_jaune = auth.uid() then 'jaune'::public.ludo_color
  end
$$;

create or replace function public.ludo_player_of(p_game public.ludo_games, p_color public.ludo_color) returns uuid
language sql immutable set search_path = '' as $$
  select case when p_color = 'rouge' then p_game.player_rouge else p_game.player_jaune end
$$;

-- ---------------------------------------------------------------------
-- Actions des joueurs
-- ---------------------------------------------------------------------

-- Lancer un défi : ouvert à tout le quartier, ou adressé à un voisin.
create or replace function public.ludo_create(p_invited uuid default null, p_message text default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_zone uuid;
  v_id uuid;
begin
  if not public.is_member() then
    raise exception 'NON_AUTORISE';
  end if;
  select home_zone_id into v_zone from public.profiles where id = v_uid;

  if p_invited is not null then
    if p_invited = v_uid or not exists (
      select 1 from public.profiles p
      where p.id = p_invited and p.home_zone_id = v_zone and not p.is_banned) then
      raise exception 'ADVERSAIRE_INVALIDE';
    end if;
  end if;

  if (select count(*) from public.ludo_games g
      where g.created_by = v_uid and g.status in ('ouvert', 'en_cours')) >= 5 then
    raise exception 'TROP_DE_PARTIES';
  end if;

  insert into public.ludo_games (zone_id, created_by, invited_id, message, player_rouge)
  values (v_zone, v_uid, p_invited, nullif(btrim(coalesce(p_message, '')), ''), v_uid)
  returning id into v_id;
  return v_id;
end $$;

-- Accepter un défi : la partie commence, le premier joueur est tiré au sort.
create or replace function public.ludo_accept(p_game uuid) returns public.ludo_games
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  g public.ludo_games;
  v_first public.ludo_color;
begin
  if not public.is_member() then
    raise exception 'NON_AUTORISE';
  end if;
  select * into g from public.ludo_games where id = p_game for update;
  if not found or g.status <> 'ouvert' then
    raise exception 'DEFI_INDISPONIBLE';
  end if;
  if g.created_by = v_uid
     or (g.invited_id is not null and g.invited_id <> v_uid)
     or g.zone_id <> (select home_zone_id from public.profiles where id = v_uid)
     or exists (select 1 from public.profiles p where p.id = g.created_by and p.is_banned) then
    raise exception 'DEFI_INDISPONIBLE';
  end if;

  v_first := case when public.ludo_random_die() <= 3 then 'rouge' else 'jaune' end;
  update public.ludo_games set
    player_jaune = v_uid,
    status = 'en_cours',
    turn = v_first,
    started_at = now(),
    last_action_at = now(),
    last_event = jsonb_build_object('type', 'debut', 'color', v_first)
  where id = p_game
  returning * into g;
  return g;
end $$;

-- Annuler son défi ou refuser un défi reçu (tant qu'il n'a pas commencé).
create or replace function public.ludo_cancel(p_game uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.ludo_games set status = 'annule', finished_at = now()
  where id = p_game and status = 'ouvert'
    and (created_by = auth.uid() or invited_id = auth.uid());
  if not found then
    raise exception 'DEFI_INDISPONIBLE';
  end if;
end $$;

-- Lancer le dé. Sans coup possible, la main passe automatiquement.
create or replace function public.ludo_roll(p_game uuid) returns public.ludo_games
language plpgsql security definer set search_path = '' as $$
declare
  g public.ludo_games;
  v_color public.ludo_color;
  v_dice int;
begin
  if not public.is_member() then
    raise exception 'NON_AUTORISE';
  end if;
  select * into g from public.ludo_games where id = p_game for update;
  if not found or g.status <> 'en_cours' then
    raise exception 'PARTIE_TERMINEE';
  end if;
  v_color := public.ludo_my_color(g);
  if v_color is null or v_color <> g.turn then
    raise exception 'PAS_TON_TOUR';
  end if;
  if g.dice is not null then
    raise exception 'DE_DEJA_LANCE';
  end if;

  v_dice := public.ludo_random_die();

  if cardinality(public.ludo_legal_tokens(g.tokens, v_color, v_dice)) = 0 then
    update public.ludo_games set
      turn = public.ludo_other(v_color),
      dice = null,
      moves = moves + 1,
      last_action_at = now(),
      last_event = jsonb_build_object('type', 'passe', 'color', v_color, 'dice', v_dice)
    where id = p_game returning * into g;
  else
    update public.ludo_games set
      dice = v_dice,
      last_action_at = now(),
      last_event = jsonb_build_object('type', 'de', 'color', v_color, 'dice', v_dice)
    where id = p_game returning * into g;
  end if;
  return g;
end $$;

-- Jouer un pion avec le dé déjà tiré.
create or replace function public.ludo_move(p_game uuid, p_token int) returns public.ludo_games
language plpgsql security definer set search_path = '' as $$
declare
  g public.ludo_games;
  v_color public.ludo_color;
  r jsonb;
  v_tokens jsonb;
  v_captured int;
  v_home boolean;
  v_again boolean;
begin
  if not public.is_member() then
    raise exception 'NON_AUTORISE';
  end if;
  select * into g from public.ludo_games where id = p_game for update;
  if not found or g.status <> 'en_cours' then
    raise exception 'PARTIE_TERMINEE';
  end if;
  v_color := public.ludo_my_color(g);
  if v_color is null or v_color <> g.turn then
    raise exception 'PAS_TON_TOUR';
  end if;
  if g.dice is null then
    raise exception 'LANCE_LE_DE';
  end if;
  if p_token is null or not (p_token = any (public.ludo_legal_tokens(g.tokens, v_color, g.dice))) then
    raise exception 'COUP_INTERDIT';
  end if;

  r := public.ludo_apply(g.tokens, v_color, p_token, g.dice);
  v_tokens := r -> 'tokens';
  v_captured := (r ->> 'captured')::int;
  v_home := (r ->> 'home')::boolean;

  if (select bool_and((v_tokens -> v_color::text ->> i)::int = 56) from generate_series(0, 3) i) then
    update public.ludo_games set
      tokens = v_tokens,
      dice = null,
      moves = moves + 1,
      status = 'termine',
      winner = auth.uid(),
      end_reason = 'victoire',
      finished_at = now(),
      last_action_at = now(),
      last_event = jsonb_build_object('type', 'victoire', 'color', v_color, 'dice', g.dice, 'token', p_token)
    where id = p_game returning * into g;
    return g;
  end if;

  v_again := g.dice = 6 or v_captured > 0 or v_home;
  update public.ludo_games set
    tokens = v_tokens,
    dice = null,
    moves = moves + 1,
    turn = case when v_again then v_color else public.ludo_other(v_color) end,
    last_action_at = now(),
    last_event = jsonb_build_object('type', 'coup', 'color', v_color, 'dice', g.dice, 'token', p_token,
                                    'captured', v_captured, 'home', v_home, 'again', v_again)
  where id = p_game returning * into g;
  return g;
end $$;

-- Abandonner : l'adversaire gagne.
create or replace function public.ludo_resign(p_game uuid) returns public.ludo_games
language plpgsql security definer set search_path = '' as $$
declare
  g public.ludo_games;
  v_color public.ludo_color;
begin
  select * into g from public.ludo_games where id = p_game for update;
  if not found or g.status <> 'en_cours' then
    raise exception 'PARTIE_TERMINEE';
  end if;
  v_color := public.ludo_my_color(g);
  if v_color is null then
    raise exception 'NON_AUTORISE';
  end if;
  update public.ludo_games set
    status = 'termine',
    winner = public.ludo_player_of(g, public.ludo_other(v_color)),
    end_reason = 'abandon',
    dice = null,
    finished_at = now(),
    last_action_at = now(),
    last_event = jsonb_build_object('type', 'abandon', 'color', v_color)
  where id = p_game returning * into g;
  return g;
end $$;

-- Réclamer la victoire quand l'adversaire ne joue plus depuis 24 h.
create or replace function public.ludo_claim_forfeit(p_game uuid) returns public.ludo_games
language plpgsql security definer set search_path = '' as $$
declare
  g public.ludo_games;
  v_color public.ludo_color;
begin
  select * into g from public.ludo_games where id = p_game for update;
  if not found or g.status <> 'en_cours' then
    raise exception 'PARTIE_TERMINEE';
  end if;
  v_color := public.ludo_my_color(g);
  if v_color is null then
    raise exception 'NON_AUTORISE';
  end if;
  if g.turn = v_color or g.last_action_at > now() - interval '24 hours' then
    raise exception 'TROP_TOT';
  end if;
  update public.ludo_games set
    status = 'termine',
    winner = auth.uid(),
    end_reason = 'forfait',
    dice = null,
    finished_at = now(),
    last_action_at = now(),
    last_event = jsonb_build_object('type', 'forfait', 'color', public.ludo_other(v_color))
  where id = p_game returning * into g;
  return g;
end $$;

-- Classement du quartier. Une partie abandonnée avant 20 coups ne compte pas
-- (pour éviter les victoires arrangées entre amis).
create or replace function public.ludo_leaderboard(p_since timestamptz default null) returns table (
  player_id uuid,
  display_name text,
  avatar_path text,
  wins bigint,
  games bigint
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_member() then
    raise exception 'NON_AUTORISE';
  end if;
  return query
  with counted as (
    select g.* from public.ludo_games g
    where g.zone_id = (select me.home_zone_id from public.profiles me where me.id = auth.uid())
      and g.status = 'termine'
      and (g.end_reason = 'victoire' or g.moves >= 20)
      and (p_since is null or g.finished_at >= p_since)
  ), players as (
    select c.player_rouge as pid, c.winner from counted c
    union all
    select c.player_jaune, c.winner from counted c
  )
  select p.id, p.display_name, p.avatar_path,
         count(*) filter (where pl.winner = pl.pid),
         count(*)
  from players pl
  join public.profiles p on p.id = pl.pid
  where not p.is_banned
  group by p.id, p.display_name, p.avatar_path
  order by 4 desc, 5 asc, p.display_name
  limit 50;
end $$;

-- ---------------------------------------------------------------------
-- Accès : lecture des parties du quartier (on peut regarder jouer),
-- écriture uniquement par les fonctions ci-dessus.
-- ---------------------------------------------------------------------
alter table public.ludo_games enable row level security;

create policy ludo_read on public.ludo_games for select to authenticated
  using (
    public.is_member()
    and zone_id = (select me.home_zone_id from public.profiles me where me.id = auth.uid())
  );

revoke all on public.ludo_games from anon, authenticated;
grant select on public.ludo_games to authenticated;

revoke all on function public.ludo_other(public.ludo_color) from public, anon, authenticated;
revoke all on function public.ludo_offset(public.ludo_color) from public, anon, authenticated;
revoke all on function public.ludo_is_safe(int) from public, anon, authenticated;
revoke all on function public.ludo_can_move(int, int) from public, anon, authenticated;
revoke all on function public.ludo_legal_tokens(jsonb, public.ludo_color, int) from public, anon, authenticated;
revoke all on function public.ludo_apply(jsonb, public.ludo_color, int, int) from public, anon, authenticated;
revoke all on function public.ludo_random_die() from public, anon, authenticated;
revoke all on function public.ludo_my_color(public.ludo_games) from public, anon, authenticated;
revoke all on function public.ludo_player_of(public.ludo_games, public.ludo_color) from public, anon, authenticated;

revoke all on function public.ludo_create(uuid, text) from public, anon;
revoke all on function public.ludo_accept(uuid) from public, anon;
revoke all on function public.ludo_cancel(uuid) from public, anon;
revoke all on function public.ludo_roll(uuid) from public, anon;
revoke all on function public.ludo_move(uuid, int) from public, anon;
revoke all on function public.ludo_resign(uuid) from public, anon;
revoke all on function public.ludo_claim_forfeit(uuid) from public, anon;
revoke all on function public.ludo_leaderboard(timestamptz) from public, anon;
grant execute on function public.ludo_create(uuid, text) to authenticated;
grant execute on function public.ludo_accept(uuid) to authenticated;
grant execute on function public.ludo_cancel(uuid) to authenticated;
grant execute on function public.ludo_roll(uuid) to authenticated;
grant execute on function public.ludo_move(uuid, int) to authenticated;
grant execute on function public.ludo_resign(uuid) to authenticated;
grant execute on function public.ludo_claim_forfeit(uuid) to authenticated;
grant execute on function public.ludo_leaderboard(timestamptz) to authenticated;
