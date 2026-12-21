-- =============================================================================
-- Super-admin séparé des clients (migration 42) : un compte n'a jamais les deux rôles,
-- et l'adresse d'un super-admin n'ouvre aucun CSE.
-- Tout se passe dans une transaction annulée à la fin : la base reste propre.
-- =============================================================================
begin;
\ir fixtures/platform.psql
select no_plan();

select is((select count(*)::int from platform.platform_admins pa join platform.memberships m using (user_id)), 0,
  'aucun compte à la fois super-admin et membre');

-- Les deux sens, même en postgres.
select throws_ok(
  format('insert into platform.memberships (user_id, org_id, role, display_name) values (%L, %L, ''admin'', ''Super'')', tests.id('super'), tests.id('a.org')),
  '42501', 'Ce compte ne peut pas rejoindre un CSE.', 'super-admin : adhésion refusée');
select throws_ok(
  format('insert into platform.platform_admins (user_id) values (%L)', tests.id('a.admin')),
  '42501', 'Ce compte est membre d''un client : il ne peut pas être super-admin.', 'admin de CSE : ne devient pas super-admin');
select throws_ok(
  format('update platform.memberships set user_id = %L where user_id = %L', tests.id('super'), tests.id('a.m2')),
  '42501', null, 'adhésion existante : pas transférable à un super-admin');
select throws_ok(
  format('update platform.platform_admins set user_id = %L where user_id = %L', tests.id('a.m1'), tests.id('super')),
  '42501', null, 'rôle super-admin : pas transférable à un membre');
select lives_ok(
  format('update platform.memberships set display_name = ''Renommé'' where user_id = %L', tests.id('a.m1')), 'membre : modifiable normalement');

-- can_join : non, même avec un domaine autorisé ou une invitation nominative admin.
insert into auth.users (id, email, email_confirmed_at) values (tests.new_id('patron'), 'patron@a.test', now());
select is(platform.can_join('cse-a', 'patron@a.test'), true, 'avant : domaine autorisé, can_join → oui');
insert into platform.platform_admins (user_id) values (tests.id('patron'));
select platform.invite_admin('cse-a', 'patron@a.test');
select is(platform.can_join('cse-a', ' Patron@A.test '), false, 'super-admin : can_join → non, malgré domaine et invitation');
select is(platform.can_join('cse-a', 'm1@a.test'), true, 'membre : can_join inchangé');
select is(platform.can_join('cse-a', 'nouveau@a.test'), true, 'domaine autorisé : can_join inchangé');

-- join_org : refusé, rien n'est écrit.
select tests.login_as('patron');
select throws_ok($$select platform.join_org('Patron', 'cse-a', null)$$, '42501', 'Ce compte ne peut pas rejoindre un CSE.', 'super-admin : join_org refusé');
select tests.logout();
select is((select count(*)::int from platform.memberships where user_id = tests.id('patron')), 0, 'super-admin : aucune adhésion');

-- Console : l'adresse d'un super-admin ne peut pas être le premier admin d'un client.
select tests.login_as('super');
select throws_like($$select platform.create_client('cse', 'X', 'nouveau-sep', '#123456', '{}', '{}', 'super@test.local')$$,
  'Cette adresse est celle d''un super-admin%', 'create_client : adresse de super-admin refusée');
select throws_like($$select platform.invite_client_admin('cse-a', 'patron@a.test')$$,
  'Cette adresse est celle d''un super-admin%', 'invite_client_admin : adresse de super-admin refusée');
select tests.logout();
select is((select count(*)::int from platform.organizations where subdomain = 'nouveau-sep'), 0, 'refus : aucun client créé');

select * from finish();
rollback;
