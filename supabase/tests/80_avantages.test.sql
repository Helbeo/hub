-- =============================================================================
-- Brique « Mes avantages » (migration 26) : droits (liste fermée), lecture par les
-- membres de leur CSE quand le module est actif, écriture par save_offer /
-- delete_offer (admin de son CSE, module actif), journal, module suspendu.
-- Tout se passe dans une transaction annulée à la fin : la base reste propre.
-- Jeu d'essai : celui du socle (fixtures/platform.psql), avantages actif sur a et b.
-- =============================================================================
begin;
\ir fixtures/platform.psql
select no_plan();

-- -----------------------------------------------------------------------------
-- Jeu d'essai (en postgres, sans RLS) : module actif sur a et b, un avantage par CSE.
-- -----------------------------------------------------------------------------
insert into platform.org_modules (org_id, module) values (tests.id('a.org'), 'avantages'), (tests.id('b.org'), 'avantages');
insert into avantages.offers (id, org_id, title, category, promo_code, created_by) values
  (tests.new_id('a.offre'), tests.id('a.org'), 'Cinéma à 6 €', 'billetterie', 'CINE6', tests.id('a.admin')),
  (tests.new_id('b.offre'), tests.id('b.org'), 'Parc à -20 %', 'loisirs', null, tests.id('b.admin'));

-- Appel d'une fonction en tant que p_user : réponse, ou {"erreur": message, "code": sqlstate}.
create function tests.en_tant_que(p_user text, p_sql text) returns jsonb
language plpgsql as $$
declare r jsonb;
begin
  perform tests.login_as(p_user);
  begin
    execute p_sql into r;
  exception when others then
    r := jsonb_build_object('erreur', sqlerrm, 'code', sqlstate);
  end;
  perform tests.logout();
  return r;
end $$;

create function tests.jour(p_decalage int) returns text
language sql stable as $$ select ((now() at time zone 'Europe/Paris')::date + p_decalage)::text $$;

-- Fonctions du schéma avantages qu'un rôle peut exécuter.
create function tests.avantages_functions(p_role text) returns text[]
language sql stable as $$
  select coalesce(array_agg(p.proname::text order by p.proname), '{}')
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'avantages' and has_function_privilege(p_role, p.oid, 'EXECUTE')
$$;

-- Tables du schéma avantages où un rôle a un droit (lecture ou écriture, table ou colonne).
create function tests.avantages_tables(p_role text, p_write boolean) returns text[]
language sql stable as $$
  select coalesce(array_agg(c.relname::text order by c.relname), '{}')
    from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
   where ns.nspname = 'avantages' and c.relkind in ('r', 'p', 'v', 'm')
     and case when p_write
              then has_table_privilege(p_role, c.oid, 'INSERT') or has_table_privilege(p_role, c.oid, 'DELETE')
                   or has_any_column_privilege(p_role, c.oid, 'UPDATE') or has_any_column_privilege(p_role, c.oid, 'INSERT')
              else has_any_column_privilege(p_role, c.oid, 'SELECT') end
$$;

grant execute on all functions in schema tests to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 1. Catalogue, droits (listes fermées), RLS
-- -----------------------------------------------------------------------------
select is((select name from platform.modules where code = 'avantages'), 'Avantages', 'catalogue du socle : avantages');

select is(tests.avantages_tables('anon', false), '{}'::text[], 'anon : aucune table lisible');
select is(tests.avantages_tables('anon', true), '{}'::text[], 'anon : aucune écriture');
select is(tests.avantages_tables('authenticated', false), array['offers'], 'authenticated : offers en lecture');
select is(tests.avantages_tables('authenticated', true), '{}'::text[], 'authenticated : aucune écriture directe');
select is(tests.avantages_tables('service_role', false), '{}'::text[], 'service_role : aucune lecture directe');
select is(tests.avantages_tables('service_role', true), '{}'::text[], 'service_role : aucune écriture directe');

select is(tests.avantages_functions('anon'), '{}'::text[], 'anon : aucune fonction');
select is(tests.avantages_functions('authenticated'), array['delete_offer', 'save_offer'],
  'authenticated : save_offer et delete_offer seulement (exceptions advisor 0029 listées dans plan-avantages.md)');
select is(tests.avantages_functions('service_role'), '{}'::text[], 'service_role : aucune fonction');

select is(
  (select array_agg(p.proname::text order by p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'avantages' and p.prosecdef and p.proconfig = array['search_path=""']),
  array['delete_offer', 'save_offer'], 'fonctions : security definer, search_path vide');

select is(
  (select coalesce(array_agg(c.relname::text order by c.relname), '{}') from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'avantages' and c.relkind in ('r', 'p') and not c.relrowsecurity),
  '{}'::text[], 'RLS active sur toutes les tables du schéma');

-- -----------------------------------------------------------------------------
-- 2. Lecture : chacun son CSE, module actif
-- -----------------------------------------------------------------------------
select tests.login_as('a.m1');
select set_eq('select title from avantages.offers', array['Cinéma à 6 €'], 'membre du CSE A : avantages de son CSE seulement');
select is((select count(*)::int from avantages.offers where org_id = tests.id('b.org')), 0, 'membre du CSE A : rien du CSE B');
select tests.logout();

select tests.login_as('b.admin');
select set_eq('select title from avantages.offers', array['Parc à -20 %'], 'admin du CSE B : avantages de son CSE seulement');
select tests.logout();

select tests.login_as('super');
select is((select count(*)::int from avantages.offers), 2, 'super-admin : voit les avantages des CSE');
select tests.logout();

select tests.login_as('nobody');
select is((select count(*)::int from avantages.offers), 0, 'compte sans CSE : aucun avantage');
select tests.logout();

select tests.login_anon();
select throws_ok('select count(*) from avantages.offers', '42501', null, 'visiteur non connecté : avantages inaccessibles');
select tests.logout();

-- -----------------------------------------------------------------------------
-- 3. Écritures : admin de son CSE seulement, jamais en direct
-- -----------------------------------------------------------------------------
select is(tests.en_tant_que('a.m1', $$select avantages.save_offer(null, 'Pirate', 'reduction', null, null, null, null)$$)->>'code',
  '42501', 'membre : création refusée');
select is(tests.en_tant_que('super', $$select avantages.save_offer(null, 'Pirate', 'reduction', null, null, null, null)$$)->>'code',
  '42501', 'super-admin sans CSE : création refusée');
select is(tests.en_tant_que('a.m1', format($$select avantages.delete_offer(%L)$$, tests.id('a.offre')))->>'code',
  '42501', 'membre : suppression refusée');
select is(tests.en_tant_que('a.admin', $$insert into avantages.offers (org_id, title, category) values (platform_private.current_org_id(), 'X', 'reduction') returning jsonb_build_object('id', id)$$)->>'code',
  '42501', 'admin : aucune écriture directe dans la table');

-- Création par l'admin A : textes nettoyés, valeurs vides → null.
create table tests.cree as
  select tests.en_tant_que('a.admin', format(
    $$select avantages.save_offer(null, '  -15 %% chez Sport+ ', 'reduction', E'  Sur présentation de la carte.\r\nHors soldes.  ', ' SPORT15 ', ' https://sport.example.fr/cse ', %L)$$,
    tests.jour(30))) as r;
select ok((select r ? 'id' from tests.cree), 'admin A : avantage créé');
select is(
  (select concat_ws('|', title, category, description, promo_code, url, org_id = tests.id('a.org'), created_by = tests.id('a.admin'))
     from avantages.offers where id = ((select r from tests.cree)->>'id')::uuid),
  E'-15 % chez Sport+|reduction|Sur présentation de la carte.\nHors soldes.|SPORT15|https://sport.example.fr/cse|t|t',
  'textes nettoyés, rattaché au CSE A et à son auteur');
select is((select count(*)::int from platform.audit_log where org_id = tests.id('a.org') and action = 'create_offer'), 1, 'journal : création');

create table tests.vide as
  select tests.en_tant_que('a.admin', $$select avantages.save_offer(null, 'Sans détail', 'bon_plan', '  ', '', ' ', null)$$) as r;
select is(
  (select concat_ws('|', description is null, promo_code is null, url is null, valid_until is null) from avantages.offers
    where id = ((select r from tests.vide)->>'id')::uuid),
  't|t|t|t', 'champs facultatifs vides : null');

-- Refus : champs invalides.
select is(tests.en_tant_que('a.admin', $$select avantages.save_offer(null, '  ', 'reduction', null, null, null, null)$$)->>'erreur',
  'Donnez un titre à l''avantage.', 'titre vide : refusé');
select is(tests.en_tant_que('a.admin', format($$select avantages.save_offer(null, %L, 'reduction', null, null, null, null)$$, repeat('x', 121)))->>'erreur',
  'Le titre ne doit pas dépasser 120 caractères.', 'titre trop long : refusé');
select is(tests.en_tant_que('a.admin', $$select avantages.save_offer(null, 'X', 'cadeau', null, null, null, null)$$)->>'erreur',
  'Choisissez une catégorie.', 'catégorie inconnue : refusée');
select is(tests.en_tant_que('a.admin', format($$select avantages.save_offer(null, 'X', 'reduction', %L, null, null, null)$$, repeat('x', 2001)))->>'erreur',
  'La description ne doit pas dépasser 2000 caractères.', 'description trop longue : refusée');
select is(tests.en_tant_que('a.admin', format($$select avantages.save_offer(null, 'X', 'reduction', null, %L, null, null)$$, repeat('x', 61)))->>'erreur',
  'Le code promo ne doit pas dépasser 60 caractères.', 'code trop long : refusé');
select is(tests.en_tant_que('a.admin', $$select avantages.save_offer(null, 'X', 'reduction', null, null, 'http://site.fr', null)$$)->>'erreur',
  'Le lien doit être une adresse complète commençant par https://', 'lien http : refusé');
select is(tests.en_tant_que('a.admin', $$select avantages.save_offer(null, 'X', 'reduction', null, null, 'javascript:alert(1)', null)$$)->>'erreur',
  'Le lien doit être une adresse complète commençant par https://', 'lien javascript: refusé');
select is(tests.en_tant_que('a.admin', $$select avantages.save_offer(null, 'X', 'reduction', null, null, 'https://site fr', null)$$)->>'erreur',
  'Le lien doit être une adresse complète commençant par https://', 'lien avec espace : refusé');
select is(tests.en_tant_que('a.admin', format($$select avantages.save_offer(null, 'X', 'reduction', null, null, null, %L)$$, tests.jour(-1)))->>'erreur',
  'La date de fin est déjà passée.', 'création avec une date de fin passée : refusée');
select ok(tests.en_tant_que('a.admin', format($$select avantages.save_offer(null, 'Dernier jour', 'reduction', null, null, null, %L)$$, tests.jour(0))) ? 'id',
  'date de fin = aujourd''hui : acceptée');

-- Modification : son CSE seulement.
select is(tests.en_tant_que('a.admin', format($$select avantages.save_offer(%L, 'Cinéma à 5 €', 'billetterie', null, 'CINE5', null, null)$$, tests.id('a.offre')))->>'id',
  tests.id('a.offre')::text, 'admin A : modifie un avantage de son CSE');
select is((select title || '|' || promo_code from avantages.offers where id = tests.id('a.offre')), 'Cinéma à 5 €|CINE5', 'modification enregistrée');
select is((select count(*)::int from platform.audit_log where org_id = tests.id('a.org') and action = 'update_offer'), 1, 'journal : modification');
select is(tests.en_tant_que('a.admin', format($$select avantages.save_offer(%L, 'Volé', 'loisirs', null, null, null, null)$$, tests.id('b.offre')))->>'erreur',
  'Avantage introuvable.', 'admin A : avantage du CSE B introuvable');
select is((select title from avantages.offers where id = tests.id('b.offre')), 'Parc à -20 %', 'avantage du CSE B intact');

-- Suppression : son CSE seulement.
select is(tests.en_tant_que('a.admin', format($$select avantages.delete_offer(%L)$$, tests.id('b.offre')))->>'erreur',
  'Avantage introuvable.', 'admin A : ne supprime pas un avantage du CSE B');
select is(tests.en_tant_que('a.admin', format($$select avantages.delete_offer(%L)$$, tests.id('a.offre')))->>'id',
  tests.id('a.offre')::text, 'admin A : supprime un avantage de son CSE');
select is((select count(*)::int from avantages.offers where id = tests.id('a.offre')), 0, 'avantage supprimé');
select is((select count(*)::int from platform.audit_log where org_id = tests.id('a.org') and action = 'delete_offer'), 1, 'journal : suppression');

-- Auteur retiré du CSE : l'avantage reste, sans auteur.
delete from platform.memberships where user_id = tests.id('b.admin');
select is((select created_by from avantages.offers where id = tests.id('b.offre')), null::uuid, 'auteur retiré : avantage gardé, sans auteur');

-- -----------------------------------------------------------------------------
-- 4. Module suspendu ou absent : rien de lisible ni modifiable
-- -----------------------------------------------------------------------------
update platform.org_modules set disabled_at = now() where org_id = tests.id('a.org') and module = 'avantages';
select tests.login_as('a.admin');
select is((select count(*)::int from avantages.offers), 0, 'module suspendu : l''admin ne lit plus rien');
select tests.logout();
select is(tests.en_tant_que('a.admin', $$select avantages.save_offer(null, 'X', 'reduction', null, null, null, null)$$)->>'code',
  '42501', 'module suspendu : création refusée');

delete from platform.org_modules where org_id = tests.id('b.org') and module = 'avantages';
select tests.login_as('b.m1');
select is((select count(*)::int from avantages.offers), 0, 'module non activé : le membre ne lit rien');
select tests.logout();

-- Suppression du CSE : ses avantages partent avec lui.
delete from platform.organizations where id = tests.id('b.org');
select is((select count(*)::int from avantages.offers where org_id = tests.id('b.org')), 0, 'CSE supprimé : avantages supprimés');

select * from finish();
rollback;
