-- =====================================================================
-- YIRI — migration 0002 : parrainage
-- Chaque membre dispose de quelques codes pour inviter ses voisins.
-- Chaque compte garde la trace de celui qui l'a invité.
-- À exécuter une fois dans Supabase > SQL Editor, APRÈS 0001.
-- =====================================================================

-- Nombre de codes actifs par membre, réglable par quartier (0 = parrainage coupé).
alter table public.zones
  add column if not exists invites_per_member smallint not null default 3
  check (invites_per_member between 0 and 10);

-- Qui a invité qui.
alter table public.profiles
  add column if not exists invited_by uuid references public.profiles(id) on delete set null;

update public.profiles p
set invited_by = i.created_by
from public.invitations i
where i.code = p.invitation_code and p.invited_by is null and i.created_by is not null;

create index if not exists invitations_creator_idx on public.invitations (created_by, created_at desc);

-- ---------------------------------------------------------------------
-- Colonnes privées des profils : on ne laisse lire aux membres que ce
-- qui s'affiche dans l'application. Le lien de parrainage, le code utilisé
-- et la date d'acceptation de la charte restent réservés à l'admin.
-- ---------------------------------------------------------------------
revoke select on public.profiles from authenticated;
grant select (id, display_name, kind, home_zone_id, role, is_banned, bio, avatar_path,
              service_category, service_description, service_prices, service_area,
              contact_phone, created_at, updated_at)
  on public.profiles to authenticated;

-- ---------------------------------------------------------------------
-- Génération d'un code libre (8 caractères, sans 0/O ni 1/I).
-- ---------------------------------------------------------------------
create or replace function public.new_invitation_code() returns text
language plpgsql volatile set search_path = '' as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code text;
  v_bytes bytea;
  j int;
begin
  loop
    v_bytes := extensions.gen_random_bytes(8);
    v_code := '';
    for j in 0..7 loop
      v_code := v_code || substr(v_alphabet, (get_byte(v_bytes, j) % 32) + 1, 1);
    end loop;
    exit when not exists (select 1 from public.invitations where code = v_code);
  end loop;
  return v_code;
end $$;

-- ---------------------------------------------------------------------
-- Inscription : un code émis par un membre suspendu ne vaut plus rien,
-- et le nouveau compte est rattaché à son parrain.
-- ---------------------------------------------------------------------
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
     or inv.used_count >= inv.max_uses
     or exists (select 1 from public.profiles pr where pr.id = inv.created_by and pr.is_banned) then
    raise exception 'INVITATION_INVALIDE';
  end if;

  update public.invitations set used_count = used_count + 1 where code = v_code;

  insert into public.profiles
    (id, display_name, kind, home_zone_id, role, invitation_code, invited_by, accepted_terms_at)
  values
    (new.id, v_name, v_kind, inv.zone_id, inv.role, v_code, inv.created_by, now());

  return new;
end $$;

create or replace function public.check_invitation(p_code text) returns text
language sql stable security definer set search_path = '' as $$
  select z.name
  from public.invitations i
  join public.zones z on z.id = i.zone_id
  left join public.profiles creator on creator.id = i.created_by
  where i.code = upper(btrim(p_code))
    and (i.expires_at is null or i.expires_at > now())
    and i.used_count < i.max_uses
    and coalesce(creator.is_banned, false) = false
$$;

-- ---------------------------------------------------------------------
-- Mes codes de parrainage : complète automatiquement jusqu'au nombre
-- prévu pour le quartier, dans la limite de 10 nouveaux codes par mois.
-- Les codes de membres sont à usage unique, valables 30 jours, et ne
-- donnent jamais de rôle de modération.
-- ---------------------------------------------------------------------
create or replace function public.my_invitations() returns table (
  code text,
  used_count int,
  max_uses int,
  expires_at timestamptz,
  created_at timestamptz,
  used_by_name text
)
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_zone uuid;
  v_quota int;
  v_active int;
  v_month int;
begin
  if not public.is_member() then
    raise exception 'NON_AUTORISE';
  end if;

  select p.home_zone_id, z.invites_per_member into v_zone, v_quota
  from public.profiles p join public.zones z on z.id = p.home_zone_id
  where p.id = v_uid;

  select count(*) into v_active from public.invitations i
  where i.created_by = v_uid and i.used_count < i.max_uses
    and (i.expires_at is null or i.expires_at > now());
  select count(*) into v_month from public.invitations i
  where i.created_by = v_uid and i.created_at > now() - interval '30 days';

  while v_active < v_quota and v_month < 10 loop
    insert into public.invitations (code, zone_id, role, max_uses, note, expires_at, created_by)
    values (public.new_invitation_code(), v_zone, 'membre', 1, 'Parrainage',
            now() + interval '30 days', v_uid);
    v_active := v_active + 1;
    v_month := v_month + 1;
  end loop;

  return query
  select i.code, i.used_count, i.max_uses, i.expires_at, i.created_at,
         (select pr.display_name from public.profiles pr
          where pr.invitation_code = i.code order by pr.created_at limit 1)
  from public.invitations i
  where i.created_by = v_uid
    and (i.used_count > 0 or i.expires_at is null or i.expires_at > now())
  order by (i.used_count < i.max_uses) desc, i.created_at desc
  limit 30;
end $$;

-- ---------------------------------------------------------------------
-- Admin : régler le nombre de codes par membre dans son quartier.
-- ---------------------------------------------------------------------
create or replace function public.admin_set_invites_per_member(p_count int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'NON_AUTORISE';
  end if;
  if p_count not between 0 and 10 then
    raise exception 'NOMBRE_INVALIDE';
  end if;
  update public.zones set invites_per_member = p_count
  where id = (select me.home_zone_id from public.profiles me where me.id = auth.uid());
end $$;

-- ---------------------------------------------------------------------
-- Admin : liste des membres avec leur parrain et le nombre de filleuls.
-- ---------------------------------------------------------------------
create or replace function public.admin_members() returns table (
  id uuid,
  display_name text,
  kind public.profile_kind,
  role public.member_role,
  is_banned boolean,
  avatar_path text,
  service_category text,
  created_at timestamptz,
  invited_by uuid,
  invited_by_name text,
  invitees bigint
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'NON_AUTORISE';
  end if;
  return query
  select p.id, p.display_name, p.kind, p.role, p.is_banned, p.avatar_path, p.service_category,
         p.created_at, p.invited_by, parrain.display_name,
         (select count(*) from public.profiles f where f.invited_by = p.id)
  from public.profiles p
  left join public.profiles parrain on parrain.id = p.invited_by
  where p.home_zone_id = (select me.home_zone_id from public.profiles me where me.id = auth.uid())
  order by p.created_at desc;
end $$;

-- Liste des invitations pour l'admin, avec le nom de l'émetteur.
create or replace function public.admin_invitations() returns table (
  code text,
  max_uses int,
  used_count int,
  note text,
  expires_at timestamptz,
  created_at timestamptz,
  created_by_name text
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'NON_AUTORISE';
  end if;
  return query
  select i.code, i.max_uses, i.used_count, i.note, i.expires_at, i.created_at, c.display_name
  from public.invitations i
  left join public.profiles c on c.id = i.created_by
  where i.zone_id = (select me.home_zone_id from public.profiles me where me.id = auth.uid())
  order by i.created_at desc
  limit 300;
end $$;

-- ---------------------------------------------------------------------
-- Droits
-- ---------------------------------------------------------------------
revoke all on function public.new_invitation_code() from public, anon, authenticated;
revoke all on function public.my_invitations() from public, anon;
revoke all on function public.admin_set_invites_per_member(int) from public, anon;
revoke all on function public.admin_members() from public, anon;
revoke all on function public.admin_invitations() from public, anon;
grant execute on function public.my_invitations() to authenticated;
grant execute on function public.admin_set_invites_per_member(int) to authenticated;
grant execute on function public.admin_members() to authenticated;
grant execute on function public.admin_invitations() to authenticated;
