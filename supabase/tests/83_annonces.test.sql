-- =============================================================================
-- Petites annonces (migration 29) — Schéma annonces : droits (liste fermée), aucun
-- accès direct à la table, clés composites, isolation entre CSE, publication,
-- modification et état par l'auteur seul, modération par un admin, vitrine d'un
-- membre, photos (Storage : dossier du CSE puis du membre), départ d'un membre,
-- module suspendu ou non activé.
-- Tout se passe dans une transaction annulée à la fin : la base reste propre.
-- Jeu d'essai : celui du socle (fixtures/platform.psql), Petites annonces actives sur a et b.
-- =============================================================================
begin;
\ir fixtures/platform.psql
select no_plan();

-- -----------------------------------------------------------------------------
-- Jeu d'essai (en postgres, sans RLS)
-- -----------------------------------------------------------------------------
insert into platform.org_modules (org_id, module) values (tests.id('a.org'), 'annonces'), (tests.id('b.org'), 'annonces');

-- Une annonce de b.m1 sur le CSE B.
insert into annonces.listings (id, org_id, user_id, title, price_cents) values
  (tests.new_id('l.b'), tests.id('b.org'), tests.id('b.m1'), 'Vélo du CSE B', 5000);

-- Photos déposées (comme par l'application) : deux de a.m1, une de a.m2, une de b.m1.
create function tests.photo(p_org text, p_user text, p_key text) returns text
language sql as $$
  select tests.id(p_org)::text || '/' || tests.id(p_user)::text || '/' || tests.new_id(p_key)::text || '.jpg'
$$;
insert into storage.objects (bucket_id, name) values
  ('annonces-photos', tests.photo('a.org', 'a.m1', 'p1')),
  ('annonces-photos', tests.photo('a.org', 'a.m1', 'p2')),
  ('annonces-photos', tests.photo('a.org', 'a.m2', 'p3')),
  ('annonces-photos', tests.photo('b.org', 'b.m1', 'p4'));
create function tests.chemin(p_org text, p_user text, p_key text) returns text
language sql stable as $$
  select tests.id(p_org)::text || '/' || tests.id(p_user)::text || '/' || tests.id(p_key)::text || '.jpg'
$$;

-- Outils : appel d'une fonction ; renvoie le résultat utile ou « erreur : <message> ».
create function tests.publier(p_title text, p_price integer default null, p_photos text[] default '{}',
                              p_desc text default null, p_category text default null, p_source text default null,
                              p_id uuid default null) returns text
language plpgsql as $$
declare s jsonb;
begin
  s := annonces.save_listing(p_id, p_title, p_desc, p_price, p_category, ' Site Nord ', null, p_source, p_photos);
  return coalesce(s ->> 'removed_photos', '?');
exception when others then
  return 'erreur : ' || sqlerrm;
end $$;

create function tests.etat(p_id uuid, p_status text) returns text
language plpgsql as $$
begin
  return annonces.set_status(p_id, p_status) ->> 'status';
exception when others then
  return 'erreur : ' || sqlerrm;
end $$;

create function tests.supprimer(p_id uuid) returns text
language plpgsql as $$
declare s jsonb;
begin
  s := annonces.delete_listing(p_id);
  return concat_ws(' ', s ->> 'deleted', s ->> 'mine', jsonb_array_length(s -> 'photos'));
exception when others then
  return 'erreur : ' || sqlerrm;
end $$;

-- Titres des annonces du mur (ou de la vitrine de p_seller), ordre alphabétique, ou « erreur : … ».
create function tests.mur(p_seller uuid default null) returns text
language plpgsql as $$
declare s jsonb;
begin
  s := annonces.list_listings(p_seller);
  return coalesce((select string_agg(x ->> 'title', ' | ' order by x ->> 'title') from jsonb_array_elements(s -> 'listings') x), '-');
exception when others then
  return 'erreur : ' || sqlerrm;
end $$;

-- Fiche d'une annonce du mur de l'appelant, par titre.
create function tests.fiche(p_title text) returns jsonb
language sql as $$
  select x from jsonb_array_elements(annonces.list_listings(null) -> 'listings') x where x ->> 'title' = p_title
$$;
-- Identifiant d'une annonce par son titre (lu en postgres, quel que soit le compte connecté).
create function tests.id_annonce(p_title text) returns uuid
language sql security definer as $$ select (select id from annonces.listings where title = p_title limit 1) $$;

create function tests.lire(p_id uuid) returns text
language plpgsql as $$
begin
  return annonces.get_listing(p_id) ->> 'title';
exception when others then
  return 'erreur : ' || sqlerrm;
end $$;

create function tests.annonces_functions(p_role text) returns text[]
language sql stable as $$
  select coalesce(array_agg(n.nspname || '.' || p.proname order by n.nspname, p.proname), '{}')
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('annonces', 'annonces_private') and has_function_privilege(p_role, p.oid, 'EXECUTE')
$$;

create function tests.annonces_tables(p_role text) returns text[]
language sql stable as $$
  select coalesce(array_agg(ns.nspname || '.' || c.relname order by ns.nspname, c.relname), '{}')
    from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
   where ns.nspname in ('annonces', 'annonces_private') and c.relkind in ('r', 'p', 'v')
     and (has_any_column_privilege(p_role, c.oid, 'SELECT') or has_table_privilege(p_role, c.oid, 'INSERT')
          or has_table_privilege(p_role, c.oid, 'DELETE') or has_any_column_privilege(p_role, c.oid, 'UPDATE'))
$$;

grant execute on all functions in schema tests to anon, authenticated;

-- =============================================================================
-- 1. Schémas, tables, droits (liste fermée)
-- =============================================================================
select has_schema('annonces', 'le schéma annonces existe');
select has_schema('annonces_private', 'le schéma annonces_private existe');
select tables_are('annonces', array['listings']::name[], 'annonces : annonces, et aucune autre table');
select tables_are('annonces_private', array[]::name[], 'annonces_private : aucune table');
select is((select name from platform.modules where code = 'annonces'), 'Petites annonces', 'catalogue du socle : annonces');

select is(
  (select coalesce(array_agg(c.relname::text order by c.relname), '{}')
     from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('annonces', 'annonces_private') and c.relkind in ('r', 'p') and not c.relrowsecurity),
  '{}'::text[], 'RLS activée sur toutes les tables de annonces');
select is(
  (select count(*)::int from pg_policies where schemaname in ('annonces', 'annonces_private')), 0,
  'aucune politique : aucun accès direct, même si un droit était donné par erreur');

select schema_privs_are('annonces', 'anon', array[]::text[], 'anon : aucun accès au schéma annonces');
select schema_privs_are('annonces', 'authenticated', array['USAGE'], 'authenticated : USAGE seul sur annonces');
select schema_privs_are('annonces_private', 'anon', array[]::text[], 'anon : aucun accès à annonces_private');
select schema_privs_are('annonces_private', 'authenticated', array[]::text[], 'authenticated : aucun accès à annonces_private');
select schema_privs_are('annonces_private', 'service_role', array[]::text[], 'service_role : aucun accès à annonces_private');

select is(tests.annonces_tables('anon'), '{}'::text[], 'anon : aucun droit sur les tables');
select is(tests.annonces_tables('authenticated'), '{}'::text[], 'authenticated : aucun droit direct sur les tables');
select is(tests.annonces_tables('service_role'), '{}'::text[], 'service_role : aucun droit sur les tables');

select is(tests.annonces_functions('anon'), '{}'::text[], 'anon : aucune fonction');
select is(tests.annonces_functions('authenticated'),
  array['annonces.delete_listing', 'annonces.get_listing', 'annonces.list_listings', 'annonces.save_listing', 'annonces.set_status'],
  'authenticated : les 5 fonctions de l''écran, rien d''autre (ni listing_json, ni my_org, ni photos_ok)');
select is(tests.annonces_functions('service_role'), '{}'::text[], 'service_role : aucune fonction');

select is(
  (select coalesce(array_agg(n.nspname || '.' || p.proname order by p.proname), '{}')
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('annonces', 'annonces_private') and p.proname <> 'photos_ok'
      and not (p.prosecdef and p.proconfig = array['search_path=""'])),
  '{}'::text[], 'fonctions de annonces (sauf le contrôle pur photos_ok) : security definer, search_path vide');
select is(
  (select p.proconfig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'annonces_private' and p.proname = 'photos_ok'),
  array['search_path=""'], 'photos_ok : search_path vide');

-- Le socle n'a pas bougé.
select is(tests.executable_functions('service_role'),
  array['platform.can_access_platform', 'platform.can_join', 'platform.count_join_attempts', 'platform.invite_admin', 'platform.record_join_attempt', 'platform.set_org_module'],
  'socle : fonctions du rôle serveur inchangées');

-- =============================================================================
-- 2. Contraintes et clés étrangères composites (en postgres : même sans RLS)
-- =============================================================================
select throws_ok(format($$insert into annonces.listings (org_id, user_id, title) values (%L, %L, 'Intrus')$$,
                        tests.id('a.org'), tests.id('b.m1')),
  '23503', null, 'auteur du CSE B sur une annonce du CSE A : refusé');
select throws_ok(format($$insert into annonces.listings (org_id, user_id, title, status) values (%L, %L, 'Titre', 'bof')$$,
                        tests.id('a.org'), tests.id('a.m1')),
  '23514', null, 'état inconnu : refusé');
select throws_ok(format($$insert into annonces.listings (org_id, user_id, title, photos) values (%L, %L, 'Titre', array[%L])$$,
                        tests.id('a.org'), tests.id('a.m1'), tests.chemin('a.org', 'a.m2', 'p3')),
  '23514', null, 'photo du dossier d''un autre membre : refusée');
select throws_ok(format($$insert into annonces.listings (org_id, user_id, title, photos) values (%L, %L, 'Titre', array[%L])$$,
                        tests.id('a.org'), tests.id('a.m1'), tests.chemin('b.org', 'a.m1', 'p1')),
  '23514', null, 'photo rangée dans le dossier d''un autre CSE : refusée');
select throws_ok(format($$insert into annonces.listings (org_id, user_id, title, source_url) values (%L, %L, 'Titre', 'javascript:alert(1)')$$,
                        tests.id('a.org'), tests.id('a.m1')),
  '23514', null, 'lien d''origine autre que http(s) : refusé');
select throws_ok(format($$insert into annonces.listings (org_id, user_id, title, price_cents) values (%L, %L, 'Titre', -1)$$,
                        tests.id('a.org'), tests.id('a.m1')),
  '23514', null, 'prix négatif : refusé');

-- =============================================================================
-- 3. Accès direct refusé
-- =============================================================================
select tests.login_as('a.m1');
select throws_ok($$select count(*) from annonces.listings$$, '42501', null, 'membre : annonces illisibles en direct');
select throws_ok(format($$insert into annonces.listings (org_id, user_id, title) values (%L, %L, 'Directe')$$, tests.id('a.org'), tests.id('a.m1')),
  '42501', null, 'membre : aucune écriture directe');
select throws_ok($$select annonces_private.my_org()$$, '42501', null, 'my_org : non appelable');
select tests.logout();

select tests.login_anon();
select throws_ok($$select annonces.list_listings(null)$$, '42501', null, 'anon : list_listings refusé');
select throws_ok(format($$select annonces.get_listing(%L)$$, tests.id('l.b')), '42501', null, 'anon : get_listing refusé');
select tests.logout();

-- =============================================================================
-- 4. Publier une annonce
-- =============================================================================
select tests.login_as('a.m1');
select is(tests.mur(), '-', 'membre A : aucune annonce, et pas celle du CSE B');
select is(tests.publier('  Poussette   trio  ', 12000, array[tests.chemin('a.org', 'a.m1', 'p1'), tests.chemin('a.org', 'a.m1', 'p2')],
                        '  Très bon état.  ', 'enfants', 'https://www.leboncoin.fr/ad/bebe/123'),
  '[]', 'annonce publiée (titre et description nettoyés), deux photos');
select is(tests.fiche('Poussette trio') ->> 'description', 'Très bon état.', 'description nettoyée');
select is(tests.fiche('Poussette trio') ->> 'location', 'Site Nord', 'lieu nettoyé');
select is(tests.fiche('Poussette trio') ->> 'price_cents', '12000', 'prix en centimes');
select is(tests.fiche('Poussette trio') ->> 'category', 'enfants', 'catégorie');
select is(tests.fiche('Poussette trio') ->> 'status', 'disponible', 'disponible à la publication');
select is(tests.fiche('Poussette trio') ->> 'seller', 'Membre 1 a', 'nom du vendeur');
select is(tests.fiche('Poussette trio') ->> 'mine', 'true', 'ma propre annonce');
select is(jsonb_array_length(tests.fiche('Poussette trio') -> 'photos'), 2, 'deux photos');
select is(tests.publier('Table basse'), '[]', 'sans prix, sans photo, catégorie par défaut');
select is(tests.fiche('Table basse') ->> 'category', 'autre', 'catégorie par défaut : autre');
select is(tests.fiche('Table basse') ->> 'price_cents', null, 'prix non indiqué');
select is(tests.publier('Livres jeunesse', 0), '[]', 'à donner (prix 0)');

select is(tests.publier('ab'), 'erreur : Le titre doit faire entre 3 et 100 caractères.', 'titre trop court : refusé');
select is(tests.publier(null), 'erreur : Le titre doit faire entre 3 et 100 caractères.', 'sans titre : refusé');
select is(tests.publier(repeat('x', 101)), 'erreur : Le titre doit faire entre 3 et 100 caractères.', 'titre trop long : refusé');
select is(tests.publier('Titre', null, '{}', repeat('x', 4001)), 'erreur : La description ne doit pas dépasser 4 000 caractères.', 'description trop longue');
select is(tests.publier('Titre', -5), 'erreur : Le prix doit être compris entre 0 et 100 000 €.', 'prix négatif : refusé');
select is(tests.publier('Titre', 10000001), 'erreur : Le prix doit être compris entre 0 et 100 000 €.', 'prix trop élevé : refusé');
select is(tests.publier('Titre', null, '{}', null, 'armes'), 'erreur : Catégorie inconnue.', 'catégorie inconnue : refusée');
select is(tests.publier('Titre', null, '{}', null, null, 'ftp://x'), 'erreur : Lien de l''annonce d''origine invalide.', 'lien d''origine invalide');
select is(tests.publier('Titre', null, array[tests.chemin('a.org', 'a.m2', 'p3')]), 'erreur : Photo invalide.',
  'photo d''un collègue : refusée');
select is(tests.publier('Titre', null, array[tests.chemin('b.org', 'b.m1', 'p4')]), 'erreur : Photo invalide.',
  'photo du CSE B : refusée');
select is(tests.publier('Titre', null, array[tests.id('a.org')::text || '/' || tests.id('a.m1')::text || '/' || gen_random_uuid()::text || '.jpg']),
  'erreur : Une photo est introuvable. Ajoutez-la à nouveau.', 'photo jamais déposée : refusée');
select is(tests.publier('Titre', null, array[tests.chemin('a.org', 'a.m1', 'p1'), tests.chemin('a.org', 'a.m1', 'p1')]), 'erreur : Photo invalide.',
  'même photo deux fois : refusée');
select is(tests.publier('Titre', null, array_fill(tests.chemin('a.org', 'a.m1', 'p1'), array[9])), 'erreur : Huit photos au plus.',
  'neuf photos : refusées');
select tests.logout();

-- Limite : 20 annonces sur 24 h.
select tests.login_as('a.m2');
select is((select count(*)::int from generate_series(1, 20) g where tests.publier('Lot ' || g) = '[]'), 20, '20 annonces en 24 h : acceptées');
select is(tests.publier('Lot 21'), 'erreur : Vous avez déjà publié 20 annonces en 24 heures. Réessayez plus tard.', '21e en 24 h : refusée');
select tests.logout();
delete from annonces.listings where title like 'Lot %';

-- =============================================================================
-- 5. Le mur, une annonce, la vitrine d'un membre
-- =============================================================================
select tests.login_as('a.m2');
select is(tests.mur(), 'Livres jeunesse | Poussette trio | Table basse', 'collègue du CSE A : voit les annonces de son CSE, pas celles du CSE B');
select is(tests.fiche('Poussette trio') ->> 'mine', 'false', 'pas son annonce');
select is(tests.fiche('Poussette trio') ->> 'seller_id', tests.id('a.m1')::text, 'lien vers la vitrine du vendeur');
select is(tests.lire(tests.id_annonce('Poussette trio')), 'Poussette trio', 'lit une annonce de son CSE');
select is(tests.lire(tests.id('l.b')), 'erreur : Annonce introuvable.', 'annonce du CSE B : introuvable');
select is(tests.lire(gen_random_uuid()), 'erreur : Annonce introuvable.', 'annonce inexistante : introuvable');
select is(tests.mur(tests.id('a.m1')), 'Livres jeunesse | Poussette trio | Table basse', 'vitrine de a.m1');
select is(annonces.list_listings(tests.id('a.m1')) #>> '{seller,name}', 'Membre 1 a', 'vitrine : nom du membre');
select is(tests.mur(tests.id('a.admin')), '-', 'vitrine vide d''un membre du CSE : rien, sans erreur');
select is(tests.mur(tests.id('b.m1')), 'erreur : Vitrine introuvable.', 'vitrine d''un membre du CSE B : introuvable');
select is(tests.mur(gen_random_uuid()), 'erreur : Vitrine introuvable.', 'vitrine inconnue : introuvable');
select is(annonces.list_listings(null) ->> 'is_admin', 'false', 'membre : is_admin faux');
select tests.logout();

-- =============================================================================
-- 6. Modifier et changer l'état : l'auteur seul
-- =============================================================================
select tests.login_as('a.m2');
select is(tests.publier('Poussette piratée', null, '{}', null, null, null, tests.id_annonce('Poussette trio')),
  'erreur : Seul son auteur peut modifier cette annonce.', 'collègue : ne modifie pas l''annonce d''un autre');
select is(tests.etat(tests.id_annonce('Poussette trio'), 'vendu'),
  'erreur : Seul son auteur peut changer l''état de cette annonce.', 'collègue : ne change pas l''état');
select tests.logout();

select tests.login_as('a.admin');
select is(tests.publier('Poussette admin', null, '{}', null, null, null, tests.id_annonce('Poussette trio')),
  'erreur : Seul son auteur peut modifier cette annonce.', 'admin : ne modifie pas l''annonce d''un membre');
select tests.logout();

select tests.login_as('b.m1');
select is(tests.publier('Poussette du B', null, '{}', null, null, null, tests.id_annonce('Poussette trio')),
  'erreur : Annonce introuvable.', 'membre du CSE B : annonce du CSE A introuvable');
select is(tests.etat(tests.id_annonce('Poussette trio'), 'vendu'), 'erreur : Annonce introuvable.', 'CSE B : état refusé');
select tests.logout();

select tests.login_as('a.m1');
select is(tests.publier('Poussette trio', 10000, array[tests.chemin('a.org', 'a.m1', 'p2')], null, 'enfants', null, tests.id_annonce('Poussette trio')),
  format('[%s]', to_jsonb(tests.chemin('a.org', 'a.m1', 'p1'))::text), 'modification : la photo retirée est renvoyée');
select is(tests.fiche('Poussette trio') ->> 'price_cents', '10000', 'prix modifié');
select is(tests.fiche('Poussette trio') ->> 'source_url', null, 'lien d''origine retiré');
select is(tests.etat(tests.id_annonce('Poussette trio'), 'reserve'), 'reserve', 'réservée');
select is(tests.fiche('Poussette trio') ->> 'status', 'reserve', 'réservée : toujours sur le mur');
select is(tests.etat(tests.id_annonce('Poussette trio'), 'bof'), 'erreur : État inconnu.', 'état inconnu : refusé');
select is(tests.etat(tests.id_annonce('Table basse'), 'vendu'), 'vendu', 'vendue');
select is(tests.mur(), 'Livres jeunesse | Poussette trio', 'vendue : retirée du mur');
select is(tests.mur(tests.id('a.m1')), 'Livres jeunesse | Poussette trio | Table basse', 'vendue : toujours dans la vitrine');
select is(tests.lire(tests.id_annonce('Table basse')), 'Table basse', 'vendue : toujours lisible par son lien');
select is(tests.etat(tests.id_annonce('Table basse'), 'disponible'), 'disponible', 'remise en vente');
select is(tests.mur(), 'Livres jeunesse | Poussette trio | Table basse', 'remise en vente : de retour sur le mur');
select tests.logout();

-- =============================================================================
-- 7. Supprimer : l'auteur, ou un admin (modération journalisée)
-- =============================================================================
select tests.login_as('a.m2');
select is(tests.supprimer(tests.id_annonce('Table basse')),
  'erreur : Seuls son auteur et les admins du CSE peuvent supprimer cette annonce.', 'collègue : ne supprime pas l''annonce d''un autre');
select tests.logout();

select tests.login_as('a.m1');
select is(tests.supprimer(tests.id_annonce('Table basse')), 'true true 0', 'auteur : supprime son annonce');
select tests.logout();
select is((select count(*)::int from platform.audit_log where org_id = tests.id('a.org') and action = 'annonces_delete'), 0,
  'suppression par l''auteur : pas journalisée');

select tests.login_as('a.admin');
select is(annonces.list_listings(null) ->> 'is_admin', 'true', 'admin : is_admin vrai');
select is(tests.supprimer(tests.id_annonce('Poussette trio')), 'true false 1', 'admin : modère l''annonce d''un membre (ses photos sont renvoyées)');
select is(tests.supprimer(tests.id('l.b')), 'erreur : Annonce introuvable.', 'admin A : annonce du CSE B introuvable');
select tests.logout();
select is((select count(*)::int from platform.audit_log where org_id = tests.id('a.org') and action = 'annonces_delete'), 1,
  'modération journalisée');

-- =============================================================================
-- 8. Photos (Storage) : bucket privé, dossier du CSE puis du membre
-- =============================================================================
select is((select public from storage.buckets where id = 'annonces-photos'), false, 'bucket annonces-photos : privé');
-- Supabase interdit le DELETE SQL direct sur storage.objects (seule l'API Storage peut
-- supprimer, avec les mêmes politiques RLS) : on se place comme l'API pour tester les politiques.
set local storage.allow_delete_query = 'true';

select tests.login_as('a.m1');
select is((select count(*)::int from storage.objects where bucket_id = 'annonces-photos'), 3, 'membre A : voit les photos de son CSE seulement');
select lives_ok(format($$insert into storage.objects (bucket_id, name) values ('annonces-photos', %L)$$,
                       tests.id('a.org')::text || '/' || tests.id('a.m1')::text || '/' || gen_random_uuid()::text || '.jpg'),
  'membre : dépose une photo dans son dossier');
select throws_ok(format($$insert into storage.objects (bucket_id, name) values ('annonces-photos', %L)$$,
                        tests.id('a.org')::text || '/' || tests.id('a.m2')::text || '/x.jpg'),
  '42501', null, 'membre : dépôt dans le dossier d''un collègue refusé');
select throws_ok(format($$insert into storage.objects (bucket_id, name) values ('annonces-photos', %L)$$, tests.id('a.org')::text || '/x.jpg'),
  '42501', null, 'membre : dépôt à la racine du CSE refusé');
select throws_ok(format($$insert into storage.objects (bucket_id, name) values ('annonces-photos', %L)$$,
                        tests.id('b.org')::text || '/' || tests.id('a.m1')::text || '/x.jpg'),
  '42501', null, 'membre : dépôt dans le dossier du CSE B refusé');
-- Quota (migration 36) : 60 photos par membre en 24 h. a.m1 en a déjà 3 (p1, p2, ci-dessus).
select lives_ok(format($$insert into storage.objects (bucket_id, name)
                         select 'annonces-photos', %L || '/' || gen_random_uuid()::text || '.jpg' from generate_series(1, 57)$$,
                       tests.id('a.org')::text || '/' || tests.id('a.m1')::text),
  'membre : 60 photos en 24 h acceptées');
select throws_ok(format($$insert into storage.objects (bucket_id, name) values ('annonces-photos', %L)$$,
                        tests.id('a.org')::text || '/' || tests.id('a.m1')::text || '/' || gen_random_uuid()::text || '.jpg'),
  '42501', null, 'membre : 61e photo en 24 h refusée (quota)');
delete from storage.objects where bucket_id = 'annonces-photos' and name = tests.chemin('a.org', 'a.m2', 'p3');
select tests.logout();
select is((select count(*)::int from storage.objects where name = tests.chemin('a.org', 'a.m2', 'p3')), 1,
  'membre : ne supprime pas la photo d''un collègue');

select tests.login_as('a.admin');
delete from storage.objects where bucket_id = 'annonces-photos' and name = tests.chemin('a.org', 'a.m2', 'p3');
delete from storage.objects where bucket_id = 'annonces-photos' and name = tests.chemin('b.org', 'b.m1', 'p4');
select tests.logout();
select is((select count(*)::int from storage.objects where name = tests.chemin('a.org', 'a.m2', 'p3')), 0,
  'admin : supprime une photo de son CSE (modération, départ)');
select is((select count(*)::int from storage.objects where name = tests.chemin('b.org', 'b.m1', 'p4')), 1,
  'admin A : ne supprime pas une photo du CSE B');

select tests.login_as('nobody');
select is((select count(*)::int from storage.objects where bucket_id = 'annonces-photos'), 0, 'compte sans CSE : aucune photo');
select tests.logout();

select is(
  (select array_agg(policyname::text order by policyname) from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname like 'annonces_photos_platform_%'),
  array['annonces_photos_platform_delete', 'annonces_photos_platform_select'], 'Storage : lecture et suppression par un super-admin');

-- =============================================================================
-- 9. Super-admin et compte sans CSE : aucun accès aux annonces
-- =============================================================================
select tests.login_as('super');
select is(tests.mur(), 'erreur : Accès refusé.', 'super-admin sans CSE : aucun accès');
select tests.logout();
select tests.login_as('nobody');
select is(tests.publier('Annonce de nobody'), 'erreur : Accès refusé.', 'compte sans CSE : ne publie rien');
select tests.logout();

-- =============================================================================
-- 10. Départ d'un membre : ses annonces disparaissent
-- =============================================================================
delete from platform.memberships where user_id = tests.id('b.m1');
select is((select count(*)::int from annonces.listings where org_id = tests.id('b.org')), 0, 'vendeur parti : ses annonces disparaissent');

-- =============================================================================
-- 11. Module suspendu ou non activé : plus rien
-- =============================================================================
update platform.org_modules set disabled_at = now() where org_id = tests.id('a.org') and module = 'annonces';
select tests.login_as('a.m1');
select is(tests.mur(), 'erreur : Module indisponible.', 'suspendu : rien de visible');
select is(tests.publier('Pendant la suspension'), 'erreur : Module indisponible.', 'suspendu : aucune publication');
select is((select count(*)::int from storage.objects where bucket_id = 'annonces-photos'), 0, 'suspendu : aucune photo lisible');
select tests.logout();
select tests.login_as('b.admin');
select is(tests.mur(), '-', 'CSE B non concerné par la suspension de A');
select tests.logout();
delete from platform.org_modules where org_id = tests.id('b.org') and module = 'annonces';
select tests.login_as('b.admin');
select is(tests.mur(), 'erreur : Module indisponible.', 'non activé : refusé');
select tests.logout();

select * from finish();
rollback;
