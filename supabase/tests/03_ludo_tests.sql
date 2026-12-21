-- Tests du Ludo (migration 0003). Se lance après 01 et 02 (mêmes membres).
\set ON_ERROR_STOP on
\set QUIET on

select id as alva from public.profiles where display_name = 'Alva' \gset
select id as moussa from public.profiles where display_name = 'Moussa Couture' \gset
select id as kader from public.profiles where display_name = 'Kader' \gset
select id as issa from public.profiles where display_name = 'Issa' \gset
select id as fatim from public.profiles where display_name = 'Fatim' \gset

-- Dé truqué pour les tests : on pioche dans une file, sinon tirage au hasard.
create table t.dice (id serial primary key, v int not null);
create or replace function public.ludo_random_die() returns int
language plpgsql volatile as $$
declare r int;
begin
  delete from t.dice where id = (select min(id) from t.dice) returning v into r;
  return coalesce(r, 1 + floor(random() * 6)::int);
end $$;
create function t.dice(variadic p int[]) returns void language sql as $$
  insert into t.dice (v) select unnest(p)
$$;
grant all on schema t to authenticated;
grant all on all tables in schema t to authenticated;
grant all on all sequences in schema t to authenticated;

-- -------------------------------------------------------------- défis
set role authenticated;
select set_config('request.jwt.claim.sub', :'moussa', false) \gset
select public.ludo_create(null, 'Qui me bat ce soir ?') as g1 \gset
select t.assert((select status = 'ouvert' and player_rouge = :'moussa' from public.ludo_games where id = :'g1'),
  'défi ouvert créé, le lanceur joue Rouge');
select t.expect_error(format('select public.ludo_accept(%L)', :'g1'), 'DEFI_INDISPONIBLE',
  'on ne peut pas accepter son propre défi');
select t.expect_error(format('select public.ludo_create(%L)', :'kader'), 'ADVERSAIRE_INVALIDE',
  'impossible de défier un membre suspendu');
select t.expect_error(format('select public.ludo_create(%L)', :'moussa'), 'ADVERSAIRE_INVALIDE',
  'impossible de se défier soi-même');
select t.expect_error('insert into public.ludo_games (zone_id, created_by) select home_zone_id, id from public.profiles limit 1',
  'permission denied', 'création directe d''une partie interdite');

select public.ludo_create(:'fatim', 'Revanche ?') as g2 \gset
select set_config('request.jwt.claim.sub', :'issa', false) \gset
select t.expect_error(format('select public.ludo_accept(%L)', :'g2'), 'DEFI_INDISPONIBLE',
  'un défi adressé à Fatim ne peut pas être pris par Issa');
select set_config('request.jwt.claim.sub', :'fatim', false) \gset
select public.ludo_cancel(:'g2') \gset
select t.assert((select status = 'annule' from public.ludo_games where id = :'g2'), 'Fatim peut refuser le défi');

select set_config('request.jwt.claim.sub', :'kader', false) \gset
select t.expect_error('select public.ludo_create()', 'NON_AUTORISE', 'un membre suspendu ne lance pas de défi');

-- -------------------------------------------------------------- début de partie
select set_config('request.jwt.claim.sub', :'issa', false) \gset
select t.dice(2);
select public.ludo_accept(:'g1') \gset
select t.assert((select status = 'en_cours' and player_jaune = :'issa' and turn = 'rouge' from public.ludo_games where id = :'g1'),
  'Issa accepte : partie lancée, Rouge commence (tirage au sort)');
select t.expect_error(format('select public.ludo_roll(%L)', :'g1'), 'PAS_TON_TOUR', 'on ne lance pas le dé hors de son tour');
select t.expect_error(format('update public.ludo_games set dice = 6 where id = %L', :'g1'), 'permission denied',
  'impossible de choisir son dé en modifiant la partie');

select set_config('request.jwt.claim.sub', :'moussa', false) \gset
select t.expect_error(format('select public.ludo_move(%L, 0)', :'g1'), 'LANCE_LE_DE', 'il faut lancer le dé avant de jouer');
select t.dice(3);
select public.ludo_roll(:'g1') \gset
select t.assert((select turn = 'jaune' and dice is null and last_event ->> 'type' = 'passe' from public.ludo_games where id = :'g1'),
  'tous les pions à la base et pas de 6 : la main passe');

select set_config('request.jwt.claim.sub', :'issa', false) \gset
select t.dice(6);
select public.ludo_roll(:'g1') \gset
select t.assert((select dice = 6 from public.ludo_games where id = :'g1'), 'un 6 permet de jouer');
select public.ludo_move(:'g1', 0) \gset
select t.assert((select (tokens -> 'jaune' ->> 0)::int = 0 and turn = 'jaune' from public.ludo_games where id = :'g1'),
  'le pion sort sur la case de départ et Jaune rejoue après un 6');
select t.dice(4);
select public.ludo_roll(:'g1') \gset
select t.expect_error(format('select public.ludo_move(%L, 1)', :'g1'), 'COUP_INTERDIT',
  'on ne sort pas un pion sans 6');
select public.ludo_move(:'g1', 0) \gset
select t.assert((select (tokens -> 'jaune' ->> 0)::int = 4 and turn = 'rouge' from public.ludo_games where id = :'g1'),
  'le pion avance de 4 et la main passe');

-- -------------------------------------------------------------- prise et case protégée
reset role;
update public.ludo_games set tokens = '{"rouge":[28,-1,-1,-1],"jaune":[4,-1,-1,-1]}', turn = 'rouge', dice = null
where id = :'g1';
set role authenticated;
select set_config('request.jwt.claim.sub', :'moussa', false) \gset
select t.dice(2);
select public.ludo_roll(:'g1') \gset
select public.ludo_move(:'g1', 0) \gset
select t.assert((select (tokens -> 'jaune' ->> 0)::int = -1 and (last_event ->> 'captured')::int = 1 and turn = 'rouge'
                 from public.ludo_games where id = :'g1'),
  'Rouge mange le pion jaune (retour à la base) et rejoue');

reset role;
update public.ludo_games set tokens = '{"rouge":[32,-1,-1,-1],"jaune":[8,-1,-1,-1]}', turn = 'rouge', dice = null
where id = :'g1';
set role authenticated;
select t.dice(2);
select public.ludo_roll(:'g1') \gset
select public.ludo_move(:'g1', 0) \gset
select t.assert((select (tokens -> 'jaune' ->> 0)::int = 8 and (tokens -> 'rouge' ->> 0)::int = 34
                 from public.ludo_games where id = :'g1'),
  'sur une case étoilée, pas de prise');

-- -------------------------------------------------------------- arrivée exacte et victoire
reset role;
update public.ludo_games set tokens = '{"rouge":[54,56,56,56],"jaune":[8,-1,-1,-1]}', turn = 'rouge', dice = null
where id = :'g1';
set role authenticated;
select set_config('request.jwt.claim.sub', :'moussa', false) \gset
select t.dice(3);
select public.ludo_roll(:'g1') \gset
select t.assert((select turn = 'jaune' and (tokens -> 'rouge' ->> 0)::int = 54 from public.ludo_games where id = :'g1'),
  'il faut le compte exact pour rentrer : un 3 depuis la case 54 ne joue pas');
select set_config('request.jwt.claim.sub', :'alva', false) \gset
select t.expect_error(format('select public.ludo_roll(%L)', :'g1'), 'PAS_TON_TOUR', 'un spectateur ne peut pas jouer');
select set_config('request.jwt.claim.sub', :'issa', false) \gset
select t.dice(1);
select public.ludo_move(:'g1', 0) from (select public.ludo_roll(:'g1')) x \gset
select set_config('request.jwt.claim.sub', :'moussa', false) \gset
select t.dice(2);
select public.ludo_roll(:'g1') \gset
select public.ludo_move(:'g1', 0) \gset
select t.assert((select status = 'termine' and winner = :'moussa' and end_reason = 'victoire' from public.ludo_games where id = :'g1'),
  'quatre pions arrivés : Moussa gagne');
select t.expect_error(format('select public.ludo_roll(%L)', :'g1'), 'PARTIE_TERMINEE', 'plus de coup après la fin');

-- -------------------------------------------------------------- forfait, abandon, classement
select public.ludo_create() as g3 \gset
select set_config('request.jwt.claim.sub', :'fatim', false) \gset
select t.dice(5);
select public.ludo_accept(:'g3') \gset
select set_config('request.jwt.claim.sub', :'moussa', false) \gset
select t.expect_error(format('select public.ludo_claim_forfeit(%L)', :'g3'), 'TROP_TOT',
  'pas de victoire par forfait avant 24 h d''inactivité');
reset role;
update public.ludo_games set last_action_at = now() - interval '25 hours' where id = :'g3';
set role authenticated;
select public.ludo_claim_forfeit(:'g3') \gset
select t.assert((select winner = :'moussa' and end_reason = 'forfait' from public.ludo_games where id = :'g3'),
  'après 24 h sans jouer, Moussa obtient la victoire par forfait');

select set_config('request.jwt.claim.sub', :'issa', false) \gset
select public.ludo_create() as g4 \gset
select set_config('request.jwt.claim.sub', :'fatim', false) \gset
select public.ludo_accept(:'g4') \gset
select public.ludo_resign(:'g4') \gset
select t.assert((select winner = :'issa' and end_reason = 'abandon' from public.ludo_games where id = :'g4'),
  'Fatim abandonne : Issa gagne');

select t.assert((select wins = 1 and games = 1 from public.ludo_leaderboard() where display_name = 'Moussa Couture'),
  'classement : seule la vraie victoire compte (forfait éclair exclu)');
select t.assert((select count(*) = 0 from public.ludo_leaderboard() where display_name = 'Fatim'),
  'classement : abandon avant 20 coups non compté');

-- -------------------------------------------------------------- limites et lecture
select set_config('request.jwt.claim.sub', :'issa', false) \gset
select count(public.ludo_create()) as nb from generate_series(1, 5) \gset
select t.expect_error('select public.ludo_create()', 'TROP_DE_PARTIES', 'au plus 5 défis ouverts ou en cours par membre');
select t.assert((select count(*) > 5 from public.ludo_games), 'les membres voient les parties du quartier');
reset role;
set role anon;
select t.expect_error('select * from public.ludo_games', 'permission denied', 'un visiteur non connecté ne voit pas les parties');
reset role;

-- -------------------------------------------------------------- 30 parties complètes au hasard
do $$
declare
  g public.ludo_games;
  v_gid uuid;
  v_ids uuid[];
  v_steps int;
  v_legal int[];
  v_total int := 0;
  n int;
begin
  select array_agg(id) into v_ids from (
    select id from public.profiles where display_name in ('Moussa Couture', 'Fatim') order by display_name) s;
  for n in 1..30 loop
    perform set_config('request.jwt.claim.sub', v_ids[1]::text, true);
    v_gid := public.ludo_create(v_ids[2]);
    perform set_config('request.jwt.claim.sub', v_ids[2]::text, true);
    perform public.ludo_accept(v_gid);
    v_steps := 0;
    loop
      select * into g from public.ludo_games where id = v_gid;
      exit when g.status = 'termine';
      v_steps := v_steps + 1;
      if v_steps > 5000 then raise exception 'FAIL: partie % sans fin', n; end if;
      perform set_config('request.jwt.claim.sub',
        (case when g.turn = 'rouge' then g.player_rouge else g.player_jaune end)::text, true);
      g := public.ludo_roll(v_gid);
      if g.dice is not null then
        v_legal := public.ludo_legal_tokens(g.tokens, g.turn, g.dice);
        perform public.ludo_move(v_gid, v_legal[1 + floor(random() * cardinality(v_legal))::int]);
      end if;
    end loop;
    if not (select bool_and((g.tokens -> (case when g.winner = g.player_rouge then 'rouge' else 'jaune' end) ->> i)::int = 56)
            from generate_series(0, 3) i) then
      raise exception 'FAIL: vainqueur sans ses 4 pions arrivés';
    end if;
    v_total := v_total + g.moves;
  end loop;
  raise notice 'OK: 30 parties complètes jouées au hasard sans erreur (% coups en moyenne)', v_total / 30;
end $$;

\echo 'Tous les tests du Ludo sont passés.'
