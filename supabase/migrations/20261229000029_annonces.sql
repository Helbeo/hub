-- =============================================================================
-- HUB — Petites annonces — Migration 29 : module ANNONCES
-- -----------------------------------------------------------------------------
-- Demande de Lucas (09/12/2026) : un espace de petites annonces où les membres du
-- CSE publient ce qu'ils vendent : annonce créée de toutes pièces, ou importée en
-- collant le lien d'une de leurs annonces (Leboncoin, Vinted ou autre ; la lecture
-- de la page se fait dans l'application, pas ici). Chacun gère ses annonces
-- (modifier, réservée, vendue, supprimer) et partage le lien d'une annonce ou de sa
-- « vitrine » (toutes ses annonces) avec ses collègues. Module du catalogue, activé
-- par CSE comme la Boîte à idées (migration 27). Plan : docs/phases/plan-annonces.md.
--
-- Règles (hypothèses, à confirmer par Lucas : plan-annonces.md) :
--   • une annonce : titre (3 à 100), description (4 000 au plus), prix en euros
--     (facultatif ; 0 = « à donner »), catégorie, lieu de remise et moyen de contact
--     facultatifs, lien de l'annonce d'origine (facultatif), 8 photos au plus ;
--   • visible de tous les membres du CSE (jamais d'un autre CSE, ni sans compte) ;
--   • seul son auteur la modifie et change son état (disponible, réservée, vendue) ;
--   • l'auteur la supprime ; un admin du CSE supprime n'importe quelle annonce de son
--     CSE (modération, journalisée) ;
--   • au plus 20 annonces publiées par membre sur 24 h (anti-envoi en rafale) ;
--   • départ d'un membre : ses annonces disparaissent (l'application retire ses photos).
--
-- Deux schémas :
--   • annonces (exposé par l'API) : la table listings et les fonctions appelées par
--     l'écran. AUCUN droit direct sur la table : lectures et écritures passent par les
--     fonctions security definer (search_path vide), qui filtrent sur le CSE de
--     l'appelant et sur le module actif.
--   • annonces_private (jamais exposé) : fonctions internes.
--
-- Photos : bucket Storage privé « annonces-photos », un dossier par CSE puis par membre
-- (<org_id>/<user_id>/<uuid>.<jpg|png|webp>). Lecture (URL signées) : membres du CSE,
-- module actif. Dépôt : le membre, dans SON dossier. Suppression : le membre dans son
-- dossier, un admin dans tout le dossier du CSE. Super-admins : lecture et suppression
-- (suppression d'un client, migration 25). Une annonce ne référence que des photos
-- déposées dans le dossier de son auteur (vérifié par save_listing).
--
-- Double verrou : 1. droits SQL : anon et service_role n'ont rien ; authenticated n'a que
-- EXECUTE sur les 5 fonctions de annonces ; 2. RLS activée sur la table sans aucune
-- politique (illisible même si un droit était donné par erreur) ; et chaque fonction
-- vérifie membre + CSE + module actif. FK composites (id, org_id) et (org_id, user_id)
-- vers les membres du MÊME CSE.
-- Fonctions appelées par l'API (authenticated) — exceptions voulues de l'advisor
-- « security definer function executable » (0029), listées dans plan-annonces.md et
-- contrôlées par supabase/tests/83_annonces.test.sql :
--   annonces.list_listings, annonces.get_listing, annonces.save_listing,
--   annonces.set_status, annonces.delete_listing.
-- Super-admin : aucun accès aux annonces (il n'est membre d'aucun CSE).
-- Aucune tâche pg_cron. Aucun impact sur la future migration de Kollex (tables
-- propres au HUB, rien ne touche organizations ni memberships).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Catalogue des modules du socle
-- -----------------------------------------------------------------------------
insert into platform.modules (code, name) values ('annonces', 'Petites annonces');

-- -----------------------------------------------------------------------------
-- 2. Schémas
-- -----------------------------------------------------------------------------
create schema annonces;
comment on schema annonces is
  'Module Petites annonces. Exposé par l''API ; aucun droit direct sur les tables ; fonctions security definer.';

create schema annonces_private;
comment on schema annonces_private is
  'Fonctions internes du module Petites annonces. Jamais exposé par l''API.';

grant usage on schema annonces to authenticated;

alter default privileges for role postgres in schema annonces revoke all on tables from public, anon, authenticated;
alter default privileges for role postgres in schema annonces revoke all on sequences from public, anon, authenticated;
alter default privileges for role postgres in schema annonces revoke execute on functions from public, anon, authenticated;
alter default privileges for role postgres in schema annonces_private revoke all on tables from public, anon, authenticated;
alter default privileges for role postgres in schema annonces_private revoke all on sequences from public, anon, authenticated;
alter default privileges for role postgres in schema annonces_private revoke execute on functions from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. Photos d'une annonce : liste valide (contrôle de la table et de save_listing)
--    8 au plus, sans doublon, toutes dans le dossier <org_id>/<user_id>/ de l'auteur.
-- -----------------------------------------------------------------------------
create function annonces_private.photos_ok(p_photos text[], p_org uuid, p_user uuid)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_photos is not null
     and cardinality(p_photos) <= 8
     and (select count(distinct x) from unnest(p_photos) x) = cardinality(p_photos)
     and not exists (
       select 1 from unnest(p_photos) x
        where x is null
           or x !~ ('^' || p_org::text || '/' || p_user::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$'))
$$;
comment on function annonces_private.photos_ok(text[], uuid, uuid) is
  'Interne : 8 photos au plus, sans doublon, toutes dans le dossier <org_id>/<user_id>/ de l''auteur.';

-- -----------------------------------------------------------------------------
-- 4. Annonces
-- -----------------------------------------------------------------------------
create table annonces.listings (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references platform.organizations (id) on delete cascade,
  -- Auteur, membre de CE CSE ; s'il quitte le CSE, ses annonces disparaissent.
  user_id     uuid not null,
  title       text not null check (char_length(title) between 3 and 100 and title = btrim(title)),
  description text check (description is null or (char_length(description) between 1 and 4000 and description = btrim(description))),
  -- Prix en centimes ; null = non indiqué ; 0 = à donner. 100 000 € au plus.
  price_cents integer check (price_cents is null or price_cents between 0 and 10000000),
  category    text not null default 'autre'
              check (category in ('maison', 'mode', 'enfants', 'multimedia', 'loisirs', 'vehicules', 'autre')),
  location    text check (location is null or (char_length(location) between 1 and 100 and location = btrim(location))),
  contact     text check (contact is null or (char_length(contact) between 1 and 200 and contact = btrim(contact))),
  -- Annonce d'origine (Leboncoin, Vinted…), affichée en lien.
  source_url  text check (source_url is null or (char_length(source_url) <= 500 and source_url ~ '^https?://[^[:space:]]+$')),
  photos      text[] not null default '{}',
  status      text not null default 'disponible' check (status in ('disponible', 'reserve', 'vendu')),
  status_at   timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (id, org_id),
  check (annonces_private.photos_ok(photos, org_id, user_id)),
  foreign key (org_id, user_id) references platform.memberships (org_id, user_id) on delete cascade
);

create index listings_org_created_idx on annonces.listings (org_id, created_at desc);
create index listings_user_idx on annonces.listings (org_id, user_id, created_at desc);

comment on table annonces.listings is
  'Petites annonces des membres d''un CSE. Aucun droit direct : lues et écrites par les fonctions de annonces.';

-- -----------------------------------------------------------------------------
-- 5. Fonctions internes
-- -----------------------------------------------------------------------------
-- Contrôle commun : membre d'un CSE qui a le module actif ; renvoie son CSE.
create function annonces_private.my_org()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_org uuid := platform_private.current_org_id();
begin
  if auth.uid() is null or v_org is null then
    raise exception 'Accès refusé.' using errcode = 'insufficient_privilege';
  end if;
  if not platform_private.module_enabled('annonces') then
    raise exception 'Module indisponible.' using errcode = 'insufficient_privilege';
  end if;
  return v_org;
end
$$;
comment on function annonces_private.my_org() is
  'CSE de l''appelant s''il est membre et que les Petites annonces y sont actives ; sinon erreur. Interne.';

-- Fiche d'une annonce telle que l'écran l'affiche (vendeur compris).
create function annonces_private.listing_json(l annonces.listings, p_user uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', l.id,
    'title', l.title,
    'description', l.description,
    'price_cents', l.price_cents,
    'category', l.category,
    'location', l.location,
    'contact', l.contact,
    'source_url', l.source_url,
    'photos', to_jsonb(l.photos),
    'status', l.status,
    'status_at', l.status_at,
    'created_at', l.created_at,
    'updated_at', l.updated_at,
    'seller_id', l.user_id,
    'seller', (select m.display_name from platform.memberships m where m.org_id = l.org_id and m.user_id = l.user_id),
    'mine', l.user_id = p_user)
$$;
comment on function annonces_private.listing_json(annonces.listings, uuid) is
  'Fiche d''une annonce (vendeur, ma propre annonce). Interne.';

-- -----------------------------------------------------------------------------
-- 6. Fonctions appelées par l'écran (authenticated)
-- -----------------------------------------------------------------------------
-- Annonces du CSE : sans p_seller, le mur (disponibles et réservées, 300 plus récentes) ;
-- avec p_seller, la vitrine d'un membre du CSE (toutes ses annonces, vendues comprises).
create function annonces.list_listings(p_seller uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_org  uuid := annonces_private.my_org();
  v_name text;
begin
  if p_seller is not null then
    select m.display_name into v_name from platform.memberships m where m.org_id = v_org and m.user_id = p_seller;
    if not found then
      raise exception 'Vitrine introuvable.';
    end if;
  end if;
  return jsonb_build_object(
    'is_admin', platform_private.is_org_admin(),
    'me', auth.uid(),
    'seller', case when p_seller is null then null else jsonb_build_object('id', p_seller, 'name', v_name) end,
    'listings', coalesce((
      select jsonb_agg(annonces_private.listing_json(l, auth.uid()) order by l.created_at desc)
        from (select x.* from annonces.listings x
               where x.org_id = v_org
                 and (case when p_seller is null then x.status in ('disponible', 'reserve') else x.user_id = p_seller end)
               order by x.created_at desc
               limit 300) l), '[]'::jsonb));
end
$$;
comment on function annonces.list_listings(uuid) is
  'Membre : annonces de son CSE (mur : disponibles et réservées) ou vitrine d''un membre du CSE (toutes ses annonces).';

-- Une annonce du CSE de l'appelant.
create function annonces.get_listing(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_org uuid := annonces_private.my_org();
  l     annonces.listings;
begin
  select * into l from annonces.listings x where x.id = p_id and x.org_id = v_org;
  if not found then
    raise exception 'Annonce introuvable.';
  end if;
  return annonces_private.listing_json(l, auth.uid()) || jsonb_build_object('is_admin', platform_private.is_org_admin());
end
$$;
comment on function annonces.get_listing(uuid) is
  'Membre : une annonce de son CSE, avec son vendeur ; is_admin pour l''écran.';

-- Publier (p_id null) ou modifier sa propre annonce. Renvoie l'annonce et les photos
-- qu'elle n'utilise plus (l'application les retire du bucket).
create function annonces.save_listing(
  p_id uuid,
  p_title text,
  p_description text,
  p_price_cents integer,
  p_category text,
  p_location text,
  p_contact text,
  p_source_url text,
  p_photos text[]
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org      uuid := annonces_private.my_org();
  v_title    text := regexp_replace(btrim(coalesce(p_title, '')), '[[:space:]]+', ' ', 'g');
  v_desc     text := nullif(btrim(replace(coalesce(p_description, ''), E'\r\n', E'\n'), E' \t\n\r'), '');
  v_location text := nullif(btrim(coalesce(p_location, '')), '');
  v_contact  text := nullif(btrim(coalesce(p_contact, '')), '');
  v_source   text := nullif(btrim(coalesce(p_source_url, '')), '');
  v_category text := coalesce(nullif(btrim(coalesce(p_category, '')), ''), 'autre');
  v_photos   text[] := coalesce(p_photos, '{}');
  v_old      text[] := '{}';
  l          annonces.listings;
begin
  if char_length(v_title) < 3 or char_length(v_title) > 100 then
    raise exception 'Le titre doit faire entre 3 et 100 caractères.';
  end if;
  if v_desc is not null and char_length(v_desc) > 4000 then
    raise exception 'La description ne doit pas dépasser 4 000 caractères.';
  end if;
  if p_price_cents is not null and (p_price_cents < 0 or p_price_cents > 10000000) then
    raise exception 'Le prix doit être compris entre 0 et 100 000 €.';
  end if;
  if v_category not in ('maison', 'mode', 'enfants', 'multimedia', 'loisirs', 'vehicules', 'autre') then
    raise exception 'Catégorie inconnue.';
  end if;
  if v_location is not null and char_length(v_location) > 100 then
    raise exception 'Le lieu ne doit pas dépasser 100 caractères.';
  end if;
  if v_contact is not null and char_length(v_contact) > 200 then
    raise exception 'Le contact ne doit pas dépasser 200 caractères.';
  end if;
  if v_source is not null and (char_length(v_source) > 500 or v_source !~ '^https?://[^[:space:]]+$') then
    raise exception 'Lien de l''annonce d''origine invalide.';
  end if;
  if cardinality(v_photos) > 8 then
    raise exception 'Huit photos au plus.';
  end if;
  if not annonces_private.photos_ok(v_photos, v_org, auth.uid()) then
    raise exception 'Photo invalide.';
  end if;
  -- Chaque photo a bien été déposée (dans le dossier de l'auteur : vérifié ci-dessus).
  if exists (select 1 from unnest(v_photos) x
              where not exists (select 1 from storage.objects o where o.bucket_id = 'annonces-photos' and o.name = x)) then
    raise exception 'Une photo est introuvable. Ajoutez-la à nouveau.';
  end if;

  if p_id is null then
    -- Verrou sur la ligne du membre : deux envois simultanés passent l'un après l'autre.
    perform 1 from platform.memberships m where m.org_id = v_org and m.user_id = auth.uid() for update;
    if (select count(*) from annonces.listings x
         where x.org_id = v_org and x.user_id = auth.uid() and x.created_at > now() - interval '24 hours') >= 20 then
      raise exception 'Vous avez déjà publié 20 annonces en 24 heures. Réessayez plus tard.';
    end if;
    insert into annonces.listings (org_id, user_id, title, description, price_cents, category, location, contact, source_url, photos)
    values (v_org, auth.uid(), v_title, v_desc, p_price_cents, v_category, v_location, v_contact, v_source, v_photos)
    returning * into l;
  else
    select * into l from annonces.listings x where x.id = p_id and x.org_id = v_org for update;
    if not found then
      raise exception 'Annonce introuvable.';
    end if;
    if l.user_id <> auth.uid() then
      raise exception 'Seul son auteur peut modifier cette annonce.' using errcode = 'insufficient_privilege';
    end if;
    v_old := l.photos;
    update annonces.listings x
       set title = v_title, description = v_desc, price_cents = p_price_cents, category = v_category,
           location = v_location, contact = v_contact, source_url = v_source, photos = v_photos, updated_at = now()
     where x.id = l.id and x.org_id = v_org
    returning * into l;
  end if;

  return jsonb_build_object(
    'id', l.id,
    'removed_photos', coalesce((select jsonb_agg(o) from unnest(v_old) o where o <> all (v_photos)), '[]'::jsonb));
end
$$;
comment on function annonces.save_listing(uuid, text, text, integer, text, text, text, text, text[]) is
  'Membre : publie une annonce (20 max sur 24 h) ou modifie la sienne ; photos de son dossier, déjà déposées.';

-- Changer l'état de sa propre annonce : disponible, réservée, vendue.
create function annonces.set_status(p_id uuid, p_status text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid := annonces_private.my_org();
  l     annonces.listings;
begin
  if p_status is null or p_status not in ('disponible', 'reserve', 'vendu') then
    raise exception 'État inconnu.';
  end if;
  select * into l from annonces.listings x where x.id = p_id and x.org_id = v_org for update;
  if not found then
    raise exception 'Annonce introuvable.';
  end if;
  if l.user_id <> auth.uid() then
    raise exception 'Seul son auteur peut changer l''état de cette annonce.' using errcode = 'insufficient_privilege';
  end if;
  update annonces.listings x
     set status = p_status,
         status_at = case when x.status <> p_status then now() else x.status_at end
   where x.id = l.id and x.org_id = v_org;
  return jsonb_build_object('id', l.id, 'status', p_status);
end
$$;
comment on function annonces.set_status(uuid, text) is
  'Auteur : état de son annonce (disponible, réservée, vendue).';

-- Supprimer une annonce : son auteur, ou un admin du CSE (modération, journalisée).
-- Renvoie ses photos, que l'application retire du bucket.
create function annonces.delete_listing(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org   uuid := annonces_private.my_org();
  v_admin boolean := platform_private.is_org_admin();
  l       annonces.listings;
begin
  select * into l from annonces.listings x where x.id = p_id and x.org_id = v_org for update;
  if not found then
    raise exception 'Annonce introuvable.';
  end if;
  if l.user_id <> auth.uid() and not v_admin then
    raise exception 'Seuls son auteur et les admins du CSE peuvent supprimer cette annonce.' using errcode = 'insufficient_privilege';
  end if;
  delete from annonces.listings x where x.id = l.id and x.org_id = v_org;
  if l.user_id <> auth.uid() then
    perform platform_private.audit(v_org, 'annonces_delete',
      jsonb_build_object('listing_id', l.id, 'title', l.title, 'seller_id', l.user_id));
  end if;
  return jsonb_build_object('id', l.id, 'deleted', true, 'mine', l.user_id = auth.uid(), 'photos', to_jsonb(l.photos));
end
$$;
comment on function annonces.delete_listing(uuid) is
  'Auteur, ou admin du CSE (modération, journalisée) : supprime une annonce ; renvoie ses photos.';

-- -----------------------------------------------------------------------------
-- 7. Droits SQL (premier verrou)
-- -----------------------------------------------------------------------------
revoke all on all tables in schema annonces, annonces_private from public, anon, authenticated, service_role;
revoke execute on all functions in schema annonces, annonces_private from public, anon, authenticated, service_role;

grant execute on function
  annonces.list_listings(uuid),
  annonces.get_listing(uuid),
  annonces.save_listing(uuid, text, text, integer, text, text, text, text, text[]),
  annonces.set_status(uuid, text),
  annonces.delete_listing(uuid)
to authenticated;

-- -----------------------------------------------------------------------------
-- 8. RLS (second verrou) : activée, aucune politique (aucun accès direct)
-- -----------------------------------------------------------------------------
alter table annonces.listings enable row level security;

-- -----------------------------------------------------------------------------
-- 9. Photos : bucket privé « annonces-photos », un dossier par CSE puis par membre
--    JPEG, PNG ou WebP, 5 Mo au plus. Aucune modification (une photo remplacée porte
--    un nouveau nom).
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('annonces-photos', 'annonces-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp']);

-- Lecture (URL signées) : membres du CSE, module actif.
create policy annonces_photos_select on storage.objects for select to authenticated
  using (
    bucket_id = 'annonces-photos'
    and (storage.foldername(name))[1] = (select platform_private.current_org_id())::text
    and (select platform_private.module_enabled('annonces'))
  );

-- Dépôt : le membre, dans son propre dossier, module actif.
create policy annonces_photos_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'annonces-photos'
    and cardinality(storage.foldername(name)) = 2
    and (storage.foldername(name))[1] = (select platform_private.current_org_id())::text
    and (storage.foldername(name))[2] = (select auth.uid())::text
    and (select platform_private.module_enabled('annonces'))
  );

-- Suppression : le membre dans son dossier ; un admin dans tout le dossier du CSE
-- (modération, départ d'un membre).
create policy annonces_photos_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'annonces-photos'
    and (storage.foldername(name))[1] = (select platform_private.current_org_id())::text
    and ((storage.foldername(name))[2] = (select auth.uid())::text or (select platform_private.is_org_admin()))
  );

-- Super-admins : suppression d'un client (migration 25) ; l'application vide son dossier.
create policy annonces_photos_platform_select on storage.objects for select to authenticated
  using (bucket_id = 'annonces-photos' and (select platform_private.is_platform_admin()));

create policy annonces_photos_platform_delete on storage.objects for delete to authenticated
  using (bucket_id = 'annonces-photos' and (select platform_private.is_platform_admin()));
