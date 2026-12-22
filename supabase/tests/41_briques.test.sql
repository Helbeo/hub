-- =============================================================================
-- Briques d'un client (migration 43) : le super-admin ouvre ou ferme
-- (set_client_modules), l'admin du CSE affiche ou masque (set_module_visible).
-- Tout se passe dans une transaction annulée à la fin : la base reste propre.
-- Jeu d'essai : pronos ouvert sur a ; kollex fermé sur b (fixtures/platform.psql).
-- =============================================================================
begin;
\ir fixtures/platform.psql
select no_plan();

create function tests.ouvrir(p_user text, p_sub text, p_modules text[]) returns jsonb
language plpgsql as $$
declare r jsonb;
begin
  perform tests.login_as(p_user);
  begin
    r := to_jsonb(platform.set_client_modules(p_sub, p_modules));
  exception when others then
    r := jsonb_build_object('erreur', sqlerrm, 'code', sqlstate);
  end;
  perform tests.logout();
  return r;
end $$;

create function tests.afficher(p_user text, p_module text, p_visible boolean) returns jsonb
language plpgsql as $$
declare r jsonb;
begin
  perform tests.login_as(p_user);
  begin
    r := to_jsonb(platform.set_module_visible(p_module, p_visible));
  exception when others then
    r := jsonb_build_object('erreur', sqlerrm, 'code', sqlstate);
  end;
  perform tests.logout();
  return r;
end $$;

create function tests.actif(p_user text, p_module text) returns boolean
language plpgsql as $$
declare r boolean;
begin
  perform tests.login_as(p_user);
  r := platform_private.module_enabled(p_module);
  perform tests.logout();
  return r;
end $$;

-- « module:etat » de chaque ligne du CSE.
create function tests.briques(p_org text) returns text[]
language sql stable as $$
  select coalesce(array_agg(module || ':' || case when disabled_at is not null then 'fermee' when hidden_at is not null then 'masquee' else 'affichee' end order by module), '{}')
    from platform.org_modules where org_id = tests.id(p_org || '.org')
$$;

create function tests.journal(p_org text, p_action text) returns int
language sql stable as $$
  select count(*)::int from platform.audit_log where org_id = tests.id(p_org || '.org') and action = p_action
$$;

-- -----------------------------------------------------------------------------
-- 1. Droits (double verrou)
-- -----------------------------------------------------------------------------
select function_privs_are('platform', 'set_client_modules', array['text', 'text[]'], 'anon', array[]::text[], 'anon : set_client_modules interdite');
select function_privs_are('platform', 'set_client_modules', array['text', 'text[]'], 'authenticated', array['EXECUTE'], 'authenticated : set_client_modules (contrôle super-admin dedans)');
select function_privs_are('platform', 'set_client_modules', array['text', 'text[]'], 'service_role', array[]::text[], 'service_role : set_client_modules interdite');
select function_privs_are('platform', 'set_module_visible', array['text', 'boolean'], 'anon', array[]::text[], 'anon : set_module_visible interdite');
select function_privs_are('platform', 'set_module_visible', array['text', 'boolean'], 'authenticated', array['EXECUTE'], 'authenticated : set_module_visible (contrôle admin dedans)');
select function_privs_are('platform', 'set_module_visible', array['text', 'boolean'], 'service_role', array[]::text[], 'service_role : set_module_visible interdite');
select is(
  (select bool_and(p.prosecdef and p.proconfig = array['search_path=""']) from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'platform' and p.proname in ('set_client_modules', 'set_module_visible')),
  true, 'security definer, search_path vide');
select tests.login_as('a.admin');
select throws_ok($$update platform.org_modules set hidden_at = now()$$, '42501', null, 'admin A : aucune écriture directe de hidden_at');
select tests.logout();

-- -----------------------------------------------------------------------------
-- 2. Ouvrir ou fermer : super-admin seulement
-- -----------------------------------------------------------------------------
select is(tests.ouvrir('a.admin', 'cse-a', array['pronos', 'jargo']) ->> 'code', '42501', 'admin de CSE : ne s''ouvre aucune brique');
select is(tests.ouvrir('a.m1', 'cse-a', '{}') ->> 'code', '42501', 'membre : refusé');
select is(tests.ouvrir('nobody', 'cse-a', '{}') ->> 'code', '42501', 'compte sans CSE : refusé');
select is(tests.briques('a'), array['pronos:affichee'], 'refus : rien n''a changé');

select is(tests.ouvrir('super', ' CSE-A ', array['jargo', ' Pronos', 'jargo']), '["jargo", "pronos"]'::jsonb, 'super-admin : ouvre jargo, garde pronos');
select is(tests.briques('a'), array['jargo:affichee', 'pronos:affichee'], 'A : jargo ouverte et affichée');
select is(tests.briques('b'), array['kollex:fermee'], 'B : inchangé');
select is(tests.journal('a', 'enable_module'), 1, 'journal : une seule ouverture (pronos l''était déjà)');

select is(tests.ouvrir('super', 'inconnu', '{}') ->> 'erreur', 'Client introuvable.', 'client inconnu');
select is(tests.ouvrir('super', 'cse-a', array['inconnu']) ->> 'erreur', 'Module inconnu : inconnu.', 'module inconnu');
select is(tests.ouvrir('super', 'cse-a', null) ->> 'erreur', 'Liste de modules manquante.', 'liste absente : ne ferme pas tout');
select is(tests.briques('a'), array['jargo:affichee', 'pronos:affichee'], 'erreurs : rien n''a changé');

-- -----------------------------------------------------------------------------
-- 3. Afficher ou masquer : admin de son CSE, briques ouvertes seulement
-- -----------------------------------------------------------------------------
select is(tests.afficher('a.m1', 'pronos', false) ->> 'code', '42501', 'membre : refusé');
select is(tests.afficher('nobody', 'pronos', false) ->> 'code', '42501', 'compte sans CSE : refusé');
select is(tests.afficher('super', 'pronos', false) ->> 'code', '42501', 'super-admin sans CSE : refusé');
select is(tests.actif('a.m1', 'pronos'), true, 'avant : pronos marche pour un membre');

select is(tests.afficher('a.admin', 'pronos', false), 'false'::jsonb, 'admin A : masque pronos');
select is(tests.briques('a'), array['jargo:affichee', 'pronos:masquee'], 'A : pronos masquée');
select is(tests.actif('a.m1', 'pronos'), false, 'masquée : module_enabled faux pour un membre');
select is(tests.actif('a.admin', 'pronos'), false, 'masquée : module_enabled faux pour l''admin aussi');
select is(tests.actif('a.m1', 'jargo'), true, 'les autres briques marchent');
select tests.afficher('a.admin', 'pronos', false);
select is(tests.journal('a', 'hide_module'), 1, 'journal : hide_module une fois (sans effet la seconde)');

-- La liste du super-admin garde les briques ouvertes, même masquées.
select tests.login_as('super');
select is((select modules from platform.list_clients() where subdomain = 'cse-a'), array['jargo', 'pronos'], 'list_clients : ouvertes, masquées comprises');
select tests.logout();

-- Fermée par le super-admin : l'admin ne peut pas la rouvrir ; le masquage survit.
select tests.ouvrir('super', 'cse-a', array['jargo']);
select is(tests.briques('a'), array['jargo:affichee', 'pronos:fermee'], 'super-admin : ferme pronos');
select is(tests.afficher('a.admin', 'pronos', true) ->> 'erreur', 'Cette brique n''est pas ouverte à votre espace.', 'admin A : brique fermée refusée');
select is(tests.afficher('a.admin', 'kollex', true) ->> 'erreur', 'Cette brique n''est pas ouverte à votre espace.', 'admin A : brique jamais ouverte refusée');
select is(tests.afficher('b.admin', 'jargo', false) ->> 'erreur', 'Cette brique n''est pas ouverte à votre espace.', 'admin B : n''atteint pas la brique de A');
select tests.ouvrir('super', 'cse-a', array['jargo', 'pronos']);
select is(tests.briques('a'), array['jargo:affichee', 'pronos:masquee'], 'rouverte : le choix de l''admin est gardé');

select is(tests.afficher('a.admin', 'pronos', true), 'true'::jsonb, 'admin A : réaffiche pronos');
select is(tests.actif('a.m1', 'pronos'), true, 'réaffichée : marche de nouveau');
select is(tests.journal('a', 'show_module'), 1, 'journal : show_module');
select is(tests.afficher('a.admin', 'pronos', null) ->> 'erreur', 'État invalide.', 'état absent refusé');

select * from finish();
rollback;
