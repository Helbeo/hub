-- =============================================================================
-- HUB — PRONOS — Migration 14 : file de recalcul et suppression d'un CSE
-- -----------------------------------------------------------------------------
-- Défaut de la migration 10 trouvé en P4a : supprimer un CSE (ou un concours) dont un
-- concours a des participants échouait. La suppression des adhésions anonymise les
-- participants (user_id → null), ce qui met leur concours en file de recalcul alors
-- que ce concours est supprimé dans la même opération : violation de la clé étrangère
-- de pronos_private.recompute_queue.
-- Correctif : un concours n'est mis en file que s'il existe encore. S'il est supprimé
-- ensuite dans la même opération, sa ligne de file part avec lui (on delete cascade).
-- Vérifié par supabase/tests/61_pronos_points.test.sql (suppression d'un CSE).
-- =============================================================================
create or replace function pronos_private.enqueue_contest(p_contest uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into pronos_private.recompute_queue (contest_id)
  select c.id from pronos.contests c where c.id = p_contest
  on conflict (contest_id) do nothing
$$;

create or replace function pronos_private.matches_enqueue()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into pronos_private.recompute_queue (contest_id)
  select distinct q.contest_id from pronos.questions q
    join pronos.contests c on c.id = q.contest_id
   where q.match_id = new.id
  on conflict (contest_id) do nothing;
  return null;
end
$$;
