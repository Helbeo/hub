-- =============================================================================
-- T5d — Codes collectifs (max_uses, invitation_uses), retrait d'un membre et
-- blocage de son retour, concurrence sur la dernière place.
-- Tout se passe dans une transaction annulée à la fin, sauf la partie
-- « concurrence » : elle ouvre deux vraies connexions (dblink) sur des données
-- validées, puis les supprime. L'extension dblink n'est créée que dans cette
-- transaction (annulée) : jamais par une migration, jamais sur hub-dev.
-- =============================================================================
begin;
\ir fixtures/platform.psql
select no_plan();

-- -----------------------------------------------------------------------------
-- Outils
-- -----------------------------------------------------------------------------
create function tests.new_user(p_key text, p_email text) returns void
language sql as $$
  insert into auth.users (id, email, email_confirmed_at) values (tests.new_id(p_key), p_email, now())
$$;

create table tests.vals (key text primary key, val jsonb not null);
grant select, insert on tests.vals to authenticated;
create function tests.val(p_key text, p_field text) returns text
language sql stable as $$ select val ->> p_field from tests.vals where key = p_key $$;
grant execute on function tests.val(text, text) to authenticated, service_role;

-- Crée une invitation en tant que p_who et garde le résultat sous p_key.
create function tests.create_inv(p_who text, p_key text, p_email text, p_exp timestamptz, p_max int) returns jsonb
language plpgsql as $$
declare r jsonb;
begin
  perform tests.login_as(p_who);
  r := platform.create_invitation(p_email, p_exp, p_max);
  perform tests.logout();
  insert into tests.vals values (p_key, r);
  return r;
end $$;

-- Adhésion RÉELLE (gardée) : statut, ou le message d'erreur.
create function tests.join(p_user text, p_subdomain text, p_code text) returns text
language plpgsql as $$
declare r jsonb;
begin
  perform tests.login_as(p_user);
  r := platform.join_org('', p_subdomain, p_code);
  perform tests.logout();
  return r ->> 'status';
exception when others then
  perform tests.logout();
  return sqlerrm;
end $$;

create function tests.can_join(p_subdomain text, p_email text, p_code text) returns boolean
language plpgsql as $$
declare r boolean;
begin
  execute 'set local role service_role';
  r := platform.can_join(p_subdomain, p_email, p_code);
  execute 'reset role';
  return r;
end $$;

create function tests.uses(p_inv uuid) returns int
language sql stable as $$ select count(*)::int from platform.invitation_uses where invitation_id = p_inv $$;

update auth.users set email_confirmed_at = now()
 where id in (tests.id('a.m1'), tests.id('a.m2'), tests.id('a.admin'), tests.id('b.m1'), tests.id('b.m2'), tests.id('b.admin'));
select tests.new_user('x1', 'x1@ailleurs.test');
select tests.new_user('x2', 'x2@ailleurs.test');
select tests.new_user('x3', 'x3@ailleurs.test');
select tests.new_user('x4', 'x4@ailleurs.test');
select tests.new_user('x5', 'x5@ailleurs.test');

-- -----------------------------------------------------------------------------
-- 1. Création d'un code collectif : contrôles
-- -----------------------------------------------------------------------------
select tests.login_as('a.admin');
select throws_ok($$select platform.create_invitation('nominatif@ailleurs.test', now() + interval '10 days', 2)$$,
  'P0001', 'Un code collectif ne peut pas être nominatif.', 'collectif + adresse : refusé');
select throws_ok($$select platform.create_invitation(null, null, 50)$$,
  'P0001', 'Un code collectif doit avoir une date d''expiration.', 'collectif sans expiration : refusé');
select throws_ok($$select platform.create_invitation(null, now() + interval '10 days', 0)$$,
  'P0001', 'Nombre d''utilisations invalide : entre 1 et 2000.', '0 utilisation : refusé');
select throws_ok($$select platform.create_invitation(null, now() + interval '10 days', 2001)$$,
  'P0001', 'Nombre d''utilisations invalide : entre 1 et 2000.', '2001 utilisations : refusé');
select throws_ok($$select platform.create_invitation(null, now() + interval '10 days', null)$$,
  'P0001', 'Nombre d''utilisations invalide : entre 1 et 2000.', 'nombre absent : refusé');
select is((platform.create_invitation(null, now() + interval '10 days', 2000)) ->> 'max_uses', '2000', '2000 utilisations : accepté');
select is((platform.create_invitation()) ->> 'max_uses', '1', 'par défaut : usage unique (compatibilité Kollex)');
select tests.logout();
select tests.login_as('a.m1');
select throws_ok($$select platform.create_invitation(null, now() + interval '10 days', 5)$$,
  '42501', 'Action réservée aux admins du CSE.', 'membre : ne crée pas de code collectif');
select tests.logout();
select throws_ok($$insert into platform.invitations (org_id, code, max_uses, expires_at) values (gen_random_uuid(), 'XXXX-YYYY', 2001, now())$$,
  '23514', null, 'base : max_uses au plus 2000 (contrainte)');
select throws_ok(format($$insert into platform.invitations (org_id, code, max_uses) values (%L, 'XXXX-YYYZ', 2)$$, tests.id('a.org')),
  '23514', null, 'base : code collectif sans expiration impossible (contrainte)');
select throws_ok(format($$insert into platform.invitations (org_id, code, email, max_uses, expires_at) values (%L, 'XXXX-YYZZ', 'a@b.fr', 2, now() + interval '1 day')$$, tests.id('a.org')),
  '23514', null, 'base : code collectif nominatif impossible (contrainte)');

-- -----------------------------------------------------------------------------
-- 2. Utilisations jusqu'à la limite, puis refus
-- -----------------------------------------------------------------------------
select tests.create_inv('a.admin', 'col3', null, now() + interval '30 days', 3);
select is(tests.join('x1', 'cse-a', tests.val('col3', 'code')), 'joined', '1re utilisation : acceptée');
select is(tests.join('x2', 'cse-a', lower(tests.val('col3', 'code'))), 'joined', '2e utilisation (minuscules) : acceptée');
select ok(tests.can_join('cse-a', 'x3@ailleurs.test', tests.val('col3', 'code')), 'can_join : 1 place restante → oui');
select is(tests.join('x3', 'cse-a', tests.val('col3', 'code')), 'joined', '3e utilisation : acceptée (dernière place)');
select is(tests.uses(tests.val('col3', 'id')::uuid), 3, '3 utilisations enregistrées');
select ok(not tests.can_join('cse-a', 'x4@ailleurs.test', tests.val('col3', 'code')), 'can_join : complet → non');
select is(tests.join('x4', 'cse-a', tests.val('col3', 'code')), 'invalid_code', '4e utilisation : refusée (complet)');
select is(tests.join('x1', 'cse-a', tests.val('col3', 'code')), 'member', 'déjà membre : idempotent, rien de consommé');
select is(tests.uses(tests.val('col3', 'id')::uuid), 3, 'toujours 3 utilisations');
select ok((select used_at is null and used_by is null from platform.invitations where id = tests.val('col3', 'id')::uuid),
  'code collectif : used_at / used_by jamais remplis (réservés à l''usage unique)');
select is((select array_agg(user_id order by user_id) from platform.invitation_uses where invitation_id = tests.val('col3', 'id')::uuid),
  (select array_agg(id order by id) from auth.users where id in (tests.id('x1'), tests.id('x2'), tests.id('x3'))),
  'une ligne par adhésion : x1, x2, x3');

-- Usage unique : utilisation enregistrée ET used_at / used_by comme avant.
select tests.create_inv('a.admin', 'one', null, null, 1);
select is(tests.join('x4', 'cse-a', tests.val('one', 'code')), 'joined', 'usage unique : accepté');
select ok((select used_by = tests.id('x4') and used_at is not null from platform.invitations where id = tests.val('one', 'id')::uuid),
  'usage unique : used_at / used_by remplis (comme Kollex)');
select is(tests.uses(tests.val('one', 'id')::uuid), 1, 'usage unique : une ligne d''utilisation');

-- -----------------------------------------------------------------------------
-- 3. Code collectif expiré, révoqué (révocable même utilisé en partie)
-- -----------------------------------------------------------------------------
select tests.create_inv('a.admin', 'exp', null, now() + interval '1 day', 10);
update platform.invitations set expires_at = now() - interval '1 minute' where id = tests.val('exp', 'id')::uuid;
select ok(not tests.can_join('cse-a', 'x5@ailleurs.test', tests.val('exp', 'code')), 'collectif expiré : can_join → non');
select is(tests.join('x5', 'cse-a', tests.val('exp', 'code')), 'invalid_code', 'collectif expiré : refusé');

select tests.create_inv('a.admin', 'rev', null, now() + interval '10 days', 10);
select tests.new_user('x6', 'x6@ailleurs.test');
select is(tests.join('x6', 'cse-a', tests.val('rev', 'code')), 'joined', 'collectif : une utilisation avant révocation');
select tests.login_as('a.admin');
select lives_ok(format('select platform.revoke_invitation(%L)', tests.val('rev', 'id')), 'collectif utilisé en partie : révocable');
select tests.logout();
select ok(not tests.can_join('cse-a', 'x5@ailleurs.test', tests.val('rev', 'code')), 'collectif révoqué : can_join → non');
select is(tests.join('x5', 'cse-a', tests.val('rev', 'code')), 'invalid_code', 'collectif révoqué : refusé');
select tests.login_as('a.admin');
select throws_ok(format('select platform.revoke_invitation(%L)', tests.val('one', 'id')), 'P0001',
  'Cette invitation a déjà été utilisée : elle ne peut plus être révoquée.', 'usage unique utilisé : toujours non révocable');
select tests.logout();

-- -----------------------------------------------------------------------------
-- 4. Isolation de invitation_uses
-- -----------------------------------------------------------------------------
select tests.login_as('a.m2');
select is((select count(*)::int from platform.invitation_uses), 0, 'membre : ne lit aucune utilisation');
select tests.logout();
select tests.login_as('b.admin');
select is((select count(*)::int from platform.invitation_uses where org_id = tests.id('a.org')), 0, 'admin B : aucune utilisation du CSE A');
select is((select count(*)::int from platform.invitation_uses), 1, 'admin B : la seule utilisation de son CSE');
select throws_ok(format($$insert into platform.invitation_uses (invitation_id, org_id, user_id) values (%L, %L, %L)$$,
  tests.id('b.inv'), tests.id('b.org'), tests.id('b.m2')), '42501', null, 'admin B : aucune écriture directe');
select tests.logout();
select tests.login_as('a.admin');
select is((select count(*)::int from platform.invitation_uses where org_id = tests.id('b.org')), 0, 'admin A : aucune utilisation du CSE B');
select ok((select count(*) from platform.invitation_uses) > 0, 'admin A : lit les utilisations de son CSE');
select tests.logout();
select tests.login_as('super');
select is((select count(*)::int from platform.invitation_uses), 0, 'super-admin : ne lit pas les utilisations');
select tests.logout();
select tests.login_anon();
select throws_ok($$select count(*) from platform.invitation_uses$$, '42501', null, 'visiteur : aucune lecture');
select tests.logout();

-- -----------------------------------------------------------------------------
-- 5. remove_member : droits
-- -----------------------------------------------------------------------------
select tests.login_anon();
select throws_ok(format('select platform.remove_member(%L)', tests.id('a.m1')), '42501', null, 'visiteur : remove_member non appelable');
select tests.logout();
select tests.login_as('a.m2');
select throws_ok(format('select platform.remove_member(%L)', tests.id('a.m1')), '42501', 'Action réservée aux admins du CSE.', 'membre : refusé');
select tests.logout();
select tests.login_as('nobody');
select throws_ok(format('select platform.remove_member(%L)', tests.id('a.m1')), '42501', 'Action réservée aux admins du CSE.', 'compte sans CSE : refusé');
select tests.logout();
select tests.login_as('super');
select throws_ok(format('select platform.remove_member(%L)', tests.id('a.m1')), '42501', 'Action réservée aux admins du CSE.', 'super-admin sans CSE : refusé');
select tests.logout();
select tests.login_as('b.admin');
select throws_ok(format('select platform.remove_member(%L)', tests.id('a.m1')), 'P0001', 'Membre introuvable.', 'admin B : membre de A introuvable');
select throws_ok(format('select platform.remove_member(%L)', gen_random_uuid()), 'P0001', 'Membre introuvable.', 'compte inconnu : même message');
select throws_ok(format('select platform.remove_member(%L)', tests.id('nobody')), 'P0001', 'Membre introuvable.', 'compte sans CSE : même message');
select tests.logout();
select tests.login_as('a.admin');
select throws_ok(format('select platform.remove_member(%L)', tests.id('a.admin')), 'P0001',
  'Vous ne pouvez pas vous retirer vous-même du CSE.', 'soi-même : refusé');
select tests.logout();
select ok(exists (select 1 from platform.memberships where user_id = tests.id('a.m1')), 'rien n''a été retiré par ces essais');
select ok(exists (select 1 from platform.memberships where user_id = tests.id('a.admin')), 'l''admin est toujours là');

-- -----------------------------------------------------------------------------
-- 6. remove_member : retrait, place gardée, journal, blocage
-- -----------------------------------------------------------------------------
-- a.m1 a utilisé le code collectif du jeu d'essai (a.inv, 2 places).
select is(tests.uses(tests.id('a.inv')), 1, 'jeu d''essai : a.inv utilisé une fois (par a.m1)');
select tests.login_as('a.admin');
select is((platform.remove_member(tests.id('a.m1'))) ->> 'removed', 'true', 'admin : retire a.m1');
select tests.logout();
select ok(not exists (select 1 from platform.memberships where user_id = tests.id('a.m1')), 'adhésion supprimée');
select ok(exists (select 1 from auth.users where id = tests.id('a.m1')), 'compte de connexion gardé (« sans CSE »)');
select is(tests.uses(tests.id('a.inv')), 1, 'place gardée : l''utilisation reste comptée');
select ok((select user_id is null from platform.invitation_uses where invitation_id = tests.id('a.inv')), 'utilisation gardée sans le compte (« ancien membre »)');
select ok(exists (select 1 from platform_private.org_removals where org_id = tests.id('a.org') and user_id = tests.id('a.m1')), 'retour bloqué (org_removals)');
select is((select array_agg(action || ':' || (select string_agg(k, ',' order by k) from jsonb_object_keys(details) k) order by action)
             from platform.audit_log where org_id = tests.id('a.org') and details ->> 'user_id' = tests.id('a.m1')::text),
  array['block_member:user_id', 'remove_member:user_id'], 'journal : retrait et blocage, identifiant seulement');
select ok((select actor_id = tests.id('a.admin') from platform.audit_log where action = 'remove_member' and details ->> 'user_id' = tests.id('a.m1')::text),
  'journal : auteur = l''admin');

-- Retour bloqué : domaine (a.test), code collectif (1 place restante), et can_join.
select ok(not tests.can_join('cse-a', 'm1@a.test', null), 'retiré : can_join par le domaine → non');
select ok(not tests.can_join('cse-a', 'm1@a.test', 'FIXT-AAAA'), 'retiré : can_join avec le code collectif → non');
select ok(tests.can_join('cse-a', 'nouveau@a.test', 'FIXT-AAAA'), 'une autre adresse, elle, peut encore utiliser la place restante');
select is(tests.join('a.m1', 'cse-a', null), 'Votre adresse ne permet pas de rejoindre ce CSE. Demandez un code d''invitation à votre CSE.',
  'retiré : retour par le domaine refusé (message neutre)');
select is(tests.join('a.m1', 'cse-a', 'FIXT-AAAA'), 'Votre adresse ne permet pas de rejoindre ce CSE. Demandez un code d''invitation à votre CSE.',
  'retiré : retour par le code collectif refusé (même message)');
select is(tests.uses(tests.id('a.inv')), 1, 'rien de consommé par ces essais');
-- Code à usage unique non nominatif : ne lève pas non plus le blocage.
select tests.create_inv('a.admin', 'anon1', null, null, 1);
update platform_private.org_removals set removed_at = removed_at - interval '5 minutes' where user_id = tests.id('a.m1');
select is(tests.join('a.m1', 'cse-a', tests.val('anon1', 'code')), 'Votre adresse ne permet pas de rejoindre ce CSE. Demandez un code d''invitation à votre CSE.',
  'retiré : un code à usage unique (non nominatif) ne suffit pas');
-- Invitation nominative créée AVANT le retrait : ne lève pas le blocage.
select tests.create_inv('a.admin', 'avant', 'm2@a.test', null, 1);
update platform.invitations set created_at = now() - interval '10 minutes' where id = tests.val('avant', 'id')::uuid;
select tests.login_as('a.admin');
select lives_ok(format('select platform.remove_member(%L)', tests.id('a.m2')), 'admin : retire a.m2');
select tests.logout();
update platform_private.org_removals set removed_at = now() - interval '5 minutes' where user_id = tests.id('a.m2');
select ok(not tests.can_join('cse-a', 'm2@a.test', null), 'nominative antérieure au retrait : can_join → non');
select is(tests.join('a.m2', 'cse-a', null), 'Votre adresse ne permet pas de rejoindre ce CSE. Demandez un code d''invitation à votre CSE.',
  'nominative antérieure au retrait : refusé');
-- Invitation nominative créée APRÈS le retrait : blocage levé, journalisé.
select tests.create_inv('a.admin', 'apres', 'm1@a.test', null, 1);
select ok(tests.can_join('cse-a', 'm1@a.test', null), 'nominative postérieure au retrait : can_join → oui');
select is(tests.join('a.m1', 'cse-a', null), 'joined', 'nominative postérieure au retrait : retour accepté');
select ok(not exists (select 1 from platform_private.org_removals where user_id = tests.id('a.m1')), 'blocage levé');
select is((select details from platform.audit_log where action = 'unblock_member'),
  jsonb_build_object('user_id', tests.id('a.m1'), 'invitation_id', tests.val('apres', 'id')::uuid), 'journal : levée du blocage (identifiants seulement)');
select ok(exists (select 1 from platform_private.org_removals where user_id = tests.id('a.m2')), 'a.m2 reste bloqué');
-- Un admin retire un autre admin.
select tests.new_user('a.admin2', 'admin2@a.test');
insert into platform.memberships (user_id, org_id, role, display_name) values (tests.id('a.admin2'), tests.id('a.org'), 'admin', 'Admin 2 a');
select tests.login_as('a.admin');
select lives_ok(format('select platform.remove_member(%L)', tests.id('a.admin2')), 'un admin peut retirer un autre admin');
select tests.logout();
-- Retiré d'un CSE : rien ne change dans l'autre.
select ok(exists (select 1 from platform.memberships where user_id = tests.id('b.m1')), 'CSE B : intact');
-- Table des retraits : aucun rôle de l'API.
select tests.login_as('a.admin');
select throws_ok($$select count(*) from platform_private.org_removals$$, '42501', null, 'org_removals : illisible pour un admin');
select tests.logout();
set local role service_role;
select throws_ok($$select count(*) from platform_private.org_removals$$, '42501', null, 'org_removals : illisible pour le serveur');
reset role;

-- -----------------------------------------------------------------------------
-- 7. Concurrence réelle (deux connexions) : la dernière place ne sert qu'une fois ;
--    deux admins qui se retirent l'un l'autre ne laissent pas le CSE sans admin.
-- -----------------------------------------------------------------------------
create extension if not exists dblink schema extensions;
-- Connexion par l'adresse réseau du serveur (mot de passe exigé par dblink).
create function tests.conn() returns text language sql stable as $$
  select format('host=%s port=5432 dbname=%s user=postgres password=postgres',
                coalesce(host(inet_server_addr()), 'localhost'), current_database())
$$;
create function tests.on(p_conn text, p_sql text) returns text
language sql as $$ select r from extensions.dblink(p_conn, p_sql) as t(r text) $$;
create function tests.as_user(p_conn text, p_user uuid) returns void
language plpgsql as $$
begin
  perform extensions.dblink_exec(p_conn, 'begin');
  perform extensions.dblink_exec(p_conn, 'set local role authenticated');
  perform tests.on(p_conn, format($q$select set_config('request.jwt.claims', %L, true)$q$,
    json_build_object('sub', p_user, 'role', 'authenticated')::text));
end $$;

select extensions.dblink_connect('c1', tests.conn());
select extensions.dblink_connect('c2', tests.conn());

-- Restes d'une exécution interrompue : supprimés d'abord.
select extensions.dblink_exec('c1', $q$
  delete from platform.organizations where subdomain = 'cse-concurrence';
  delete from auth.users where email like '%@conc.test'
  $q$);

-- Données VALIDÉES (vues des deux connexions), supprimées à la fin.
select tests.new_id('k.org'); select tests.new_id('k.u0'); select tests.new_id('k.u1'); select tests.new_id('k.u2'); select tests.new_id('k.u3'); select tests.new_id('k.u4');
select tests.new_id('k.a1'); select tests.new_id('k.a2'); select tests.new_id('k.inv'); select tests.new_id('k.one');
select extensions.dblink_exec('c1', format($q$
  insert into auth.users (id, email, email_confirmed_at) values
    (%1$L, 'k0@conc.test', now()), (%2$L, 'k1@conc.test', now()), (%3$L, 'k2@conc.test', now()),
    (%4$L, 'ka1@conc.test', now()), (%5$L, 'ka2@conc.test', now()),
    (%9$L, 'k3@conc.test', now()), (%10$L, 'k4@conc.test', now());
  insert into platform.organizations (id, name, subdomain) values (%6$L, 'CSE Concurrence', 'cse-concurrence');
  insert into platform.memberships (user_id, org_id, role, display_name) values
    (%4$L, %6$L, 'admin', 'Admin K1'), (%5$L, %6$L, 'admin', 'Admin K2');
  insert into platform.invitations (id, org_id, code, expires_at, max_uses) values
    (%7$L, %6$L, 'KONC-AAAA', now() + interval '1 day', 2),
    (%8$L, %6$L, 'KONC-BBBB', now() + interval '1 day', 1)
  $q$, tests.id('k.u0'), tests.id('k.u1'), tests.id('k.u2'), tests.id('k.a1'), tests.id('k.a2'), tests.id('k.org'),
       tests.id('k.inv'), tests.id('k.one'), tests.id('k.u3'), tests.id('k.u4')));

-- Code collectif à 2 places : u0 prend la 1re (validé).
select tests.as_user('c1', tests.id('k.u0'));
select is(tests.on('c1', $$select platform.join_org('', 'cse-concurrence', 'KONC-AAAA') ->> 'status'$$), 'joined', 'concurrence : 1re place prise');
select extensions.dblink_exec('c1', 'commit');

-- u1 prend la dernière place sans valider ; u2 tente en même temps.
select tests.as_user('c1', tests.id('k.u1'));
select is(tests.on('c1', $$select platform.join_org('', 'cse-concurrence', 'KONC-AAAA') ->> 'status'$$), 'joined', 'concurrence : u1 prend la dernière place (non validé)');
select tests.as_user('c2', tests.id('k.u2'));
select extensions.dblink_send_query('c2', $$select platform.join_org('', 'cse-concurrence', 'KONC-AAAA') ->> 'status'$$);
select pg_sleep(0.5);
select is(extensions.dblink_is_busy('c2'), 1, 'concurrence : u2 attend le verrou de l''invitation');
select extensions.dblink_exec('c1', 'commit');
select is((select r from extensions.dblink_get_result('c2') as t(r text)), 'invalid_code', 'concurrence : u2 refusé, la dernière place a servi une fois');
select * from extensions.dblink_get_result('c2') as t(r text); -- fin du résultat
select extensions.dblink_exec('c2', 'commit');
select is(tests.on('c1', format($q$select count(*)::text from platform.invitation_uses where invitation_id = %L$q$, tests.id('k.inv'))), '2',
  'concurrence : exactement 2 utilisations pour 2 places');

-- Même chose pour un code à usage unique (T5a l'annonçait sans le tester).
select tests.as_user('c1', tests.id('k.u3'));
select is(tests.on('c1', $$select platform.join_org('', 'cse-concurrence', 'KONC-BBBB') ->> 'status'$$), 'joined', 'usage unique : u3 le prend (non validé)');
select tests.as_user('c2', tests.id('k.u4'));
select extensions.dblink_send_query('c2', $$select platform.join_org('', 'cse-concurrence', 'KONC-BBBB') ->> 'status'$$);
select pg_sleep(0.5);
select is(extensions.dblink_is_busy('c2'), 1, 'usage unique : u4 attend le verrou');
select extensions.dblink_exec('c1', 'commit');
select is((select r from extensions.dblink_get_result('c2') as t(r text)), 'invalid_code', 'usage unique : u4 refusé, le code a servi une fois');
select * from extensions.dblink_get_result('c2') as t(r text);
select extensions.dblink_exec('c2', 'commit');

-- Deux admins se retirent l'un l'autre au même instant.
select tests.as_user('c1', tests.id('k.a1'));
select is(tests.on('c1', format($q$select platform.remove_member(%L) ->> 'removed'$q$, tests.id('k.a2'))), 'true', 'concurrence : K1 retire K2 (non validé)');
select tests.as_user('c2', tests.id('k.a2'));
select extensions.dblink_send_query('c2', format($q$select platform.remove_member(%L) ->> 'removed'$q$, tests.id('k.a1')));
select pg_sleep(0.5);
select is(extensions.dblink_is_busy('c2'), 1, 'concurrence : K2 attend le verrou des admins');
select extensions.dblink_exec('c1', 'commit');
select is((select count(*)::int from extensions.dblink_get_result('c2', false) as t(r text)), 0, 'concurrence : K2 n''obtient aucun résultat');
select ok(extensions.dblink_error_message('c2') like '%Action réservée aux admins du CSE.%', 'concurrence : K2, retiré entre-temps, est refusé');
select * from extensions.dblink_get_result('c2', false) as t(r text); -- fin du résultat
select extensions.dblink_exec('c2', 'rollback');
select is(tests.on('c1', format($q$select string_agg(display_name, ',') from platform.memberships where org_id = %L and role = 'admin'$q$, tests.id('k.org'))),
  'Admin K1', 'concurrence : le CSE garde un admin');

-- Nettoyage des données validées.
select extensions.dblink_exec('c1', format($q$
  delete from platform.organizations where id = %L;
  delete from auth.users where id in (%L, %L, %L, %L, %L, %L, %L)
  $q$, tests.id('k.org'), tests.id('k.u0'), tests.id('k.u1'), tests.id('k.u2'), tests.id('k.u3'), tests.id('k.u4'), tests.id('k.a1'), tests.id('k.a2')));
select is(tests.on('c1', $$select ((select count(*) from platform.organizations where subdomain = 'cse-concurrence')
  + (select count(*) from auth.users where email like '%@conc.test'))::text$$), '0', 'concurrence : données supprimées');
select extensions.dblink_disconnect('c1');
select extensions.dblink_disconnect('c2');

select * from finish();
rollback;
