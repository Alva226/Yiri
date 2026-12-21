-- =====================================================================
-- YIRI — migration 0005 : tournois de Ludo gratuits + notifications
-- Élimination directe : à chaque tour, les joueurs encore en lice sont
-- tirés au sort deux par deux ; un nombre impair donne une exemption.
-- Les parties sont créées et suivies par la base ; dès qu'une partie de
-- tournoi se termine, le tournoi avance tout seul.
-- Participation gratuite : aucune mise, aucun paiement.
-- À exécuter une fois dans Supabase > SQL Editor, APRÈS 0004.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Notifications dans l'application
-- ---------------------------------------------------------------------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  body text not null,
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);

alter table public.notifications enable row level security;
create policy notifications_own_read on public.notifications for select to authenticated
  using (user_id = auth.uid());
create policy notifications_own_update on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notifications_own_delete on public.notifications for delete to authenticated
  using (user_id = auth.uid());

revoke all on public.notifications from anon, authenticated;
grant select, delete on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

create or replace function public.notify(p_user uuid, p_title text, p_body text, p_link text default null)
returns void
language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, title, body, link)
  select p_user, p_title, p_body, p_link where p_user is not null
$$;

-- ---------------------------------------------------------------------
-- Tournois
-- ---------------------------------------------------------------------
create type public.competition_status as enum ('inscriptions', 'en_cours', 'terminee', 'annulee');

create table public.competitions (
  id uuid primary key default gen_random_uuid(),
  zone_id uuid not null references public.zones(id),
  title text not null check (char_length(btrim(title)) between 3 and 80),
  description text check (char_length(description) <= 1000),
  prize text not null check (char_length(btrim(prize)) between 2 and 200),
  reglement text not null check (char_length(reglement) between 20 and 5000),
  contact_phone text check (contact_phone ~ '^\+226[0-9]{8}$'),
  max_players int not null default 16 check (max_players between 2 and 128),
  registration_deadline timestamptz,
  status public.competition_status not null default 'inscriptions',
  current_round int not null default 0,
  winner_id uuid references public.profiles(id) on delete set null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz
);
create index competitions_zone_idx on public.competitions (zone_id, status, created_at desc);

create table public.competition_players (
  competition_id uuid not null references public.competitions(id) on delete cascade,
  player_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  eliminated_round int,
  primary key (competition_id, player_id)
);

create table public.competition_matches (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions(id) on delete cascade,
  round int not null check (round >= 1),
  player_a uuid references public.profiles(id) on delete set null,
  player_b uuid references public.profiles(id) on delete set null,
  game_id uuid references public.ludo_games(id) on delete set null,
  winner_id uuid references public.profiles(id) on delete set null,
  status text not null default 'a_jouer' check (status in ('a_jouer', 'terminee')),
  created_at timestamptz not null default now()
);
create index competition_matches_idx on public.competition_matches (competition_id, round);
create index competition_matches_game_idx on public.competition_matches (game_id);

alter table public.ludo_games
  add column if not exists competition_id uuid references public.competitions(id) on delete set null;

-- Les parties de tournoi ne comptent pas dans la limite des 5 défis personnels.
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
      where g.created_by = v_uid and g.status in ('ouvert', 'en_cours') and g.competition_id is null) >= 5 then
    raise exception 'TROP_DE_PARTIES';
  end if;

  insert into public.ludo_games (zone_id, created_by, invited_id, message, player_rouge)
  values (v_zone, v_uid, p_invited, nullif(btrim(coalesce(p_message, '')), ''), v_uid)
  returning id into v_id;
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- Mécanique interne (non appelable par les membres)
-- ---------------------------------------------------------------------

-- Crée les matchs d'un tour : tirage au sort, une exemption si nombre impair.
create or replace function public.competition_create_round(p_comp uuid, p_round int, p_players uuid[])
returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.competitions;
  v_shuffled uuid[];
  v_n int;
  i int := 1;
  a uuid;
  b uuid;
  v_game uuid;
  v_first public.ludo_color;
  v_name_a text;
  v_name_b text;
begin
  select * into c from public.competitions where id = p_comp;
  select array_agg(x order by random()) into v_shuffled from unnest(p_players) as x;
  v_n := coalesce(cardinality(v_shuffled), 0);

  while i <= v_n loop
    a := v_shuffled[i];
    if i = v_n then
      insert into public.competition_matches (competition_id, round, player_a, player_b, winner_id, status)
      values (p_comp, p_round, a, null, a, 'terminee');
      perform public.notify(a, '⏭️ Qualifié d''office',
        format('Pas d''adversaire pour toi au tour %s de « %s » : tu passes directement au tour suivant.', p_round, c.title),
        '#/jeux/tournoi/' || p_comp);
    else
      b := v_shuffled[i + 1];
      v_first := case when random() < 0.5 then 'rouge' else 'jaune' end;
      insert into public.ludo_games
        (zone_id, created_by, status, player_rouge, player_jaune, turn, started_at, last_action_at,
         last_event, message, competition_id)
      values
        (c.zone_id, a, 'en_cours', a, b, v_first, now(), now(),
         jsonb_build_object('type', 'debut', 'color', v_first),
         format('Tournoi « %s » — tour %s', c.title, p_round), p_comp)
      returning id into v_game;
      insert into public.competition_matches (competition_id, round, player_a, player_b, game_id)
      values (p_comp, p_round, a, b, v_game);

      select display_name into v_name_a from public.profiles where id = a;
      select display_name into v_name_b from public.profiles where id = b;
      perform public.notify(a, '🎲 Ton match est prêt',
        format('Tournoi « %s », tour %s : tu joues contre %s.', c.title, p_round, v_name_b), '#/jeux/partie/' || v_game);
      perform public.notify(b, '🎲 Ton match est prêt',
        format('Tournoi « %s », tour %s : tu joues contre %s.', c.title, p_round, v_name_a), '#/jeux/partie/' || v_game);
    end if;
    i := i + 2;
  end loop;
end $$;

-- Passe au tour suivant quand tous les matchs du tour sont joués, ou termine le tournoi.
create or replace function public.competition_advance(p_comp uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.competitions;
  v_winners uuid[];
  v_champion uuid;
  v_name text;
  v_admin uuid;
begin
  select * into c from public.competitions where id = p_comp for update;
  if c.status <> 'en_cours' then
    return;
  end if;
  if exists (select 1 from public.competition_matches m
             where m.competition_id = p_comp and m.round = c.current_round and m.status = 'a_jouer') then
    return;
  end if;

  select array_agg(m.winner_id) into v_winners
  from public.competition_matches m
  where m.competition_id = p_comp and m.round = c.current_round and m.winner_id is not null;

  if coalesce(cardinality(v_winners), 0) <= 1 then
    v_champion := v_winners[1];
    update public.competitions
      set status = 'terminee', winner_id = v_champion, finished_at = now()
    where id = p_comp;

    -- Le message demandé pour le gagnant.
    perform public.notify(v_champion, '🏆 Vous avez gagné !',
      format('Vous avez gagné le tournoi « %s » ! Contactez l''équipe YIRI pour recevoir vos cadeaux : %s.', c.title, c.prize),
      '#/jeux/tournoi/' || p_comp);

    select display_name into v_name from public.profiles where id = v_champion;
    for v_admin in
      select p.id from public.profiles p where p.home_zone_id = c.zone_id and p.role = 'admin' and not p.is_banned
    loop
      perform public.notify(v_admin, '🏁 Tournoi terminé',
        format('%s a gagné « %s ». Pense à le contacter pour lui remettre : %s.', coalesce(v_name, 'Un joueur'), c.title, c.prize),
        '#/jeux/tournoi/' || p_comp);
    end loop;
    return;
  end if;

  update public.competitions set current_round = current_round + 1 where id = p_comp;
  perform public.competition_create_round(p_comp, c.current_round + 1, v_winners);
  -- Un tour fait uniquement d'exemptions (cas limite) se termine aussitôt.
  perform public.competition_advance(p_comp);
end $$;

-- Quand une partie de tournoi se termine : le match est réglé et le tournoi avance.
create or replace function public.competition_on_game_end() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  m public.competition_matches;
  v_winner uuid;
  v_loser uuid;
  c public.competitions;
begin
  select * into m from public.competition_matches
  where game_id = new.id and status = 'a_jouer' for update;
  if not found then
    return null;
  end if;

  -- Si le gagnant a supprimé son compte entre-temps, l'adversaire encore présent passe.
  v_winner := coalesce(new.winner,
    case when m.player_a is not null and exists (select 1 from public.profiles where id = m.player_a) then m.player_a
         else m.player_b end);
  v_loser := case when v_winner = m.player_a then m.player_b else m.player_a end;

  update public.competition_matches set winner_id = v_winner, status = 'terminee' where id = m.id;
  update public.competition_players set eliminated_round = m.round
  where competition_id = m.competition_id and player_id = v_loser;

  select * into c from public.competitions where id = m.competition_id;
  perform public.notify(v_loser, 'Fin du parcours',
    format('Tu as été éliminé au tour %s du tournoi « %s ». Merci d''avoir joué !', m.round, c.title),
    '#/jeux/tournoi/' || c.id);
  if exists (select 1 from public.competition_matches x
             where x.competition_id = c.id and x.round = m.round and x.status = 'a_jouer')
     or (select count(*) from public.competition_matches x
         where x.competition_id = c.id and x.round = m.round) > 1 then
    perform public.notify(v_winner, '✅ Qualifié !',
      format('Tu as gagné ton match du tour %s du tournoi « %s ». La suite arrive dès que les autres matchs sont joués.', m.round, c.title),
      '#/jeux/tournoi/' || c.id);
  end if;

  perform public.competition_advance(m.competition_id);
  return null;
end $$;

create trigger ludo_games_competition_end
  after update of status on public.ludo_games
  for each row
  when (new.status = 'termine' and old.status is distinct from 'termine' and new.competition_id is not null)
  execute function public.competition_on_game_end();

-- ---------------------------------------------------------------------
-- Actions des membres et de l'admin
-- ---------------------------------------------------------------------
create or replace function public.admin_create_competition(
  p_title text,
  p_prize text,
  p_description text,
  p_reglement text,
  p_max_players int default 16,
  p_deadline timestamptz default null,
  p_contact_phone text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if not public.is_admin() then
    raise exception 'NON_AUTORISE';
  end if;
  insert into public.competitions
    (zone_id, title, prize, description, reglement, max_players, registration_deadline, contact_phone, created_by)
  values
    ((select me.home_zone_id from public.profiles me where me.id = auth.uid()),
     btrim(p_title), btrim(p_prize), nullif(btrim(coalesce(p_description, '')), ''), btrim(p_reglement),
     p_max_players, p_deadline, nullif(btrim(coalesce(p_contact_phone, '')), ''), auth.uid())
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.competition_join(p_comp uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.competitions;
begin
  if not public.is_member() then
    raise exception 'NON_AUTORISE';
  end if;
  select * into c from public.competitions where id = p_comp for update;
  if not found or c.zone_id <> (select me.home_zone_id from public.profiles me where me.id = auth.uid()) then
    raise exception 'TOURNOI_INTROUVABLE';
  end if;
  if c.status <> 'inscriptions' or (c.registration_deadline is not null and c.registration_deadline < now()) then
    raise exception 'INSCRIPTIONS_FERMEES';
  end if;
  if exists (select 1 from public.competition_players where competition_id = p_comp and player_id = auth.uid()) then
    return;
  end if;
  if (select count(*) from public.competition_players where competition_id = p_comp) >= c.max_players then
    raise exception 'TOURNOI_COMPLET';
  end if;
  insert into public.competition_players (competition_id, player_id) values (p_comp, auth.uid());
end $$;

create or replace function public.competition_leave(p_comp uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select status from public.competitions where id = p_comp) <> 'inscriptions' then
    raise exception 'INSCRIPTIONS_FERMEES';
  end if;
  delete from public.competition_players where competition_id = p_comp and player_id = auth.uid();
end $$;

create or replace function public.admin_start_competition(p_comp uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.competitions;
  v_players uuid[];
  v_p uuid;
begin
  if not public.is_admin() then
    raise exception 'NON_AUTORISE';
  end if;
  select * into c from public.competitions where id = p_comp for update;
  if not found or c.status <> 'inscriptions' then
    raise exception 'TOURNOI_INTROUVABLE';
  end if;

  -- Les comptes suspendus entre-temps ne sont pas tirés au sort.
  select array_agg(cp.player_id) into v_players
  from public.competition_players cp
  join public.profiles p on p.id = cp.player_id
  where cp.competition_id = p_comp and not p.is_banned;

  if coalesce(cardinality(v_players), 0) < 2 then
    raise exception 'PAS_ASSEZ_DE_JOUEURS';
  end if;

  update public.competitions set status = 'en_cours', started_at = now(), current_round = 1 where id = p_comp;
  foreach v_p in array v_players loop
    perform public.notify(v_p, '🏆 Le tournoi commence',
      format('« %s » a commencé avec %s joueurs. Bonne chance !', c.title, cardinality(v_players)),
      '#/jeux/tournoi/' || p_comp);
  end loop;
  perform public.competition_create_round(p_comp, 1, v_players);
  perform public.competition_advance(p_comp);
end $$;

-- Arbitrage : l'admin désigne le vainqueur d'un match bloqué.
create or replace function public.admin_award_match(p_match uuid, p_winner uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  m public.competition_matches;
begin
  if not public.is_admin() then
    raise exception 'NON_AUTORISE';
  end if;
  select * into m from public.competition_matches where id = p_match;
  if not found or m.status <> 'a_jouer' or p_winner is null or p_winner not in (m.player_a, m.player_b) then
    raise exception 'MATCH_INVALIDE';
  end if;
  if m.game_id is not null and exists (select 1 from public.ludo_games where id = m.game_id and status = 'en_cours') then
    update public.ludo_games set
      status = 'termine', winner = p_winner, end_reason = 'forfait', dice = null,
      finished_at = now(), last_action_at = now(),
      last_event = jsonb_build_object('type', 'forfait',
        'color', case when p_winner = player_rouge then 'jaune' else 'rouge' end)
    where id = m.game_id;
  else
    update public.competition_matches set winner_id = p_winner, status = 'terminee' where id = p_match;
    update public.competition_players set eliminated_round = m.round
    where competition_id = m.competition_id
      and player_id = case when p_winner = m.player_a then m.player_b else m.player_a end;
    perform public.competition_advance(m.competition_id);
  end if;
end $$;

create or replace function public.admin_cancel_competition(p_comp uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.competitions;
  v_p uuid;
begin
  if not public.is_admin() then
    raise exception 'NON_AUTORISE';
  end if;
  select * into c from public.competitions where id = p_comp for update;
  if not found or c.status in ('terminee', 'annulee') then
    raise exception 'TOURNOI_INTROUVABLE';
  end if;
  update public.competitions set status = 'annulee', finished_at = now() where id = p_comp;
  -- Les parties déjà commencées continuent comme des parties amicales.
  update public.ludo_games set competition_id = null where competition_id = p_comp and status <> 'termine';
  for v_p in select player_id from public.competition_players where competition_id = p_comp loop
    perform public.notify(v_p, 'Tournoi annulé', format('Le tournoi « %s » a été annulé.', c.title),
      '#/jeux/tournoi/' || p_comp);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Lecture : tout le quartier voit les tournois, les inscrits et les matchs.
-- ---------------------------------------------------------------------
alter table public.competitions enable row level security;
alter table public.competition_players enable row level security;
alter table public.competition_matches enable row level security;

create policy competitions_read on public.competitions for select to authenticated
  using (public.is_member()
         and zone_id = (select me.home_zone_id from public.profiles me where me.id = auth.uid()));
create policy competition_players_read on public.competition_players for select to authenticated
  using (exists (select 1 from public.competitions c where c.id = competition_id));
create policy competition_matches_read on public.competition_matches for select to authenticated
  using (exists (select 1 from public.competitions c where c.id = competition_id));

revoke all on public.competitions, public.competition_players, public.competition_matches from anon, authenticated;
grant select on public.competitions, public.competition_players, public.competition_matches to authenticated;

revoke all on function public.notify(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.competition_create_round(uuid, int, uuid[]) from public, anon, authenticated;
revoke all on function public.competition_advance(uuid) from public, anon, authenticated;
revoke all on function public.competition_on_game_end() from public, anon, authenticated;

revoke all on function public.admin_create_competition(text, text, text, text, int, timestamptz, text) from public, anon;
revoke all on function public.competition_join(uuid) from public, anon;
revoke all on function public.competition_leave(uuid) from public, anon;
revoke all on function public.admin_start_competition(uuid) from public, anon;
revoke all on function public.admin_award_match(uuid, uuid) from public, anon;
revoke all on function public.admin_cancel_competition(uuid) from public, anon;
grant execute on function public.admin_create_competition(text, text, text, text, int, timestamptz, text) to authenticated;
grant execute on function public.competition_join(uuid) to authenticated;
grant execute on function public.competition_leave(uuid) to authenticated;
grant execute on function public.admin_start_competition(uuid) to authenticated;
grant execute on function public.admin_award_match(uuid, uuid) to authenticated;
grant execute on function public.admin_cancel_competition(uuid) to authenticated;
