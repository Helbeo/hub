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
