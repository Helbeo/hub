-- =============================================================================
-- JARGO — Migration 13 : dictionnaire complet des essais. Les mots ajoutés sont
-- acceptés comme essais mais ne sont jamais tirés comme mot du jour ; la liste des
-- mots du jour possibles (369 mots courants, migration 12) n'a pas changé.
-- Tout se passe dans une transaction annulée à la fin : la base reste propre.
-- =============================================================================
begin;
\ir fixtures/platform.psql
select no_plan();

insert into platform.org_modules (org_id, module) values (tests.id('a.org'), 'jargo');

create function tests.jouer(p_word text) returns text
language plpgsql as $$
begin
  return jargo.submit_guess(p_word)->>'status';
exception when others then
  return 'erreur : ' || sqlerrm;
end $$;
grant execute on all functions in schema tests to anon, authenticated;

-- Dictionnaire
select is((select count(*)::int from jargo_private.words), 5891, 'dictionnaire : 5 891 mots acceptés comme essais');
select is((select count(*)::int from jargo_private.words where is_solution), 369,
  'mots du jour possibles : les 369 mots courants de la migration 12, inchangés');
select is((select count(*)::int from jargo_private.words where word !~ '^[A-Z]{5}$'), 0,
  'dictionnaire : 5 lettres majuscules sans accents');
select is((select is_solution from jargo_private.words where word = 'ABOIE'), false,
  'mot ajouté (ABOIE) : essai seulement, jamais mot du jour');
select is((select is_solution from jargo_private.words where word = 'ARBRE'), true,
  'mot courant de départ (ARBRE) : reste un mot du jour possible');

-- Un mot ajouté est accepté comme essai ; un mot inconnu reste refusé.
insert into jargo_private.puzzles (org_id, day, solution)
  values (tests.id('a.org'), (now() at time zone 'Europe/Paris')::date, 'ARBRE');
select tests.login_as('a.m1');
select is(tests.jouer('XYZZY'), 'erreur : Mot inconnu.', 'mot inconnu : toujours refusé');
select is(tests.jouer('aboie'), 'en_cours', 'mot ajouté par la migration 13 : accepté comme essai');
select is(tests.jouer('arbre'), 'gagnee', 'mot du jour trouvé');
select tests.logout();

select * from finish();
rollback;
