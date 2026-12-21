-- Tests de sécurité du schéma V1 (exécutés en local, jamais sur Supabase).
-- Chaque test affiche "OK: ..." ; le moindre écart arrête le script avec "FAIL: ...".
\set ON_ERROR_STOP on
\set QUIET on

create schema t;
grant usage on schema t to anon, authenticated;
-- expect_error(sql, motif) : la commande doit échouer avec un message contenant le motif.
create function t.expect_error(p_sql text, p_pattern text, p_label text) returns void
language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm ilike '%' || p_pattern || '%' then
      raise notice 'OK: %', p_label;
      return;
    end if;
    raise exception 'FAIL: % (erreur inattendue : %)', p_label, sqlerrm;
  end;
  raise exception 'FAIL: % (aucune erreur)', p_label;
end $$;
-- expect_rows(sql, n) : la commande doit toucher/renvoyer exactement n lignes.
create function t.expect_rows(p_sql text, p_n int, p_label text) returns void
language plpgsql as $$
declare v int;
begin
  execute p_sql;
  get diagnostics v = row_count;
  if v <> p_n then
    raise exception 'FAIL: % (attendu %, obtenu %)', p_label, p_n, v;
  end if;
  raise notice 'OK: %', p_label;
end $$;
create function t.assert(p_cond boolean, p_label text) returns void
language plpgsql as $$
begin
  if p_cond is not true then raise exception 'FAIL: %', p_label; end if;
  raise notice 'OK: %', p_label;
end $$;
grant execute on all functions in schema t to anon, authenticated;

-- ---------------------------------------------------------------- inscription
select code as admin_code from public.invitations where role = 'admin' \gset

select t.expect_error(
  $$insert into auth.users (email, raw_user_meta_data)
    values ('x@test', '{"invite_code":"ZZZZZZZZ","display_name":"Intrus","accepted_terms":true}')$$,
  'INVITATION_INVALIDE', 'inscription refusée avec un faux code');

select t.expect_error(
  format($$insert into auth.users (email, raw_user_meta_data)
    values ('y@test', '{"invite_code":"%s","display_name":"Sans charte"}')$$, :'admin_code'),
  'CHARTE_NON_ACCEPTEE', 'inscription refusée sans acceptation de la charte');

insert into auth.users (email, raw_user_meta_data)
values ('22670000001@test', jsonb_build_object('invite_code', lower(:'admin_code'), 'display_name', 'Alva', 'accepted_terms', true))
returning id as alva \gset

select t.assert((select role = 'admin' from public.profiles where id = :'alva'), 'Alva est admin et rattaché à Somgandé');

select t.expect_error(
  format($$insert into auth.users (email, raw_user_meta_data)
    values ('z@test', '{"invite_code":"%s","display_name":"Second","accepted_terms":true}')$$, :'admin_code'),
  'INVITATION_INVALIDE', 'le code admin ne sert qu''une fois');

-- -------------------------------------------------------------- invitations
set role authenticated;
select set_config('request.jwt.claim.sub', :'alva', false) \gset
select (array_agg(code))[1] as c1, (array_agg(code))[2] as c2, (array_agg(code))[3] as c3, (array_agg(code))[4] as c4
from public.admin_create_invitations(4, 1, 'voisins test', 30) \gset
reset role;

insert into auth.users (email, raw_user_meta_data) values
  ('22670000002@test', jsonb_build_object('invite_code', :'c1', 'display_name', 'Awa', 'accepted_terms', true))
returning id as awa \gset
insert into auth.users (email, raw_user_meta_data) values
  ('22670000003@test', jsonb_build_object('invite_code', :'c2', 'display_name', 'Moussa Couture', 'kind', 'service', 'accepted_terms', true))
returning id as moussa \gset
insert into auth.users (email, raw_user_meta_data) values
  ('22670000004@test', jsonb_build_object('invite_code', :'c3', 'display_name', 'Kader', 'accepted_terms', true))
returning id as kader \gset

select t.assert((select kind = 'service' from public.profiles where id = :'moussa'), 'profil service créé');

-- -------------------------------------------------------------- visiteur anonyme
set role anon;
select t.expect_error('select * from public.profiles', 'permission denied', 'anonyme : profils inaccessibles');
select t.expect_error('select * from public.posts', 'permission denied', 'anonyme : publications inaccessibles');
select t.assert((select count(*) = 3 from public.zones), 'anonyme : liste des zones lisible');
select t.assert(public.check_invitation(:'c4') = 'Somgandé', 'anonyme : un code libre indique Somgandé');
select t.assert(public.check_invitation(:'c1') is null, 'anonyme : un code déjà utilisé ne répond rien');
select t.expect_error('select public.create_post(''general'', ''x'')', 'permission denied', 'anonyme : publication impossible');
reset role;

-- -------------------------------------------------------------- Awa, membre
set role authenticated;
select set_config('request.jwt.claim.sub', :'awa', false) \gset

select t.expect_error(format($$update public.profiles set role = 'admin' where id = '%s'$$, :'awa'),
  'permission denied', 'un membre ne peut pas se nommer admin');
select t.expect_error(format($$update public.profiles set is_banned = false where id = '%s'$$, :'awa'),
  'permission denied', 'un membre ne touche pas au bannissement');
select t.expect_rows(format($$update public.profiles set bio = 'Mère de 3 enfants, secteur Est' where id = '%s'$$, :'awa'),
  1, 'un membre modifie sa propre bio');
select t.expect_rows(format($$update public.profiles set bio = 'piraté' where id = '%s'$$, :'moussa'),
  0, 'un membre ne modifie pas le profil d''un autre');
select t.expect_error($$insert into public.posts (author_id, zone_id, body) select id, home_zone_id, 'x' from public.profiles limit 1$$,
  'permission denied', 'publication directe interdite (passage obligé par create_post)');
select t.expect_error($$select public.create_post('general', '   ')$$, 'PUBLICATION_VIDE', 'publication vide refusée');
select t.expect_error(format($$select public.create_post('general', 'photo volée', '[{"path":"%s/11111111-1111-1111-1111-111111111111.webp"}]')$$, :'moussa'),
  'PHOTO_INVALIDE', 'impossible de publier une photo du dossier d''un autre');
select t.expect_error($$select public.create_post('general', 'x', '[{"path":"a"},{"path":"b"},{"path":"c"},{"path":"d"},{"path":"e"}]')$$,
  'PHOTOS_INVALIDES', 'plus de 4 photos refusées');

select public.create_post('annonce', 'Coupure d''eau prévue demain matin vers la mosquée.',
  format('[{"path":"%s/22222222-2222-2222-2222-222222222222.webp","width":1280,"height":960}]', :'awa')::jsonb) as post1 \gset
select t.assert((select zone_id = (select id from public.zones where slug = 'somgande') from public.posts where id = :'post1'),
  'la publication est rattachée au quartier du membre');
select t.expect_rows($$select * from public.invitations$$, 0, 'un membre ne voit pas les invitations');
select t.expect_error($$select public.admin_create_invitations(1)$$, 'NON_AUTORISE', 'un membre ne crée pas d''invitation');
select t.expect_error(format($$select public.admin_reset_password('%s', 'motdepasse123')$$, :'moussa'),
  'NON_AUTORISE', 'un membre ne réinitialise pas de mot de passe');
select t.expect_error('select * from public.moderation_queue()', 'NON_AUTORISE', 'un membre n''accède pas à la modération');

-- stockage
select t.expect_rows(format($$insert into storage.objects (bucket_id, name) values ('photos', '%s/33333333-3333-3333-3333-333333333333.webp')$$, :'awa'),
  1, 'envoi de photo dans son propre dossier');
select t.expect_error(format($$insert into storage.objects (bucket_id, name) values ('photos', '%s/x.webp')$$, :'moussa'),
  'row-level security', 'envoi de photo dans le dossier d''un autre refusé');
select set_config('request.jwt.claim.sub', :'moussa', false) \gset
select t.expect_rows(format($$delete from storage.objects where name like '%s/%%'$$, :'awa'),
  0, 'impossible de supprimer les photos d''un autre');
select set_config('request.jwt.claim.sub', :'awa', false) \gset
select t.expect_rows(format($$delete from storage.objects where name like '%s/%%'$$, :'awa'),
  1, 'suppression de ses propres photos');

-- -------------------------------------------------------------- Moussa
select set_config('request.jwt.claim.sub', :'moussa', false) \gset
select t.assert((select count(*) = 1 and bool_and(not liked_by_me) and bool_and(jsonb_array_length(photos) = 1)
                 from public.post_cards where id = :'post1'), 'Moussa voit la publication d''Awa avec sa photo');
select t.assert((public.toggle_like(:'post1') ->> 'liked')::boolean, 'Moussa aime la publication');
select t.assert((select like_count = 1 and liked_by_me from public.post_cards where id = :'post1'), 'compteur de j''aime à 1');
select t.assert(not (public.toggle_like(:'post1') ->> 'liked')::boolean, 'second appui : j''aime retiré');
select public.toggle_like(:'post1') \gset
select t.expect_rows(format($$insert into public.comments (post_id, body) values ('%s', 'Merci pour l''info !')$$, :'post1'),
  1, 'Moussa commente');
select t.expect_error(format($$insert into public.comments (post_id, body, author_id) values ('%s', 'usurpation', '%s')$$, :'post1', :'awa'),
  'permission denied', 'impossible de commenter au nom d''un autre');
select t.assert((select comment_count = 1 from public.post_cards where id = :'post1'), 'compteur de commentaires à 1');
select t.expect_rows(format($$update public.posts set body = 'modifié' where id = '%s'$$, :'post1'),
  0, 'Moussa ne modifie pas la publication d''Awa');
select t.expect_rows(format($$delete from public.posts where id = '%s'$$, :'post1'),
  0, 'Moussa ne supprime pas la publication d''Awa');
select t.expect_error(format($$update public.posts set like_count = 999 where id = '%s'$$, :'post1'),
  'permission denied', 'les compteurs ne sont pas modifiables à la main');

-- -------------------------------------------------------------- signalements
insert into public.reports (post_id, reason) values (:'post1', 'fausse_info');
select t.expect_error(format($$insert into public.reports (post_id, reason) values ('%s', 'spam')$$, :'post1'),
  'duplicate key', 'un membre ne signale qu''une fois la même publication');
select set_config('request.jwt.claim.sub', :'kader', false) \gset
insert into public.reports (post_id, reason) values (:'post1', 'fausse_info');
select t.assert((select status = 'visible' from public.post_cards where id = :'post1'), '2 signalements : toujours visible');
reset role;
insert into auth.users (email, raw_user_meta_data) values
  ('22670000005@test', jsonb_build_object('invite_code', :'c4', 'display_name', 'Issa', 'accepted_terms', true))
returning id as issa \gset
set role authenticated;
select set_config('request.jwt.claim.sub', :'issa', false) \gset
insert into public.reports (post_id, reason) values (:'post1', 'fausse_info');
select t.expect_rows(format($$select * from public.post_cards where id = '%s'$$, :'post1'),
  0, '3 signalements : masqué automatiquement pour les membres');
select set_config('request.jwt.claim.sub', :'awa', false) \gset
select t.assert((select status = 'masque' from public.post_cards where id = :'post1'), 'l''auteure voit sa publication marquée « masquée »');

-- -------------------------------------------------------------- Alva modère
select set_config('request.jwt.claim.sub', :'alva', false) \gset
select t.assert((select count(*) = 3 and bool_and(open_reports = 3) from public.moderation_queue()), 'Alva voit les 3 signalements');
select public.moderate_post(:'post1', 'retablir') \gset
select t.assert((select count(*) = 0 from public.moderation_queue()), 'publication rétablie : file vide');
select set_config('request.jwt.claim.sub', :'moussa', false) \gset
select t.expect_rows(format($$select * from public.post_cards where id = '%s'$$, :'post1'),
  1, 'publication à nouveau visible pour les membres');

select set_config('request.jwt.claim.sub', :'alva', false) \gset
select public.set_member_banned(:'kader', true) \gset
select t.expect_error(format($$select public.set_member_banned('%s', true)$$, :'alva'),
  'ACTION_INTERDITE', 'un admin ne peut pas se bannir lui-même');
select set_config('request.jwt.claim.sub', :'kader', false) \gset
select t.expect_rows('select * from public.post_cards', 0, 'membre banni : ne voit plus rien');
select t.expect_error($$select public.create_post('general', 'je reviens')$$, 'NON_AUTORISE', 'membre banni : ne publie plus');

select set_config('request.jwt.claim.sub', :'alva', false) \gset
select public.admin_reset_password(:'moussa', 'nouveau-mdp-2027') \gset
reset role;
select t.assert((select encrypted_password = extensions.crypt('nouveau-mdp-2027', encrypted_password)
                 from auth.users where id = :'moussa'), 'mot de passe de Moussa réinitialisé par Alva');

-- -------------------------------------------------------------- effacement
set role authenticated;
select set_config('request.jwt.claim.sub', :'awa', false) \gset
select public.delete_my_account() \gset
reset role;
select t.assert((select count(*) = 0 from public.profiles where id = :'awa'), 'Awa a supprimé son compte');
select t.assert((select count(*) = 0 from public.posts where author_id = :'awa'), 'ses publications sont parties avec');
set role authenticated;
select set_config('request.jwt.claim.sub', :'alva', false) \gset
select t.expect_error('select public.delete_my_account()', 'DERNIER_ADMIN', 'le dernier admin ne peut pas supprimer son compte');
reset role;

\echo 'Tous les tests de sécurité sont passés.'
