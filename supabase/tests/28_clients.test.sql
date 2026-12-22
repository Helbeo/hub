-- =============================================================================
-- Clients (migration 22) : type de client, get_org_public, et ouverture d'un
-- client par un super-admin (list_clients, create_client, invite_client_admin).
-- Tout se passe dans une transaction annulée à la fin : la base reste propre.
-- =============================================================================
begin;
\ir fixtures/platform.psql
select no_plan();

-- Appel en tant que p_user : réponse, ou {"erreur": message, "code": sqlstate}.
create function tests.creer(p_user text, p_kind text, p_name text, p_sub text, p_color text,
  p_domains text[], p_modules text[], p_email text) returns jsonb
language plpgsql as $$
declare r jsonb;
begin
  perform tests.login_as(p_user);
  begin
    r := platform.create_client(p_kind, p_name, p_sub, p_color, p_domains, p_modules, p_email);
  exception when others then
    r := jsonb_build_object('erreur', sqlerrm, 'code', sqlstate);
  end;
  perform tests.logout();
  return r;
end $$;

create function tests.reinviter(p_user text, p_sub text, p_email text) returns jsonb
language plpgsql as $$
declare r jsonb;
begin
  perform tests.login_as(p_user);
  begin
    r := platform.invite_client_admin(p_sub, p_email);
  exception when others then
    r := jsonb_build_object('erreur', sqlerrm, 'code', sqlstate);
  end;
  perform tests.logout();
  return r;
end $$;

create function tests.nb_clients(p_user text) returns jsonb
language plpgsql as $$
declare r jsonb;
begin
  perform tests.login_as(p_user);
  begin
    r := jsonb_build_object('n', (select count(*) from platform.list_clients()));
  exception when others then
    r := jsonb_build_object('erreur', sqlerrm, 'code', sqlstate);
  end;
  perform tests.logout();
  return r;
end $$;

-- -----------------------------------------------------------------------------
-- 1. Type de client et get_org_public
-- -----------------------------------------------------------------------------
select is((select kind from platform.organizations where id = tests.id('a.org')), 'cse', 'type par défaut : cse');
select throws_ok(
  $$update platform.organizations set kind = 'asso' where id = tests.id('a.org')$$,
  '23514', null, 'type : cse ou societe seulement');
select tests.login_anon();
select is((select kind from platform.get_org_public('cse-a')), 'cse', 'get_org_public renvoie le type (visiteur)');
select tests.logout();

-- -----------------------------------------------------------------------------
-- 2. Droits (double verrou : GRANT + contrôle super-admin dans la fonction)
-- -----------------------------------------------------------------------------
select function_privs_are('platform', 'create_client', array['text', 'text', 'text', 'text', 'text[]', 'text[]', 'text'], 'anon', array[]::text[], 'anon : create_client interdite');
select function_privs_are('platform', 'create_client', array['text', 'text', 'text', 'text', 'text[]', 'text[]', 'text'], 'authenticated', array['EXECUTE'], 'authenticated : create_client (contrôle super-admin dedans)');
select function_privs_are('platform', 'create_client', array['text', 'text', 'text', 'text', 'text[]', 'text[]', 'text'], 'service_role', array[]::text[], 'service_role : create_client interdite');
select function_privs_are('platform', 'list_clients', array[]::text[], 'anon', array[]::text[], 'anon : list_clients interdite');
select function_privs_are('platform', 'list_clients', array[]::text[], 'authenticated', array['EXECUTE'], 'authenticated : list_clients (contrôle super-admin dedans)');
select function_privs_are('platform', 'invite_client_admin', array['text', 'text'], 'anon', array[]::text[], 'anon : invite_client_admin interdite');
select function_privs_are('platform', 'invite_client_admin', array['text', 'text'], 'authenticated', array['EXECUTE'], 'authenticated : invite_client_admin (contrôle super-admin dedans)');
select function_privs_are('platform', 'invite_admin', array['text', 'text', 'timestamp with time zone'], 'authenticated', array[]::text[], 'invite_admin reste réservée au serveur');
select function_privs_are('platform', 'set_org_module', array['text', 'text', 'boolean'], 'authenticated', array[]::text[], 'set_org_module reste réservée au serveur');

-- Membre, admin de CSE, compte sans CSE : refusés, rien n'est créé.
select is(tests.creer('a.m1', 'cse', 'X', 'nouveau-1', '#123456', '{}', '{}', 'x@nouveau.test') ->> 'code', '42501', 'membre : création refusée');
select is(tests.creer('a.admin', 'cse', 'X', 'nouveau-1', '#123456', '{}', '{}', 'x@nouveau.test') ->> 'code', '42501', 'admin de CSE : création refusée');
select is(tests.creer('nobody', 'cse', 'X', 'nouveau-1', '#123456', '{}', '{}', 'x@nouveau.test') ->> 'erreur', 'Action réservée aux super-admins.', 'compte sans CSE : création refusée');
select is((select count(*)::int from platform.organizations where subdomain = 'nouveau-1'), 0, 'refus : aucun client créé');
select is(tests.nb_clients('a.admin') ->> 'code', '42501', 'admin de CSE : liste des clients refusée');
select is(tests.nb_clients('a.m1') ->> 'code', '42501', 'membre : liste des clients refusée');
select is(tests.reinviter('a.admin', 'cse-a', 'y@a.test') ->> 'code', '42501', 'admin de CSE : invitation admin refusée');

-- -----------------------------------------------------------------------------
-- 3. Création par le super-admin
-- -----------------------------------------------------------------------------
select is(tests.nb_clients('super') ->> 'n', (select count(*)::text from platform.organizations), 'super-admin : voit tous les clients (jeu d''essai et seed)');

create temp table cree as
  select tests.creer('super', 'societe', '  Acme SA ', ' Acme-Group ', '#2563EB',
    array['@Acme.test', ' acme.test', 'acme-group.test'], array['pronos', 'jargo', 'pronos'], ' Boss@Acme.test ') as r;
grant select on cree to authenticated;

select ok((select r ? 'org_id' from cree), 'super-admin : client créé');
select is((select r ->> 'subdomain' from cree), 'acme-group', 'sous-domaine normalisé (minuscules, blancs)');
select is(
  (select row(kind, name, email_domains, branding)::text from platform.organizations where subdomain = 'acme-group'),
  row('societe', 'Acme SA', array['acme-group.test', 'acme.test'], '{"couleur": "#2563eb"}'::jsonb)::text,
  'client : type, nom, domaines (sans @, sans doublon) et couleur');
select is(
  (select array_agg(module order by module) from platform.org_modules om
     join platform.organizations o on o.id = om.org_id where o.subdomain = 'acme-group' and om.disabled_at is null),
  array['jargo', 'pronos'], 'modules activés (sans doublon)');
select is(
  (select row(i.email, i.role, i.max_uses, i.code is not null, i.expires_at between now() + interval '29 days' and now() + interval '31 days')::text
     from platform.invitations i join platform.organizations o on o.id = i.org_id where o.subdomain = 'acme-group'),
  row('boss@acme.test', 'admin', 1, true, true)::text,
  'premier admin : invitation nominative admin, usage unique, 30 jours');
select is(
  (select array_agg(a.action order by a.action) from platform.audit_log a
     join platform.organizations o on o.id = a.org_id where o.subdomain = 'acme-group'),
  array['create_org', 'enable_module', 'enable_module', 'invite_admin'], 'journal : création, modules, invitation');
select is(
  (select count(*)::int from platform.audit_log a join platform.organizations o on o.id = a.org_id
    where o.subdomain = 'acme-group' and a.actor_id = tests.id('super')),
  4, 'journal : acteur = le super-admin');
select is(
  (select count(*)::int from platform.audit_log a join platform.organizations o on o.id = a.org_id
    where o.subdomain = 'acme-group' and a.details::text like '%@%'),
  0, 'journal : jamais d''adresse e-mail');

-- L'invitation ouvre bien l'accès : can_join accepte l'adresse sur ce client seulement.
select is(platform.can_join('acme-group', 'boss@acme.test', null), true, 'can_join : le premier admin peut rejoindre le client');
select is(platform.can_join('cse-a', 'boss@acme.test', null), false, 'can_join : pas un autre client');
select is(platform.can_join('acme-group', 'qui@acme.test', null), true, 'can_join : domaine autorisé');

-- Liste : le nouveau client, résumé.
select tests.login_as('super');
select is(
  (select row(kind, name, modules, members, admins, pending_admin_email)::text from platform.list_clients() where subdomain = 'acme-group'),
  row('societe', 'Acme SA', array['jargo', 'pronos'], 0, 0, 'boss@acme.test')::text,
  'list_clients : type, nom, modules, membres, admins, invitation en cours');
select is(
  (select row(modules, members, admins, pending_admin_email)::text from platform.list_clients() where subdomain = 'cse-a'),
  row(array['pronos'], 3, 1, null::text)::text,
  'list_clients : client existant (3 membres dont 1 admin)');
select is((select admin_emails from platform.list_clients() where subdomain = 'cse-a'), array['admin@a.test'], 'list_clients : adresse des seuls admins du client (migration 45)');
select is((select admin_emails from platform.list_clients() where subdomain = 'acme-group'), '{}'::text[], 'list_clients : aucune adresse tant que l''admin invité n''est pas entré');
select tests.logout();

-- -----------------------------------------------------------------------------
-- 4. Refus (message lisible), et tout ou rien
-- -----------------------------------------------------------------------------
select is(tests.creer('super', 'cse', 'X', 'acme-group', '#123456', '{}', '{}', 'a@b.test') ->> 'erreur', 'Ce sous-domaine est déjà pris par un autre client.', 'sous-domaine déjà pris');
select is(tests.creer('super', 'cse', 'X', 'www', '#123456', '{}', '{}', 'a@b.test') ->> 'erreur', 'Ce sous-domaine est réservé : choisissez-en un autre.', 'sous-domaine réservé');
select ok(tests.creer('super', 'cse', 'X', '-abc', '#123456', '{}', '{}', 'a@b.test') ->> 'erreur' like 'Sous-domaine invalide%', 'sous-domaine : tiret au début');
select ok(tests.creer('super', 'cse', 'X', 'a--b', '#123456', '{}', '{}', 'a@b.test') ->> 'erreur' like 'Sous-domaine invalide%', 'sous-domaine : deux tirets');
select ok(tests.creer('super', 'cse', 'X', 'ab', '#123456', '{}', '{}', 'a@b.test') ->> 'erreur' like 'Sous-domaine invalide%', 'sous-domaine : trop court');
select is(tests.creer('super', 'asso', 'X', 'nouveau-2', '#123456', '{}', '{}', 'a@b.test') ->> 'erreur', 'Type de client invalide : CSE ou société.', 'type inconnu');
select ok(tests.creer('super', 'cse', '  ', 'nouveau-2', '#123456', '{}', '{}', 'a@b.test') ->> 'erreur' like 'Nom invalide%', 'nom vide');
select is(tests.creer('super', 'cse', 'X', 'nouveau-2', 'bleu', '{}', '{}', 'a@b.test') ->> 'erreur', 'Couleur invalide : format #rrggbb.', 'couleur invalide');
select ok(tests.creer('super', 'cse', 'X', 'nouveau-2', '#123456', array['gmail.com'], '{}', 'a@b.test') ->> 'erreur' like 'Le domaine gmail.com est un domaine grand public%', 'domaine grand public refusé');
select is(tests.creer('super', 'cse', 'X', 'nouveau-2', '#123456', array['pas un domaine'], '{}', 'a@b.test') ->> 'erreur', 'Domaine e-mail invalide : pas un domaine.', 'domaine invalide');
select is(tests.creer('super', 'cse', 'X', 'nouveau-2', '#123456', '{}', array['inconnu'], 'a@b.test') ->> 'erreur', 'Module inconnu : inconnu.', 'module inconnu');
select is(tests.creer('super', 'cse', 'X', 'nouveau-2', '#123456', '{}', '{}', 'pas-une-adresse') ->> 'erreur', 'Adresse e-mail du premier admin invalide.', 'adresse invalide');
select is(tests.creer('super', 'cse', 'X', 'nouveau-2', '#123456', '{}', '{}', 'm1@b.test') ->> 'erreur',
  'Cette adresse est déjà membre d''un autre client : un compte n''a accès qu''à un seul client.', 'adresse déjà membre d''un autre client');
select is((select count(*)::int from platform.organizations where subdomain = 'nouveau-2'), 0, 'tout ou rien : aucun client créé après un refus');

-- -----------------------------------------------------------------------------
-- 5. Nouvelle invitation du premier admin
-- -----------------------------------------------------------------------------
select ok(tests.reinviter('super', 'acme-group', 'Autre@Acme.test') ? 'id', 'super-admin : nouvelle invitation admin');
select is(
  (select array_agg(row(i.email, i.revoked_at is not null)::text order by i.created_at) from platform.invitations i
     join platform.organizations o on o.id = i.org_id where o.subdomain = 'acme-group'),
  array[row('boss@acme.test', true)::text, row('autre@acme.test', false)::text],
  'la précédente invitation admin est révoquée : une seule en cours');
select is(
  (select count(*)::int from platform.audit_log a join platform.organizations o on o.id = a.org_id
    where o.subdomain = 'acme-group' and a.action = 'revoke_invitation'),
  1, 'révocation journalisée');
select is(tests.reinviter('super', 'inconnu', 'a@b.test') ->> 'erreur', 'Client introuvable.', 'client inconnu');
select is(tests.reinviter('super', 'cse-a', 'm1@a.test') ->> 'erreur', 'Cette adresse est déjà membre de ce client.', 'déjà membre de ce client');
select ok(tests.reinviter('super', 'cse-a', 'm1@b.test') ->> 'erreur' like 'Cette adresse est déjà membre d''un autre client%', 'membre d''un autre client');

select * from finish();
rollback;
