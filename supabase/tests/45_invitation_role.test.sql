-- =============================================================================
-- T6b — Rôle sur les invitations : invite_admin (serveur seul), join_org donne le
-- rôle de l'invitation ; un admin de CSE ne crée que des invitations membre.
-- Tout se passe dans une transaction annulée à la fin : la base reste propre.
-- =============================================================================
begin;
\ir fixtures/platform.psql
select no_plan();

create function tests.new_user(p_key text, p_email text) returns void
language sql as $$
  insert into auth.users (id, email, email_confirmed_at) values (tests.new_id(p_key), p_email, now())
$$;

-- Appel en tant que serveur (service_role) : résultat jsonb, ou {"erreur": message}.
create function tests.as_service(p_sql text) returns jsonb
language plpgsql as $$
declare r jsonb;
begin
  execute 'set local role service_role';
  begin
    execute format('select to_jsonb((%s))', p_sql) into r;
  exception when others then
    r := jsonb_build_object('erreur', sqlerrm);
  end;
  execute 'reset role';
  return r;
end $$;

-- Adhésion réelle en tant que p_user : réponse de join_org, ou {"erreur": message}.
create function tests.join(p_user text, p_subdomain text, p_code text default null) returns jsonb
language plpgsql as $$
declare r jsonb;
begin
  perform tests.login_as(p_user);
  begin
    r := platform.join_org('', p_subdomain, p_code);
  exception when others then
    r := jsonb_build_object('erreur', sqlerrm);
  end;
  perform tests.logout();
  return r;
end $$;

create function tests.role_of(p_user text) returns text
language sql stable as $$ select role from platform.memberships where user_id = tests.id(p_user) $$;

-- =============================================================================
-- 1. invite_admin : serveur seul
-- =============================================================================
select tests.login_anon();
select throws_ok($$select platform.invite_admin('cse-a', 'x@a.test')$$, '42501', null, 'visiteur : invite_admin refusée');
select tests.logout();
select tests.login_as('a.admin');
select throws_ok($$select platform.invite_admin('cse-a', 'x@a.test')$$, '42501', null, 'admin du CSE : invite_admin refusée');
select tests.logout();
select tests.login_as('super');
select throws_ok($$select platform.invite_admin('cse-a', 'x@a.test')$$, '42501', null, 'super-admin connecté : invite_admin refusée (serveur seulement)');
select tests.logout();

select is(tests.as_service($$platform.invite_admin('inconnu', 'x@a.test')$$) ->> 'erreur', 'CSE introuvable.', 'CSE inconnu');
select is(tests.as_service($$platform.invite_admin('cse-a', 'pas-une-adresse')$$) ->> 'erreur', 'Adresse e-mail invalide.', 'adresse invalide');
select is(tests.as_service($$platform.invite_admin('cse-a', null)$$) ->> 'erreur', 'Adresse e-mail invalide.', 'adresse absente');
select is(tests.as_service($$platform.invite_admin('cse-a', 'x@a.test', now() - interval '1 day')$$) ->> 'erreur',
  'La date d''expiration doit être dans le futur.', 'expiration passée');
select is(tests.as_service($$platform.invite_admin('cse-a', 'x@a.test', now() + interval '2 years')$$) ->> 'erreur',
  'Une invitation ne peut pas durer plus d''un an.', 'expiration au-delà d''un an');

select is(tests.as_service($$platform.invite_admin(' CSE-A ', ' Premier.Admin@Exterieur.TEST ')$$) ->> 'role', 'admin',
  'serveur : invitation admin créée');
select is(
  (select email || '|' || role || '|' || max_uses || '|' || (expires_at between now() + interval '29 days' and now() + interval '31 days')
     from platform.invitations where email = 'premier.admin@exterieur.test'),
  'premier.admin@exterieur.test|admin|1|true', 'invitation admin : nominative, usage unique, 30 jours par défaut');
select is(
  (select l.actor_id is null and l.details = jsonb_build_object('invitation_id', i.id)
     from platform.audit_log l join platform.invitations i on i.id = (l.details ->> 'invitation_id')::uuid
    where l.action = 'invite_admin' and i.email = 'premier.admin@exterieur.test'),
  true, 'invite_admin journalisée (identifiant seulement, acteur vide)');

-- =============================================================================
-- 2. Un admin de CSE ne crée que des invitations membre
-- =============================================================================
select tests.login_as('a.admin');
select is((platform.create_invitation('membre.invite@exterieur.test')) ->> 'id' is not null, true, 'admin du CSE : invitation créée');
select is((select role from platform.invitations where email = 'membre.invite@exterieur.test'), 'member',
  'admin du CSE : l''invitation est toujours « membre »');
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'platform' and p.proname = 'create_invitation'
              and pg_get_function_arguments(p.oid) like '%role%'), 0,
  'create_invitation n''a aucun paramètre de rôle');
select throws_ok($$update platform.invitations set role = 'admin' where email = 'membre.invite@exterieur.test'$$, '42501', null,
  'admin du CSE : aucune modification directe du rôle');
select throws_ok($$insert into platform.invitations (org_id, email, role) values (platform_private.current_org_id(), 'y@x.test', 'admin')$$,
  '42501', null, 'admin du CSE : aucune insertion directe');
select tests.logout();

-- Contraintes : admin seulement pour une invitation nominative à usage unique.
select throws_ok($$insert into platform.invitations (org_id, code, expires_at, max_uses, role)
                   values (tests.id('a.org'), 'ADMN-COLL', now() + interval '1 day', 5, 'admin')$$,
  '23514', null, 'contrainte : pas de code collectif admin');
select throws_ok($$insert into platform.invitations (org_id, code, expires_at, role)
                   values (tests.id('a.org'), 'ADMN-CODE', now() + interval '1 day', 'admin')$$,
  '23514', null, 'contrainte : pas de code non nominatif admin');
select throws_ok($$insert into platform.invitations (org_id, email, role) values (tests.id('a.org'), 'z@x.test', 'chef')$$,
  '23514', null, 'contrainte : rôle member ou admin seulement');

-- =============================================================================
-- 3. join_org donne le rôle de l'invitation
-- =============================================================================
select tests.new_user('pa', 'premier.admin@exterieur.test');
select is(tests.as_service($$platform.can_join('cse-a', 'premier.admin@exterieur.test')$$), 'true'::jsonb,
  'can_join : l''invitation admin ouvre le CSE');
select is(tests.join('pa', 'cse-a') - 'via', '{"status": "joined", "role": "admin"}'::jsonb, 'adhésion : rôle admin');
select is(tests.role_of('pa'), 'admin', 'adhésion : membership admin');
select is((select used_by from platform.invitations where email = 'premier.admin@exterieur.test'), tests.id('pa'),
  'invitation admin utilisée');
select is((select count(*)::int from platform.audit_log
            where action = 'join_as_admin' and details ->> 'user_id' = tests.id('pa')::text and actor_id = tests.id('pa')), 1,
  'adhésion en admin journalisée');
select tests.login_as('pa');
select is(platform_private.is_org_admin(), true, 'nouvel admin : is_org_admin()');
select tests.logout();

-- Invitation membre (créée par l'admin du CSE) : membre.
select tests.new_user('mi', 'membre.invite@exterieur.test');
select is(tests.join('mi', 'cse-a') ->> 'role', 'member', 'invitation d''un admin de CSE : rôle membre');
select is(tests.role_of('mi'), 'member', 'membership membre');

-- Deux invitations pour la même adresse (membre puis admin) : l'admin passe en premier.
select tests.login_as('b.admin');
select platform.create_invitation('deux@exterieur.test');
select tests.logout();
select tests.as_service($$platform.invite_admin('cse-b', 'deux@exterieur.test')$$);
select tests.new_user('deux', 'deux@exterieur.test');
select is(tests.join('deux', 'cse-b') ->> 'role', 'admin', 'à adresse égale, l''invitation admin passe en premier');

-- Domaine autorisé sans invitation : membre.
select tests.new_user('dom', 'nouveau@b.test');
select is(tests.join('dom', 'cse-b') ->> 'role', 'member', 'adhésion par domaine : membre');

-- Invitation admin expirée ou révoquée : sans effet.
insert into platform.invitations (org_id, email, code, expires_at, role)
  values (tests.id('a.org'), 'expire@exterieur.test', 'EXPI-ADMN', now() - interval '1 minute', 'admin');
select tests.new_user('exp', 'expire@exterieur.test');
select ok(tests.join('exp', 'cse-a') ? 'erreur', 'invitation admin expirée : refus');
select is(tests.role_of('exp'), null, 'invitation admin expirée : aucune adhésion');

-- Compte retiré : une invitation admin postérieure au retrait le laisse revenir, en admin.
select tests.login_as('a.admin');
select platform.remove_member(tests.id('a.m2'));
select tests.logout();
select is(tests.role_of('a.m2'), null, 'm2 retiré');
-- Même transaction, même horodatage : le retrait est daté d'une minute plus tôt.
update platform_private.org_removals set removed_at = now() - interval '1 minute' where user_id = tests.id('a.m2');
select tests.as_service($$platform.invite_admin('cse-a', 'm2@a.test')$$);
update auth.users set email_confirmed_at = now() where id = tests.id('a.m2');
select is(tests.join('a.m2', 'cse-a') ->> 'role', 'admin', 'retour après retrait par invitation admin : admin');

select * from finish();
rollback;
