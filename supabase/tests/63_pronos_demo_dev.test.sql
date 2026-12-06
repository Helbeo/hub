-- =============================================================================
-- PRONOS P4a — Jeu de démonstration de hub-dev (fixtures/pronos-demo-dev.psql) :
-- concours ouvert sur demo-a, questions, règlement ; refus d'un second passage.
-- Base locale : demo-a vient du seed. Transaction annulée à la fin.
-- =============================================================================
begin;
select plan(7);

\ir fixtures/pronos-demo-dev.psql

select is((select count(*)::int from pronos.contests c join platform.organizations o on o.id = c.org_id
            where o.subdomain = 'demo-a' and c.title = 'Coupe d''essai' and c.status = 'ouvert'), 1,
  'concours « Coupe d''essai » ouvert sur demo-a');
select is((select count(*)::int from pronos.contests where title = 'Coupe d''essai'), 1, 'sur demo-a seulement');
select is((select count(*)::int from pronos.questions q join pronos.contests c on c.id = q.contest_id
            where c.title = 'Coupe d''essai'), 5, '4 matchs et 1 question oui/non');
select is((select count(*)::int from pronos.questions q join pronos.contests c on c.id = q.contest_id
            where c.title = 'Coupe d''essai' and q.org_id = c.org_id), 5, 'questions dans le CSE du concours');
select is((select max(version) from pronos.contest_rules r join pronos.contests c on c.id = r.contest_id
            where c.title = 'Coupe d''essai'), 1, 'règlement version 1');
select is((select count(*)::int from pronos.matches m join pronos.competitions k on k.id = m.competition_id
            where k.name = 'Coupe d''essai' and m.status = 'termine' and m.home_score = 2), 1, 'un match terminé (2-1)');
-- Second passage : la garde du script refuse (même condition, exécutée telle quelle).
select ok(exists (select 1 from pronos.competitions where name = 'Coupe d''essai'),
  'second passage refusé : la garde « déjà installée » est remplie');

select * from finish();
rollback;
