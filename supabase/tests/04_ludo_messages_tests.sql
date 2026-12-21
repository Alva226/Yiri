-- Tests de la messagerie de jeu (migration 0004). Se lance après 01 à 03.
\set ON_ERROR_STOP on
\set QUIET on

select id as alva from public.profiles where display_name = 'Alva' \gset
select id as moussa from public.profiles where display_name = 'Moussa Couture' \gset
select id as kader from public.profiles where display_name = 'Kader' \gset
select id as issa from public.profiles where display_name = 'Issa' \gset
select id as fatim from public.profiles where display_name = 'Fatim' \gset

-- Une partie Moussa (Rouge) contre Fatim (Jaune)
set role authenticated;
select set_config('request.jwt.claim.sub', :'moussa', false) \gset
select public.ludo_create(:'fatim', 'On joue ?') as g \gset
select t.expect_rows(format($$insert into public.ludo_messages (game_id, body) values ('%s', 'Tu es prête ?')$$, :'g'),
  1, 'le lanceur écrit à la personne défiée avant le début');
select set_config('request.jwt.claim.sub', :'fatim', false) \gset
select t.expect_rows(format($$insert into public.ludo_messages (game_id, body) values ('%s', 'J''arrive !')$$, :'g'),
  1, 'la personne défiée répond');
select public.ludo_accept(:'g') \gset
select t.assert((select count(*) = 2 from public.ludo_messages where game_id = :'g'), 'les deux joueurs voient la conversation');

select set_config('request.jwt.claim.sub', :'issa', false) \gset
select t.expect_rows(format($$select * from public.ludo_messages where game_id = '%s'$$, :'g'),
  0, 'un autre membre ne lit pas la conversation');
select t.expect_error(format($$insert into public.ludo_messages (game_id, body) values ('%s', 'je m''incruste')$$, :'g'),
  'row-level security', 'un autre membre ne peut pas écrire dans la partie');
select set_config('request.jwt.claim.sub', :'alva', false) \gset
select t.expect_rows(format($$select * from public.ludo_messages where game_id = '%s'$$, :'g'),
  0, 'même l''admin ne lit pas les conversations privées');

select set_config('request.jwt.claim.sub', :'moussa', false) \gset
select t.expect_error(format($$insert into public.ludo_messages (game_id, body, author_id) values ('%s', 'faux', '%s')$$, :'g', :'fatim'),
  'permission denied', 'impossible d''écrire au nom de l''adversaire');
select t.expect_error(format($$insert into public.ludo_messages (game_id, body) values ('%s', '   ')$$, :'g'),
  'check constraint', 'message vide refusé');
select t.expect_error(format($$insert into public.ludo_messages (game_id, body) values ('%s', repeat('x', 301))$$, :'g'),
  'check constraint', 'message de plus de 300 caractères refusé');
select t.expect_error(format($$update public.ludo_messages set body = 'modifié' where game_id = '%s'$$, :'g'),
  'permission denied', 'un message envoyé ne se modifie pas');

-- -------------------------------------------------------------- signalement
select set_config('request.jwt.claim.sub', :'moussa', false) \gset
insert into public.ludo_messages (game_id, body) values (:'g', 'Message déplacé') returning id as bad \gset
select set_config('request.jwt.claim.sub', :'fatim', false) \gset
insert into public.reports (ludo_message_id, reason) values (:'bad', 'insulte');
select t.expect_rows(format($$select * from public.ludo_messages where id = '%s'$$, :'bad'),
  0, 'message signalé : masqué tout de suite pour la personne qui l''a reçu');
select set_config('request.jwt.claim.sub', :'moussa', false) \gset
select t.assert((select status = 'masque' from public.ludo_messages where id = :'bad'),
  'l''auteur voit son message marqué « masqué »');
select set_config('request.jwt.claim.sub', :'alva', false) \gset
select t.assert((select count(*) = 1 from public.moderation_queue()
                 where target_type = 'message' and target_text = 'Message déplacé' and target_author_name = 'Moussa Couture'),
  'le message signalé arrive dans la file de modération');
select public.moderate_ludo_message(:'bad', 'retablir') \gset
select set_config('request.jwt.claim.sub', :'fatim', false) \gset
select t.expect_rows(format($$select * from public.ludo_messages where id = '%s'$$, :'bad'),
  1, 'un modérateur peut rétablir le message');
select t.expect_error(format($$select public.moderate_ludo_message('%s', 'masquer')$$, :'bad'),
  'NON_AUTORISE', 'un joueur ne modère pas');

-- -------------------------------------------------------------- suppression, limites
select set_config('request.jwt.claim.sub', :'fatim', false) \gset
select t.expect_rows(format($$delete from public.ludo_messages where id = '%s'$$, :'bad'),
  0, 'on ne supprime pas le message de l''autre');
select set_config('request.jwt.claim.sub', :'moussa', false) \gset
select t.expect_rows(format($$delete from public.ludo_messages where id = '%s'$$, :'bad'),
  1, 'on peut supprimer son propre message');

select t.expect_rows(format($$insert into public.ludo_messages (game_id, body) select '%s', 'm' || i from generate_series(1, 19) i$$, :'g'),
  19, 'une rafale de messages passe');
select t.expect_error(format($$insert into public.ludo_messages (game_id, body) values ('%s', 'encore')$$, :'g'),
  'TROP_DE_MESSAGES', 'au-delà de 20 messages par minute : refusé');

select public.ludo_create(:'issa') as g2 \gset
select public.ludo_cancel(:'g2') \gset
reset role;
update public.ludo_messages set created_at = now() - interval '2 minutes' where author_id = :'moussa';
set role authenticated;
select t.expect_error(format($$insert into public.ludo_messages (game_id, body) values ('%s', 'allo ?')$$, :'g2'),
  'PARTIE_TERMINEE', 'pas de message dans un défi annulé');

select set_config('request.jwt.claim.sub', :'kader', false) \gset
select t.expect_rows('select * from public.ludo_messages', 0, 'un membre suspendu ne lit plus rien');
reset role;

\echo 'Tous les tests de la messagerie sont passés.'
