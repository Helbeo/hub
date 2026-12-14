-- =============================================================================
-- Sondages et votes (migration 28) — Schéma sondages : droits (liste fermée), clés
-- composites, isolation entre CSE, vote secret (aucune lecture des votes, totaux
-- seulement), visibilité des résultats, contrôles des fonctions, anonymisation au
-- départ, module suspendu.
-- Tout se passe dans une transaction annulée à la fin : la base reste propre.
-- Jeu d'essai : celui du socle (fixtures/platform.psql), SONDAGES actif sur a et b.
-- =============================================================================
begin;
\ir fixtures/platform.psql
select no_plan();

insert into platform.org_modules (org_id, module) values (tests.id('a.org'), 'sondages'), (tests.id('b.org'), 'sondages');

-- Outils : appel d'une fonction ; renvoie le résultat ou « erreur : <message> ».
create function tests.sd_save(p_id uuid, p_question text, p_options text[], p_multiple boolean default false,
                              p_visibility text default 'apres_vote', p_closes_on date default null) returns text
language plpgsql as $$
begin
  return sondages.save_poll(p_id, p_question, null, p_options, p_multiple, p_visibility, p_closes_on) ->> 'id';
exception when others then
  return 'erreur : ' || sqlerrm;
end $$;

create function tests.sd_vote(p_poll uuid, p_options uuid[]) returns text
language plpgsql as $$
begin
  return sondages.vote(p_poll, p_options) ->> 'my_votes';
exception when others then
  return 'erreur : ' || sqlerrm;
end $$;

-- Sondage vu par l'appelant dans get_polls (null s'il ne le voit pas).
create function tests.sd_poll(p_poll uuid) returns jsonb
language plpgsql as $$
declare r jsonb;
begin
  select e into r from jsonb_array_elements(sondages.get_polls()) e where e ->> 'id' = p_poll::text;
  return r;
exception when others then
  return jsonb_build_object('erreur', sqlerrm);
end $$;

-- Totaux par choix, dans l'ordre (« - » quand ils sont cachés), et nombre de votants.
create function tests.sd_results(p_poll uuid) returns text
language sql as $$
  select concat_ws(' ', string_agg(coalesce(o ->> 'votes', '-'), ',' order by n), 'votants=' || (tests.sd_poll(p_poll) ->> 'voters'))
    from jsonb_array_elements(tests.sd_poll(p_poll) -> 'options') with ordinality t(o, n)
$$;

create function tests.sd_option(p_poll uuid, p_position int) returns uuid
language sql security definer set search_path = '' as $$
  select o.id from sondages.options o where o.poll_id = p_poll and o.position = p_position
$$;

create function tests.sd_functions(p_role text) returns text[]
language sql stable as $$
  select coalesce(array_agg(n.nspname || '.' || p.proname order by n.nspname, p.proname), '{}')
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('sondages', 'sondages_private') and has_function_privilege(p_role, p.oid, 'EXECUTE')
$$;

create function tests.sd_tables(p_role text, p_write boolean) returns text[]
language sql stable as $$
  select coalesce(array_agg(ns.nspname || '.' || c.relname order by ns.nspname, c.relname), '{}')
    from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
   where ns.nspname in ('sondages', 'sondages_private') and c.relkind in ('r', 'p', 'v')
     and case when p_write
              then has_table_privilege(p_role, c.oid, 'INSERT') or has_table_privilege(p_role, c.oid, 'DELETE')
                   or has_any_column_privilege(p_role, c.oid, 'UPDATE') or has_any_column_privilege(p_role, c.oid, 'INSERT')
              else has_any_column_privilege(p_role, c.oid, 'SELECT') end
$$;

grant execute on all functions in schema tests to anon, authenticated;

-- =============================================================================
-- 1. Schémas, tables, droits (liste fermée)
-- =============================================================================
select has_schema('sondages', 'le schéma sondages existe');
select has_schema('sondages_private', 'le schéma sondages_private existe');
select tables_are('sondages', array['polls', 'options', 'votes']::name[], 'sondages : sondages, choix, votes, et aucune autre');
select tables_are('sondages_private', array[]::name[], 'sondages_private : aucune table');
select is((select name from platform.modules where code = 'sondages'), 'Sondages', 'catalogue du socle : sondages');

select is(
  (select coalesce(array_agg(c.relname::text order by c.relname), '{}')
     from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('sondages', 'sondages_private') and c.relkind in ('r', 'p') and not c.relrowsecurity),
  '{}'::text[], 'RLS activée sur toutes les tables de sondages');

select schema_privs_are('sondages', 'anon', array[]::text[], 'anon : aucun accès au schéma sondages');
select schema_privs_are('sondages', 'authenticated', array['USAGE'], 'authenticated : USAGE seul sur sondages');
select schema_privs_are('sondages_private', 'anon', array[]::text[], 'anon : aucun accès à sondages_private');
select schema_privs_are('sondages_private', 'authenticated', array['USAGE'], 'authenticated : USAGE seul sur sondages_private (aide RLS)');
select schema_privs_are('sondages_private', 'service_role', array[]::text[], 'service_role : aucun accès à sondages_private');

select is(tests.sd_tables('anon', false), '{}'::text[], 'anon : aucune table lisible');
select is(tests.sd_tables('authenticated', false), array['sondages.options', 'sondages.polls'],
  'authenticated : lit sondages et choix ; jamais les votes (vote secret)');
select is(tests.sd_tables('service_role', false), '{}'::text[], 'service_role : aucune table lisible');
select is(tests.sd_tables('anon', true), '{}'::text[], 'anon : aucune écriture');
select is(tests.sd_tables('authenticated', true), '{}'::text[], 'authenticated : aucune écriture directe');
select is(tests.sd_tables('service_role', true), '{}'::text[], 'service_role : aucune écriture directe');

select is(tests.sd_functions('anon'), '{}'::text[], 'anon : aucune fonction de sondages');
select is(tests.sd_functions('authenticated'),
  array['sondages.delete_poll', 'sondages.get_polls', 'sondages.save_poll', 'sondages.set_poll_closed', 'sondages.vote',
        'sondages_private.in_my_org'],
  'authenticated : liste fermée (exceptions advisor 0029 de plan-sondages.md) ; ni is_open, ni require_member, ni require_admin');
select is(tests.sd_functions('service_role'), '{}'::text[], 'service_role : aucune fonction de sondages');

select is(
  (select coalesce(array_agg(n.nspname || '.' || p.proname order by p.proname), '{}')
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('sondages', 'sondages_private')
      and not (p.prosecdef and p.proconfig = array['search_path=""'])),
  '{}'::text[], 'toutes les fonctions de sondages : security definer, search_path vide');

-- Le socle n'a pas bougé.
select is(tests.executable_functions('service_role'),
  array['platform.can_access_platform', 'platform.can_join', 'platform.count_join_attempts', 'platform.invite_admin', 'platform.record_join_attempt', 'platform.set_org_module'],
  'socle : fonctions du rôle serveur inchangées');

-- =============================================================================
-- 2. Création par l'admin, contrôles de save_poll
-- =============================================================================
select tests.login_as('a.m1');
select is(tests.sd_save(null, 'Sortie ?', array['Bowling', 'Karting']), 'erreur : Action réservée aux admins du CSE.',
  'un membre ne crée pas de sondage');
select tests.logout();

select tests.login_as('a.admin');
select is(tests.sd_save(null, '  ', array['A', 'B']), 'erreur : Écrivez la question du sondage.', 'question obligatoire');
select is(tests.sd_save(null, 'Q', array['A', '  ']), 'erreur : Proposez au moins 2 choix.', 'au moins 2 choix (lignes vides ignorées)');
select is(tests.sd_save(null, 'Q', array['1','2','3','4','5','6','7','8','9','10','11']), 'erreur : Proposez 10 choix au plus.', '10 choix au plus');
select is(tests.sd_save(null, 'Q', array['Bowling', 'bowling ']), 'erreur : Deux choix sont identiques.', 'choix distincts (casse ignorée)');
select is(tests.sd_save(null, 'Q', array['A', repeat('x', 121)]), 'erreur : Un choix ne doit pas dépasser 120 caractères.', 'choix de 120 caractères au plus');
select is(tests.sd_save(null, repeat('q', 201), array['A', 'B']), 'erreur : La question ne doit pas dépasser 200 caractères.', 'question de 200 caractères au plus');
select is(tests.sd_save(null, 'Q', array['A', 'B'], false, 'jamais'), 'erreur : Réglage des résultats invalide.', 'réglage des résultats contrôlé');
select is(tests.sd_save(null, 'Q', array['A', 'B'], false, 'apres_vote', (now() at time zone 'Europe/Paris')::date - 1),
  'erreur : La date de fin est déjà passée.', 'date de fin passée refusée à la création');

-- Sondage 1 : un seul choix, résultats après le vote. Sondage 2 : plusieurs réponses,
-- résultats à la clôture, fin aujourd'hui (ouvert jusqu'à minuit à Paris).
select tests.sd_save(null, ' Quelle sortie ? ', array[' Bowling ', 'Karting', 'Escape game']) as s1 \gset
select tests.sd_save(null, 'Thème de la soirée', array['Années 80', 'Casino', 'Pirates'], true, 'a_la_cloture',
                     (now() at time zone 'Europe/Paris')::date) as s2 \gset
select tests.logout();
insert into tests.ids (key, id) values ('s1', :'s1'), ('s2', :'s2');

select is((select question || '|' || multiple || '|' || results_visibility from sondages.polls where id = tests.id('s1')),
  'Quelle sortie ?|false|apres_vote', 'sondage 1 enregistré, question nettoyée');
select is((select string_agg(label, ',' order by position) from sondages.options where poll_id = tests.id('s1')),
  'Bowling,Karting,Escape game', 'choix enregistrés dans l''ordre, nettoyés');
select is((select closes_at from sondages.polls where id = tests.id('s2')),
  (((now() at time zone 'Europe/Paris')::date + 1)::timestamp at time zone 'Europe/Paris'),
  'date de fin : ouvert jusqu''à minuit (Paris) après le dernier jour');
select is((select count(*)::int from platform.audit_log where org_id = tests.id('a.org') and action = 'create_poll'), 2, 'créations journalisées');

-- =============================================================================
-- 3. Clés étrangères composites (en postgres : même sans RLS, la base refuse)
-- =============================================================================
select throws_ok(format($$insert into sondages.options (poll_id, org_id, position, label) values (%L, %L, 9, 'X')$$,
  tests.id('s1'), tests.id('b.org')), '23503', null, 'choix rattaché à un sondage d''un autre CSE : refusé');
select throws_ok(format($$insert into sondages.votes (poll_id, option_id, org_id, user_id, ballot_id) values (%L, %L, %L, %L, gen_random_uuid())$$,
  tests.id('s2'), tests.sd_option(tests.id('s1'), 1), tests.id('a.org'), tests.id('a.m1')), '23503', null,
  'vote pour le choix d''un autre sondage : refusé');
select throws_ok(format($$insert into sondages.votes (poll_id, option_id, org_id, user_id, ballot_id) values (%L, %L, %L, %L, gen_random_uuid())$$,
  tests.id('s1'), tests.sd_option(tests.id('s1'), 1), tests.id('a.org'), tests.id('b.m1')), '23503', null,
  'vote d''un membre d''un autre CSE : refusé');

-- =============================================================================
-- 4. Voter (un choix ; résultats après le vote)
-- =============================================================================
select tests.login_as('a.m1');
select is(tests.sd_results(tests.id('s1')), '-,-,- votants=0', 'avant son vote : totaux cachés');
select is(tests.sd_poll(tests.id('s1')) ->> 'open', 'true', 'sondage ouvert');
select is(tests.sd_vote(tests.id('s1'), array[tests.sd_option(tests.id('s1'), 1), tests.sd_option(tests.id('s1'), 2)]),
  'erreur : Un seul choix possible pour ce sondage.', 'un seul choix : deux choix refusés');
select is(tests.sd_vote(tests.id('s1'), array[tests.sd_option(tests.id('s2'), 1)]), 'erreur : Choix introuvable.', 'choix d''un autre sondage refusé');
select is(tests.sd_vote(tests.id('s1'), array[tests.sd_option(tests.id('s1'), 2)]),
  format('["%s"]', tests.sd_option(tests.id('s1'), 2)), 'vote enregistré');
select is(tests.sd_results(tests.id('s1')), '0,1,0 votants=1', 'après son vote : totaux visibles');
select is(tests.sd_poll(tests.id('s1')) -> 'my_votes', jsonb_build_array(tests.sd_option(tests.id('s1'), 2)), 'son choix est rappelé');
select is(tests.sd_vote(tests.id('s1'), array[tests.sd_option(tests.id('s1'), 1)]),
  format('["%s"]', tests.sd_option(tests.id('s1'), 1)), 'changer son vote');
select is(tests.sd_results(tests.id('s1')), '1,0,0 votants=1', 'changement : l''ancien choix est retiré');
select throws_ok($$select count(*) from sondages.votes$$, '42501', null, 'vote secret : la table des votes est illisible');
select tests.logout();

select tests.login_as('a.m2');
select is(tests.sd_results(tests.id('s1')), '-,-,- votants=1', 'un autre membre : nombre de votants seul, totaux cachés avant son vote');
select is(tests.sd_poll(tests.id('s1')) -> 'my_votes', '[]'::jsonb, 'un autre membre : aucun vote à lui');
select is(tests.sd_vote(tests.id('s1'), array[tests.sd_option(tests.id('s1'), 1)]), format('["%s"]', tests.sd_option(tests.id('s1'), 1)), 'm2 vote');
select is(tests.sd_results(tests.id('s1')), '2,0,0 votants=2', 'm2 voit les totaux');
select is(tests.sd_vote(tests.id('s1'), array[]::uuid[]), '[]', 'retirer son vote (liste vide)');
select is(tests.sd_results(tests.id('s1')), '-,-,- votants=1', 'vote retiré : totaux de nouveau cachés');
select throws_ok($$select count(*) from sondages.votes$$, '42501', null, 'm2 : votes illisibles');
select tests.logout();

-- =============================================================================
-- 5. Plusieurs réponses ; résultats à la clôture ; clôture et réouverture
-- =============================================================================
select tests.login_as('a.m1');
select is(tests.sd_vote(tests.id('s2'), array[tests.sd_option(tests.id('s2'), 1), tests.sd_option(tests.id('s2'), 3), tests.sd_option(tests.id('s2'), 3)]),
  (select jsonb_agg(x order by x)::text from unnest(array[tests.sd_option(tests.id('s2'), 1), tests.sd_option(tests.id('s2'), 3)]) x),
  'plusieurs réponses : deux choix (doublon ignoré)');
select is(tests.sd_results(tests.id('s2')), '-,-,- votants=1', 'résultats à la clôture : cachés même après son vote');
select tests.logout();

select tests.login_as('a.admin');
select is(tests.sd_results(tests.id('s2')), '1,0,1 votants=1', 'admin : totaux toujours visibles');
select is((sondages.set_poll_closed(tests.id('s2'), true)) ->> 'closed', 'true', 'admin : clôture le sondage');
select tests.logout();

select tests.login_as('a.m1');
select is(tests.sd_poll(tests.id('s2')) ->> 'open', 'false', 'sondage clos');
select is(tests.sd_results(tests.id('s2')), '1,0,1 votants=1', 'clos : totaux visibles');
select is(tests.sd_vote(tests.id('s2'), array[tests.sd_option(tests.id('s2'), 2)]), 'erreur : Ce sondage est clos.', 'clos : plus de vote');
select is(tests.sd_vote(tests.id('s2'), array[]::uuid[]), 'erreur : Ce sondage est clos.', 'clos : vote non retirable');
select throws_ok(format('select sondages.set_poll_closed(%L, false)', tests.id('s2')), '42501', null, 'un membre ne rouvre pas');
select tests.logout();

select tests.login_as('a.m2');
select is(tests.sd_results(tests.id('s2')), '1,0,1 votants=1', 'clos : totaux visibles même sans avoir voté');
select tests.logout();

select tests.login_as('a.admin');
select is((sondages.set_poll_closed(tests.id('s2'), false)) ->> 'closed', 'false', 'admin : rouvre le sondage');
select tests.logout();
select tests.login_as('a.m2');
select is(tests.sd_poll(tests.id('s2')) ->> 'open', 'true', 'rouvert');
select tests.logout();

-- Date de fin passée : clos, et réouverture refusée tant que la date n'est pas changée.
update sondages.polls set closes_at = now() - interval '1 minute' where id = tests.id('s2');
select tests.login_as('a.m1');
select is(tests.sd_poll(tests.id('s2')) ->> 'open', 'false', 'date de fin passée : clos');
select is(tests.sd_vote(tests.id('s2'), array[tests.sd_option(tests.id('s2'), 2)]), 'erreur : Ce sondage est clos.', 'date de fin passée : plus de vote');
select tests.logout();
select tests.login_as('a.admin');
select throws_ok(format('select sondages.set_poll_closed(%L, false)', tests.id('s2')), 'P0001',
  'La date de fin est passée : changez-la pour rouvrir le sondage.', 'réouverture refusée après la date de fin');
select tests.logout();

-- =============================================================================
-- 6. Modifier : choix figés après le premier vote
-- =============================================================================
select tests.login_as('a.admin');
select is(tests.sd_save(tests.id('s1'), 'Quelle sortie en janvier ?', array['Bowling', 'Karting', 'Escape game']), tests.id('s1')::text,
  'modifier la question après des votes : permis');
select is(tests.sd_save(tests.id('s1'), 'Quelle sortie ?', array['Bowling', 'Laser game']),
  'erreur : Des votes sont déjà enregistrés : les choix ne peuvent plus changer.', 'changer les choix après un vote : refusé');
select is(tests.sd_save(tests.id('s1'), 'Quelle sortie ?', array['Bowling', 'Karting', 'Escape game'], true),
  'erreur : Des votes sont déjà enregistrés : le nombre de réponses ne peut plus changer.', 'passer à plusieurs réponses après un vote : refusé');
select tests.sd_save(null, 'Cadeau de Noël', array['Chocolats', 'Bon d''achat']) as s3 \gset
select is(tests.sd_save(:'s3', 'Cadeau de Noël', array['Chocolats', 'Bon d''achat', 'Plaid']), :'s3',
  'sans vote : choix modifiables');
select tests.logout();
insert into tests.ids (key, id) values ('s3', :'s3');
select is((select string_agg(label, ',' order by position) from sondages.options where poll_id = tests.id('s3')),
  'Chocolats,Bon d''achat,Plaid', 'choix remplacés');
select is((select question from sondages.polls where id = tests.id('s1')), 'Quelle sortie en janvier ?', 'question modifiée');

-- =============================================================================
-- 7. Isolation entre CSE
-- =============================================================================
select tests.login_as('b.m1');
select is(tests.sd_poll(tests.id('s1')), null, 'membre de B : ne voit pas les sondages de A');
select is((select count(*)::int from sondages.polls where org_id = tests.id('a.org')), 0, 'membre de B : aucun sondage de A par l''API');
select is((select count(*)::int from sondages.options where org_id = tests.id('a.org')), 0, 'membre de B : aucun choix de A');
select is(tests.sd_vote(tests.id('s1'), array[tests.sd_option(tests.id('s1'), 1)]), 'erreur : Sondage introuvable.', 'membre de B : ne vote pas à un sondage de A');
select tests.logout();

select tests.login_as('b.admin');
select is(tests.sd_save(tests.id('s1'), 'Piraté', array['A', 'B']), 'erreur : Sondage introuvable.', 'admin de B : ne modifie pas un sondage de A');
select throws_ok(format('select sondages.set_poll_closed(%L, true)', tests.id('s1')), 'P0001', 'Sondage introuvable.', 'admin de B : ne clôt pas un sondage de A');
select throws_ok(format('select sondages.delete_poll(%L)', tests.id('s1')), 'P0001', 'Sondage introuvable.', 'admin de B : ne supprime pas un sondage de A');
select is(jsonb_array_length(sondages.get_polls()), 0, 'admin de B : aucun sondage');
select tests.logout();

select tests.login_as('nobody');
select throws_ok('select sondages.get_polls()', '42501', null, 'compte sans CSE : refusé');
select is((select count(*)::int from sondages.polls), 0, 'compte sans CSE : aucun sondage');
select tests.logout();

select tests.login_anon();
select throws_ok('select sondages.get_polls()', '42501', null, 'anon : refusé');
select throws_ok('select count(*) from sondages.polls', '42501', null, 'anon : table illisible');
select tests.logout();

-- Super-admin : sondages et choix de tous les CSE (comme le socle), jamais les votes.
select tests.login_as('super');
select cmp_ok((select count(*)::int from sondages.polls where org_id = tests.id('a.org')), '>=', 3, 'super-admin : voit les sondages');
select throws_ok('select count(*) from sondages.votes', '42501', null, 'super-admin : votes illisibles');
select throws_ok('select sondages.get_polls()', '42501', null, 'super-admin (sans CSE) : get_polls refusé');
select tests.logout();

-- =============================================================================
-- 8. Départ d'un membre : ses votes restent, anonymisés
-- =============================================================================
delete from platform.memberships where user_id = tests.id('a.m1');
select is((select count(*)::int from sondages.votes where poll_id = tests.id('s1') and user_id is null), 1, 'départ : vote gardé, anonymisé');
select tests.login_as('a.admin');
select is(tests.sd_results(tests.id('s1')), '1,0,0 votants=1', 'départ : résultats inchangés');
select is(tests.sd_results(tests.id('s2')), '1,0,1 votants=1', 'départ : un votant à plusieurs réponses compte une fois');
select tests.logout();

-- =============================================================================
-- 9. Module suspendu : plus rien de visible ni de votable
-- =============================================================================
update platform.org_modules set disabled_at = now() where org_id = tests.id('a.org') and module = 'sondages';
select tests.login_as('a.m2');
select is((select count(*)::int from sondages.polls), 0, 'SONDAGES suspendu : aucun sondage visible');
select throws_ok('select sondages.get_polls()', '42501', null, 'SONDAGES suspendu : get_polls refusé');
select throws_ok(format('select sondages.vote(%L, array[%L]::uuid[])', tests.id('s3'), tests.sd_option(tests.id('s3'), 1)), '42501', null,
  'SONDAGES suspendu : vote refusé');
select tests.logout();
select tests.login_as('a.admin');
select is(tests.sd_save(null, 'Q', array['A', 'B']), 'erreur : Action réservée aux membres du CSE.', 'SONDAGES suspendu : création refusée');
select tests.logout();
update platform.org_modules set disabled_at = null where org_id = tests.id('a.org') and module = 'sondages';

-- =============================================================================
-- 10. Suppression (admin) : choix et votes compris, journalisée
-- =============================================================================
select tests.login_as('a.m2');
select throws_ok(format('select sondages.delete_poll(%L)', tests.id('s1')), '42501', null, 'un membre ne supprime pas');
select tests.logout();
select tests.login_as('a.admin');
select is((sondages.delete_poll(tests.id('s1'))) ->> 'id', tests.id('s1')::text, 'admin : supprime le sondage');
select is(tests.sd_poll(tests.id('s1')), null, 'supprimé : plus dans la liste');
select tests.logout();
select is((select count(*)::int from sondages.options where poll_id = tests.id('s1')), 0, 'suppression : choix supprimés');
select is((select count(*)::int from sondages.votes where poll_id = tests.id('s1')), 0, 'suppression : votes supprimés');
select is((select array_agg(distinct action order by action) from platform.audit_log where org_id = tests.id('a.org') and action like '%_poll'),
  array['close_poll', 'create_poll', 'delete_poll', 'reopen_poll', 'update_poll'], 'actions de l''admin journalisées');

select * from finish();
rollback;
