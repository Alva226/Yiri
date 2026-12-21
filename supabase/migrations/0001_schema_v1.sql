-- =====================================================================
-- YIRI — schéma V1 (pilote Somgandé)
-- À exécuter une seule fois dans Supabase > SQL Editor, puis seed.sql.
-- Principe : la sécurité est dans la base (RLS + droits par colonne),
-- l'application ne fait qu'afficher. Un membre ne peut rien faire que
-- la base ne lui autorise explicitement.
-- =====================================================================

create extension if not exists postgis with schema extensions;
create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------
create type public.zone_level as enum ('pays', 'region', 'ville', 'arrondissement', 'quartier');
create type public.profile_kind as enum ('citoyen', 'service');
create type public.member_role as enum ('membre', 'moderateur', 'admin');
create type public.content_status as enum ('visible', 'masque');
create type public.post_category as enum ('general', 'question', 'annonce', 'service', 'objet_perdu');
create type public.report_reason as enum ('fausse_info', 'insulte', 'arnaque', 'spam', 'contenu_choquant', 'autre');
create type public.report_status as enum ('ouvert', 'traite', 'rejete');

-- ---------------------------------------------------------------------
-- Territoire : pays > région > ville > arrondissement > quartier.
-- Pour le pilote, seul Somgandé est ouvert (is_open = true).
-- ---------------------------------------------------------------------
create table public.zones (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references public.zones(id) on delete restrict,
  level public.zone_level not null,
  name text not null,
  slug text not null unique,
  boundary extensions.geography(MultiPolygon, 4326),
  is_open boolean not null default false,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Profils (1 par compte). Créés uniquement par le déclencheur
-- d'inscription, qui exige un code d'invitation valide.
-- ---------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 2 and 50),
  kind public.profile_kind not null default 'citoyen',
  home_zone_id uuid not null references public.zones(id),
  role public.member_role not null default 'membre',
  is_banned boolean not null default false,
  bio text check (char_length(bio) <= 300),
  avatar_path text check (char_length(avatar_path) <= 200),
  service_category text check (char_length(service_category) <= 60),
  service_description text check (char_length(service_description) <= 500),
  service_prices text check (char_length(service_prices) <= 300),
  service_area text check (char_length(service_area) <= 120),
  contact_phone text check (contact_phone ~ '^\+226[0-9]{8}$'),
  invitation_code text,
  accepted_terms_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index profiles_zone_kind_idx on public.profiles (home_zone_id, kind);

-- ---------------------------------------------------------------------
-- Invitations : un code = un ou plusieurs comptes, pour un quartier.
-- ---------------------------------------------------------------------
create table public.invitations (
  code text primary key check (code ~ '^[A-Z0-9]{8}$'),
  zone_id uuid not null references public.zones(id),
  role public.member_role not null default 'membre',
  max_uses int not null default 1 check (max_uses between 1 and 500),
  used_count int not null default 0 check (used_count >= 0),
  note text check (char_length(note) <= 100),
  expires_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Publications, photos, commentaires, j'aime
-- ---------------------------------------------------------------------
create table public.posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  zone_id uuid not null references public.zones(id),
  category public.post_category not null default 'general',
  body text check (char_length(body) <= 2000),
  status public.content_status not null default 'visible',
  like_count int not null default 0,
  comment_count int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index posts_zone_created_idx on public.posts (zone_id, created_at desc);
create index posts_author_idx on public.posts (author_id, created_at desc);

create table public.post_photos (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  storage_path text not null,
  width int check (width between 1 and 4000),
  height int check (height between 1 and 4000),
  position smallint not null check (position between 0 and 3),
  unique (post_id, position)
);

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  status public.content_status not null default 'visible',
  created_at timestamptz not null default now()
);
create index comments_post_idx on public.comments (post_id, created_at);
create index comments_author_idx on public.comments (author_id, created_at desc);

create table public.post_likes (
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

-- ---------------------------------------------------------------------
-- Signalements
-- ---------------------------------------------------------------------
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  post_id uuid references public.posts(id) on delete cascade,
  comment_id uuid references public.comments(id) on delete cascade,
  profile_id uuid references public.profiles(id) on delete cascade,
  reason public.report_reason not null,
  details text check (char_length(details) <= 500),
  status public.report_status not null default 'ouvert',
  handled_by uuid references public.profiles(id) on delete set null,
  handled_at timestamptz,
  created_at timestamptz not null default now(),
  check (num_nonnulls(post_id, comment_id, profile_id) = 1)
);
create unique index reports_once_per_post on public.reports (reporter_id, post_id) where post_id is not null;
create unique index reports_once_per_comment on public.reports (reporter_id, comment_id) where comment_id is not null;
create unique index reports_once_per_profile on public.reports (reporter_id, profile_id) where profile_id is not null;
create index reports_open_idx on public.reports (status, created_at desc);

-- =====================================================================
-- Fonctions d'aide (utilisées dans les règles RLS)
-- =====================================================================
create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and not p.is_banned)
$$;

create or replace function public.is_moderator() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and not p.is_banned and p.role in ('moderateur', 'admin')
  )
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and not p.is_banned and p.role = 'admin'
  )
$$;

create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();
create trigger posts_touch before update on public.posts
  for each row execute function public.touch_updated_at();

-- =====================================================================
-- Inscription : un compte n'existe que s'il apporte un code valide
-- et l'acceptation de la charte.
-- =====================================================================
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  inv public.invitations;
  v_code text := upper(btrim(coalesce(new.raw_user_meta_data ->> 'invite_code', '')));
  v_name text := btrim(coalesce(new.raw_user_meta_data ->> 'display_name', ''));
  v_kind public.profile_kind :=
    case when new.raw_user_meta_data ->> 'kind' = 'service' then 'service' else 'citoyen' end;
begin
  if coalesce(new.raw_user_meta_data ->> 'accepted_terms', 'false') <> 'true' then
    raise exception 'CHARTE_NON_ACCEPTEE';
  end if;

  select * into inv from public.invitations where code = v_code for update;
  if not found
     or (inv.expires_at is not null and inv.expires_at < now())
     or inv.used_count >= inv.max_uses then
    raise exception 'INVITATION_INVALIDE';
  end if;

  update public.invitations set used_count = used_count + 1 where code = v_code;

  insert into public.profiles (id, display_name, kind, home_zone_id, role, invitation_code, accepted_terms_at)
  values (new.id, v_name, v_kind, inv.zone_id, inv.role, v_code, now());

  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Vérification d'un code avant inscription (affiche le nom du quartier).
create or replace function public.check_invitation(p_code text) returns text
language sql stable security definer set search_path = '' as $$
  select z.name
  from public.invitations i
  join public.zones z on z.id = i.zone_id
  where i.code = upper(btrim(p_code))
    and (i.expires_at is null or i.expires_at > now())
    and i.used_count < i.max_uses
$$;

-- =====================================================================
-- Compteurs (recalculés, donc toujours justes)
-- =====================================================================
create or replace function public.refresh_post_counts() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_post uuid := coalesce(new.post_id, old.post_id);
begin
  update public.posts p set
    like_count = (select count(*) from public.post_likes l where l.post_id = v_post),
    comment_count = (select count(*) from public.comments c where c.post_id = v_post and c.status = 'visible')
  where p.id = v_post;
  return null;
end $$;

create trigger post_likes_count after insert or delete on public.post_likes
  for each row execute function public.refresh_post_counts();
create trigger comments_count after insert or delete or update of status on public.comments
  for each row execute function public.refresh_post_counts();

-- Anti-spam : 60 commentaires par heure maximum par membre.
create or replace function public.limit_comments() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.comments c
      where c.author_id = new.author_id and c.created_at > now() - interval '1 hour') >= 60 then
    raise exception 'TROP_DE_COMMENTAIRES';
  end if;
  return new;
end $$;

create trigger comments_rate_limit before insert on public.comments
  for each row execute function public.limit_comments();

-- Masquage automatique : 3 signalements ouverts de 3 membres différents
-- suffisent à masquer un contenu en attendant la décision d'un modérateur.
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
  end if;
  return null;
end $$;

create trigger reports_auto_hide after insert on public.reports
  for each row execute function public.auto_hide_reported();

-- =====================================================================
-- Vue des publications prêtes à afficher (respecte la RLS du lecteur)
-- =====================================================================
create view public.post_cards with (security_invoker = true) as
select
  p.id,
  p.zone_id,
  p.author_id,
  p.created_at,
  p.updated_at,
  p.category,
  p.body,
  p.status,
  p.like_count,
  p.comment_count,
  exists (select 1 from public.post_likes l where l.post_id = p.id and l.user_id = auth.uid()) as liked_by_me,
  jsonb_build_object(
    'id', a.id,
    'display_name', a.display_name,
    'kind', a.kind,
    'avatar_path', a.avatar_path,
    'service_category', a.service_category,
    'role', a.role
  ) as author,
  coalesce((
    select jsonb_agg(jsonb_build_object('path', ph.storage_path, 'width', ph.width, 'height', ph.height)
                     order by ph.position)
    from public.post_photos ph where ph.post_id = p.id
  ), '[]'::jsonb) as photos
from public.posts p
join public.profiles a on a.id = p.author_id;

-- =====================================================================
-- Actions (fonctions appelées par l'application)
-- =====================================================================

-- Publier : texte et/ou jusqu'à 4 photos déjà envoyées dans le stockage.
create or replace function public.create_post(
  p_category public.post_category,
  p_body text,
  p_photos jsonb default '[]'::jsonb
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_zone uuid;
  v_body text := nullif(btrim(coalesce(p_body, '')), '');
  v_post uuid;
  v_photo jsonb;
  v_pos int := 0;
begin
  if not public.is_member() then
    raise exception 'NON_AUTORISE';
  end if;
  if jsonb_typeof(p_photos) <> 'array' or jsonb_array_length(p_photos) > 4 then
    raise exception 'PHOTOS_INVALIDES';
  end if;
  if v_body is null and jsonb_array_length(p_photos) = 0 then
    raise exception 'PUBLICATION_VIDE';
  end if;
  if char_length(v_body) > 2000 then
    raise exception 'TEXTE_TROP_LONG';
  end if;
  if (select count(*) from public.posts p
      where p.author_id = v_uid and p.created_at > now() - interval '24 hours') >= 20 then
    raise exception 'TROP_DE_PUBLICATIONS';
  end if;

  select home_zone_id into v_zone from public.profiles where id = v_uid;

  insert into public.posts (author_id, zone_id, category, body)
  values (v_uid, v_zone, p_category, v_body)
  returning id into v_post;

  for v_photo in select * from jsonb_array_elements(p_photos) loop
    if (v_photo ->> 'path') !~ ('^' || v_uid::text || '/[0-9a-f-]{36}\.(webp|jpg)$') then
      raise exception 'PHOTO_INVALIDE';
    end if;
    insert into public.post_photos (post_id, storage_path, width, height, position)
    values (v_post, v_photo ->> 'path', (v_photo ->> 'width')::int, (v_photo ->> 'height')::int, v_pos);
    v_pos := v_pos + 1;
  end loop;

  return v_post;
end $$;

-- J'aime / je n'aime plus.
create or replace function public.toggle_like(p_post uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_liked boolean;
begin
  if not public.is_member() then
    raise exception 'NON_AUTORISE';
  end if;
  if not exists (select 1 from public.posts where id = p_post and status = 'visible') then
    raise exception 'PUBLICATION_INTROUVABLE';
  end if;

  delete from public.post_likes where post_id = p_post and user_id = v_uid;
  if found then
    v_liked := false;
  else
    insert into public.post_likes (post_id, user_id) values (p_post, v_uid);
    v_liked := true;
  end if;

  return jsonb_build_object(
    'liked', v_liked,
    'like_count', (select like_count from public.posts where id = p_post)
  );
end $$;

-- Modération d'une publication : 'masquer' ou 'retablir'.
create or replace function public.moderate_post(p_post uuid, p_action text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_moderator() then
    raise exception 'NON_AUTORISE';
  end if;
  if p_action not in ('masquer', 'retablir') then
    raise exception 'ACTION_INCONNUE';
  end if;
  update public.posts
    set status = case when p_action = 'masquer' then 'masque' else 'visible' end::public.content_status
  where id = p_post;
  update public.reports
    set status = case when p_action = 'masquer' then 'traite' else 'rejete' end::public.report_status,
        handled_by = auth.uid(), handled_at = now()
  where post_id = p_post and status = 'ouvert';
end $$;

create or replace function public.moderate_comment(p_comment uuid, p_action text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_moderator() then
    raise exception 'NON_AUTORISE';
  end if;
  if p_action not in ('masquer', 'retablir') then
    raise exception 'ACTION_INCONNUE';
  end if;
  update public.comments
    set status = case when p_action = 'masquer' then 'masque' else 'visible' end::public.content_status
  where id = p_comment;
  update public.reports
    set status = case when p_action = 'masquer' then 'traite' else 'rejete' end::public.report_status,
        handled_by = auth.uid(), handled_at = now()
  where comment_id = p_comment and status = 'ouvert';
end $$;

-- Clore un signalement sans toucher au contenu (ex. signalement de profil).
create or replace function public.resolve_report(p_report uuid, p_status public.report_status) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_moderator() then
    raise exception 'NON_AUTORISE';
  end if;
  if p_status = 'ouvert' then
    raise exception 'ACTION_INCONNUE';
  end if;
  update public.reports set status = p_status, handled_by = auth.uid(), handled_at = now()
  where id = p_report;
end $$;

-- File de modération : signalements ouverts, avec le contenu visé.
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
         else 'profil' end,
    coalesce(r.post_id, r.comment_id, r.profile_id),
    coalesce(p.body, c.body, tp.display_name),
    coalesce(p.status::text, c.status::text, case when tp.is_banned then 'banni' else 'actif' end),
    coalesce(p.author_id, c.author_id, tp.id),
    coalesce(pa.display_name, ca.display_name, tp.display_name),
    (select count(*) from public.reports r2
      where r2.status = 'ouvert'
        and (r2.post_id = r.post_id or r2.comment_id = r.comment_id or r2.profile_id = r.profile_id))
  from public.reports r
  join public.profiles rp on rp.id = r.reporter_id
  left join public.posts p on p.id = r.post_id
  left join public.profiles pa on pa.id = p.author_id
  left join public.comments c on c.id = r.comment_id
  left join public.profiles ca on ca.id = c.author_id
  left join public.profiles tp on tp.id = r.profile_id
  where r.status = 'ouvert'
  order by r.created_at desc
  limit 200;
end $$;

-- Bannir / réintégrer un membre (admin seulement, jamais un autre admin).
create or replace function public.set_member_banned(p_profile uuid, p_banned boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'NON_AUTORISE';
  end if;
  if p_profile = auth.uid() or exists (select 1 from public.profiles where id = p_profile and role = 'admin') then
    raise exception 'ACTION_INTERDITE';
  end if;
  update public.profiles set is_banned = p_banned where id = p_profile;
  update public.reports set status = 'traite', handled_by = auth.uid(), handled_at = now()
  where profile_id = p_profile and status = 'ouvert' and p_banned;
end $$;

-- Nommer un modérateur (admin seulement).
create or replace function public.set_member_role(p_profile uuid, p_role public.member_role) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'NON_AUTORISE';
  end if;
  if p_profile = auth.uid() then
    raise exception 'ACTION_INTERDITE';
  end if;
  update public.profiles set role = p_role where id = p_profile;
end $$;

-- Générer des codes d'invitation pour le quartier de l'admin.
create or replace function public.admin_create_invitations(
  p_count int,
  p_max_uses int default 1,
  p_note text default null,
  p_valid_days int default 30
) returns setof public.invitations
language plpgsql security definer set search_path = '' as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_zone uuid;
  v_code text;
  v_bytes bytea;
  i int;
  j int;
begin
  if not public.is_admin() then
    raise exception 'NON_AUTORISE';
  end if;
  if p_count not between 1 and 50 then
    raise exception 'NOMBRE_INVALIDE';
  end if;
  select home_zone_id into v_zone from public.profiles where id = auth.uid();

  for i in 1..p_count loop
    loop
      v_bytes := extensions.gen_random_bytes(8);
      v_code := '';
      for j in 0..7 loop
        v_code := v_code || substr(v_alphabet, (get_byte(v_bytes, j) % 32) + 1, 1);
      end loop;
      exit when not exists (select 1 from public.invitations where code = v_code);
    end loop;

    return query
    insert into public.invitations (code, zone_id, max_uses, note, expires_at, created_by)
    values (v_code, v_zone, p_max_uses, nullif(btrim(p_note), ''),
            case when p_valid_days is null then null else now() + make_interval(days => p_valid_days) end,
            auth.uid())
    returning *;
  end loop;
end $$;

-- Réinitialiser le mot de passe d'un membre (pas de SMS pendant le pilote).
create or replace function public.admin_reset_password(p_profile uuid, p_password text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'NON_AUTORISE';
  end if;
  if char_length(p_password) < 8 then
    raise exception 'MOT_DE_PASSE_TROP_COURT';
  end if;
  update auth.users
    set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf'))
  where id = p_profile;
end $$;

-- Droit à l'effacement : le membre supprime son compte et ses contenus.
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'NON_AUTORISE';
  end if;
  if exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
     and (select count(*) from public.profiles where role = 'admin' and not is_banned) = 1 then
    raise exception 'DERNIER_ADMIN';
  end if;
  delete from auth.users where id = auth.uid();
end $$;

-- =====================================================================
-- Règles d'accès (RLS)
-- =====================================================================
alter table public.zones enable row level security;
alter table public.profiles enable row level security;
alter table public.invitations enable row level security;
alter table public.posts enable row level security;
alter table public.post_photos enable row level security;
alter table public.comments enable row level security;
alter table public.post_likes enable row level security;
alter table public.reports enable row level security;

create policy zones_read on public.zones for select to anon, authenticated using (true);

create policy profiles_read on public.profiles for select to authenticated
  using (public.is_member());
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = auth.uid() and public.is_member())
  with check (id = auth.uid());

create policy invitations_admin_read on public.invitations for select to authenticated
  using (public.is_admin());
create policy invitations_admin_delete on public.invitations for delete to authenticated
  using (public.is_admin());

create policy posts_read on public.posts for select to authenticated
  using (public.is_member() and (status = 'visible' or author_id = auth.uid() or public.is_moderator()));
create policy posts_update_own on public.posts for update to authenticated
  using (author_id = auth.uid() and public.is_member())
  with check (author_id = auth.uid());
create policy posts_delete on public.posts for delete to authenticated
  using ((author_id = auth.uid() and public.is_member()) or public.is_admin());

create policy post_photos_read on public.post_photos for select to authenticated
  using (exists (select 1 from public.posts p where p.id = post_id));

create policy comments_read on public.comments for select to authenticated
  using (
    public.is_member()
    and (status = 'visible' or author_id = auth.uid() or public.is_moderator())
    and exists (select 1 from public.posts p where p.id = post_id)
  );
create policy comments_insert on public.comments for insert to authenticated
  with check (
    author_id = auth.uid()
    and public.is_member()
    and exists (select 1 from public.posts p where p.id = post_id and p.status = 'visible')
  );
create policy comments_delete on public.comments for delete to authenticated
  using ((author_id = auth.uid() and public.is_member()) or public.is_admin());

create policy post_likes_read on public.post_likes for select to authenticated
  using (public.is_member());

create policy reports_insert on public.reports for insert to authenticated
  with check (reporter_id = auth.uid() and public.is_member());
create policy reports_read on public.reports for select to authenticated
  using (reporter_id = auth.uid() or public.is_moderator());

-- =====================================================================
-- Droits : on retire tout, puis on rend le strict nécessaire.
-- (Supabase accorde tout par défaut ; la RLS protège les lignes,
--  ces droits protègent les colonnes.)
-- =====================================================================
revoke all on all tables in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;

grant select on public.zones to anon, authenticated;

grant select on public.profiles to authenticated;
grant update (display_name, kind, bio, avatar_path, service_category, service_description,
              service_prices, service_area, contact_phone)
  on public.profiles to authenticated;

grant select, delete on public.invitations to authenticated;

grant select, delete on public.posts to authenticated;
grant update (body, category) on public.posts to authenticated;

grant select on public.post_photos to authenticated;

grant select, delete on public.comments to authenticated;
grant insert (post_id, body) on public.comments to authenticated;

grant select on public.post_likes to authenticated;

grant select on public.reports to authenticated;
grant insert (post_id, comment_id, profile_id, reason, details) on public.reports to authenticated;

grant select on public.post_cards to authenticated;

grant execute on function public.is_member() to authenticated;
grant execute on function public.is_moderator() to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.check_invitation(text) to anon, authenticated;
grant execute on function public.create_post(public.post_category, text, jsonb) to authenticated;
grant execute on function public.toggle_like(uuid) to authenticated;
grant execute on function public.moderate_post(uuid, text) to authenticated;
grant execute on function public.moderate_comment(uuid, text) to authenticated;
grant execute on function public.resolve_report(uuid, public.report_status) to authenticated;
grant execute on function public.moderation_queue() to authenticated;
grant execute on function public.set_member_banned(uuid, boolean) to authenticated;
grant execute on function public.set_member_role(uuid, public.member_role) to authenticated;
grant execute on function public.admin_create_invitations(int, int, text, int) to authenticated;
grant execute on function public.admin_reset_password(uuid, text) to authenticated;
grant execute on function public.delete_my_account() to authenticated;

-- =====================================================================
-- Stockage des photos : lecture publique (adresses impossibles à deviner),
-- envoi uniquement par un membre, dans son propre dossier.
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', true, 1572864, array['image/webp', 'image/jpeg'])
on conflict (id) do nothing;

create policy photos_upload_own_folder on storage.objects for insert to authenticated
  with check (
    bucket_id = 'photos'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
    and public.is_member()
  );
-- Lecture de son propre dossier : nécessaire à l'API de stockage pour supprimer.
create policy photos_read_own on storage.objects for select to authenticated
  using (
    bucket_id = 'photos'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );
create policy photos_delete_own on storage.objects for delete to authenticated
  using (
    bucket_id = 'photos'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );
