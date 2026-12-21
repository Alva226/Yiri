-- Tests du parrainage (migration 0002). Se lance après 01_security_tests.sql,
-- dont il réutilise les fonctions t.* et les membres (Alva, Moussa, Kader suspendu, Issa).
\set ON_ERROR_STOP on
\set QUIET on

select id as alva from public.profiles where display_name = 'Alva' \gset
select id as moussa from public.profiles where display_name = 'Moussa Couture' \gset
select id as kader from public.profiles where display_name = 'Kader' \gset
select id as issa from public.profiles where display_name = 'Issa' \gset

-- -------------------------------------------------------------- codes d'un membre
set role authenticated;
select set_config('request.jwt.claim.sub', :'moussa', false) \gset
select t.assert((select count(*) = 3 from public.my_invitations() where used_count < max_uses),
  'un membre reçoit 3 codes de parrainage');
select t.assert((select count(*) = 3 from public.my_invitations()),
  'rouvrir la page ne crée pas de codes en plus');
select code as mcode from public.my_invitations() limit 1 \gset
reset role;
select t.assert((select bool_and(role = 'membre' and max_uses = 1 and expires_at > now() + interval '29 days'
                                 and zone_id = (select id from public.zones where slug = 'somgande'))
                 from public.invitations where created_by = :'moussa'),
  'codes de membre : usage unique, 30 jours, Somgandé, jamais de rôle de modération');

-- -------------------------------------------------------------- colonnes privées
set role authenticated;
select t.expect_error('select invited_by from public.profiles', 'permission denied',
  'un membre ne voit pas qui a invité qui');
select t.expect_error('select invitation_code from public.profiles', 'permission denied',
  'un membre ne voit pas le code utilisé par les autres');
select t.expect_error('select accepted_terms_at from public.profiles', 'permission denied',
  'un membre ne voit pas la date d''acceptation de la charte');
select t.assert((select count(*) > 0 from public.profiles where kind = 'service'),
  'l''annuaire reste lisible');
select t.assert((select count(*) >= 0 from public.post_cards), 'le fil reste lisible');
select t.expect_error('select public.new_invitation_code()', 'permission denied',
  'un membre ne peut pas fabriquer de code à la main');

-- -------------------------------------------------------------- inscription d'un filleul
reset role;
insert into auth.users (email, raw_user_meta_data) values
  ('22670000006@test', jsonb_build_object('invite_code', :'mcode', 'display_name', 'Fatim', 'accepted_terms', true))
returning id as fatim \gset
select t.assert((select invited_by = :'moussa' from public.profiles where id = :'fatim'),
  'le filleul est rattaché à son parrain');

set role authenticated;
select set_config('request.jwt.claim.sub', :'moussa', false) \gset
select t.assert((select count(*) = 3 from public.my_invitations() where used_count < max_uses),
  'un code utilisé est remplacé : toujours 3 codes libres');
select t.assert((select used_by_name = 'Fatim' from public.my_invitations() where code = :'mcode'),
  'le parrain voit qui a utilisé son code');

-- -------------------------------------------------------------- membre suspendu
select set_config('request.jwt.claim.sub', :'kader', false) \gset
select t.expect_error('select * from public.my_invitations()', 'NON_AUTORISE',
  'un membre suspendu n''obtient pas de codes');
reset role;
insert into public.invitations (code, zone_id, created_by, expires_at)
select 'KADER234', home_zone_id, id, now() + interval '10 days' from public.profiles where id = :'kader';
set role anon;
select t.assert(public.check_invitation('KADER234') is null, 'le code d''un membre suspendu est refusé');
reset role;
select t.expect_error(
  $$insert into auth.users (email, raw_user_meta_data)
    values ('k@test', '{"invite_code":"KADER234","display_name":"Ami de Kader","accepted_terms":true}')$$,
  'INVITATION_INVALIDE', 'inscription impossible avec le code d''un membre suspendu');

-- -------------------------------------------------------------- réglage par l'admin
set role authenticated;
select set_config('request.jwt.claim.sub', :'issa', false) \gset
select t.expect_error('select public.admin_set_invites_per_member(10)', 'NON_AUTORISE',
  'un membre ne change pas le nombre de codes');
select set_config('request.jwt.claim.sub', :'alva', false) \gset
select public.admin_set_invites_per_member(0) \gset
select set_config('request.jwt.claim.sub', :'issa', false) \gset
select t.assert((select count(*) = 0 from public.my_invitations()), 'réglage à 0 : parrainage coupé');
select set_config('request.jwt.claim.sub', :'alva', false) \gset
select t.expect_error('select public.admin_set_invites_per_member(11)', 'NOMBRE_INVALIDE', 'au plus 10 codes par membre');
select public.admin_set_invites_per_member(3) \gset
select set_config('request.jwt.claim.sub', :'issa', false) \gset
select t.assert((select count(*) = 3 from public.my_invitations()), 'réglage à 3 : Issa reçoit ses 3 codes');

-- -------------------------------------------------------------- plafond mensuel
reset role;
update public.invitations set used_count = 1 where created_by = :'issa';
insert into public.invitations (code, zone_id, created_by, used_count, max_uses, expires_at)
select public.new_invitation_code(), home_zone_id, id, 1, 1, now() + interval '30 days'
from public.profiles, generate_series(1, 7) where id = :'issa';
set role authenticated;
select t.assert((select count(*) = 0 from public.my_invitations() where used_count < max_uses),
  'plafond de 10 invitations par mois respecté');

-- -------------------------------------------------------------- vues admin
select set_config('request.jwt.claim.sub', :'alva', false) \gset
select t.assert((select invited_by_name = 'Moussa Couture' from public.admin_members() where display_name = 'Fatim'),
  'l''admin voit le parrain de chaque membre');
select t.assert((select invitees = 1 from public.admin_members() where display_name = 'Moussa Couture'),
  'l''admin voit le nombre de filleuls');
select t.assert((select count(*) > 0 from public.admin_invitations() where created_by_name = 'Moussa Couture'),
  'l''admin voit qui a émis chaque code');
select set_config('request.jwt.claim.sub', :'moussa', false) \gset
select t.expect_error('select * from public.admin_members()', 'NON_AUTORISE', 'un membre ne voit pas la liste admin des membres');
select t.expect_error('select * from public.admin_invitations()', 'NON_AUTORISE', 'un membre ne voit pas toutes les invitations');
reset role;

\echo 'Tous les tests de parrainage sont passés.'
