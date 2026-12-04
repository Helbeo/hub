-- =============================================================================
-- T6b — Jeu de démonstration de hub-dev : le VRAI script (fixtures/demo-dev.psql,
-- celui qu'envoie « npm run demo:dev ») est exécuté ici plusieurs fois.
-- Vérifie : création des deux CSE, PRONOS sur demo-a seulement, invitation du
-- premier admin, membres fictifs inutilisables, idempotence, super-admin après la
-- première connexion, et aucun effet pour un compte déjà membre d'un autre CSE.
-- Tout se passe dans une transaction annulée à la fin : la base reste propre.
-- =============================================================================
begin;
\ir fixtures/platform.psql
select no_plan();

-- Base vierge pour la démo : les CSE demo-a et demo-b du seed local sont retirés
-- (leurs adhésions, invitations, modules et journal suivent par cascade).
delete from platform.organizations where subdomain in ('demo-a', 'demo-b');

create function tests.org(p_sub text) returns uuid
language sql stable as $$ select id from platform.organizations where subdomain = p_sub $$;

create function tests.compte(p_sql text) returns integer
language plpgsql as $$
declare n integer;
begin
  execute 'select count(*)::int from (' || p_sql || ') x' into n;
  return n;
end $$;

-- =============================================================================
-- 1. Premier passage (le compte n'existe pas encore)
-- =============================================================================
\set admin_email ' Premier.Admin@Exterieur.TEST '
\ir fixtures/demo-dev.psql

select is((select string_agg(subdomain || '|' || name || '|' || (branding ->> 'couleur') || '|' || cardinality(email_domains), ' ; ' order by subdomain)
             from platform.organizations where subdomain in ('demo-a', 'demo-b')),
  'demo-a|CSE Démo A|#2563eb|0 ; demo-b|CSE Démo B|#16a34a|0', 'deux CSE, couleurs, aucun domaine e-mail');
select is(tests.compte($$select 1 from platform.org_modules where org_id = tests.org('demo-a') and module = 'pronos' and disabled_at is null$$), 1,
  'PRONOS actif sur demo-a');
select is(tests.compte($$select 1 from platform.org_modules where org_id = tests.org('demo-b')$$), 0, 'aucun module sur demo-b');

select is((select string_agg(email || '|' || role || '|' || max_uses || '|' || (code is not null), ',')
             from platform.invitations where org_id = tests.org('demo-a')),
  'premier.admin@exterieur.test|admin|1|true', 'une invitation : premier admin de demo-a, adresse normalisée, usage unique');
select is(tests.compte($$select 1 from platform.audit_log where org_id = tests.org('demo-a') and action = 'invite_admin'$$), 1,
  'invitation journalisée');
select is(tests.compte($$select 1 from platform.invitations where org_id = tests.org('demo-b')$$), 0, 'aucune invitation sur demo-b');
select is(tests.compte($$select 1 from platform.platform_admins pa join auth.users u on u.id = pa.user_id
                          where u.email = 'premier.admin@exterieur.test'$$), 0, 'pas de super-admin tant que le compte n''existe pas');

-- Membres fictifs de demo-b.
select is((select string_agg(m.display_name || '|' || m.role, ',' order by m.display_name)
             from platform.memberships m where m.org_id = tests.org('demo-b')),
  'Jade|member,Malik|member,Nora|member,Théo|member,Zoé|member', 'cinq membres fictifs sur demo-b');
select is(tests.compte($$select 1 from platform.memberships where org_id = tests.org('demo-a')$$), 0, 'aucun membre sur demo-a');
select is(tests.compte($$select 1 from auth.users u join platform.memberships m on m.user_id = u.id
                          where m.org_id = tests.org('demo-b')
                            and u.email is null and u.phone is null
                            and u.banned_until > '2999-01-01' and u.raw_app_meta_data = '{"created_by": "hub_demo"}'::jsonb
                            and not exists (select 1 from auth.identities i where i.user_id = u.id)$$), 5,
  'membres fictifs : sans adresse, sans téléphone, sans identité, bloqués, marqués hub_demo');
select is(platform_private.purge_unused_accounts(now() + interval '10 years'), 0, 'membres fictifs : jamais purgés');

-- =============================================================================
-- 2. Deuxième passage : rien ne double ; nom et couleur remis en état
-- =============================================================================
update platform.organizations set name = 'Renommé', branding = '{"couleur": "#000000", "logo": "x"}' where subdomain = 'demo-a';
\ir fixtures/demo-dev.psql

select is((select name || '|' || (branding ->> 'couleur') || '|' || (branding ->> 'logo')
             from platform.organizations where subdomain = 'demo-a'),
  'CSE Démo A|#2563eb|x', 'relance : nom et couleur remis, autres réglages gardés');
select is(tests.compte($$select 1 from platform.organizations where subdomain in ('demo-a', 'demo-b')$$), 2, 'relance : toujours deux CSE');
select is(tests.compte($$select 1 from platform.invitations where org_id = tests.org('demo-a')$$), 1, 'relance : pas de seconde invitation');
select is(tests.compte($$select 1 from platform.memberships where org_id = tests.org('demo-b')$$), 5, 'relance : toujours cinq membres');
select is(tests.compte($$select 1 from platform.audit_log where org_id = tests.org('demo-a') and action in ('enable_module', 'invite_admin')$$), 2,
  'relance : rien de plus au journal');

-- =============================================================================
-- 3. Première connexion de l'admin (vrai parcours : compte créé, join_org)
-- =============================================================================
insert into auth.users (id, email, email_confirmed_at)
  values (tests.new_id('pa'), 'premier.admin@exterieur.test', now());
select tests.login_as('pa');
select is((platform.join_org('Premier Admin', 'demo-a', null)) ->> 'role', 'admin', 'première connexion : admin de demo-a');
select is(platform_private.is_org_admin(), true, 'is_org_admin()');
select is(platform_private.is_platform_admin(), false, 'pas encore super-admin');
select tests.logout();

-- Troisième passage : super-admin ; aucune nouvelle invitation (déjà membre).
\ir fixtures/demo-dev.psql
select is(tests.compte($$select 1 from platform.platform_admins where user_id = tests.id('pa')$$), 1, 'relance : super-admin');
select is(tests.compte($$select 1 from platform.invitations where org_id = tests.org('demo-a')$$), 1, 'relance : pas d''invitation pour un membre');
select tests.login_as('pa');
select is(platform_private.is_platform_admin(), true, 'is_platform_admin()');
select tests.logout();

-- Quatrième passage : toujours rien en double.
\ir fixtures/demo-dev.psql
select is(tests.compte($$select 1 from platform.platform_admins where user_id = tests.id('pa')$$), 1, 'relance : super-admin une seule fois');
select is((select role from platform.memberships where user_id = tests.id('pa')), 'admin', 'relance : rôle inchangé');

-- =============================================================================
-- 4. Compte déjà membre d'un autre CSE : aucune invitation sur demo-a
-- =============================================================================
\set admin_email 'm1@b.test'
\ir fixtures/demo-dev.psql
select is(tests.compte($$select 1 from platform.invitations where email = 'm1@b.test'$$), 0, 'membre d''un autre CSE : aucune invitation');
select is((select o.subdomain from platform.memberships m join platform.organizations o on o.id = m.org_id
            where m.user_id = tests.id('b.m1')), 'cse-b', 'membre d''un autre CSE : adhésion inchangée');

select * from finish();
rollback;
