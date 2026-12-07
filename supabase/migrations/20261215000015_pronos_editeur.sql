-- =============================================================================
-- HUB — PRONOS P6 — Migration 15 : fonctions Éditeur du catalogue (matchs)
-- -----------------------------------------------------------------------------
-- Plan et décisions : docs/phases/plan-p6.md.
--
-- Qui : les super-admins (platform_private.is_platform_admin), qui jouent le rôle
-- d'Éditeur. Le catalogue est commun à tous les CSE (pas d'org_id) : un admin de CSE
-- n'y écrit jamais. En attendant l'API sportive, c'est la saisie manuelle des
-- résultats ; elle restera la correction manuelle de secours ensuite.
--
-- Ce que l'Éditeur fait sur un match :
--   1. pronos.set_match_result : statut (prevu, en_cours, termine, reporte, annule)
--      et score du TEMPS RÉGLEMENTAIRE (décision P1) ; corrigeable après coup.
--   2. pronos.set_match_kickoff : déplacer le coup d'envoi, tant qu'il n'est pas passé
--      (un match reporté redevient « prevu » à sa nouvelle date).
--   3. pronos.set_match_teams : compléter l'affiche d'une phase finale.
--
-- Garde-fous (recommandations P6 soumises à Lucas le 07/12/2026) :
--   • coup d'envoi passé = pronos verrouillés pour toujours : la date ne bouge plus,
--     même si le match est reporté (sinon des pronos déjà révélés redeviendraient
--     modifiables) ;
--   • « en cours » ou « terminé » seulement après le coup d'envoi, avec une affiche
--     complète (terminer un match plus tôt révélerait les pronos avant l'heure) ;
--   • une équipe déjà connue ne change plus dès qu'un prono existe sur le match, dans
--     n'importe quel CSE, ou qu'une question « Qui se qualifie ? » porte sur lui (ses
--     réponses proposées sont les noms des deux équipes). Compléter un côté inconnu
--     reste possible.
--
-- Les recalculs suivent seuls : triggers de P2 (matches_enqueue → file de recalcul,
-- matches_persist_reveal → révélation figée) et de P3 (clôture de « Qui se
-- qualifie ? » qui suit le coup d'envoi). Chaque action est journalisée dans
-- platform.audit_log, sans CSE (org_id null = action plateforme), actions pronos_*.
-- Vérifié par supabase/tests/63_pronos_editeur.test.sql.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Contrôles communs (internes)
-- -----------------------------------------------------------------------------
-- Refuse tout appelant qui n'est pas super-admin.
create function pronos_private.editor_check()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not coalesce(platform_private.is_platform_admin(), false) then
    raise exception 'Action réservée à l''Éditeur.' using errcode = 'insufficient_privilege';
  end if;
end
$$;

-- Match verrouillé pour la mise à jour, ou « introuvable ».
create function pronos_private.editor_match(p_match uuid)
returns pronos.matches
language plpgsql
security definer
set search_path = ''
as $$
declare v_m pronos.matches%rowtype;
begin
  perform pronos_private.editor_check();
  select * into v_m from pronos.matches m where m.id = p_match for update;
  if not found then
    raise exception 'Match introuvable.';
  end if;
  return v_m;
end
$$;

-- -----------------------------------------------------------------------------
-- 2. Résultat et statut
-- -----------------------------------------------------------------------------
create function pronos.set_match_result(p_match uuid, p_status text, p_home smallint default null, p_away smallint default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_m pronos.matches%rowtype := pronos_private.editor_match(p_match);
begin
  if p_status is null or p_status not in ('prevu', 'en_cours', 'termine', 'reporte', 'annule') then
    raise exception 'Statut invalide.';
  end if;
  if (p_home is null) <> (p_away is null) then
    raise exception 'Score incomplet : il faut les deux équipes.';
  end if;
  if p_home is not null and (p_home not between 0 and 200 or p_away not between 0 and 200) then
    raise exception 'Score invalide.';
  end if;
  if p_status in ('prevu', 'reporte', 'annule') and p_home is not null then
    raise exception 'Pas de score pour un match prévu, reporté ou annulé.';
  end if;
  if p_status = 'termine' and p_home is null then
    raise exception 'Un match terminé a besoin de son score.';
  end if;
  if p_status in ('en_cours', 'termine') then
    if v_m.kickoff_at > now() then
      raise exception 'Le coup d''envoi n''est pas passé : le match ne peut pas être en cours ni terminé.';
    end if;
    if v_m.home_team_id is null or v_m.away_team_id is null then
      raise exception 'Affiche incomplète : renseignez d''abord les deux équipes.';
    end if;
  end if;

  update pronos.matches m
     set status = p_status, home_score = p_home, away_score = p_away, updated_at = now()
   where m.id = v_m.id
     and (m.status, m.home_score, m.away_score) is distinct from (p_status, p_home, p_away);

  perform platform_private.audit(null, 'pronos_set_match_result', jsonb_build_object(
    'match_id', v_m.id, 'status', p_status, 'home_score', p_home, 'away_score', p_away,
    'before', jsonb_build_object('status', v_m.status, 'home_score', v_m.home_score, 'away_score', v_m.away_score)));
end
$$;

comment on function pronos.set_match_result(uuid, text, smallint, smallint) is
  'Éditeur (super-admin) : statut et score du temps réglementaire d''un match du catalogue ; recalcul automatique.';

-- -----------------------------------------------------------------------------
-- 3. Coup d'envoi
-- -----------------------------------------------------------------------------
create function pronos.set_match_kickoff(p_match uuid, p_kickoff timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_m pronos.matches%rowtype := pronos_private.editor_match(p_match);
begin
  if v_m.kickoff_at <= now() then
    raise exception 'Coup d''envoi passé : les pronos restent verrouillés, la date ne change plus.';
  end if;
  if v_m.status not in ('prevu', 'reporte') then
    raise exception 'Match annulé : rétablissez-le d''abord (statut « prévu »).';
  end if;
  if p_kickoff is null or p_kickoff <= now() then
    raise exception 'Le nouveau coup d''envoi doit être dans le futur.';
  end if;

  update pronos.matches m
     set kickoff_at = p_kickoff, status = 'prevu', updated_at = now()
   where m.id = v_m.id;

  perform platform_private.audit(null, 'pronos_set_match_kickoff', jsonb_build_object(
    'match_id', v_m.id, 'kickoff_at', p_kickoff, 'before', v_m.kickoff_at, 'status_before', v_m.status));
end
$$;

comment on function pronos.set_match_kickoff(uuid, timestamptz) is
  'Éditeur (super-admin) : déplace le coup d''envoi d''un match pas encore commencé ; un match reporté redevient prévu.';

-- -----------------------------------------------------------------------------
-- 4. Affiche (phases finales)
-- -----------------------------------------------------------------------------
create function pronos.set_match_teams(p_match uuid, p_home uuid, p_away uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_m     pronos.matches%rowtype := pronos_private.editor_match(p_match);
  v_sport text;
begin
  if v_m.kickoff_at <= now() or v_m.status not in ('prevu', 'reporte') then
    raise exception 'Coup d''envoi passé ou match annulé : l''affiche ne change plus.';
  end if;
  select c.sport into v_sport from pronos.competitions c where c.id = v_m.competition_id;
  if (p_home is not null and not exists (select 1 from pronos.teams t where t.id = p_home and t.sport = v_sport))
     or (p_away is not null and not exists (select 1 from pronos.teams t where t.id = p_away and t.sport = v_sport)) then
    raise exception 'Équipe introuvable.';
  end if;
  if p_home = p_away then
    raise exception 'Choisissez deux équipes différentes.';
  end if;
  -- Une équipe déjà connue qui change (ou disparaît) : seulement si personne n'a
  -- encore pronostiqué ce match et qu'aucune « Qui se qualifie ? » ne porte sur lui.
  if (v_m.home_team_id is not null and p_home is distinct from v_m.home_team_id)
     or (v_m.away_team_id is not null and p_away is distinct from v_m.away_team_id) then
    if exists (select 1 from pronos.questions q where q.about_match_id = v_m.id) then
      raise exception 'Affiche figée : une question « Qui se qualifie ? » porte sur ce match.';
    end if;
    if exists (select 1 from pronos.predictions pr join pronos.questions q on q.id = pr.question_id
                where q.match_id = v_m.id) then
      raise exception 'Affiche figée : des pronos existent déjà sur ce match.';
    end if;
  end if;

  update pronos.matches m
     set home_team_id = p_home, away_team_id = p_away, updated_at = now()
   where m.id = v_m.id;

  perform platform_private.audit(null, 'pronos_set_match_teams', jsonb_build_object(
    'match_id', v_m.id, 'home_team_id', p_home, 'away_team_id', p_away,
    'before', jsonb_build_object('home_team_id', v_m.home_team_id, 'away_team_id', v_m.away_team_id)));
end
$$;

comment on function pronos.set_match_teams(uuid, uuid, uuid) is
  'Éditeur (super-admin) : complète l''affiche d''un match à venir ; une équipe connue ne change plus dès qu''un prono ou une « Qui se qualifie ? » existe.';

-- -----------------------------------------------------------------------------
-- 5. Droits
-- -----------------------------------------------------------------------------
revoke execute on function
  pronos_private.editor_check(),
  pronos_private.editor_match(uuid),
  pronos.set_match_result(uuid, text, smallint, smallint),
  pronos.set_match_kickoff(uuid, timestamptz),
  pronos.set_match_teams(uuid, uuid, uuid)
from public, anon, authenticated, service_role;

-- Fonctions Éditeur : appelables par un compte connecté, qui doit être super-admin
-- (vérifié dans chaque fonction). Exceptions voulues à l'alerte advisor 0029, listées
-- nommément dans plan-p6.md et contrôlées par 60_pronos.test.sql et 63_pronos_editeur.test.sql.
grant execute on function
  pronos.set_match_result(uuid, text, smallint, smallint),
  pronos.set_match_kickoff(uuid, timestamptz),
  pronos.set_match_teams(uuid, uuid, uuid)
to authenticated;
