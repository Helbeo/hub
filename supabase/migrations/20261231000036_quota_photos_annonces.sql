-- =============================================================================
-- Migration 36 — Petites annonces : quota de dépôt des photos (pentest du 13/12/2026)
--
-- Constat : un membre peut déposer des photos directement par l'API Storage (avec sa
-- session et la clé publique), sans passer par l'application. Rien ne limitait le
-- nombre de fichiers : des milliers de photos orphelines (5 Mo chacune) pouvaient
-- remplir l'espace de stockage du projet. La publication d'une annonce reste limitée
-- (8 photos, 20 annonces par 24 h : save_listing) ; seul le dépôt ne l'était pas.
--
-- Correctif : au plus 60 photos déposées par membre en 24 heures glissantes (soit plus
-- de 7 annonces complètes par jour, retouches comprises), dans son dossier
-- <org_id>/<user_id>/. Le compte est fait par une fonction d'aide RLS security definer :
-- une politique de storage.objects ne peut pas relire storage.objects elle-même
-- (« infinite recursion detected in policy »). Aucun autre changement : mêmes
-- conditions de dossier, de CSE et de module.
-- =============================================================================

create function platform_private.annonces_photos_quota_ok()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
     and (select count(*)
            from storage.objects o
           where o.bucket_id = 'annonces-photos'
             and o.name like platform_private.current_org_id()::text || '/' || auth.uid()::text || '/%'
             and o.created_at > now() - interval '24 hours') < 60
$$;

comment on function platform_private.annonces_photos_quota_ok() is
  'Aide RLS (migration 36) : vrai si le membre a déposé moins de 60 photos d''annonces en 24 h dans son dossier.';

revoke execute on function platform_private.annonces_photos_quota_ok() from public, anon, service_role;
grant execute on function platform_private.annonces_photos_quota_ok() to authenticated;

drop policy if exists annonces_photos_insert on storage.objects;

create policy annonces_photos_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'annonces-photos'
    and cardinality(storage.foldername(name)) = 2
    and (storage.foldername(name))[1] = (select platform_private.current_org_id())::text
    and (storage.foldername(name))[2] = (select auth.uid())::text
    and (select platform_private.module_enabled('annonces'))
    and (select platform_private.annonces_photos_quota_ok())
  );

comment on policy annonces_photos_insert on storage.objects is
  'Membre : dépôt dans son dossier <org_id>/<user_id>/, module actif, 60 photos au plus par 24 h (migration 36).';
