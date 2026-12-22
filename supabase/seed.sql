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
  ('CSE Démo B', 'demo-b', array['demo-b.test'], '{"couleur": "#16a34a"}'),
  -- demo-c : Kollex actif mais jeu pas encore lancé (écran d'attente, visite du lancement :
  -- tests/e2e/32-kollex-attente.spec.ts). Aucun autre module.
  ('CSE Démo C', 'demo-c', array['demo-c.test'], '{"couleur": "#9333ea"}');

-- -----------------------------------------------------------------------------
-- Comptes de démonstration (T4) : 1 membre et 1 admin par CSE, et 1 compte sans CSE ;
-- e-mail confirmé. admin2@demo-a.test : second admin de demo-a. super@hub.test :
-- super-admin, membre d'aucun CSE (migration 42 : jamais les deux).
-- Connexion par lien magique ou code, reçus dans Mailpit (http://127.0.0.1:54324).
-- Les jetons vides ('' et non null) sont attendus par le serveur d'auth.
-- -----------------------------------------------------------------------------
with comptes (email, cse, role, display_name) as (
  values
    ('membre@demo-a.test', 'demo-a', 'member', 'Membre Démo A'),
    ('admin@demo-a.test',  'demo-a', 'admin',  'Admin Démo A'),
    ('admin2@demo-a.test', 'demo-a', 'admin',  'Second Admin Démo A'),
    ('membre@demo-b.test', 'demo-b', 'member', 'Membre Démo B'),
    ('admin@demo-b.test',  'demo-b', 'admin',  'Admin Démo B'),
    ('membre@demo-c.test', 'demo-c', 'member', 'Membre Démo C'),
    ('admin@demo-c.test',  'demo-c', 'admin',  'Admin Démo C'),
    -- Compte sans CSE (aucune adhésion) : cas « compte sans CSE ».
    ('sans-cse@hub.test',  null,     null,     null),
    -- Super-admin (console admin.<domaine>) : aucune adhésion non plus.
    ('super@hub.test',     null,     null,     null)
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

-- Visite guidée de l'administration (migration 24) : déjà faite pour les admins du jeu
-- d'essai (les tests e2e de l'administration ne la voient pas). Elle est testée sur le
-- premier admin d'un nouveau client (tests/e2e/17-superadmin.spec.ts).
update platform.memberships set admin_tour_done_at = now() where role = 'admin';

-- Super-admin (T6b) : le compte super@hub.test.
insert into platform.platform_admins (user_id)
select u.id from auth.users u where u.email = 'super@hub.test';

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
-- Modules (T6a) : PRONOS, Kollex (tuile vers kollex.fr), Boîte à idées et Sondages
-- (migration 28) activés sur demo-a seulement, par la même fonction que sur hub-dev
-- (journalisée). demo-b n'a aucun module.
-- Brique « Mes avantages » (migration 26) aussi sur demo-a (section à part, pas de tuile).
-- -----------------------------------------------------------------------------
select platform.set_org_module('demo-a', 'pronos', true);
select platform.set_org_module('demo-a', 'kollex', true);
select platform.set_org_module('demo-a', 'avantages', true);
-- Boîte à idées (migration 27) : activée sur demo-a (tests/e2e/18-idees.spec.ts).
select platform.set_org_module('demo-a', 'idees', true);
select platform.set_org_module('demo-a', 'sondages', true);
-- Rubrique « Vos élus » (migration 31) : activée sur demo-a (section « Votre CSE », pas de tuile).
select platform.set_org_module('demo-a', 'elus', true);
-- Petites annonces (migration 29) : activées sur demo-a (tests/e2e/21-annonces.spec.ts).
select platform.set_org_module('demo-a', 'annonces', true);
-- Rubrique « Comptes rendus » (migration 33) : activée sur demo-a (tests/e2e/23-reunions.spec.ts).
select platform.set_org_module('demo-a', 'reunions', true);
-- Rubrique « Vos droits » (migration 34) : activée sur demo-a (tests/e2e/24-droits.spec.ts).
select platform.set_org_module('demo-a', 'droits', true);
-- KOLLEX sur demo-c, jeu non lancé (collection de base créée par le déclencheur, K6).
select platform.set_org_module('demo-c', 'kollex', true);

-- -----------------------------------------------------------------------------
-- KOLLEX (K4a) : jeu lancé sur demo-a, pour les écrans joueur et les tests de bout en bout
-- (tests/e2e/25-kollex-accueil.spec.ts). Collection de base (créée à l'activation du module,
-- K6) et 15 cartes « du CSE »
-- (CSE-001 à CSE-015, toutes raretés, sans image : dos de carte à la place). Aucune carte du
-- catalogue (org_id vide) : les tests pgTAP créent les leurs, et une carte du catalogue
-- entrerait dans les tirages de leurs CSE. Le vrai catalogue est sur hub-dev (K3).
-- -----------------------------------------------------------------------------
insert into kollex.cards (org_id, number, name, category, abilities, rarity_id, status)
select o.id, c.number, c.name, c.category, '[{"icon": null, "name": null, "text": null}, {"icon": null, "name": null, "text": null}]'::jsonb, c.rarity_id, 'validated'
  from platform.organizations o,
       (values ('CSE-001', 'La Machine à Café', 'Outil', 1), ('CSE-002', 'Le Badge Oublié', 'Anecdote', 1),
               ('CSE-003', 'La Pause Méritée', 'Événement', 1), ('CSE-004', 'Le Parking du Matin', 'Lieu', 1),
               ('CSE-005', 'La Réunion du Lundi', 'Événement', 1), ('CSE-006', 'Le Tableau Blanc', 'Outil', 2),
               ('CSE-007', 'Le Pot de Départ', 'Événement', 2), ('CSE-008', 'La Salle Introuvable', 'Lieu', 2),
               ('CSE-009', 'Le Plan de Table', 'Anecdote', 2), ('CSE-010', 'Le Séminaire au Vert', 'Événement', 3),
               ('CSE-011', 'La Visite Surprise', 'Métier', 3), ('CSE-012', 'Le Karaoké du Service', 'Événement', 3),
               ('CSE-013', 'Le Wi-Fi Capricieux', 'Outil', 4), ('CSE-014', 'Le Projet Enfin Livré', 'Événement', 4),
               ('CSE-015', 'La Galette des Collègues', 'Événement', 5)) as c (number, name, category, rarity_id)
 where o.subdomain = 'demo-a';

insert into kollex.org_state (org_id, launched_at)
select id, now() - interval '1 day' from platform.organizations where subdomain = 'demo-a';

-- K4c : une carte Commune offerte à l'admin (CSE-001) et une au membre (CSE-002), pour un
-- échange certain dans tests/e2e/27-kollex-echanges.spec.ts (même rareté, chacun la sienne).
with dons (email, number) as (values ('admin@demo-a.test', 'CSE-001'), ('membre@demo-a.test', 'CSE-002')),
cible as (
  select m.org_id, m.user_id, c.id as card_id
    from dons d
    join auth.users u on u.email = d.email
    join platform.memberships m on m.user_id = u.id
    join kollex.cards c on c.org_id = m.org_id and c.number = d.number
), instances as (
  insert into kollex.card_instances (org_id, card_id, owner_id, origin)
  select org_id, card_id, user_id, 'admin' from cible
  returning org_id, owner_id, card_id
)
insert into kollex.first_acquisitions (org_id, user_id, card_id, first_at, reason)
select org_id, owner_id, card_id, now() - interval '1 hour', 'admin' from instances;

-- KOLLEX (K7) : 8 paquets bonus du second admin de demo-a, pour les tests de l'ouverture au
-- doigt (tests/e2e/30-kollex-ouverture.spec.ts) : chaque test en ouvre un, sans toucher aux
-- paquets du jour des autres tests.
insert into kollex.pack_grants (org_id, user_id, granted_by, reason, expires_at)
select m.org_id, m.user_id, a.user_id, 'admin', now() + interval '30 days'
  from platform.memberships m
  join auth.users u on u.id = m.user_id and u.email = 'admin2@demo-a.test'
  join platform.memberships a on a.org_id = m.org_id
  join auth.users ua on ua.id = a.user_id and ua.email = 'admin@demo-a.test',
  generate_series(1, 8);

-- -----------------------------------------------------------------------------
-- PRONOS (P4a) : catalogue fictif et un concours ouvert sur demo-a, pour les tests de
-- bout en bout (dates relatives au moment du seed). Intitulés génériques seulement.
-- Équipes absentes des jeux d'essai pgTAP (noms uniques par sport).
-- demo-b a aussi un concours (module non activé) : il ne doit jamais apparaître sur
-- demo-a (tests/e2e/08-super-admin.spec.ts).
-- -----------------------------------------------------------------------------
with comp as (
  insert into pronos.competitions (sport, name, season, starts_at, ends_at)
  values ('football', 'Coupe de démonstration', '2026', now() - interval '2 days', now() + interval '40 days')
  returning id
), etapes as (
  insert into pronos.stages (competition_id, code, name, position, knockout)
  select comp.id, s.code, s.name, s.position, s.knockout
    from comp, (values ('groupes', 'Phase de groupes', 1, false), ('finale', 'Finale', 9, true)) as s (code, name, position, knockout)
  returning id, code, competition_id
), equipes as (
  insert into pronos.teams (sport, name, short_name, flag)
  values ('football', 'Portugal', 'POR', 'pt'), ('football', 'Italie', 'ITA', 'it'),
         ('football', 'Brésil', 'BRA', 'br'), ('football', 'Japon', 'JPN', 'jp')
  on conflict (sport, name) do update set flag = excluded.flag
  returning id, name
)
insert into pronos.matches (competition_id, stage_id, home_team_id, away_team_id, home_label, away_label, kickoff_at, status, home_score, away_score, external_ref)
select e.competition_id, e.id, h.id, a.id, m.hl, m.al, now() + m.decalage, m.statut, m.hs, m.as_, m.ref
  from (values
    ('groupes', 'Portugal', 'Italie', null, null, interval '2 days', 'prevu', null::smallint, null::smallint, 'demo-m1'),
    ('groupes', 'Brésil', 'Japon',   null, null, interval '3 days', 'prevu', null, null, 'demo-m2'),
    ('groupes', 'Italie', 'Japon',   null, null, interval '-1 day', 'termine', 2::smallint, 1::smallint, 'demo-m3'),
    ('finale',  null, null, 'Vainqueur A', 'Vainqueur B', interval '30 days', 'prevu', null, null, 'demo-m4')
  ) as m (etape, hn, an, hl, al, decalage, statut, hs, as_, ref)
  join etapes e on e.code = m.etape
  left join equipes h on h.name = m.hn
  left join equipes a on a.name = m.an;

with o as (select id, subdomain from platform.organizations where subdomain in ('demo-a', 'demo-b')),
     c as (select id from pronos.competitions where name = 'Coupe de démonstration')
insert into pronos.contests (org_id, kind, competition_id, title, status, closes_at, resolves_at)
select o.id, 'evenement', c.id, case o.subdomain when 'demo-a' then 'Coupe de démonstration' else 'Concours Démo B' end,
       'ouvert', now() + interval '40 days', now() + interval '41 days'
  from o, c;

insert into pronos.questions (org_id, contest_id, kind, match_id, competition_id, position)
select ct.org_id, ct.id, 'score', m.id, m.competition_id, row_number() over (partition by ct.id order by m.kickoff_at)
  from pronos.contests ct join pronos.matches m on m.competition_id = ct.competition_id;

insert into pronos.questions (org_id, contest_id, kind, label, locks_at, position, points)
select ct.org_id, ct.id, 'oui_non', 'Y aura-t-il une prolongation en finale ?', now() + interval '20 days', 10, 3
  from pronos.contests ct join platform.organizations o on o.id = ct.org_id where o.subdomain = 'demo-a';

insert into pronos.contest_rules (contest_id, org_id, version, body)
select ct.id, ct.org_id, 1,
       'Concours gratuit, sans mise ni contrepartie financière, réservé aux membres du CSE.' || chr(10) ||
       'Score exact : 3 points. Bon résultat : 1 point. Pronostics modifiables jusqu''au coup d''envoi.'
  from pronos.contests ct;

-- PRONOS (P4b) : deux participants de demo-a (ses deux admins) avec des pronostics,
-- pour le classement et les pronos révélés. membre@demo-a.test ne participe pas : le
-- parcours P4a commence sans pronostic. Points et classement calculés par le moteur (P2).
with ct as (
  select c.id, c.org_id from pronos.contests c join platform.organizations o on o.id = c.org_id where o.subdomain = 'demo-a'
), p as (
  insert into pronos.participants (contest_id, org_id, user_id, joined_at)
  select ct.id, ct.org_id, m.user_id, now() - interval '3 days' + (row_number() over (order by m.display_name)) * interval '1 minute'
    from ct join platform.memberships m on m.org_id = ct.org_id
   where m.display_name in ('Admin Démo A', 'Second Admin Démo A')
  returning id, contest_id, org_id, user_id
), acc as (
  insert into pronos.rule_acceptances (participant_id, contest_id, org_id, version)
  select p.id, p.contest_id, p.org_id, 1 from p
)
insert into pronos.predictions (org_id, contest_id, question_id, participant_id, home_score, away_score)
select p.org_id, p.contest_id, q.id, p.id, v.h, v.a
  from p
  join platform.memberships m on m.user_id = p.user_id and m.org_id = p.org_id
  join (values ('Admin Démo A', 'demo-m3', 2, 1), ('Second Admin Démo A', 'demo-m3', 1, 0),
               ('Admin Démo A', 'demo-m1', 0, 0)) as v (nom, ref, h, a) on v.nom = m.display_name
  join pronos.matches mt on mt.external_ref = v.ref
  join pronos.questions q on q.match_id = mt.id and q.contest_id = p.contest_id;

select pronos_private.recompute_contest(c.id)
  from pronos.contests c join platform.organizations o on o.id = c.org_id where o.subdomain = 'demo-a';

-- PRONOS (P5b) : question libre déjà verrouillée sur demo-a, sans pronostic, pour saisir
-- sa bonne réponse dans l'administration (tests/e2e/11-pronos-admin.spec.ts).
insert into pronos.questions (org_id, contest_id, kind, label, locks_at, position, points)
select ct.org_id, ct.id, 'oui_non', 'Un penalty lors du match d''ouverture ?', now() - interval '1 day', 11, 3
  from pronos.contests ct join platform.organizations o on o.id = ct.org_id where o.subdomain = 'demo-a';
