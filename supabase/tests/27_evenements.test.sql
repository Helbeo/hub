-- =============================================================================
-- Événements du CSE (migration 20) : lecture par les membres de leur CSE,
-- écriture par save_event / delete_event (admin de son CSE), inscriptions par
-- set_registration (membre), liste des inscrits (admin), images par CSE.
-- Tout se passe dans une transaction annulée à la fin : la base reste propre.
-- =============================================================================
begin;
\ir fixtures/platform.psql
select no_plan();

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

-- Date de demain et d'hier (heure de Paris) pour les saisies.
create function tests.jour(p_decalage int) returns text
language sql stable as $$ select ((now() at time zone 'Europe/Paris')::date + p_decalage)::text $$;

create function tests.titre(p_id uuid) returns text
language sql stable as $$ select title from platform.events where id = p_id $$;

create function tests.inscrits(p_event uuid) returns int
language sql stable as $$ select count(*)::int from platform.event_registrations where event_id = p_event $$;

grant execute on all functions in schema tests to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 1. Droits (double verrou)
-- -----------------------------------------------------------------------------
select table_privs_are('platform', 'events', 'anon', array[]::text[], 'anon : aucun droit sur events');
select table_privs_are('platform', 'events', 'authenticated', array['SELECT'], 'authenticated : events en lecture seule');
select table_privs_are('platform', 'events', 'service_role', array[]::text[], 'service_role : aucun droit direct sur events');
select table_privs_are('platform', 'event_registrations', 'anon', array[]::text[], 'anon : aucun droit sur event_registrations');
select table_privs_are('platform', 'event_registrations', 'authenticated', array['SELECT'], 'authenticated : inscriptions en lecture seule');
select table_privs_are('platform', 'event_registrations', 'service_role', array[]::text[], 'service_role : aucun droit direct sur les inscriptions');
select function_privs_are('platform', 'save_event', array['uuid', 'text', 'date', 'time without time zone', 'text', 'text', 'boolean', 'text'],
  'anon', array[]::text[], 'anon : save_event interdite');
select function_privs_are('platform', 'delete_event', array['uuid'], 'anon', array[]::text[], 'anon : delete_event interdite');
select function_privs_are('platform', 'set_registration', array['uuid', 'boolean'], 'anon', array[]::text[], 'anon : set_registration interdite');
select function_privs_are('platform', 'set_registration', array['uuid', 'boolean'], 'service_role', array[]::text[], 'service_role : set_registration interdite');
select is(
  (select array_agg(p.proname::text order by p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'platform' and p.proname in ('save_event', 'delete_event', 'set_registration')
      and p.prosecdef and p.proconfig = array['search_path=""']),
  array['delete_event', 'save_event', 'set_registration'], 'fonctions des événements : security definer, search_path vide');

-- -----------------------------------------------------------------------------
-- 2. Lecture : chacun son CSE
-- -----------------------------------------------------------------------------
select tests.login_as('a.m2');
select set_eq('select title from platform.events', array['Repas du CSE a'], 'membre du CSE A : voit les événements de son CSE seulement');
select is((select count(*)::int from platform.event_registrations), 0, 'membre non inscrit : ne voit pas les inscriptions des autres');
select tests.logout();

select tests.login_as('a.m1');
select set_eq('select user_id from platform.event_registrations', array[tests.id('a.m1')], 'membre inscrit : voit sa propre inscription seulement');
select tests.logout();

select tests.login_as('a.admin');
select set_eq('select user_id from platform.event_registrations', array[tests.id('a.m1')], 'admin du CSE A : voit les inscrits de son CSE');
select is((select count(*)::int from platform.event_registrations where org_id = tests.id('b.org')), 0, 'admin du CSE A : rien du CSE B');
select tests.logout();

select tests.login_as('super');
select is((select count(*)::int from platform.events), 2, 'super-admin : voit les événements des CSE');
select is((select count(*)::int from platform.event_registrations), 0, 'super-admin : aucune liste d''inscrits');
select tests.logout();

select tests.login_as('nobody');
select is((select count(*)::int from platform.events), 0, 'compte sans CSE : aucun événement');
select tests.logout();

select tests.login_anon();
select throws_ok('select count(*) from platform.events', '42501', null, 'visiteur non connecté : événements inaccessibles');
select tests.logout();

-- -----------------------------------------------------------------------------
-- 3. Créer, modifier, supprimer : admin de son CSE seulement
-- -----------------------------------------------------------------------------
select is(tests.en_tant_que('a.m1', format($$select platform.save_event(null, 'Pirate', %L, '19:00', 'Ici', null, true, null)$$, tests.jour(5)))->>'code',
  '42501', 'membre : création refusée');
select is(tests.en_tant_que('super', format($$select platform.save_event(null, 'Pirate', %L, '19:00', 'Ici', null, true, null)$$, tests.jour(5)))->>'code',
  '42501', 'super-admin sans CSE : création refusée');
select is(tests.en_tant_que('a.m1', format($$select platform.delete_event(%L)$$, tests.id('a.event')))->>'code',
  '42501', 'membre : suppression refusée');

-- Création par l'admin A : date et heure de Paris, texte nettoyé.
create table tests.cree as
  select tests.en_tant_que('a.admin', format($$select platform.save_event(null, '  Soirée de Noël ', %L, '19:30', ' Salle des fêtes ', E'  Tenue correcte.\r\nVenez nombreux !  ', false, null)$$, tests.jour(20))) as r;
select ok((select r ? 'id' from tests.cree), 'admin A : événement créé');
select is(tests.titre(((select r from tests.cree)->>'id')::uuid), 'Soirée de Noël', 'titre nettoyé');
select is((select description from platform.events where id = ((select r from tests.cree)->>'id')::uuid), E'Tenue correcte.\nVenez nombreux !',
  'description nettoyée (saut de ligne gardé)');
select is((select to_char(starts_at at time zone 'Europe/Paris', 'HH24:MI') from platform.events where id = ((select r from tests.cree)->>'id')::uuid), '19:30',
  'heure enregistrée à l''heure de Paris');
select is((select org_id from platform.events where id = ((select r from tests.cree)->>'id')::uuid), tests.id('a.org'), 'événement rattaché au CSE A');
select is((select count(*)::int from platform.audit_log where org_id = tests.id('a.org') and action = 'create_event'), 1, 'journal : création');

-- Refus : date passée, champs vides ou trop longs, image d'un autre CSE.
select is(tests.en_tant_que('a.admin', format($$select platform.save_event(null, 'Hier', %L, '12:00', 'Ici', null, false, null)$$, tests.jour(-1)))->>'erreur',
  'La date de l''événement est déjà passée.', 'création dans le passé : refusée');
select is(tests.en_tant_que('a.admin', format($$select platform.save_event(null, '  ', %L, '12:00', 'Ici', null, false, null)$$, tests.jour(3)))->>'erreur',
  'Donnez un titre à l''événement.', 'titre vide : refusé');
select is(tests.en_tant_que('a.admin', format($$select platform.save_event(null, 'Repas', %L, '12:00', '', null, false, null)$$, tests.jour(3)))->>'erreur',
  'Indiquez le lieu de l''événement.', 'lieu vide : refusé');
select is(tests.en_tant_que('a.admin', format($$select platform.save_event(null, %L, %L, '12:00', 'Ici', null, false, null)$$, repeat('x', 121), tests.jour(3)))->>'erreur',
  'Le titre ne doit pas dépasser 120 caractères.', 'titre trop long : refusé');
select is(tests.en_tant_que('a.admin', format($$select platform.save_event(null, 'Repas', null, '12:00', 'Ici', null, false, null)$$))->>'erreur',
  'Indiquez la date et l''heure de l''événement.', 'date manquante : refusée');
select is(tests.en_tant_que('a.admin', format($$select platform.save_event(null, 'Repas', %L, '12:00', 'Ici', null, false, %L)$$,
    tests.jour(3), tests.id('b.org')::text || '/' || gen_random_uuid()::text || '.jpg'))->>'erreur',
  'Image invalide.', 'image rangée dans le dossier d''un autre CSE : refusée');
select is(tests.en_tant_que('a.admin', format($$select platform.save_event(null, 'Repas', %L, '12:00', 'Ici', null, false, %L)$$,
    tests.jour(3), tests.id('a.org')::text || '/../x.jpg'))->>'erreur',
  'Image invalide.', 'chemin d''image fantaisiste : refusé');

-- Modification : image ajoutée puis remplacée (l'ancienne est renvoyée).
create table tests.images as select tests.id('a.org')::text || '/' || gen_random_uuid()::text || '.webp' as i1,
                                    tests.id('a.org')::text || '/' || gen_random_uuid()::text || '.jpg' as i2;
select is(tests.en_tant_que('a.admin', format($$select platform.save_event(%L, 'Repas de printemps', %L, '12:15', 'Cantine', null, true, %L)$$,
    tests.id('a.event'), tests.jour(30), (select i1 from tests.images)))->>'old_image_path',
  null, 'modification : image ajoutée (pas d''ancienne image)');
select is(tests.titre(tests.id('a.event')), 'Repas de printemps', 'événement A modifié');
select is(tests.en_tant_que('a.admin', format($$select platform.save_event(%L, 'Repas de printemps', %L, '12:15', 'Cantine', null, true, %L)$$,
    tests.id('a.event'), tests.jour(30), (select i2 from tests.images)))->>'old_image_path',
  (select i1 from tests.images), 'remplacement : l''ancienne image est renvoyée pour suppression');
select is(tests.inscrits(tests.id('a.event')), 1, 'modification : les inscriptions restent');
select is(tests.en_tant_que('a.admin', format($$select platform.save_event(%L, 'Pirate', %L, '12:00', 'Ici', null, true, null)$$,
    tests.id('b.event'), tests.jour(3)))->>'erreur',
  'Événement introuvable.', 'admin A : ne modifie pas un événement du CSE B');
select is(tests.titre(tests.id('b.event')), 'Repas du CSE b', 'événement B intact');

-- -----------------------------------------------------------------------------
-- 4. Inscriptions
-- -----------------------------------------------------------------------------
select is(tests.en_tant_que('a.m2', format($$select platform.set_registration(%L, true)$$, tests.id('a.event')))->>'registered',
  'true', 'membre A : s''inscrit (inscriptions ouvertes)');
select is(tests.en_tant_que('a.m2', format($$select platform.set_registration(%L, true)$$, tests.id('a.event')))->>'registered',
  'true', 'deuxième inscription : sans erreur, sans doublon');
select is(tests.inscrits(tests.id('a.event')), 2, 'deux inscrits à l''événement A');
select is(tests.en_tant_que('a.m2', format($$select platform.set_registration(%L, true)$$, tests.id('b.event')))->>'erreur',
  'Événement introuvable.', 'membre A : ne s''inscrit pas à un événement du CSE B');
select is(tests.inscrits(tests.id('b.event')), 1, 'événement B : inscrits inchangés');
select is(tests.en_tant_que('nobody', format($$select platform.set_registration(%L, true)$$, tests.id('a.event')))->>'code',
  '42501', 'compte sans CSE : inscription refusée');
select is(tests.en_tant_que('super', format($$select platform.set_registration(%L, true)$$, tests.id('a.event')))->>'code',
  '42501', 'super-admin sans CSE : inscription refusée');

-- Inscriptions fermées : plus d'inscription, désinscription possible.
select is(tests.en_tant_que('a.m1', format($$select platform.set_registration(%L, true)$$, ((select r from tests.cree)->>'id')))->>'erreur',
  'Les inscriptions à cet événement sont fermées.', 'inscriptions fermées : refusée');
select is(tests.en_tant_que('a.admin', format($$select platform.save_event(%L, 'Repas de printemps', %L, '12:15', 'Cantine', null, false, %L)$$,
    tests.id('a.event'), tests.jour(30), (select i2 from tests.images)))->>'id',
  tests.id('a.event')::text, 'admin A : ferme les inscriptions');
select is(tests.inscrits(tests.id('a.event')), 2, 'fermeture : les inscrits restent');
select is(tests.en_tant_que('a.m2', format($$select platform.set_registration(%L, false)$$, tests.id('a.event')))->>'registered',
  'false', 'inscriptions fermées : désinscription possible');
select is(tests.inscrits(tests.id('a.event')), 1, 'un inscrit de moins');

-- Événement commencé : ni inscription ni désinscription.
update platform.events set starts_at = now() - interval '1 hour', registrations_open = true where id = tests.id('a.event');
select is(tests.en_tant_que('a.m2', format($$select platform.set_registration(%L, true)$$, tests.id('a.event')))->>'erreur',
  'L''événement a déjà commencé.', 'événement commencé : inscription refusée');
select is(tests.en_tant_que('a.m1', format($$select platform.set_registration(%L, false)$$, tests.id('a.event')))->>'erreur',
  'L''événement a déjà commencé.', 'événement commencé : désinscription refusée');

-- Membre retiré : son inscription disparaît.
delete from platform.memberships where user_id = tests.id('b.m1');
select is(tests.inscrits(tests.id('b.event')), 0, 'membre retiré du CSE : inscription supprimée');

-- -----------------------------------------------------------------------------
-- 5. Suppression
-- -----------------------------------------------------------------------------
select is(tests.en_tant_que('a.admin', format($$select platform.delete_event(%L)$$, tests.id('b.event')))->>'erreur',
  'Événement introuvable.', 'admin A : ne supprime pas un événement du CSE B');
select is(tests.en_tant_que('a.admin', format($$select platform.delete_event(%L)$$, tests.id('a.event')))->>'image_path',
  (select i2 from tests.images), 'admin A : supprime (l''image est renvoyée pour suppression)');
select is(tests.titre(tests.id('a.event')), null, 'événement A supprimé');
select is(tests.inscrits(tests.id('a.event')), 0, 'ses inscriptions aussi');
select is((select count(*)::int from platform.audit_log where org_id = tests.id('a.org') and action = 'delete_event'), 1, 'journal : suppression');
select is(tests.titre(tests.id('b.event')), 'Repas du CSE b', 'événement B toujours là');

-- -----------------------------------------------------------------------------
-- 6. Images (Storage) : bucket privé, un dossier par CSE
-- -----------------------------------------------------------------------------
select is((select public from storage.buckets where id = 'event-images'), false, 'bucket event-images : privé');
insert into storage.objects (bucket_id, name) values
  ('event-images', tests.id('a.org')::text || '/' || gen_random_uuid()::text || '.jpg'),
  ('event-images', tests.id('b.org')::text || '/' || gen_random_uuid()::text || '.jpg');

select tests.login_as('a.m1');
select is((select count(*)::int from storage.objects where bucket_id = 'event-images'), 1, 'membre A : voit les images de son CSE seulement');
select is((select count(*)::int from storage.objects where bucket_id = 'event-images' and name like tests.id('a.org')::text || '/%'), 1,
  'membre A : l''image visible est celle du CSE A');
select throws_ok(format($$insert into storage.objects (bucket_id, name) values ('event-images', %L)$$, tests.id('a.org')::text || '/x.jpg'),
  '42501', null, 'membre : dépôt d''image refusé');
select tests.logout();

select tests.login_as('a.admin');
select lives_ok(format($$insert into storage.objects (bucket_id, name) values ('event-images', %L)$$, tests.id('a.org')::text || '/admin.jpg'),
  'admin A : dépose une image dans le dossier de son CSE');
select throws_ok(format($$insert into storage.objects (bucket_id, name) values ('event-images', %L)$$, tests.id('b.org')::text || '/pirate.jpg'),
  '42501', null, 'admin A : dépôt dans le dossier du CSE B refusé');
select tests.logout();

select tests.login_as('nobody');
select is((select count(*)::int from storage.objects where bucket_id = 'event-images'), 0, 'compte sans CSE : aucune image');
select tests.logout();

select * from finish();
rollback;
