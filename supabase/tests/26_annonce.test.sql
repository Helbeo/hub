-- =============================================================================
-- Annonce du CSE (migration 21) : lecture par les membres de leur CSE seulement,
-- écriture par set_announcement (admin de son CSE), effacement, journal.
-- Tout se passe dans une transaction annulée à la fin : la base reste propre.
-- =============================================================================
begin;
\ir fixtures/platform.psql
select no_plan();

-- Appel de set_announcement en tant que p_user : réponse, ou {"erreur": message}.
create function tests.annonce(p_user text, p_message text) returns jsonb
language plpgsql as $$
declare r jsonb;
begin
  perform tests.login_as(p_user);
  begin
    r := platform.set_announcement(p_message);
  exception when others then
    r := jsonb_build_object('erreur', sqlerrm, 'code', sqlstate);
  end;
  perform tests.logout();
  return r;
end $$;

create function tests.message_de(p text) returns text
language sql stable as $$ select message from platform.announcements where org_id = tests.id(p || '.org') $$;

-- -----------------------------------------------------------------------------
-- 1. Droits (double verrou)
-- -----------------------------------------------------------------------------
select table_privs_are('platform', 'announcements', 'anon', array[]::text[], 'anon : aucun droit sur announcements');
select table_privs_are('platform', 'announcements', 'authenticated', array['SELECT'], 'authenticated : lecture seule');
select table_privs_are('platform', 'announcements', 'service_role', array[]::text[], 'service_role : aucun droit direct');
select function_privs_are('platform', 'set_announcement', array['text'], 'anon', array[]::text[], 'anon : set_announcement interdite');
select function_privs_are('platform', 'set_announcement', array['text'], 'authenticated', array['EXECUTE'], 'authenticated : set_announcement');
select function_privs_are('platform', 'set_announcement', array['text'], 'service_role', array[]::text[], 'service_role : set_announcement interdite');
select is(
  (select p.prosecdef and p.proconfig = array['search_path=""'] from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'platform' and p.proname = 'set_announcement'),
  true, 'set_announcement : security definer, search_path vide');

-- -----------------------------------------------------------------------------
-- 2. Lecture : chacun son CSE
-- -----------------------------------------------------------------------------
select tests.login_as('a.m1');
select set_eq('select message from platform.announcements', array['Annonce du CSE a'], 'membre du CSE A : lit l''annonce de son CSE seulement');
select tests.logout();

select tests.login_as('b.admin');
select set_eq('select message from platform.announcements', array['Annonce du CSE b'], 'admin du CSE B : lit l''annonce de son CSE seulement');
select tests.logout();

select tests.login_as('nobody');
select is((select count(*)::int from platform.announcements), 0, 'compte sans CSE : aucune annonce');
select tests.logout();

select tests.login_anon();
select throws_ok('select count(*) from platform.announcements', '42501', null, 'visiteur non connecté : annonces inaccessibles');
select tests.logout();

-- -----------------------------------------------------------------------------
-- 3. Écriture : admin de son CSE seulement
-- -----------------------------------------------------------------------------
select is(tests.annonce('a.m1', 'Pirate')->>'code', '42501', 'membre : publication refusée');
select is(tests.annonce('a.m1', '')->>'code', '42501', 'membre : effacement refusé');
select is(tests.annonce('super', 'Pirate')->>'code', '42501', 'super-admin sans CSE : refusé');
select is(tests.annonce('nobody', 'Pirate')->>'code', '42501', 'compte sans CSE : refusé');
select tests.login_anon();
select throws_ok($$select platform.set_announcement('Pirate')$$, '42501', null, 'visiteur : set_announcement refusée');
select tests.logout();
select is(tests.message_de('a'), 'Annonce du CSE a', 'après les refus : annonce du CSE A inchangée');

-- Publication : texte nettoyé (espaces autour, fins de ligne Windows), sauts de ligne gardés.
select is(tests.annonce('a.admin', E'  Fermeture du CSE le 24/12.\r\nBonnes fêtes !  ')->>'message',
  E'Fermeture du CSE le 24/12.\nBonnes fêtes !', 'admin A : publie (texte nettoyé, saut de ligne gardé)');
select is(tests.message_de('a'), E'Fermeture du CSE le 24/12.\nBonnes fêtes !', 'annonce du CSE A remplacée');
select is((select updated_by from platform.announcements where org_id = tests.id('a.org')), tests.id('a.admin'), 'auteur enregistré');
select is(tests.message_de('b'), 'Annonce du CSE b', 'annonce du CSE B intacte');
select is((select count(*)::int from platform.audit_log where org_id = tests.id('a.org') and action = 'set_announcement'), 1,
  'journal : publication enregistrée dans le CSE A');

-- Longueur : 500 caractères au plus.
select is(tests.annonce('a.admin', repeat('x', 500))->>'message', repeat('x', 500), '500 caractères : accepté');
select is(tests.annonce('a.admin', repeat('x', 501))->>'erreur', 'Le message ne doit pas dépasser 500 caractères.', '501 caractères : refusé');
select is(tests.message_de('a'), repeat('x', 500), 'refus : annonce inchangée');

-- Effacement : texte vide, blancs ou null.
select is(tests.annonce('a.admin', E'  \n  ')->'message', 'null'::jsonb, 'admin A : texte blanc = effacer');
select is(tests.message_de('a'), null, 'plus d''annonce pour le CSE A');
select is(tests.message_de('b'), 'Annonce du CSE b', 'annonce du CSE B toujours là');
select is((select count(*)::int from platform.audit_log where org_id = tests.id('a.org') and action = 'clear_announcement'), 1,
  'journal : effacement enregistré');
select is(tests.annonce('a.admin', null)->'message', 'null'::jsonb, 'effacer sans annonce : sans erreur');
select is((select count(*)::int from platform.audit_log where org_id = tests.id('a.org') and action = 'clear_announcement'), 1,
  'effacer sans annonce : rien de plus au journal');

-- Nouvelle publication après effacement.
select is(tests.annonce('a.admin', 'Retour du bandeau')->>'message', 'Retour du bandeau', 'admin A : republie');
select tests.login_as('a.m2');
select set_eq('select message from platform.announcements', array['Retour du bandeau'], 'membre du CSE A : lit la nouvelle annonce');
select tests.logout();

-- -----------------------------------------------------------------------------
-- 4. Auteur parti : le message reste, auteur vidé
-- -----------------------------------------------------------------------------
delete from platform.memberships where user_id = tests.id('b.admin');
select is(tests.message_de('b'), 'Annonce du CSE b', 'auteur retiré du CSE : l''annonce reste');
select is((select updated_by from platform.announcements where org_id = tests.id('b.org')), null, 'auteur retiré : auteur vidé');

select * from finish();
rollback;
