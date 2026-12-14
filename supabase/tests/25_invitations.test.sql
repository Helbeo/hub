-- =============================================================================
-- T5a — Invitations et adhésion à un CSE (adapté de 25_invitations et
-- 70_auth_join de Kollex) : join_org, create_invitation, revoke_invitation,
-- can_join, record_join_attempt, journal.
-- Tout se passe dans une transaction annulée à la fin : la base reste propre.
-- =============================================================================
begin;
\ir fixtures/platform.psql
select no_plan();

-- -----------------------------------------------------------------------------
-- Outils
-- -----------------------------------------------------------------------------
-- Comptes Auth hors CSE, adresse vérifiée ou non.
create function tests.new_user(p_key text, p_email text, p_verified boolean default true) returns void
language sql as $$
  insert into auth.users (id, email, email_confirmed_at)
  values (tests.new_id(p_key), p_email, case when p_verified then now() end)
$$;

-- Valeurs gardées entre deux étapes (résultats de create_invitation…).
create table tests.vals (key text primary key, val jsonb not null);
grant select, insert on tests.vals to authenticated;
create function tests.val(p_key text, p_field text) returns text
language sql stable as $$ select val ->> p_field from tests.vals where key = p_key $$;
grant execute on function tests.val(text, text) to authenticated, service_role;

-- Appel en tant que serveur (service_role).
create function tests.as_service(p_sql text) returns jsonb
language plpgsql as $$
declare r jsonb;
begin
  execute 'set local role service_role';
  execute format('select to_jsonb((%s))', p_sql) into r;
  execute 'reset role';
  return r;
end $$;

-- Ce que join_org répondrait à ce compte, SANS rien garder : l'appel a lieu
-- dans un sous-bloc annulé ensuite (adhésion, invitation, essais : tout est défait).
-- Renvoie le statut (joined, member, invalid_code) ou « erreur ».
create function tests.join_outcome(p_user text, p_subdomain text, p_code text) returns text
language plpgsql as $$
declare r jsonb;
begin
  begin
    perform tests.login_as(p_user);
    r := platform.join_org('', p_subdomain, p_code);
    raise exception using errcode = 'T0001', message = r ->> 'status';
  exception
    when sqlstate 'T0001' then
      perform tests.logout();
      return sqlerrm;
    when others then
      perform tests.logout();
      return 'erreur';
  end;
end $$;

-- Les comptes du jeu d'essai ont une adresse vérifiée (sauf mention contraire).
update auth.users set email_confirmed_at = now()
 where id in (tests.id('a.m1'), tests.id('a.m2'), tests.id('a.admin'), tests.id('b.m1'), tests.id('b.admin'));

select tests.new_user('outsider',  'dehors@ailleurs.test');
select tests.new_user('cible',     'cible@ailleurs.test');
select tests.new_user('nomme',     'nomme@ailleurs.test');
select tests.new_user('perime',    'perime@ailleurs.test');
select tests.new_user('revoque',   'revoque@ailleurs.test');
select tests.new_user('majuscule', 'Majuscule@Ailleurs.TEST');
select tests.new_user('dom',       'marie.dupont@a.test');
select tests.new_user('dom2',      'jean_martin@a.test');
select tests.new_user('dom3',      'claire@a.test');
select tests.new_user('dom4',      'paul@a.test');
select tests.new_user('code1',     'code1@ailleurs.test');
select tests.new_user('code2',     'code2@ailleurs.test');
select tests.new_user('brute',     'brute@ailleurs.test');
select tests.new_user('unverified','pas.verifie@a.test', false);

-- =============================================================================
-- 1. Création et révocation (admin du CSE A)
-- =============================================================================
select tests.login_as('a.admin');
insert into tests.vals values
  ('cA',  platform.create_invitation()),
  ('cA2', platform.create_invitation()),
  ('cR',  platform.create_invitation('  Cible@Ailleurs.TEST ', now() + interval '3 days')),
  ('nom', platform.create_invitation('nomme@ailleurs.test')),
  ('maj', platform.create_invitation('majuscule@ailleurs.test')),
  ('cV',  platform.create_invitation()),
  ('nomV', platform.create_invitation('revoque@ailleurs.test')),
  ('cX',  platform.create_invitation());

select ok(tests.val('cA', 'code') ~ '^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$', 'code tiré par la base, « XXXX-XXXX », sans caractère ambigu');
select is((select count(distinct val ->> 'code')::int from tests.vals), 8, 'huit invitations : huit codes différents');
select ok(tests.val('cA', 'expires_at')::timestamptz between now() + interval '13 days 23 hours' and now() + interval '14 days 1 hour',
  'expiration par défaut : 14 jours');
select is(tests.val('cR', 'email'), 'cible@ailleurs.test', 'adresse nominative normalisée (minuscules, sans espaces)');
select is(tests.val('cA', 'email'), null, 'invitation sans adresse : email vide');
select throws_ok($$select platform.create_invitation(null, now() - interval '1 day')$$, 'P0001',
  'La date d''expiration doit être dans le futur.', 'expiration passée : refusée');
select throws_ok($$select platform.create_invitation(null, now() + interval '400 days')$$, 'P0001',
  'Une invitation ne peut pas durer plus d''un an.', 'expiration à plus d''un an : refusée');
select throws_ok($$select platform.create_invitation('pas-une-adresse')$$, 'P0001',
  'Adresse e-mail invalide.', 'adresse invalide : refusée');
select is((select count(*)::int from platform.invitations where org_id = tests.id('a.org')), 9,
  'admin A : lit les invitations de son CSE (8 + celle du jeu d''essai)');
select is((select count(*)::int from platform.invitations where org_id = tests.id('b.org')), 0,
  'admin A : ne voit aucune invitation du CSE B');

-- Révocation
select lives_ok(format('select platform.revoke_invitation(%L)', tests.val('cV', 'id')), 'révoquer une invitation');
select lives_ok(format('select platform.revoke_invitation(%L)', tests.val('nomV', 'id')), 'révoquer une invitation nominative');
select ok((select revoked_at is not null from platform.invitations where id = tests.val('cV', 'id')::uuid), 'invitation révoquée');
select lives_ok(format('select platform.revoke_invitation(%L)', tests.val('cV', 'id')), 'révoquer deux fois : sans effet');
select throws_ok(format('select platform.revoke_invitation(%L)', tests.id('b.inv')), 'P0001', 'Invitation introuvable.',
  'admin A : invitation du CSE B introuvable');
select throws_ok(format('select platform.revoke_invitation(%L)', gen_random_uuid()), 'P0001', 'Invitation introuvable.',
  'invitation inconnue : introuvable');
select tests.logout();
select ok((select revoked_at is null from platform.invitations where id = tests.id('b.inv')), 'l''invitation du CSE B n''a pas été révoquée');

-- Journal : création et révocation, sans adresse ni code (minimisation RGPD).
select is((select count(*)::int from platform.audit_log where org_id = tests.id('a.org') and action = 'create_invitation'), 8,
  'journal : 8 créations');
select is((select count(*)::int from platform.audit_log where org_id = tests.id('a.org') and action = 'revoke_invitation'), 2,
  'journal : 2 révocations (la seconde révocation de la même invitation n''est pas journalisée)');
select is((select count(*)::int from platform.audit_log where org_id = tests.id('a.org') and action like '%invitation'
            and (actor_id is distinct from tests.id('a.admin')
                 or (select array_agg(k order by k) from jsonb_object_keys(details) k) <> array['invitation_id'])), 0,
  'journal : auteur = l''admin ; details = invitation_id seulement');
select is((select count(*)::int from platform.audit_log l, tests.vals v
            where l.details::text like '%@%' or l.details::text ilike '%' || (v.val ->> 'code') || '%'), 0,
  'journal : aucune adresse e-mail ni aucun code en clair');

-- Invitations préparées directement (dates passées impossibles par create_invitation).
insert into platform.invitations (org_id, code, expires_at) values (tests.id('a.org'), 'EXPI-RE22', now() - interval '1 day');
insert into platform.invitations (org_id, code, used_at, used_by)
  values (tests.id('a.org'), 'UTIL-ISE2', now() - interval '1 day', tests.id('a.m2'));
insert into platform.invitations (org_id, email, code, expires_at)
  values (tests.id('a.org'), 'perime@ailleurs.test', 'PERI-ME22', now() - interval '1 day');

-- =============================================================================
-- 2. Membre non admin, admin d'un autre CSE, serveur
-- =============================================================================
select tests.login_as('a.m1');
select throws_ok($$select platform.create_invitation()$$, '42501', 'Action réservée aux admins du CSE.', 'membre : ne crée pas d''invitation');
select throws_ok(format('select platform.revoke_invitation(%L)', tests.val('cA', 'id')), '42501', 'Action réservée aux admins du CSE.',
  'membre : ne révoque pas');
select is((select count(*)::int from platform.invitations), 0, 'membre : ne lit aucune invitation');
select is((select count(*)::int from platform.audit_log), 0, 'membre : ne lit pas le journal');
select tests.logout();

select tests.login_as('b.admin');
select is((select count(*)::int from platform.invitations where org_id = tests.id('a.org')), 0, 'admin B : ne voit aucune invitation du CSE A');
select is((select count(*)::int from platform.audit_log where org_id = tests.id('a.org')), 0, 'admin B : ne voit pas le journal du CSE A');
select is((select count(*)::int from platform.invitations), 1, 'admin B : voit l''invitation de son CSE');
select throws_ok(format('select platform.revoke_invitation(%L)', tests.val('cA', 'id')), 'P0001', 'Invitation introuvable.',
  'admin B : ne révoque pas une invitation du CSE A');
select tests.logout();
select ok((select revoked_at is null from platform.invitations where id = tests.val('cA', 'id')::uuid), 'l''invitation du CSE A n''a pas été révoquée');

select tests.login_as('super');
select is((select count(*)::int from platform.invitations), 0, 'super-admin : ne lit pas les invitations (admins du CSE seulement)');
select throws_ok($$select platform.create_invitation()$$, '42501', 'Action réservée aux admins du CSE.', 'super-admin sans CSE : ne crée pas d''invitation');
select tests.logout();

select tests.login_as('nobody');
select throws_ok($$select platform.create_invitation()$$, '42501', 'Action réservée aux admins du CSE.', 'compte sans CSE : ne crée pas d''invitation');
select tests.logout();

select tests.login_anon();
select throws_ok($$select platform.create_invitation()$$, '42501', null, 'visiteur : create_invitation inaccessible');
select throws_ok($$select platform.join_org('', 'cse-a')$$, '42501', null, 'visiteur : join_org inaccessible');
select tests.logout();

set local role service_role;
select throws_ok($$select platform.join_org('', 'cse-a')$$, '42501', null, 'serveur : join_org inaccessible (réservée aux comptes connectés)');
select throws_ok($$select platform.create_invitation()$$, '42501', null, 'serveur : create_invitation inaccessible');
select throws_ok($$select count(*) from platform.invitations$$, '42501', null, 'serveur : aucune lecture directe des invitations');
select throws_ok($$select count(*) from platform_private.join_attempts$$, '42501', null, 'serveur : aucune lecture directe des essais');
reset role;

-- =============================================================================
-- 3. can_join : réservée au serveur (service_role)
-- =============================================================================
select tests.login_anon();
select throws_ok($$select platform.can_join('cse-a', 'x@a.test')$$, '42501', null, 'visiteur : can_join refusée');
select throws_ok($$select platform.record_join_attempt(repeat('a', 64), 'cse-a')$$, '42501', null, 'visiteur : record_join_attempt refusée');
select throws_ok($$select platform.count_join_attempts(repeat('a', 64), 'cse-a')$$, '42501', null, 'visiteur : count_join_attempts refusée');
select tests.logout();
select tests.login_as('a.admin');
select throws_ok($$select platform.can_join('cse-a', 'x@a.test')$$, '42501', null, 'compte connecté (admin) : can_join refusée');
select throws_ok($$select platform.record_join_attempt(repeat('a', 64), 'cse-a')$$, '42501', null, 'compte connecté : record_join_attempt refusée');
select throws_ok($$select platform.count_join_attempts(repeat('a', 64), 'cse-a')$$, '42501', null, 'compte connecté : count_join_attempts refusée');
select throws_ok($$select platform_private.join_right(gen_random_uuid(), 'x@a.test', null, null)$$, '42501', null, 'compte connecté : join_right (interne) refusée');
select throws_ok($$select platform_private.new_invitation_code()$$, '42501', null, 'compte connecté : new_invitation_code (interne) refusée');
select tests.logout();
select is(tests.as_service($$platform.can_join('cse-a', 'quelquun@a.test')$$), 'true'::jsonb, 'serveur : can_join appelable');
select is(
  (select coalesce(array_agg(p.proname::text order by p.proname), '{}') from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'platform_private' and p.proname in ('audit', 'join_right', 'new_invitation_code')
      and (has_function_privilege('anon', p.oid, 'EXECUTE') or has_function_privilege('authenticated', p.oid, 'EXECUTE')
           or has_function_privilege('service_role', p.oid, 'EXECUTE'))),
  '{}'::text[], 'fonctions internes (audit, join_right, new_invitation_code) : aucun rôle de l''API');

-- =============================================================================
-- 4. Concordance : can_join = (join_org accepterait), cas par cas
--    join_org est appelée sans rien garder (tests.join_outcome).
-- =============================================================================
create table tests.cases (n int, who text, email text, sub text, code text, expected text, label text);
insert into tests.cases values
  ( 1, 'outsider',  'dehors@ailleurs.test',   'cse-a', tests.val('cA', 'code'),                  'joined',       'code valide'),
  ( 2, 'outsider',  'dehors@ailleurs.test',   'cse-a', ' ' || lower(tests.val('cA', 'code')) || ' ', 'joined',   'code en minuscules, avec espaces'),
  ( 3, 'outsider',  'dehors@ailleurs.test',   'cse-a', null,                                      'erreur',       'ni invitation ni domaine'),
  ( 4, 'outsider',  'dehors@ailleurs.test',   'cse-a', 'FAUX-CODE',                               'invalid_code', 'code inconnu'),
  ( 5, 'outsider',  'dehors@ailleurs.test',   'cse-a', 'EXPI-RE22',                               'invalid_code', 'code expiré'),
  ( 6, 'outsider',  'dehors@ailleurs.test',   'cse-a', tests.val('cV', 'code'),                  'invalid_code', 'code révoqué'),
  ( 7, 'outsider',  'dehors@ailleurs.test',   'cse-a', 'UTIL-ISE2',                               'invalid_code', 'code déjà utilisé'),
  ( 8, 'outsider',  'dehors@ailleurs.test',   'cse-a', 'FIXT-BAAA',                               'invalid_code', 'code d''un autre CSE'),
  ( 9, 'outsider',  'dehors@ailleurs.test',   'cse-b', 'FIXT-BAAA',                               'joined',       'code valide dans son CSE'),
  (10, 'outsider',  'dehors@ailleurs.test',   'cse-a', tests.val('cR', 'code'),                  'invalid_code', 'code réservé à une autre adresse'),
  (11, 'cible',     'cible@ailleurs.test',    'cse-a', tests.val('cR', 'code'),                  'joined',       'code réservé à son adresse'),
  (12, 'nomme',     'nomme@ailleurs.test',    'cse-a', null,                                      'joined',       'invitation nominative, sans code'),
  (13, 'nomme',     'nomme@ailleurs.test',    'cse-b', null,                                      'erreur',       'invitation nominative d''un autre CSE'),
  (14, 'perime',    'perime@ailleurs.test',   'cse-a', null,                                      'erreur',       'invitation nominative expirée'),
  (15, 'revoque',   'revoque@ailleurs.test',  'cse-a', null,                                      'erreur',       'invitation nominative révoquée'),
  (16, 'majuscule', 'MAJUSCULE@ailleurs.test','cse-a', null,                                      'joined',       'invitation nominative, adresse en majuscules'),
  (17, 'dom',       'marie.dupont@a.test',    'cse-a', null,                                      'joined',       'domaine autorisé'),
  (18, 'dom',       'marie.dupont@a.test',    'cse-b', null,                                      'erreur',       'domaine d''un autre CSE'),
  (19, 'dom',       'marie.dupont@a.test',    'cse-a', 'FAUX-CODE',                               'invalid_code', 'domaine autorisé mais code faux saisi'),
  (20, 'a.m1',      'm1@a.test',              'cse-a', null,                                      'member',       'déjà membre de ce CSE'),
  (21, 'a.m1',      'm1@a.test',              'cse-a', 'FAUX-CODE',                               'member',       'déjà membre, code faux'),
  (22, 'a.m1',      'm1@a.test',              'cse-b', 'FIXT-BAAA',                               'erreur',       'membre d''un autre CSE, code valide'),
  (23, 'outsider',  'dehors@ailleurs.test',   'inconnu', tests.val('cA', 'code'),                'erreur',       'CSE inconnu'),
  (24, 'outsider',  'dehors@ailleurs.test',   ' CSE-A ', tests.val('cA', 'code'),                'joined',       'sous-domaine en majuscules, avec espaces');

create table tests.results as
  select c.*, tests.join_outcome(c.who, c.sub, c.code) as join_res,
         (tests.as_service(format('platform.can_join(%L, %L, %L)', c.sub, c.email, c.code)))::boolean as can
    from tests.cases c;

select is(join_res, expected, format('cas %s — join_org : %s → %s', n, label, expected)) from tests.results order by n;
select is(can, join_res in ('joined', 'member'), format('cas %s — can_join d''accord avec join_org : %s', n, label))
  from tests.results order by n;
select is((select count(*)::int from tests.results), 24, 'concordance : 24 cas');

-- Rien n'a été consommé par ces essais.
select is((select count(*)::int from platform.memberships where user_id in
            (tests.id('outsider'), tests.id('cible'), tests.id('nomme'), tests.id('majuscule'), tests.id('dom'))), 0,
  'concordance : aucune adhésion créée');
select is((select count(*)::int from platform.invitations where id in
            (tests.val('cA', 'id')::uuid, tests.val('cR', 'id')::uuid, tests.val('nom', 'id')::uuid) and used_at is not null), 0,
  'concordance : aucune invitation consommée');
select is((select count(*)::int from platform_private.join_code_failures where user_id in (select tests.id(who) from tests.cases)), 0,
  'concordance : aucun essai raté enregistré');

-- can_join sans compte, avec adresse vide ou sous-domaine vide.
select is(tests.as_service($$platform.can_join('cse-a', 'inconnu@a.test')$$), 'true'::jsonb, 'can_join : adresse sans compte, domaine autorisé → vrai');
select is(tests.as_service($$platform.can_join('cse-a', 'inconnu@ailleurs.test')$$), 'false'::jsonb, 'can_join : adresse sans compte, sans droit → faux');
select is(tests.as_service($$platform.can_join('cse-a', '')$$), 'false'::jsonb, 'can_join : adresse vide → faux');
select is(tests.as_service($$platform.can_join('cse-a', null)$$), 'false'::jsonb, 'can_join : adresse null → faux');
select is(tests.as_service($$platform.can_join(null, 'x@a.test')$$), 'false'::jsonb, 'can_join : sous-domaine null → faux');
select is(tests.as_service($$platform.can_join('cse-a', '@a.test')$$), 'true'::jsonb,
  'can_join : « @a.test » (partie locale vide) → vrai pour le domaine, comme join_org (l''adresse est vérifiée par la connexion)');
-- Ne consomme rien : deux appels, toujours vrai, invitation intacte.
select is(tests.as_service(format('platform.can_join(%L, %L, %L)', 'cse-a', 'x@ailleurs.test', tests.val('cX', 'code'))), 'true'::jsonb, 'can_join : 1er appel');
select is(tests.as_service(format('platform.can_join(%L, %L, %L)', 'cse-a', 'x@ailleurs.test', tests.val('cX', 'code'))), 'true'::jsonb, 'can_join : 2e appel, toujours vrai');
select ok((select used_at is null from platform.invitations where id = tests.val('cX', 'id')::uuid), 'can_join : l''invitation n''est pas consommée');

-- T6d : can_join décide seule de l'envoi de l'e-mail de connexion. Un compte rattaché à un
-- AUTRE CSE est refusé même s'il a le bon domaine ET une invitation nominative vers ce CSE ;
-- un compte existant sans CSE, au domaine autorisé, est accepté (comme join_org).
select tests.new_user('croise', 'croise@a.test');
insert into platform.memberships (user_id, org_id, role, display_name) values (tests.id('croise'), tests.id('b.org'), 'member', 'Croisé');
insert into platform.invitations (org_id, email, code) values (tests.id('a.org'), 'croise@a.test', 'CROI-SE22');
select is(tests.as_service($$platform.can_join('cse-a', 'croise@a.test')$$), 'false'::jsonb,
  'T6d — membre de B, domaine de A et invitation nominative vers A : can_join(A) → faux (aucun e-mail)');
select is(tests.as_service($$platform.can_join('cse-a', 'croise@a.test', 'CROI-SE22')$$), 'false'::jsonb,
  'T6d — même compte, avec le code de l''invitation : can_join(A) → faux');
select is(tests.as_service($$platform.can_join('cse-b', 'croise@a.test')$$), 'true'::jsonb,
  'T6d — même compte, sur son propre CSE : can_join(B) → vrai (e-mail envoyé)');
select is(tests.as_service($$platform.can_join('cse-a', 'marie.dupont@a.test')$$), 'true'::jsonb,
  'T6d — compte existant sans CSE, domaine autorisé : can_join → vrai (décision de Lucas : on envoie)');
delete from platform.invitations where code = 'CROI-SE22';
delete from platform.memberships where user_id = tests.id('croise');

-- =============================================================================
-- 5. Rejoindre pour de bon
-- =============================================================================
-- Visiteur, compte non vérifié, CSE inconnu.
select throws_ok($$select platform.join_org('', 'cse-a')$$, '42501', 'Connectez-vous d''abord.', 'sans compte (aucun sub) : refusé');
select tests.login_as('unverified');
select throws_ok($$select platform.join_org('', 'cse-a')$$, '42501', 'Votre adresse e-mail n''est pas vérifiée.', 'adresse non vérifiée : refusé (domaine)');
select throws_ok(format('select platform.join_org(%L, %L, %L)', '', 'cse-a', tests.val('cA', 'code')), '42501',
  'Votre adresse e-mail n''est pas vérifiée.', 'adresse non vérifiée : refusé (code valide)');
select tests.logout();
select tests.login_as('outsider');
select throws_ok($$select platform.join_org('', 'nulle-part')$$, 'P0001', 'CSE introuvable.', 'CSE inconnu : refusé');
select throws_ok($$select platform.join_org('', 'cse-a')$$, 'P0001',
  'Votre adresse ne permet pas de rejoindre ce CSE. Demandez un code d''invitation à votre CSE.', 'ni invitation ni domaine : message de Kollex');
select tests.logout();

-- Voie 1 : code, avec nom affiché saisi.
select tests.login_as('code1');
select is(platform.join_org('  Camille Code  ', 'cse-a', tests.val('cA', 'code')),
  '{"status": "joined", "role": "member", "via": "invitation"}'::jsonb, 'voie 1 (code) : CSE rejoint');
select is(platform.join_org('Autre nom', 'cse-a', tests.val('cA', 'code')), '{"status": "member", "role": "member"}'::jsonb,
  'deuxième appel : déjà membre, rien ne change');
select is(platform.join_org('', 'cse-a'), '{"status": "member", "role": "member"}'::jsonb, 'troisième appel, sans code : déjà membre');
select throws_ok($$select platform.join_org('', 'cse-b', 'FIXT-BAAA')$$, '42501', 'Ce compte appartient déjà à un autre CSE.',
  'pas de second CSE pour un compte');
select tests.logout();
select results_eq(format('select org_id, role, display_name from platform.memberships where user_id = %L', tests.id('code1')),
  format('values (%L::uuid, ''member''::text, ''Camille Code''::text)', tests.id('a.org')),
  'adhésion « member » dans le bon CSE, nom saisi (espaces retirés), une seule fois');
select results_eq(format('select used_by from platform.invitations where id = %L and used_at is not null', tests.val('cA', 'id')),
  format('values (%L::uuid)', tests.id('code1')), 'invitation marquée utilisée par ce compte');
select ok((select b.used_at is null from platform.invitations b where b.id = tests.id('b.inv')), 'le code de B saisi sur A n''a rien consommé');

select tests.login_as('code2');
select is(platform.join_org('', 'cse-a', tests.val('cA', 'code')) ->> 'status', 'invalid_code', 'un code ne sert qu''une fois');
select tests.logout();

-- Voie 2 : invitation nominative, nom vide → partie locale de l'adresse.
select tests.login_as('nomme');
select is(platform.join_org(null, 'cse-a') ->> 'via', 'invitation', 'voie 2 (invitation nominative) : rejoint sans code');
select tests.logout();
select is((select display_name from platform.memberships where user_id = tests.id('nomme')), 'Nomme', 'nom vide : partie locale de l''adresse');
select ok((select used_at is not null from platform.invitations where id = tests.val('nom', 'id')::uuid), 'invitation nominative marquée utilisée');

-- Voie 3 : domaine autorisé.
select tests.login_as('dom');
select is(platform.join_org('   ', 'cse-a'), '{"status": "joined", "role": "member", "via": "email_domain"}'::jsonb,
  'voie 3 (domaine autorisé) : rejoint');
select tests.logout();
select is((select display_name from platform.memberships where user_id = tests.id('dom')), 'Marie Dupont',
  'nom vide : « marie.dupont » → « Marie Dupont » (comme Kollex)');
select tests.login_as('dom2');
select lives_ok($$select platform.join_org('', 'cse-a')$$, 'domaine : second compte');
select tests.logout();
select is((select display_name from platform.memberships where user_id = tests.id('dom2')), 'Jean Martin', 'nom vide : « jean_martin » → « Jean Martin »');

-- Nom affiché invalide : refusé, rien n'est créé.
select tests.login_as('dom3');
select throws_ok(format('select platform.join_org(%L, %L)', repeat('x', 61), 'cse-a'), '23514',
  'Nom affiché invalide : 1 à 60 caractères, sans retour à la ligne ni caractère de contrôle.', 'nom de 61 caractères : refusé');
select throws_ok($$select platform.join_org(E'Nom\nsur deux lignes', 'cse-a')$$, '23514',
  'Nom affiché invalide : 1 à 60 caractères, sans retour à la ligne ni caractère de contrôle.', 'nom avec retour à la ligne : refusé');
select lives_ok(format('select platform.join_org(%L, %L)', repeat('x', 60), 'cse-a'), 'nom de 60 caractères : accepté');
select tests.logout();

-- Membre d'un autre CSE : refusé (avec ou sans code).
select tests.login_as('b.m1');
select throws_ok($$select platform.join_org('', 'cse-a')$$, '42501', 'Ce compte appartient déjà à un autre CSE.', 'membre de B sur A : refusé');
select throws_ok(format('select platform.join_org(%L, %L, %L)', '', 'cse-a', tests.val('cX', 'code')), '42501',
  'Ce compte appartient déjà à un autre CSE.', 'membre de B sur A, code valide : refusé');
select tests.logout();
select ok((select used_at is null from platform.invitations where id = tests.val('cX', 'id')::uuid), 'le code n''a pas été consommé');

-- Une invitation utilisée ne se révoque plus.
select tests.login_as('a.admin');
select throws_ok(format('select platform.revoke_invitation(%L)', tests.val('cA', 'id')), 'P0001',
  'Cette invitation a déjà été utilisée : elle ne peut plus être révoquée.', 'invitation utilisée : non révocable');
select tests.logout();

-- =============================================================================
-- 6. Codes erronés : 10 par heure glissante, puis de nouveau possible
--    (horloge simulée : les essais enregistrés sont reculés dans le temps)
-- =============================================================================
select tests.login_as('brute');
select is((select count(*)::int from generate_series(1, 10) g
            where platform.join_org('', 'cse-a', 'FAUX-' || g) ->> 'status' = 'invalid_code'), 10, '10 codes faux : 10 réponses invalid_code');
select throws_ok(format('select platform.join_org(%L, %L, %L)', '', 'cse-a', tests.val('cA2', 'code')), 'P0001',
  'Trop de codes erronés. Réessayez dans une heure.', '11e essai (même avec un code valide) : refusé');
select tests.logout();
select is((select count(*)::int from platform_private.join_code_failures where user_id = tests.id('brute')), 10, '10 essais ratés enregistrés');

-- 30 minutes plus tard : toujours bloqué (heure glissante).
update platform_private.join_code_failures set created_at = created_at - interval '30 minutes' where user_id = tests.id('brute');
select tests.login_as('brute');
select throws_ok(format('select platform.join_org(%L, %L, %L)', '', 'cse-a', tests.val('cA2', 'code')), 'P0001',
  'Trop de codes erronés. Réessayez dans une heure.', '30 min plus tard : toujours refusé');
-- Sans code, le compteur ne s'applique pas (le domaine ou l'invitation nominative restent possibles).
select throws_ok($$select platform.join_org('', 'cse-a')$$, 'P0001',
  'Votre adresse ne permet pas de rejoindre ce CSE. Demandez un code d''invitation à votre CSE.', 'sans code : le blocage ne s''applique pas');
select tests.logout();

-- 61 minutes après les essais : de nouveau possible.
update platform_private.join_code_failures set created_at = created_at - interval '31 minutes' where user_id = tests.id('brute');
select tests.login_as('brute');
select is(platform.join_org('', 'cse-a', tests.val('cA2', 'code')) ->> 'status', 'joined', 'une heure passée : code valide accepté');
select tests.logout();

-- Purge des essais ratés de plus de 24 h (à chaque nouvel essai raté).
insert into platform_private.join_code_failures (user_id, created_at) values (tests.id('outsider'), now() - interval '25 hours');
select tests.login_as('dom4');
select is(platform.join_org('', 'cse-a', 'FAUX-CODE') ->> 'status', 'invalid_code', 'essai raté');
select tests.logout();
select is((select count(*)::int from platform_private.join_code_failures where created_at < now() - interval '24 hours'), 0,
  'essais ratés de plus de 24 h purgés');

-- =============================================================================
-- 7. record_join_attempt (serveur, avant connexion ; seuil en T5b)
-- =============================================================================
select is(tests.as_service(format('platform.record_join_attempt(%L, %L)', repeat('a', 64), 'cse-a')), '1'::jsonb, 'essai 1');
select is(tests.as_service(format('platform.record_join_attempt(%L, %L)', repeat('a', 64), ' CSE-A ')), '2'::jsonb,
  'essai 2, même empreinte, même sous-domaine (normalisé)');
select is(tests.as_service(format('platform.record_join_attempt(%L, %L)', repeat('a', 64), 'cse-b')), '1'::jsonb, 'autre sous-domaine : compté à part');
select is(tests.as_service(format('platform.record_join_attempt(%L, %L)', repeat('b', 64), 'cse-a')), '1'::jsonb, 'autre empreinte : comptée à part');
select throws_ok(format('select tests.as_service(%L)', format('platform.record_join_attempt(%L, %L)', '192.168.1.10', 'cse-a')),
  '23514', null, 'adresse IP en clair : refusée (empreinte de 64 caractères hexadécimaux)');
select throws_ok(format('select tests.as_service(%L)', format('platform.record_join_attempt(%L, %L, %L)', repeat('a', 64), 'cse-a', '25 hours')),
  'P0001', 'Fenêtre invalide : entre 0 et 24 heures.', 'fenêtre de plus de 24 h : refusée');
update platform_private.join_attempts set created_at = now() - interval '2 hours' where ip_hash = repeat('a', 64) and subdomain = 'cse-a';
select is(tests.as_service(format('platform.record_join_attempt(%L, %L)', repeat('a', 64), 'cse-a')), '1'::jsonb,
  'fenêtre d''1 h : les essais d''il y a 2 h ne comptent plus');
select is(tests.as_service(format('platform.record_join_attempt(%L, %L, %L)', repeat('a', 64), 'cse-a', '3 hours')), '4'::jsonb,
  'fenêtre de 3 h : ils comptent');
insert into platform_private.join_attempts (ip_hash, subdomain, created_at) values (repeat('c', 64), 'cse-a', now() - interval '25 hours');
select lives_ok(format('select tests.as_service(%L)', format('platform.record_join_attempt(%L, %L)', repeat('d', 64), 'cse-a')), 'nouvel essai');
select is((select count(*)::int from platform_private.join_attempts where created_at < now() - interval '24 hours'), 0,
  'essais de plus de 24 h purgés');

-- =============================================================================
-- 8. count_join_attempts (serveur, migration 35) : compte sans rien enregistrer
-- =============================================================================
select is(tests.as_service(format('platform.count_join_attempts(%L, %L)', repeat('e', 64), 'cse-a')), '0'::jsonb, 'aucun essai : 0');
select lives_ok(format('select tests.as_service(%L)', format('platform.record_join_attempt(%L, %L)', repeat('e', 64), 'cse-a')), 'un échec enregistré');
select is(tests.as_service(format('platform.count_join_attempts(%L, %L)', repeat('e', 64), ' CSE-A ')), '1'::jsonb, 'lecture : 1 (sous-domaine normalisé)');
select is(tests.as_service(format('platform.count_join_attempts(%L, %L)', repeat('e', 64), 'cse-a')), '1'::jsonb, 'relecture : toujours 1 (la lecture n''enregistre rien)');
select is(tests.as_service(format('platform.count_join_attempts(%L, %L)', repeat('e', 64), 'cse-b')), '0'::jsonb, 'autre sous-domaine : 0');
select throws_ok(format('select tests.as_service(%L)', format('platform.count_join_attempts(%L, %L, %L)', repeat('e', 64), 'cse-a', '25 hours')),
  'P0001', 'Fenêtre invalide : entre 0 et 24 heures.', 'count_join_attempts : fenêtre de plus de 24 h refusée');

select * from finish();
rollback;
