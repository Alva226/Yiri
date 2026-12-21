-- Tests des tournois et des notifications (migration 0005). Se lance après 01 à 04.
\set ON_ERROR_STOP on
\set QUIET on

select id as alva from public.profiles where display_name = 'Alva' \gset
select id as moussa from public.profiles where display_name = 'Moussa Couture' \gset
select id as kader from public.profiles where display_name = 'Kader' \gset
select id as issa from public.profiles where display_name = 'Issa' \gset
select id as fatim from public.profiles where display_name = 'Fatim' \gset

-- Quatre voisins de plus pour remplir les tournois.
insert into public.invitations (code, zone_id, max_uses, created_by)
select 'TOURN234', home_zone_id, 10, id from public.profiles where id = :'alva';
insert into auth.users (email, raw_user_meta_data)
select n || '@test', jsonb_build_object('invite_code', 'TOURN234', 'display_name', n, 'accepted_terms', true)
from unnest(array['Ali', 'Bibata', 'Rasmane', 'Zalissa']) as n;
select id as ali from public.profiles where display_name = 'Ali' \gset
select id as bibata from public.profiles where display_name = 'Bibata' \gset
select id as rasmane from public.profiles where display_name = 'Rasmane' \gset
select id as zalissa from public.profiles where display_name = 'Zalissa' \gset

\set REGLEMENT 'Participation gratuite et sans obligation d''achat. Le dernier joueur invaincu gagne le lot.'

-- -------------------------------------------------------------- création et inscriptions
set role authenticated;
select set_config('request.jwt.claim.sub', :'moussa', false) \gset
select t.expect_error($$select public.admin_create_competition('Tournoi pirate', 'Rien', null, repeat('x', 30))$$,
  'NON_AUTORISE', 'un membre ne crée pas de tournoi');

select set_config('request.jwt.claim.sub', :'alva', false) \gset
select public.admin_create_competition('Tournoi de Noël', 'Un pagne offert par Moussa Couture', 'Grand tournoi du quartier',
  :'REGLEMENT', 8, null, '+22670000001') as comp \gset
select t.assert((select status = 'inscriptions' and max_players = 8 from public.competitions where id = :'comp'),
  'l''admin crée un tournoi, inscriptions ouvertes');

select set_config('request.jwt.claim.sub', :'kader', false) \gset
select t.expect_error(format('select public.competition_join(%L)', :'comp'), 'NON_AUTORISE', 'un membre suspendu ne s''inscrit pas');

select set_config('request.jwt.claim.sub', :'moussa', false) \gset
select public.competition_join(:'comp') \gset
select public.competition_join(:'comp') \gset
select t.assert((select count(*) = 1 from public.competition_players where competition_id = :'comp' and player_id = :'moussa'),
  's''inscrire deux fois ne crée pas de doublon');
select t.expect_error('insert into public.competition_players (competition_id, player_id) select id, id from public.profiles limit 1',
  'permission denied', 'inscription directe interdite (passage par la fonction)');
select t.expect_error(format('select public.admin_start_competition(%L)', :'comp'), 'NON_AUTORISE', 'un membre ne lance pas le tournoi');

select set_config('request.jwt.claim.sub', :'issa', false) \gset
select public.competition_join(:'comp') \gset
select public.competition_leave(:'comp') \gset
select t.assert((select count(*) = 0 from public.competition_players where competition_id = :'comp' and player_id = :'issa'),
  'on peut se désinscrire avant le début');
select public.competition_join(:'comp') \gset
select set_config('request.jwt.claim.sub', :'fatim', false) \gset
select public.competition_join(:'comp') \gset
select set_config('request.jwt.claim.sub', :'ali', false) \gset
select public.competition_join(:'comp') \gset
select set_config('request.jwt.claim.sub', :'bibata', false) \gset
select public.competition_join(:'comp') \gset

-- tournoi complet
select set_config('request.jwt.claim.sub', :'alva', false) \gset
select public.admin_create_competition('Petit tournoi', 'Une recharge', null, :'REGLEMENT', 2) as comp2 \gset
select set_config('request.jwt.claim.sub', :'rasmane', false) \gset
select public.competition_join(:'comp2') \gset
select set_config('request.jwt.claim.sub', :'zalissa', false) \gset
select public.competition_join(:'comp2') \gset
select set_config('request.jwt.claim.sub', :'ali', false) \gset
select t.expect_error(format('select public.competition_join(%L)', :'comp2'), 'TOURNOI_COMPLET', 'plus de place : inscription refusée');

-- pas assez de joueurs
select set_config('request.jwt.claim.sub', :'alva', false) \gset
select public.admin_create_competition('Tournoi vide', 'Rien', null, :'REGLEMENT', 8) as comp3 \gset
select t.expect_error(format('select public.admin_start_competition(%L)', :'comp3'), 'PAS_ASSEZ_DE_JOUEURS',
  'impossible de lancer un tournoi avec moins de 2 joueurs');

-- -------------------------------------------------------------- lancement (5 joueurs)
select public.admin_start_competition(:'comp') \gset
select t.assert((select status = 'en_cours' and current_round = 1 from public.competitions where id = :'comp'),
  'le tournoi démarre au tour 1');
select t.assert((select count(*) filter (where player_b is not null) = 2 and count(*) filter (where player_b is null) = 1
                 from public.competition_matches where competition_id = :'comp' and round = 1),
  '5 joueurs : 2 matchs et 1 qualifié d''office');
select t.assert((select count(*) = 2 from public.ludo_games where competition_id = :'comp' and status = 'en_cours'),
  'les parties du tour 1 sont créées et commencées');
select set_config('request.jwt.claim.sub', :'zalissa', false) \gset
select t.expect_error(format('select public.competition_join(%L)', :'comp'), 'INSCRIPTIONS_FERMEES',
  'plus d''inscription une fois le tournoi lancé');

-- notifications : chacun ne voit que les siennes
select set_config('request.jwt.claim.sub', :'moussa', false) \gset
select t.assert((select count(*) >= 2 from public.notifications), 'Moussa a reçu ses notifications (début + match ou exemption)');
select t.assert((select bool_and(user_id = :'moussa') from public.notifications), 'on ne voit que ses propres notifications');
select t.expect_rows('update public.notifications set read_at = now()', (select count(*) from public.notifications)::int,
  'marquer ses notifications comme lues');
select t.expect_error('update public.notifications set body = ''faux''', 'permission denied', 'le texte d''une notification ne se modifie pas');
select t.expect_error(format($$insert into public.notifications (user_id, title, body) values ('%s', 'x', 'y')$$, :'issa'),
  'permission denied', 'un membre ne crée pas de notification pour un autre');

-- -------------------------------------------------------------- tournoi joué jusqu'au bout
reset role;
do $$
declare
  v_comp uuid := (select id from public.competitions where title = 'Tournoi de Noël');
  g public.ludo_games;
  v_gid uuid;
  v_legal int[];
  v_guard int := 0;
begin
  loop
    exit when (select status from public.competitions where id = v_comp) <> 'en_cours';
    select m.game_id into v_gid from public.competition_matches m
    where m.competition_id = v_comp and m.status = 'a_jouer' limit 1;
    if v_gid is null then raise exception 'FAIL: tournoi bloqué sans match à jouer'; end if;
    loop
      select * into g from public.ludo_games where id = v_gid;
      exit when g.status = 'termine';
      v_guard := v_guard + 1;
      if v_guard > 50000 then raise exception 'FAIL: tournoi sans fin'; end if;
      perform set_config('request.jwt.claim.sub',
        (case when g.turn = 'rouge' then g.player_rouge else g.player_jaune end)::text, true);
      g := public.ludo_roll(v_gid);
      if g.dice is not null then
        v_legal := public.ludo_legal_tokens(g.tokens, g.turn, g.dice);
        perform public.ludo_move(v_gid, v_legal[1 + floor(random() * cardinality(v_legal))::int]);
      end if;
    end loop;
  end loop;
  raise notice 'OK: tournoi de 5 joueurs joué jusqu''à la finale (% tours)',
    (select current_round from public.competitions where id = v_comp);
end $$;

select t.assert((select status = 'terminee' and winner_id is not null from public.competitions where id = :'comp'),
  'le tournoi se termine avec un vainqueur');
select winner_id as champion from public.competitions where id = :'comp' \gset
select t.assert((select count(*) = 1 from public.competition_players where competition_id = :'comp' and eliminated_round is null),
  'un seul joueur n''a pas été éliminé');
select t.assert((select player_id = :'champion' from public.competition_players
                 where competition_id = :'comp' and eliminated_round is null),
  'et c''est le vainqueur');
select t.assert((select count(*) = 1 from public.notifications
                 where user_id = :'champion' and body like 'Vous avez gagné le tournoi « Tournoi de Noël » ! Contactez l''équipe YIRI pour recevoir vos cadeaux : Un pagne offert par Moussa Couture.'),
  'le vainqueur reçoit « Vous avez gagné… contactez l''équipe YIRI pour vos cadeaux »');
select t.assert((select count(*) = 1 from public.notifications where user_id = :'alva' and title = '🏁 Tournoi terminé'),
  'l''admin est prévenu du nom du gagnant');
select t.assert((select count(*) >= 3 from public.notifications where title = 'Fin du parcours'
                 and body like '%Tournoi de Noël%'), 'les éliminés sont prévenus');

-- -------------------------------------------------------------- arbitrage et annulation
set role authenticated;
select set_config('request.jwt.claim.sub', :'alva', false) \gset
select public.admin_start_competition(:'comp2') \gset
select id as m2 from public.competition_matches where competition_id = :'comp2' \gset
select t.expect_error(format('select public.admin_award_match(%L, %L)', :'m2', :'moussa'), 'MATCH_INVALIDE',
  'on ne peut pas désigner vainqueur quelqu''un qui ne joue pas le match');
select public.admin_award_match(:'m2', :'zalissa') \gset
select t.assert((select status = 'terminee' and winner_id = :'zalissa' from public.competitions where id = :'comp2'),
  'l''admin tranche un match bloqué : le tournoi se termine');
select t.assert((select end_reason = 'forfait' from public.ludo_games where competition_id = :'comp2'),
  'la partie arbitrée est close par forfait');

select public.admin_create_competition('Tournoi annulé', 'Rien', null, :'REGLEMENT', 4) as comp4 \gset
select set_config('request.jwt.claim.sub', :'issa', false) \gset
select public.competition_join(:'comp4') \gset
select set_config('request.jwt.claim.sub', :'fatim', false) \gset
select public.competition_join(:'comp4') \gset
select set_config('request.jwt.claim.sub', :'alva', false) \gset
select public.admin_start_competition(:'comp4') \gset
select public.admin_cancel_competition(:'comp4') \gset
select t.assert((select status = 'annulee' from public.competitions where id = :'comp4'), 'l''admin peut annuler un tournoi');
select t.assert((select count(*) = 1 from public.ludo_games g where g.player_rouge in (:'issa', :'fatim')
                 and g.player_jaune in (:'issa', :'fatim') and g.status = 'en_cours' and g.competition_id is null),
  'la partie en cours continue en amical');

-- -------------------------------------------------------------- lecture
select set_config('request.jwt.claim.sub', :'rasmane', false) \gset
select t.assert((select count(*) >= 4 from public.competitions), 'les membres voient les tournois du quartier');
select t.assert((select count(*) > 0 from public.competition_matches), 'et leurs matchs');
reset role;
set role anon;
select t.expect_error('select * from public.competitions', 'permission denied', 'un visiteur ne voit pas les tournois');
reset role;

\echo 'Tous les tests des tournois sont passés.'
