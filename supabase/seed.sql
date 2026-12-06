-- =============================================================================
-- Jeu de démonstration : base LOCALE et CI UNIQUEMENT.
-- -----------------------------------------------------------------------------
-- Chargé par « supabase start » et « supabase db reset » ([db.seed] de config.toml).
-- Jamais envoyé sur hub-dev ni en prod : « npm run db:push:dev » ne lit que les
-- fichiers supabase/migrations/<numéro>_*.sql (scripts/lib/migrations.mjs, testé
-- par tests/unit/migrations.test.ts).
-- =============================================================================

insert into platform.organizations (name, subdomain, email_domains, branding) values
  ('CSE Démo A', 'demo-a', array['demo-a.test'], '{"couleur": "#2563eb"}'),
  ('CSE Démo B', 'demo-b', array['demo-b.test'], '{"couleur": "#16a34a"}');

-- -----------------------------------------------------------------------------
-- Comptes de démonstration (T4) : 1 membre et 1 admin par CSE, et 1 compte sans CSE ;
-- e-mail confirmé. T6b : super@demo-a.test, admin de demo-a ET super-admin (la RLS lui
-- ouvre tous les CSE : les pages doivent quand même n'afficher que demo-a).
-- Connexion par lien magique ou code, reçus dans Mailpit (http://127.0.0.1:54324).
-- Les jetons vides ('' et non null) sont attendus par le serveur d'auth.
-- -----------------------------------------------------------------------------
with comptes (email, cse, role, display_name) as (
  values
    ('membre@demo-a.test', 'demo-a', 'member', 'Membre Démo A'),
    ('admin@demo-a.test',  'demo-a', 'admin',  'Admin Démo A'),
    ('super@demo-a.test',  'demo-a', 'admin',  'Super Admin Démo A'),
    ('membre@demo-b.test', 'demo-b', 'member', 'Membre Démo B'),
    ('admin@demo-b.test',  'demo-b', 'admin',  'Admin Démo B'),
    -- Compte sans CSE (aucune adhésion) : cas « compte sans CSE ».
    ('sans-cse@hub.test',  null,     null,     null)
),
users as (
  insert into auth.users (
    instance_id, id, aud, role, email, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change,
    email_change_token_current, phone_change, phone_change_token, reauthentication_token
  )
  select '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
         c.email, now(), '{"provider": "email", "providers": ["email"]}', '{}', now(), now(),
         '', '', '', '', '', '', '', ''
    from comptes c
  returning id, email
),
identities as (
  insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  select u.id::text, u.id,
         jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true, 'phone_verified', false),
         'email', now(), now(), now()
    from users u
  returning user_id
)
insert into platform.memberships (user_id, org_id, role, display_name)
select u.id, o.id, c.role, c.display_name
  from users u
  join comptes c on c.email = u.email
  join platform.organizations o on o.subdomain = c.cse;

-- Super-admin (T6b) : le compte super@demo-a.test.
insert into platform.platform_admins (user_id)
select u.id from auth.users u where u.email = 'super@demo-a.test';

-- -----------------------------------------------------------------------------
-- Invitations de démonstration sur demo-b (T5b), valables 30 jours :
--   • nominative pour invite@exterieur.test (sans code à saisir) ;
--   • code DEMB-2345 (tests Playwright) : http://demo-b.localhost:3000/rejoindre?code=DEMB-2345
--   • code DEMB-6789 (vérification manuelle) : http://demo-b.localhost:3000/rejoindre?code=DEMB-6789
-- Un code ne sert qu'une fois : pour recommencer, « npm run db:reset ».
-- (demo-a accepte déjà toute adresse @demo-a.test : email_domains, plus haut.)
-- -----------------------------------------------------------------------------
insert into platform.invitations (org_id, email, code, expires_at, created_by)
select o.id, i.email, i.code, now() + interval '30 days', m.user_id
  from platform.organizations o
  join platform.memberships m on m.org_id = o.id and m.role = 'admin'
  cross join (values
    ('invite@exterieur.test', 'DEMB-A234'),
    (null,                    'DEMB-2345'),
    (null,                    'DEMB-6789')
  ) as i (email, code)
 where o.subdomain = 'demo-b';

-- -----------------------------------------------------------------------------
-- Modules (T6a) : PRONOS et Kollex (tuile vers kollex.fr) activés sur demo-a
-- seulement, par la même fonction que sur hub-dev (journalisée). demo-b n'a aucun module.
-- -----------------------------------------------------------------------------
select platform.set_org_module('demo-a', 'pronos', true);
select platform.set_org_module('demo-a', 'kollex', true);
