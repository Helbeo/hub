-- =============================================================================
-- Boîte à idées (migration 27) — Schéma idees : droits (liste fermée), aucun accès
-- direct aux tables, clés composites, isolation entre CSE, règles des idées et des
-- soutiens (votes positifs), statut et modération par les admins, départ d'un membre,
-- module suspendu ou non activé.
-- Tout se passe dans une transaction annulée à la fin : la base reste propre.
-- Jeu d'essai : celui du socle (fixtures/platform.psql), Boîte à idées active sur a et b.
-- =============================================================================
begin;
\ir fixtures/platform.psql
select no_plan();

-- -----------------------------------------------------------------------------
-- Jeu d'essai (en postgres, sans RLS)
-- -----------------------------------------------------------------------------
insert into platform.org_modules (org_id, module) values (tests.id('a.org'), 'idees'), (tests.id('b.org'), 'idees');

-- Une idée de b.m1 sur le CSE B, soutenue par b.m2.
insert into idees.ideas (id, org_id, user_id, title) values
  (tests.new_id('i.b'), tests.id('b.org'), tests.id('b.m1'), 'Idée du CSE B');
insert into idees.votes (idea_id, org_id, user_id) values (tests.id('i.b'), tests.id('b.org'), tests.id('b.m2'));

-- Outils : appel d'une fonction ; renvoie le résultat utile ou « erreur : <message> ».
create function tests.proposer(p_title text, p_desc text default null) returns text
language plpgsql as $$
declare s jsonb;
begin
  s := idees.submit_idea(p_title, p_desc);
  return concat_ws(' ', s ->> 'status', s ->> 'votes', s ->> 'mine', s ->> 'author');
exception when others then
  return 'erreur : ' || sqlerrm;
end $$;

create function tests.soutenir(p_idea uuid, p_vote boolean) returns text
language plpgsql as $$
declare s jsonb;
begin
  s := idees.set_vote(p_idea, p_vote);
  return concat_ws(' ', s ->> 'votes', s ->> 'voted');
exception when others then
  return 'erreur : ' || sqlerrm;
end $$;

create function tests.statut(p_idea uuid, p_status text, p_resp text default null) returns text
language plpgsql as $$
declare s jsonb;
begin
  s := idees.set_status(p_idea, p_status, p_resp);
  return concat_ws(' ', s ->> 'status', coalesce(s ->> 'response', '-'));
exception when others then
  return 'erreur : ' || sqlerrm;
end $$;

create function tests.retirer(p_idea uuid) returns text
language plpgsql as $$
begin
  return idees.delete_idea(p_idea) ->> 'deleted';
exception when others then
  return 'erreur : ' || sqlerrm;
end $$;

-- Titres des idées vues par l'appelant (ordre alphabétique) ou « erreur : … ».
create function tests.idees_vues() returns text
language plpgsql as $$
declare s jsonb;
begin
  s := idees.list_ideas();
  return coalesce((select string_agg(x ->> 'title', ' | ' order by x ->> 'title') from jsonb_array_elements(s -> 'ideas') x), '-');
exception when others then
  return 'erreur : ' || sqlerrm;
end $$;

-- Fiche d'une idée vue par l'appelant dans list_ideas.
create function tests.fiche(p_title text) returns jsonb
language sql as $$
  select x from jsonb_array_elements(idees.list_ideas() -> 'ideas') x where x ->> 'title' = p_title
$$;

create function tests.idees_functions(p_role text) returns text[]
language sql stable as $$
  select coalesce(array_agg(n.nspname || '.' || p.proname order by n.nspname, p.proname), '{}')
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('idees', 'idees_private') and has_function_privilege(p_role, p.oid, 'EXECUTE')
$$;

create function tests.idees_tables(p_role text) returns text[]
language sql stable as $$
  select coalesce(array_agg(ns.nspname || '.' || c.relname order by ns.nspname, c.relname), '{}')
    from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
   where ns.nspname in ('idees', 'idees_private') and c.relkind in ('r', 'p', 'v')
     and (has_any_column_privilege(p_role, c.oid, 'SELECT') or has_table_privilege(p_role, c.oid, 'INSERT')
          or has_table_privilege(p_role, c.oid, 'DELETE') or has_any_column_privilege(p_role, c.oid, 'UPDATE'))
$$;

grant execute on all functions in schema tests to anon, authenticated;

-- =============================================================================
-- 1. Schémas, tables, droits (liste fermée)
-- =============================================================================
select has_schema('idees', 'le schéma idees existe');
select has_schema('idees_private', 'le schéma idees_private existe');
select tables_are('idees', array['ideas', 'votes']::name[], 'idees : idées et soutiens, et aucune autre');
select tables_are('idees_private', array[]::name[], 'idees_private : aucune table');
select is((select name from platform.modules where code = 'idees'), 'Boîte à idées', 'catalogue du socle : idees');

select is(
  (select coalesce(array_agg(c.relname::text order by c.relname), '{}')
     from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('idees', 'idees_private') and c.relkind in ('r', 'p') and not c.relrowsecurity),
  '{}'::text[], 'RLS activée sur toutes les tables de idees');
select is(
  (select count(*)::int from pg_policies where schemaname in ('idees', 'idees_private')), 0,
  'aucune politique : aucun accès direct, même si un droit était donné par erreur');

select schema_privs_are('idees', 'anon', array[]::text[], 'anon : aucun accès au schéma idees');
select schema_privs_are('idees', 'authenticated', array['USAGE'], 'authenticated : USAGE seul sur idees');
select schema_privs_are('idees_private', 'anon', array[]::text[], 'anon : aucun accès à idees_private');
select schema_privs_are('idees_private', 'authenticated', array[]::text[], 'authenticated : aucun accès à idees_private');
select schema_privs_are('idees_private', 'service_role', array[]::text[], 'service_role : aucun accès à idees_private');

select is(tests.idees_tables('anon'), '{}'::text[], 'anon : aucun droit sur les tables');
select is(tests.idees_tables('authenticated'), '{}'::text[], 'authenticated : aucun droit direct sur les tables');
select is(tests.idees_tables('service_role'), '{}'::text[], 'service_role : aucun droit sur les tables');

select is(tests.idees_functions('anon'), '{}'::text[], 'anon : aucune fonction');
select is(tests.idees_functions('authenticated'),
  array['idees.delete_idea', 'idees.list_ideas', 'idees.set_status', 'idees.set_vote', 'idees.submit_idea'],
  'authenticated : les 5 fonctions de l''écran, rien d''autre (ni idea_json, ni my_org)');
select is(tests.idees_functions('service_role'), '{}'::text[], 'service_role : aucune fonction');

select is(
  (select coalesce(array_agg(n.nspname || '.' || p.proname order by p.proname), '{}')
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('idees', 'idees_private')
      and not (p.prosecdef and p.proconfig = array['search_path=""'])),
  '{}'::text[], 'toutes les fonctions de idees : security definer, search_path vide');

-- Le socle n'a pas bougé.
select is(tests.executable_functions('service_role'),
  array['platform.can_access_platform', 'platform.can_join', 'platform.count_join_attempts', 'platform.invite_admin', 'platform.record_join_attempt', 'platform.set_org_module'],
  'socle : fonctions du rôle serveur inchangées');

-- =============================================================================
-- 2. Clés étrangères composites (en postgres : même sans RLS, la base refuse)
-- =============================================================================
select throws_ok(format($$insert into idees.ideas (org_id, user_id, title) values (%L, %L, 'Intrus')$$,
                        tests.id('a.org'), tests.id('b.m1')),
  '23503', null, 'auteur du CSE B sur une idée du CSE A : refusé');
select throws_ok(format($$insert into idees.votes (idea_id, org_id, user_id) values (%L, %L, %L)$$,
                        tests.id('i.b'), tests.id('a.org'), tests.id('a.m1')),
  '23503', null, 'soutien rattaché à l''idée d''un autre CSE : refusé');
select throws_ok(format($$insert into idees.votes (idea_id, org_id, user_id) values (%L, %L, %L)$$,
                        tests.id('i.b'), tests.id('b.org'), tests.id('a.m1')),
  '23503', null, 'membre du CSE A soutien d''une idée du CSE B : refusé');
select throws_ok(format($$insert into idees.ideas (org_id, user_id, title, status) values (%L, %L, 'Titre', 'bof')$$,
                        tests.id('a.org'), tests.id('a.m1')),
  '23514', null, 'statut inconnu : refusé');

-- =============================================================================
-- 3. Accès direct refusé
-- =============================================================================
select tests.login_as('a.m1');
select throws_ok($$select count(*) from idees.ideas$$, '42501', null, 'membre : idées illisibles en direct');
select throws_ok($$select count(*) from idees.votes$$, '42501', null, 'membre : soutiens (qui a voté quoi) illisibles en direct');
select throws_ok(format($$insert into idees.ideas (org_id, user_id, title) values (%L, %L, 'Directe')$$, tests.id('a.org'), tests.id('a.m1')),
  '42501', null, 'membre : aucune écriture directe');
select throws_ok(format($$select idees_private.idea_json(%L, %L)$$, tests.id('i.b'), tests.id('a.m1')), '42501', null,
  'idea_json : non appelable (fiche d''une idée d''un autre CSE)');
select tests.logout();

select tests.login_anon();
select throws_ok($$select idees.list_ideas()$$, '42501', null, 'anon : list_ideas refusé');
select tests.logout();

-- =============================================================================
-- 4. Proposer une idée
-- =============================================================================
select tests.login_as('a.m1');
select is(tests.idees_vues(), '-', 'membre A : aucune idée, et pas celle du CSE B');
select is(tests.proposer('  Un baby-foot en salle de pause  ', '  Pour les pauses du midi.  '), 'nouvelle 0 true Membre 1 a',
  'idée proposée (titre et description nettoyés), auteur = soi');
select is(tests.fiche('Un baby-foot en salle de pause') ->> 'description', 'Pour les pauses du midi.', 'description nettoyée');
select is(tests.proposer('ab'), 'erreur : Le titre doit faire entre 3 et 120 caractères.', 'titre trop court : refusé');
select is(tests.proposer(null), 'erreur : Le titre doit faire entre 3 et 120 caractères.', 'sans titre : refusé');
select is(tests.proposer(repeat('x', 121)), 'erreur : Le titre doit faire entre 3 et 120 caractères.', 'titre trop long : refusé');
select is(tests.proposer('Titre', repeat('x', 1001)), 'erreur : La description ne doit pas dépasser 1 000 caractères.', 'description trop longue : refusée');
select is(tests.proposer('Sans description', '   '), 'nouvelle 0 true Membre 1 a', 'description vide : acceptée (aucune)');
select is(tests.proposer('Idée 3'), 'nouvelle 0 true Membre 1 a', '3e idée');
select is(tests.proposer('Idée 4'), 'nouvelle 0 true Membre 1 a', '4e idée');
select is(tests.proposer('Idée 5'), 'nouvelle 0 true Membre 1 a', '5e idée');
select is(tests.proposer('Idée 6'), 'erreur : Vous avez déjà proposé 5 idées en 24 heures. Réessayez plus tard.',
  '6e idée en 24 h : refusée');
select tests.logout();

-- =============================================================================
-- 5. Soutenir (votes positifs)
-- =============================================================================
select tests.login_as('a.m2');
select is(tests.idees_vues(), 'Idée 3 | Idée 4 | Idée 5 | Sans description | Un baby-foot en salle de pause',
  'collègue du CSE A : voit les idées de son CSE, pas celles du CSE B');
select is(tests.fiche('Un baby-foot en salle de pause') ->> 'author', 'Membre 1 a', 'nom de l''auteur visible de tous (choix de Lucas)');
select is(tests.fiche('Un baby-foot en salle de pause') ->> 'mine', 'false', 'pas son idée');
select is(tests.soutenir((select (tests.fiche('Un baby-foot en salle de pause') ->> 'id')::uuid), true), '1 true', 'a.m2 soutient');
select is(tests.soutenir((select (tests.fiche('Un baby-foot en salle de pause') ->> 'id')::uuid), true), '1 true', 'second soutien : sans effet (un par membre)');
select is(tests.soutenir(tests.id('i.b'), true), 'erreur : Idée introuvable.', 'idée du CSE B : introuvable');
select is(tests.soutenir(gen_random_uuid(), true), 'erreur : Idée introuvable.', 'idée inexistante : introuvable');
select tests.logout();

select tests.login_as('a.admin');
select is(tests.soutenir((select (tests.fiche('Un baby-foot en salle de pause') ->> 'id')::uuid), true), '2 true', 'admin soutient aussi');
select tests.logout();

select tests.login_as('a.m1');
select is(tests.soutenir((select (tests.fiche('Un baby-foot en salle de pause') ->> 'id')::uuid), true),
  'erreur : Vous ne pouvez pas soutenir votre propre idée.', 'pas de soutien à sa propre idée');
select is(tests.fiche('Un baby-foot en salle de pause') ->> 'votes', '2', 'auteur : voit le total des soutiens');
select is(tests.fiche('Un baby-foot en salle de pause') ->> 'voted', 'false', 'auteur : n''a pas voté');
select is((idees.list_ideas() ->> 'is_admin'), 'false', 'membre : is_admin faux');
select tests.logout();

select tests.login_as('a.m2');
select is(tests.soutenir((select (tests.fiche('Un baby-foot en salle de pause') ->> 'id')::uuid), false), '1 false', 'a.m2 retire son soutien');
select is(tests.soutenir((select (tests.fiche('Un baby-foot en salle de pause') ->> 'id')::uuid), true), '2 true', 'puis le redonne');
select tests.logout();

-- =============================================================================
-- 6. Statut et réponse (admins du CSE)
-- =============================================================================
select tests.login_as('a.m2');
select is(tests.statut((select (tests.fiche('Idée 3') ->> 'id')::uuid), 'retenue'), 'erreur : Action réservée aux admins du CSE.',
  'membre : ne change pas le statut');
select tests.logout();

select tests.login_as('a.admin');
select is((idees.list_ideas() ->> 'is_admin'), 'true', 'admin : is_admin vrai');
select is(tests.statut((select (tests.fiche('Un baby-foot en salle de pause') ->> 'id')::uuid), 'a_l_etude', '  On regarde les devis.  '),
  'a_l_etude On regarde les devis.', 'admin : à l''étude, avec une réponse');
select is(tests.statut((select (tests.fiche('Idée 3') ->> 'id')::uuid), 'bof'), 'erreur : Statut inconnu.', 'statut inconnu : refusé');
select is(tests.statut((select (tests.fiche('Idée 3') ->> 'id')::uuid), 'retenue', repeat('x', 501)),
  'erreur : La réponse ne doit pas dépasser 500 caractères.', 'réponse trop longue : refusée');
select is(tests.statut((select (tests.fiche('Idée 4') ->> 'id')::uuid), 'realisee', ''), 'realisee -', 'admin : réalisée, sans réponse');
select is(tests.statut(tests.id('i.b'), 'retenue'), 'erreur : Idée introuvable.', 'admin A : idée du CSE B introuvable');
select tests.logout();
select is((select count(*)::int from platform.audit_log where org_id = tests.id('a.org') and action = 'idees_set_status'), 2,
  'changements de statut journalisés');

select tests.login_as('a.m2');
select is(tests.soutenir((select (tests.fiche('Idée 4') ->> 'id')::uuid), true), 'erreur : Cette idée n''est plus ouverte aux soutiens.',
  'idée réalisée : plus de nouveau soutien');
select is(tests.fiche('Un baby-foot en salle de pause') ->> 'response', 'On regarde les devis.', 'membre : voit la réponse des élus');
select tests.logout();

-- =============================================================================
-- 7. Retirer une idée
-- =============================================================================
select tests.login_as('a.m2');
select is(tests.retirer((select (tests.fiche('Idée 5') ->> 'id')::uuid)),
  'erreur : Seuls son auteur et les admins du CSE peuvent retirer cette idée.', 'membre : ne retire pas l''idée d''un autre');
select tests.logout();

select tests.login_as('a.m1');
select is(tests.retirer((select (tests.fiche('Un baby-foot en salle de pause') ->> 'id')::uuid)),
  'erreur : Cette idée est déjà examinée par le CSE : elle ne peut plus être retirée.', 'auteur : idée examinée, plus retirable');
select is(tests.retirer((select (tests.fiche('Idée 5') ->> 'id')::uuid)), 'true', 'auteur : retire son idée « nouvelle »');
select tests.logout();

select tests.login_as('a.admin');
select is(tests.retirer((select (tests.fiche('Un baby-foot en salle de pause') ->> 'id')::uuid)), 'true', 'admin : retire n''importe quelle idée');
select is(tests.retirer(tests.id('i.b')), 'erreur : Idée introuvable.', 'admin A : idée du CSE B introuvable');
select tests.logout();
select is((select count(*)::int from idees.votes v where v.org_id = tests.id('a.org')), 0, 'idée retirée : ses soutiens aussi');
select is((select count(*)::int from platform.audit_log where org_id = tests.id('a.org') and action = 'idees_delete'), 1,
  'modération par un admin journalisée (pas le retrait par l''auteur)');

-- =============================================================================
-- 8. Super-admin et compte sans CSE : aucun accès
-- =============================================================================
select tests.login_as('super');
select is(tests.idees_vues(), 'erreur : Accès refusé.', 'super-admin sans CSE : aucun accès');
select tests.logout();
select tests.login_as('nobody');
select is(tests.proposer('Idée de nobody'), 'erreur : Accès refusé.', 'compte sans CSE : ne propose rien');
select tests.logout();

-- =============================================================================
-- 9. Départ d'un membre : ses idées restent sans auteur, ses soutiens disparaissent
-- =============================================================================
select tests.login_as('b.m1');
select is(tests.fiche('Idée du CSE B') ->> 'votes', '1', 'CSE B : idée soutenue par b.m2');
select tests.logout();
delete from platform.memberships where user_id = tests.id('b.m2');
delete from platform.memberships where user_id = tests.id('b.m1');
select is((select user_id from idees.ideas where id = tests.id('i.b')), null, 'auteur parti : idée gardée, sans auteur');
select is((select count(*)::int from idees.votes where org_id = tests.id('b.org')), 0, 'votant parti : son soutien disparaît');
select tests.login_as('b.admin');
select is(tests.fiche('Idée du CSE B') ->> 'author', null, 'idée d''un ancien membre : aucun nom');
select tests.logout();

-- =============================================================================
-- 10. Module suspendu ou non activé : plus rien
-- =============================================================================
update platform.org_modules set disabled_at = now() where org_id = tests.id('a.org') and module = 'idees';
select tests.login_as('a.m1');
select is(tests.idees_vues(), 'erreur : Module indisponible.', 'suspendu : rien de visible');
select is(tests.proposer('Pendant la suspension'), 'erreur : Module indisponible.', 'suspendu : aucune proposition');
select tests.logout();
select tests.login_as('b.admin');
select is(tests.idees_vues(), 'Idée du CSE B', 'CSE B non concerné par la suspension de A');
select tests.logout();
delete from platform.org_modules where org_id = tests.id('b.org') and module = 'idees';
select tests.login_as('b.admin');
select is(tests.idees_vues(), 'erreur : Module indisponible.', 'non activé : refusé');
select tests.logout();

select * from finish();
rollback;
