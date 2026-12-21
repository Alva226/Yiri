-- =====================================================================
-- YIRI — migration 0004 : messagerie dans les parties de Ludo
-- Conversation privée entre les deux joueurs d'une partie (et la personne
-- défiée tant que le défi est en attente). Les modérateurs ne lisent que
-- les messages qu'on leur signale.
-- À exécuter une fois dans Supabase > SQL Editor, APRÈS 0003.
-- =====================================================================

create table public.ludo_messages (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.ludo_games(id) on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 300),
  status public.content_status not null default 'visible',
  created_at timestamptz not null default now()
);
create index ludo_messages_game_idx on public.ludo_messages (game_id, created_at);
create index ludo_messages_author_idx on public.ludo_messages (author_id, created_at desc);

-- Le membre connecté participe-t-il à cette partie ?
create or replace function public.ludo_is_participant(p_game uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.ludo_games g
    where g.id = p_game
      and auth.uid() in (g.player_rouge, g.player_jaune, g.invited_id)
  )
$$;

-- Pas de message dans un défi annulé ; 20 messages par minute au plus.
create or replace function public.ludo_message_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select g.status from public.ludo_games g where g.id = new.game_id) = 'annule' then
    raise exception 'PARTIE_TERMINEE';
  end if;
  if (select count(*) from public.ludo_messages m
      where m.author_id = new.author_id and m.created_at > now() - interval '1 minute') >= 20 then
    raise exception 'TROP_DE_MESSAGES';
  end if;
  new.body := btrim(new.body);
  return new;
end $$;

create trigger ludo_messages_guard before insert on public.ludo_messages
  for each row execute function public.ludo_message_guard();

alter table public.ludo_messages enable row level security;

create policy ludo_messages_read on public.ludo_messages for select to authenticated
  using (
    public.is_member()
    and public.ludo_is_participant(game_id)
    and (status = 'visible' or author_id = auth.uid())
  );
create policy ludo_messages_write on public.ludo_messages for insert to authenticated
  with check (
    author_id = auth.uid()
    and public.is_member()
    and public.ludo_is_participant(game_id)
  );
create policy ludo_messages_delete_own on public.ludo_messages for delete to authenticated
  using (author_id = auth.uid());

revoke all on public.ludo_messages from anon, authenticated;
grant select, delete on public.ludo_messages to authenticated;
grant insert (game_id, body) on public.ludo_messages to authenticated;

-- ---------------------------------------------------------------------
-- Signalement d'un message
-- ---------------------------------------------------------------------
alter table public.reports
  add column if not exists ludo_message_id uuid references public.ludo_messages(id) on delete cascade;

do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.reports'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) like '%num_nonnulls%'
  loop
    execute format('alter table public.reports drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.reports add constraint reports_one_target
  check (num_nonnulls(post_id, comment_id, profile_id, ludo_message_id) = 1);
create unique index reports_once_per_ludo_message on public.reports (reporter_id, ludo_message_id)
  where ludo_message_id is not null;

grant insert (ludo_message_id) on public.reports to authenticated;

-- Un message signalé par l'autre joueur est masqué tout de suite
-- (dans une conversation à deux, il n'y aura jamais trois signalements).
create or replace function public.auto_hide_reported() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.post_id is not null and (
    select count(distinct r.reporter_id) from public.reports r
    where r.post_id = new.post_id and r.status = 'ouvert') >= 3 then
    update public.posts set status = 'masque' where id = new.post_id;
  elsif new.comment_id is not null and (
    select count(distinct r.reporter_id) from public.reports r
    where r.comment_id = new.comment_id and r.status = 'ouvert') >= 3 then
    update public.comments set status = 'masque' where id = new.comment_id;
  elsif new.ludo_message_id is not null then
    update public.ludo_messages set status = 'masque' where id = new.ludo_message_id;
  end if;
  return null;
end $$;

create or replace function public.moderate_ludo_message(p_message uuid, p_action text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_moderator() then
    raise exception 'NON_AUTORISE';
  end if;
  if p_action not in ('masquer', 'retablir') then
    raise exception 'ACTION_INCONNUE';
  end if;
  update public.ludo_messages
    set status = case when p_action = 'masquer' then 'masque' else 'visible' end::public.content_status
  where id = p_message;
  update public.reports
    set status = case when p_action = 'masquer' then 'traite' else 'rejete' end::public.report_status,
        handled_by = auth.uid(), handled_at = now()
  where ludo_message_id = p_message and status = 'ouvert';
end $$;

-- File de modération : on y ajoute les messages de jeu signalés.
create or replace function public.moderation_queue() returns table (
  report_id uuid,
  created_at timestamptz,
  reason public.report_reason,
  details text,
  reporter_name text,
  target_type text,
  target_id uuid,
  target_text text,
  target_status text,
  target_author_id uuid,
  target_author_name text,
  open_reports bigint
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_moderator() then
    raise exception 'NON_AUTORISE';
  end if;
  return query
  select
    r.id, r.created_at, r.reason, r.details, rp.display_name,
    case when r.post_id is not null then 'publication'
         when r.comment_id is not null then 'commentaire'
         when r.ludo_message_id is not null then 'message'
         else 'profil' end,
    coalesce(r.post_id, r.comment_id, r.ludo_message_id, r.profile_id),
    coalesce(p.body, c.body, lm.body, tp.display_name),
    coalesce(p.status::text, c.status::text, lm.status::text,
             case when tp.is_banned then 'banni' else 'actif' end),
    coalesce(p.author_id, c.author_id, lm.author_id, tp.id),
    coalesce(pa.display_name, ca.display_name, la.display_name, tp.display_name),
    (select count(*) from public.reports r2
      where r2.status = 'ouvert'
        and (r2.post_id = r.post_id or r2.comment_id = r.comment_id
             or r2.profile_id = r.profile_id or r2.ludo_message_id = r.ludo_message_id))
  from public.reports r
  join public.profiles rp on rp.id = r.reporter_id
  left join public.posts p on p.id = r.post_id
  left join public.profiles pa on pa.id = p.author_id
  left join public.comments c on c.id = r.comment_id
  left join public.profiles ca on ca.id = c.author_id
  left join public.ludo_messages lm on lm.id = r.ludo_message_id
  left join public.profiles la on la.id = lm.author_id
  left join public.profiles tp on tp.id = r.profile_id
  where r.status = 'ouvert'
  order by r.created_at desc
  limit 200;
end $$;

revoke all on function public.ludo_is_participant(uuid) from public, anon;
grant execute on function public.ludo_is_participant(uuid) to authenticated;
revoke all on function public.ludo_message_guard() from public, anon, authenticated;
revoke all on function public.moderate_ludo_message(uuid, text) from public, anon;
grant execute on function public.moderate_ludo_message(uuid, text) to authenticated;
