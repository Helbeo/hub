-- =============================================================================
-- T2 — Cloisonnement entre CSE et droits d'accès (adapté de 10_isolation de Kollex)
-- Tout se passe dans une transaction annulée à la fin : la base reste propre.
-- =============================================================================
begin;
\ir fixtures/platform.psql
select no_plan();

-- -----------------------------------------------------------------------------
-- 0. Le jeu d'essai remplit bien chaque table des deux CSE
--    (sinon « 0 ligne vue » ne prouverait rien).
-- -----------------------------------------------------------------------------
select is(tests.tables_without_rows_of(tests.id('a.org')), '{}'::text[], 'jeu d''essai : chaque table a des lignes du CSE A');
select is(tests.tables_without_rows_of(tests.id('b.org')), '{}'::text[], 'jeu d''essai : chaque table a des lignes du CSE B');
select is(
  (select array_agg(relname order by relname) from tests.org_tables()),
  array['announcements', 'audit_log', 'entities', 'event_registrations', 'events', 'invitation_uses', 'invitations', 'memberships', 'org_modules', 'organizations'],
  'tables rattachées à un CSE : toutes couvertes par ces tests');

-- RLS activé sur TOUTES les tables (détecte aussi les tables ajoutées plus tard).
select is(
  (select coalesce(array_agg(n.nspname || '.' || c.relname order by c.relname), '{}')
     from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('platform', 'platform_private') and c.relkind in ('r', 'p') and not c.relrowsecurity),
  '{}'::text[],
  'RLS est activé sur toutes les tables de platform et platform_private');

-- -----------------------------------------------------------------------------
-- 1. Aucune fuite entre CSE, dans chaque table
-- -----------------------------------------------------------------------------
select tests.login_as('a.m1');
select is(tests.tables_with_rows_of(tests.id('b.org')), '{}'::text[], 'membre du CSE A : aucune ligne du CSE B, dans aucune table');
select is(tests.tables_with_rows_of(tests.id('a.org')), array['announcements', 'entities', 'event_registrations', 'events', 'memberships', 'org_modules', 'organizations'],
  'membre du CSE A : voit les données de son CSE (modules, annonce, événements et sa propre inscription compris), sans invitations, utilisations ni journal (admins seulement)');
select tests.logout();

select tests.login_as('a.admin');
select is(tests.tables_with_rows_of(tests.id('b.org')), '{}'::text[], 'admin du CSE A : aucune ligne du CSE B, dans aucune table');
select is(tests.tables_with_rows_of(tests.id('a.org')), array['announcements', 'audit_log', 'entities', 'event_registrations', 'events', 'invitation_uses', 'invitations', 'memberships', 'org_modules', 'organizations'],
  'admin du CSE A : voit toutes les tables de son CSE, invitations, utilisations et journal compris');
select tests.logout();

select tests.login_as('b.m1');
select is(tests.tables_with_rows_of(tests.id('a.org')), '{}'::text[], 'membre du CSE B : aucune ligne du CSE A, dans aucune table');
select is(tests.tables_with_rows_of(tests.id('b.org')), array['announcements', 'entities', 'event_registrations', 'events', 'memberships', 'org_modules', 'organizations'],
  'membre du CSE B : voit les données de son CSE (modules compris), sans invitations ni journal');
select tests.logout();

select tests.login_as('b.admin');
select is(tests.tables_with_rows_of(tests.id('a.org')), '{}'::text[], 'admin du CSE B : aucune ligne du CSE A, dans aucune table');
select tests.logout();

select tests.login_as('nobody');
select is(tests.tables_with_rows_of(tests.id('a.org')), '{}'::text[], 'compte sans CSE : rien du CSE A');
select is(tests.tables_with_rows_of(tests.id('b.org')), '{}'::text[], 'compte sans CSE : rien du CSE B');
select is((select count(*)::int from platform.platform_admins), 0, 'compte sans CSE : liste des super-admins invisible');
select tests.logout();

select tests.login_anon();
select is(tests.tables_with_rows_of(tests.id('a.org')), '{}'::text[], 'visiteur non connecté : rien du CSE A');
select is(tests.tables_with_rows_of(tests.id('b.org')), '{}'::text[], 'visiteur non connecté : rien du CSE B');
select throws_ok('select count(*) from platform.organizations', '42501', null, 'visiteur non connecté : organizations inaccessible');
select throws_ok('select count(*) from platform.entities', '42501', null, 'visiteur non connecté : entities inaccessible');
select throws_ok('select count(*) from platform.memberships', '42501', null, 'visiteur non connecté : memberships inaccessible');
select throws_ok('select count(*) from platform.platform_admins', '42501', null, 'visiteur non connecté : platform_admins inaccessible');
select throws_ok('select count(*) from platform.invitations', '42501', null, 'visiteur non connecté : invitations inaccessible');
select throws_ok('select count(*) from platform.audit_log', '42501', null, 'visiteur non connecté : audit_log inaccessible');
select throws_ok('select platform_private.current_org_id()', '42501', null, 'visiteur non connecté : current_org_id() inaccessible');
select throws_ok('select platform_private.is_org_admin()', '42501', null, 'visiteur non connecté : is_org_admin() inaccessible');
select throws_ok('select platform_private.is_platform_admin()', '42501', null, 'visiteur non connecté : is_platform_admin() inaccessible');
select tests.logout();

-- Super-admins de la base (fixture + seed local) : compté avant de se connecter.
create table tests.admins_before as select user_id from platform.platform_admins;
grant select on tests.admins_before to authenticated;

select tests.login_as('super');
select is(tests.tables_with_rows_of(tests.id('a.org')), array['announcements', 'entities', 'events', 'memberships', 'org_modules', 'organizations'],
  'super-admin : voit les données du CSE A, modules, annonce et événements compris (invitations, journal et inscriptions : CSE seulement)');
select is(tests.tables_with_rows_of(tests.id('b.org')), array['announcements', 'entities', 'events', 'memberships', 'org_modules', 'organizations'], 'super-admin : voit les données du CSE B');
select is((select count(*)::int from platform.memberships where org_id in (tests.id('a.org'), tests.id('b.org'))), 6, 'super-admin : voit les membres de tous les CSE');
select is((select count(*)::int from platform.platform_admins), (select count(*)::int from tests.admins_before),
  'super-admin : voit toute la liste des super-admins');
select tests.logout();

-- -----------------------------------------------------------------------------
-- 2. Ce que chacun voit dans son propre CSE
-- -----------------------------------------------------------------------------
select tests.login_as('a.m1');
select set_eq('select name from platform.organizations', array['CSE a'], 'membre : lit son organisation seulement');
select set_eq('select name from platform.entities', array['Agence a'], 'membre : lit les entités de son CSE');
select set_eq('select display_name from platform.memberships',
  array['Membre 1 a', 'Membre 2 a', 'Admin a'], 'membre : annuaire = tous les membres de son CSE, admins compris');
select is((select count(*)::int from platform.platform_admins), 0, 'membre : liste des super-admins invisible');
select throws_ok('select last_seen_at from platform.memberships', '42501', null,
  'membre : la dernière connexion des collègues est illisible (audit Kollex O-06)');
select lives_ok('select user_id, org_id, role, entity_id, display_name, avatar_url, created_at, admin_tour_done_at from platform.memberships',
  'membre : les autres colonnes de l''annuaire sont lisibles');
select tests.logout();

select tests.login_as('a.admin');
select set_eq('select display_name from platform.memberships',
  array['Membre 1 a', 'Membre 2 a', 'Admin a'], 'admin : voit tous les membres de son CSE');
select throws_ok('select last_seen_at from platform.memberships', '42501', null,
  'admin : dernière connexion illisible directement (fonction dédiée plus tard)');
select tests.logout();

select tests.login_as('super');
select is((select count(*)::int from platform.platform_admins where user_id = tests.id('super')), 1, 'super-admin : voit sa propre ligne');
select tests.logout();

-- -----------------------------------------------------------------------------
-- 3. Fonctions d'identité : bonnes valeurs pour chacun
-- -----------------------------------------------------------------------------
select tests.login_as('a.m1');
select is(platform_private.current_org_id(), tests.id('a.org'), 'membre A : current_org_id() = CSE A');
select is(platform_private.is_org_admin(), false, 'membre A : is_org_admin() = faux');
select is(platform_private.is_platform_admin(), false, 'membre A : is_platform_admin() = faux');
select tests.logout();

select tests.login_as('b.admin');
select is(platform_private.current_org_id(), tests.id('b.org'), 'admin B : current_org_id() = CSE B');
select is(platform_private.is_org_admin(), true, 'admin B : is_org_admin() = vrai');
select is(platform_private.is_platform_admin(), false, 'admin B : is_platform_admin() = faux');
select tests.logout();

select tests.login_as('super');
select is(platform_private.current_org_id(), null, 'super-admin sans CSE : current_org_id() = null');
select is(platform_private.is_org_admin(), false, 'super-admin sans CSE : is_org_admin() = faux');
select is(platform_private.is_platform_admin(), true, 'super-admin : is_platform_admin() = vrai');
select tests.logout();

select tests.login_as('nobody');
select is(platform_private.current_org_id(), null, 'compte sans CSE : current_org_id() = null');
select is(platform_private.is_org_admin(), false, 'compte sans CSE : is_org_admin() = faux');
select is(platform_private.is_platform_admin(), false, 'compte sans CSE : is_platform_admin() = faux');
select tests.logout();

-- Les fonctions sont security definer, stables, avec un search_path vide.
select is(
  (select array_agg(p.proname::text || ':' || p.prosecdef || ':' || p.provolatile::text || ':' || array_to_string(p.proconfig, ',')
           order by p.proname)
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'platform_private' and p.proname in ('current_org_id', 'is_org_admin', 'is_platform_admin')),
  array['current_org_id:true:s:search_path=""', 'is_org_admin:true:s:search_path=""', 'is_platform_admin:true:s:search_path=""'],
  'fonctions d''identité : security definer, stable, search_path vide');
select is(
  (select coalesce(array_agg(n.nspname || '.' || p.proname order by n.nspname, p.proname), '{}')
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('platform', 'platform_private') and p.prokind = 'f'
      and p.proname <> 'memberships_org_immutable'
      and not (p.prosecdef and p.proconfig = array['search_path=""'])),
  '{}'::text[],
  'toutes les fonctions de platform et platform_private : security definer, search_path vide (hors trigger)');

-- -----------------------------------------------------------------------------
-- 4. Droits : liste fermée
-- -----------------------------------------------------------------------------
select is(tests.writable_tables('anon'), '{}'::text[], 'visiteur non connecté : aucun droit d''écriture');
select is(tests.writable_tables('authenticated'), '{}'::text[], 'compte connecté : aucune écriture directe (fonctions dédiées en T5)');
select is(tests.writable_tables('service_role'), '{}'::text[], 'rôle serveur : aucun droit d''écriture directe (T5a : seulement des fonctions)');
select is(tests.executable_functions('anon'), array['platform.get_org_public'],
  'visiteur non connecté : seule get_org_public est appelable (T3)');
select is(tests.executable_functions('authenticated'),
  array['platform.create_client', 'platform.create_invitation', 'platform.delete_client', 'platform.delete_event', 'platform.finish_admin_tour', 'platform.get_org_public',
        'platform.invite_client_admin', 'platform.join_org', 'platform.list_clients', 'platform.remove_member',
        'platform.revoke_invitation', 'platform.save_event', 'platform.set_announcement', 'platform.set_client_modules', 'platform.set_module_visible', 'platform.set_registration',
        'platform_private.annonces_photos_quota_ok', 'platform_private.current_org_id', 'platform_private.is_org_admin', 'platform_private.is_platform_admin',
        'platform_private.module_enabled'],
  'compte connecté : get_org_public, les 3 RPC de T5a, remove_member (T5d), save_event, delete_event et set_registration (événements), set_announcement (annonce), list_clients, create_client et invite_client_admin (super-admins, migration 22), finish_admin_tour (visite guidée, migration 24), delete_client (super-admins, migration 25), set_client_modules (super-admins) et set_module_visible (admins, migration 43), les 3 fonctions d''identité et module_enabled (T6a), annonces_photos_quota_ok (migration 37), et rien d''autre');
select is(tests.executable_functions('service_role'),
  array['platform.can_access_platform', 'platform.can_join', 'platform.count_join_attempts', 'platform.invite_admin', 'platform.record_join_attempt', 'platform.set_org_module'],
  'rôle serveur : exactement can_join, record_join_attempt (T5b), set_org_module (T6a), invite_admin (T6b), can_access_platform (migration 23) et count_join_attempts (migration 35), dans platform');
select schema_privs_are('platform_private', 'authenticated', array['USAGE'], 'authenticated : USAGE seul sur platform_private');
select schema_privs_are('platform_private', 'anon', array[]::text[], 'anon : aucun accès à platform_private');

-- -----------------------------------------------------------------------------
-- 5. Aucune écriture directe, pour personne (membre, admin, super-admin)
-- -----------------------------------------------------------------------------
create function tests.write_attempts(p_who text) returns setof text
language plpgsql as $$
declare
  o  uuid := tests.id('a.org');
  ob uuid := tests.id('b.org');
  stmt text;
  stmts text[] := array[
    format($q$insert into platform.organizations (name, subdomain) values ('Pirate', 'pirate')$q$),
    format($q$update platform.organizations set name = 'Renommé' where id = %L$q$, o),
    format($q$update platform.organizations set settings = '{"x": 1}' where id = %L$q$, ob),
    format($q$delete from platform.organizations where id = %L$q$, ob),
    format($q$insert into platform.entities (org_id, name) values (%L, 'Pirate')$q$, o),
    format($q$update platform.entities set name = 'Renommée' where org_id = %L$q$, o),
    format($q$delete from platform.entities where org_id = %L$q$, ob),
    format($q$insert into platform.memberships (user_id, org_id, display_name) values (%L, %L, 'Intrus')$q$, tests.id('nobody'), o),
    format($q$update platform.memberships set role = 'admin' where user_id = %L$q$, tests.id('a.m1')),
    format($q$update platform.memberships set display_name = 'Piraté' where user_id = %L$q$, tests.id('a.m2')),
    format($q$update platform.memberships set org_id = %L where user_id = %L$q$, ob, tests.id('a.m1')),
    format($q$delete from platform.memberships where org_id = %L$q$, ob),
    format($q$insert into platform.platform_admins (user_id) values (%L)$q$, tests.id('a.m1')),
    format($q$delete from platform.platform_admins$q$),
    format($q$insert into platform.invitations (org_id, code) values (%L, 'PIRA-TAGE')$q$, o),
    format($q$update platform.invitations set revoked_at = now() where org_id = %L$q$, o),
    format($q$update platform.invitations set used_at = now() where org_id = %L$q$, ob),
    format($q$delete from platform.invitations where org_id = %L$q$, o),
    format($q$insert into platform.audit_log (org_id, action) values (%L, 'faux')$q$, o),
    format($q$update platform.audit_log set action = 'effacé' where org_id = %L$q$, o),
    format($q$delete from platform.audit_log where org_id = %L$q$, o),
    format($q$insert into platform.invitation_uses (invitation_id, org_id, user_id) values (%L, %L, %L)$q$, tests.id('a.inv'), o, tests.id('a.m2')),
    format($q$update platform.invitation_uses set user_id = null where org_id = %L$q$, o),
    format($q$delete from platform.invitation_uses where org_id = %L$q$, o)
  ];
begin
  perform tests.login_as(p_who);
  foreach stmt in array stmts loop
    return next throws_ok(stmt, '42501', null, p_who || ' : refusé — ' || left(stmt, 70));
  end loop;
  perform tests.logout();
end $$;
grant execute on function tests.write_attempts(text) to authenticated;

-- CSE présents avant les tentatives (le seed local en ajoute : on ne compte pas en dur).
create table tests.orgs_before as select id from platform.organizations;

select * from tests.write_attempts('a.m1');
select * from tests.write_attempts('a.admin');
select * from tests.write_attempts('super');

-- Rien n'a changé.
select is((select count(*)::int from platform.organizations), (select count(*)::int from tests.orgs_before),
  'après les tentatives : toujours le même nombre de CSE');
select is((select count(*)::int from platform.organizations where subdomain = 'pirate'), 0, 'après les tentatives : aucun CSE « pirate »');
select is((select name from platform.organizations where id = tests.id('a.org')), 'CSE a', 'après les tentatives : CSE A non renommé');
select is((select settings from platform.organizations where id = tests.id('b.org')), '{"langue": "fr"}'::jsonb, 'après les tentatives : réglages du CSE B inchangés');
select is((select count(*)::int from platform.entities where org_id in (tests.id('a.org'), tests.id('b.org'))), 2, 'après les tentatives : entités inchangées');
select is((select count(*)::int from platform.memberships where org_id in (tests.id('a.org'), tests.id('b.org'))), 6, 'après les tentatives : membres inchangés');
select is((select role from platform.memberships where user_id = tests.id('a.m1')), 'member', 'après les tentatives : rôle inchangé');
select is((select display_name from platform.memberships where user_id = tests.id('a.m2')), 'Membre 2 a', 'après les tentatives : nom d''un autre membre inchangé');
select is((select count(*)::int from platform.platform_admins), (select count(*)::int from tests.admins_before),
  'après les tentatives : super-admins inchangés');
select is((select count(*)::int from platform.invitations where org_id in (tests.id('a.org'), tests.id('b.org'))
             and used_at is null and revoked_at is null), 2, 'après les tentatives : invitations inchangées');
select is((select count(*)::int from platform.audit_log where org_id in (tests.id('a.org'), tests.id('b.org'))
             and action = 'essai'), 2, 'après les tentatives : journal inchangé');

-- -----------------------------------------------------------------------------
-- 6. Un compte ne change jamais de CSE, même par un accès sans RLS (trigger)
-- -----------------------------------------------------------------------------
select throws_ok(
  format($$update platform.memberships set org_id = %L where user_id = %L$$, tests.id('b.org'), tests.id('a.m1')),
  '23514', 'Un compte ne peut pas changer de CSE.', 'changer de CSE : refusé même hors RLS (trigger)');
select lives_ok(
  format($$update platform.memberships set display_name = 'Nouveau nom' where user_id = %L$$, tests.id('a.m1')),
  'hors RLS : modifier une autre colonne reste possible (fonctions security definer en T5)');
select throws_ok(
  format($$insert into platform.memberships (user_id, org_id, display_name) values (%L, %L, 'Double')$$, tests.id('a.m1'), tests.id('b.org')),
  '23505', null, 'un compte = un CSE : deuxième adhésion refusée');

-- -----------------------------------------------------------------------------
-- 7. Contraintes reprises de Kollex
-- -----------------------------------------------------------------------------
select throws_ok(
  format($$update platform.memberships set entity_id = %L where user_id = %L$$, tests.id('b.entity'), tests.id('a.m2')),
  '23503', null, 'entité d''un autre CSE : refusée (clé étrangère composite)');
select throws_ok($$insert into platform.organizations (name, subdomain) values ('X', 'Majuscules')$$, '23514', null, 'sous-domaine : minuscules uniquement');
select throws_ok($$insert into platform.organizations (name, subdomain) values ('X', 'ab')$$, '23514', null, 'sous-domaine : 3 caractères minimum');
select throws_ok($$insert into platform.organizations (name, subdomain) values ('X', 'cse-a')$$, '23505', null, 'sous-domaine unique');
select throws_ok($$insert into platform.organizations (name, subdomain, branding) values ('X', 'cse-x', '[]')$$, '23514', null, 'branding : objet JSON obligatoire');
select throws_ok($$insert into platform.organizations (name, subdomain, settings) values ('X', 'cse-x', '"x"')$$, '23514', null, 'settings : objet JSON obligatoire');
select throws_ok(
  format($$update platform.memberships set role = 'player' where user_id = %L$$, tests.id('a.m2')),
  '23514', null, 'rôle : member ou admin uniquement');
select throws_ok(
  format($$update platform.memberships set display_name = '   ' where user_id = %L$$, tests.id('a.m2')),
  '23514', null, 'nom affiché : vide refusé');
select throws_ok(
  format($$update platform.memberships set display_name = E'Nom\nsur deux lignes' where user_id = %L$$, tests.id('a.m2')),
  '23514', null, 'nom affiché : caractère de contrôle refusé');
select throws_ok(
  format($$update platform.memberships set display_name = repeat('x', 61) where user_id = %L$$, tests.id('a.m2')),
  '23514', null, 'nom affiché : 60 caractères maximum');
select throws_ok(
  format($$insert into platform.entities (org_id, name) values (%L, 'Agence a')$$, tests.id('a.org')),
  '23505', null, 'entité : nom unique dans un CSE');
insert into platform.memberships (user_id, org_id, display_name) values (tests.id('nobody'), tests.id('a.org'), 'Nouveau');
select is((select role from platform.memberships where user_id = tests.id('nobody')), 'member', 'rôle par défaut : member');
delete from platform.memberships where user_id = tests.id('nobody');

-- Supprimer un compte supprime son adhésion (un compte = un CSE).
delete from auth.users where id = tests.id('a.m2');
select is((select count(*)::int from platform.memberships where user_id = tests.id('a.m2')), 0, 'compte supprimé : adhésion supprimée');

select * from finish();
rollback;
