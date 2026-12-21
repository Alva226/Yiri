-- =====================================================================
-- YIRI — données de départ du pilote Somgandé
-- À exécuter une seule fois, après 0001_schema_v1.sql.
-- La dernière ligne affiche le code d'invitation ADMIN : c'est avec lui
-- qu'Alva crée son propre compte. Ne pas le partager.
-- =====================================================================

with bf as (
  insert into public.zones (level, name, slug, is_open)
  values ('pays', 'Burkina Faso', 'burkina-faso', false)
  returning id
), ouaga as (
  insert into public.zones (parent_id, level, name, slug, is_open)
  select id, 'ville', 'Ouagadougou', 'ouagadougou', false from bf
  returning id
)
insert into public.zones (parent_id, level, name, slug, is_open)
select id, 'quartier', 'Somgandé', 'somgande', true from ouaga;

-- Code admin à usage unique, valable 7 jours.
insert into public.invitations (code, zone_id, role, max_uses, note, expires_at)
select
  (select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', (get_byte(b, i) % 32) + 1, 1), '' order by i)
     from generate_series(0, 7) as i),
  z.id, 'admin', 1, 'Compte administrateur d''Alva', now() + interval '7 days'
from public.zones z, (select extensions.gen_random_bytes(8) as b) r
where z.slug = 'somgande';

select code as code_admin, expires_at from public.invitations where role = 'admin';
