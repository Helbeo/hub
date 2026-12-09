-- =============================================================================
-- HUB — Brique « Mes avantages » — Migration 26 : avantages, réductions, bons plans
-- -----------------------------------------------------------------------------
-- Demande de Lucas (09/12/2026) : une brique où l'admin du CSE publie les avantages
-- du CSE, les réductions et les bons plans, que les salariés consultent ; sur
-- l'accueil, dans une section séparée des jeux (« Vos applications »).
--
-- Module du catalogue (code « avantages ») : activé CSE par CSE comme PRONOS et
-- Jargo (platform.set_org_module, case « Avantages » de « Nouveau client »). Module
-- non activé ou suspendu : rien n'est lisible ni modifiable, même par l'admin.
--
--   • avantages.offers                 un avantage : titre, catégorie, description,
--                                      code promo, lien, date de fin (facultatifs)
--                                      (lecture : membres de leur CSE, module actif ;
--                                      super-admin tout)
--   • avantages.save_offer(…)          admin de son CSE, module actif : crée ou modifie ;
--                                      journalisé (create_offer / update_offer)
--   • avantages.delete_offer(uuid)     admin de son CSE, module actif : supprime ; journalisé
--
-- Isolation (CLAUDE.md) : org_id sur la table, RLS en double verrou (GRANT select
-- seul + politique), FK composite (created_by, org_id) vers un membre du MÊME CSE,
-- écritures uniquement par les fonctions security definer (search_path vide).
-- Aucun droit pour anon ; aucun droit direct pour service_role.
-- Schéma « avantages » exposé par l'API (comme pronos et jargo) : à ajouter à la
-- main sur hub-dev (Data API → Exposed schemas), voir docs/supabase-setup.md.
-- Pas de schéma privé : l'aide RLS réutilise platform_private.current_org_id() et
-- platform_private.module_enabled().
-- Aucun impact sur la future migration de Kollex (table propre au HUB).
-- Vérifié par supabase/tests/80_avantages.test.sql.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Catalogue des modules du socle
-- -----------------------------------------------------------------------------
insert into platform.modules (code, name) values ('avantages', 'Avantages');

-- -----------------------------------------------------------------------------
-- 2. Schéma
-- -----------------------------------------------------------------------------
create schema avantages;
comment on schema avantages is
  'Module « Mes avantages » : avantages, réductions et bons plans publiés par le CSE. Exposé par l''API ; GRANT explicites ; RLS sur toutes les tables.';

grant usage on schema avantages to authenticated, service_role;

alter default privileges for role postgres in schema avantages revoke all on tables from public, anon, authenticated;
alter default privileges for role postgres in schema avantages revoke all on sequences from public, anon, authenticated;
alter default privileges for role postgres in schema avantages revoke execute on functions from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. Avantages
-- -----------------------------------------------------------------------------
create table avantages.offers (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references platform.organizations (id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 120 and title = btrim(title)),
  -- Rubriques de la page : réductions, billetterie, loisirs et voyages, bons plans.
  category    text not null check (category in ('reduction', 'billetterie', 'loisirs', 'bon_plan')),
  description text check (description is null or (char_length(description) between 1 and 2000 and description = btrim(description))),
  promo_code  text check (promo_code is null or (char_length(promo_code) between 1 and 60 and promo_code = btrim(promo_code))),
  -- Lien vers l'offre : https seulement (ouvert dans un nouvel onglet).
  url         text check (url is null or (char_length(url) <= 500 and url ~ '^https://[^\s/?#]+\.[^\s]*$')),
  -- Dernier jour de validité (inclus, heure de Paris) ; null = sans fin.
  valid_until date,
  created_by  uuid,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (id, org_id),
  -- L'auteur est un membre de CE CSE ; s'il quitte le CSE, l'avantage reste.
  foreign key (created_by, org_id) references platform.memberships (user_id, org_id) on delete set null (created_by)
);

create index offers_org_idx on avantages.offers (org_id, category, created_at desc);
create index offers_created_by_idx on avantages.offers (created_by, org_id);

comment on table avantages.offers is
  'Avantages du CSE (réductions, billetterie, bons plans). Lus par les membres du CSE (module actif) ; '
  'écrits uniquement par save_offer et delete_offer.';

-- -----------------------------------------------------------------------------
-- 4. Créer, modifier, supprimer : admin de son CSE, module actif
-- -----------------------------------------------------------------------------
-- Créer ou modifier (p_id null = créer). Les textes sont nettoyés ; une valeur vide
-- devient null. Renvoie l'avantage.
create function avantages.save_offer(
  p_id uuid,
  p_title text,
  p_category text,
  p_description text,
  p_promo_code text,
  p_url text,
  p_valid_until date
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org         uuid := platform_private.current_org_id();
  v_title       text := btrim(coalesce(p_title, ''));
  v_category    text := btrim(coalesce(p_category, ''));
  v_description text := nullif(btrim(replace(coalesce(p_description, ''), E'\r\n', E'\n'), E' \t\n\r'), '');
  v_code        text := nullif(btrim(coalesce(p_promo_code, '')), '');
  v_url         text := nullif(btrim(coalesce(p_url, '')), '');
  o             avantages.offers;
begin
  if v_org is null or not platform_private.is_org_admin() then
    raise exception 'Action réservée aux admins du CSE.' using errcode = 'insufficient_privilege';
  end if;
  if not platform_private.module_enabled('avantages') then
    raise exception 'La brique « Mes avantages » n''est pas activée pour ce CSE.' using errcode = 'insufficient_privilege';
  end if;

  if v_title = '' then raise exception 'Donnez un titre à l''avantage.'; end if;
  if char_length(v_title) > 120 then raise exception 'Le titre ne doit pas dépasser 120 caractères.'; end if;
  if v_category not in ('reduction', 'billetterie', 'loisirs', 'bon_plan') then raise exception 'Choisissez une catégorie.'; end if;
  if char_length(v_description) > 2000 then raise exception 'La description ne doit pas dépasser 2000 caractères.'; end if;
  if char_length(v_code) > 60 then raise exception 'Le code promo ne doit pas dépasser 60 caractères.'; end if;
  if v_url is not null and (char_length(v_url) > 500 or v_url !~ '^https://[^\s/?#]+\.[^\s]*$') then
    raise exception 'Le lien doit être une adresse complète commençant par https://';
  end if;

  if p_id is null then
    if p_valid_until is not null and p_valid_until < (now() at time zone 'Europe/Paris')::date then
      raise exception 'La date de fin est déjà passée.';
    end if;
    insert into avantages.offers (org_id, title, category, description, promo_code, url, valid_until, created_by)
    values (v_org, v_title, v_category, v_description, v_code, v_url, p_valid_until, auth.uid())
    returning * into o;
    perform platform_private.audit(v_org, 'create_offer', jsonb_build_object('offer_id', o.id));
  else
    update avantages.offers x
       set title = v_title, category = v_category, description = v_description, promo_code = v_code,
           url = v_url, valid_until = p_valid_until, updated_at = now()
     where x.id = p_id and x.org_id = v_org
    returning * into o;
    if not found then
      raise exception 'Avantage introuvable.';
    end if;
    perform platform_private.audit(v_org, 'update_offer', jsonb_build_object('offer_id', o.id));
  end if;

  return jsonb_build_object('id', o.id);
end
$$;
comment on function avantages.save_offer(uuid, text, text, text, text, text, date) is
  'Admin du CSE (module actif) : crée ou modifie un avantage de son CSE ; journalisé.';

create function avantages.delete_offer(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid := platform_private.current_org_id();
  o     avantages.offers;
begin
  if v_org is null or not platform_private.is_org_admin() then
    raise exception 'Action réservée aux admins du CSE.' using errcode = 'insufficient_privilege';
  end if;
  if not platform_private.module_enabled('avantages') then
    raise exception 'La brique « Mes avantages » n''est pas activée pour ce CSE.' using errcode = 'insufficient_privilege';
  end if;
  delete from avantages.offers x where x.id = p_id and x.org_id = v_org returning * into o;
  if not found then
    raise exception 'Avantage introuvable.';
  end if;
  perform platform_private.audit(v_org, 'delete_offer', jsonb_build_object('offer_id', o.id, 'title', o.title));
  return jsonb_build_object('id', o.id);
end
$$;
comment on function avantages.delete_offer(uuid) is
  'Admin du CSE (module actif) : supprime un avantage de son CSE ; journalisé.';

-- -----------------------------------------------------------------------------
-- 5. Droits SQL (premier verrou)
-- -----------------------------------------------------------------------------
revoke all on all tables in schema avantages from public, anon, authenticated, service_role;
revoke execute on all functions in schema avantages from public, anon, authenticated, service_role;

grant select on avantages.offers to authenticated;
grant execute on function
  avantages.save_offer(uuid, text, text, text, text, text, date),
  avantages.delete_offer(uuid)
to authenticated;

-- -----------------------------------------------------------------------------
-- 6. Politique RLS (second verrou) : lecture seule, aucune politique d'écriture
-- -----------------------------------------------------------------------------
alter table avantages.offers enable row level security;

-- Membres du CSE dont le module est actif ; super-admin : tout (l'application filtre
-- en plus sur l'org_id du CSE résolu).
create policy offers_select on avantages.offers for select to authenticated
  using (
    (org_id = (select platform_private.current_org_id()) and (select platform_private.module_enabled('avantages')))
    or (select platform_private.is_platform_admin())
  );
