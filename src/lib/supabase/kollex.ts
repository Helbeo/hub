// Accès à la base de KOLLEX (projet Supabase séparé) avec SA clé secrète — SERVEUR UNIQUEMENT.
// Marqueur MODULE : check-client-bundle vérifie qu'il n'apparaît dans aucun fichier envoyé
// au navigateur, et que KOLLEX_SECRET_KEY n'est lue nulle part ailleurs.
//
// Deux usages (décisions de Lucas du 09/12/2026 et du 22/12/2026, exception nommée à la règle « Kollex en
// lecture seule » de CLAUDE.md) :
//   • créer, à la création d'un client avec la case Kollex ou quand le super-admin ouvre
//     Kollex à un client existant, le CSE dans Kollex (même
//     sous-domaine), sa « Collection de base » et son premier admin ;
//   • à la suppression d'un client dans le HUB, supprimer le CSE de même sous-domaine dans
//     Kollex, ses données (cascade de la base, comme `npm run demo:reset` de Kollex), les
//     comptes de ses membres (sauf un super-admin de Kollex) et ses images de tickets d'or.
// Même logique que `npm run org:create` de Kollex (scripts/create-org.mjs) :
//   • rien n'est modifié dans un CSE Kollex qui existe déjà (ni nom, ni domaines) ;
//   • le compte de l'admin est créé sans mot de passe (lien magique), adresse confirmée ;
//   • refus, AVANT toute écriture, si l'adresse appartient déjà à un autre CSE Kollex.
// Le client n'est pas exporté : aucun autre usage n'est possible sans modifier ce fichier.
import "server-only";
import { createClient } from "@supabase/supabase-js";
import { nomAfficheKollex, urlKollexValide, type DemandeKollex, type ResultatKollex, type SuppressionKollex } from "@/lib/kollex-regles";

const MODULE = "hub-kollex-serveur-uniquement";

function config() {
  const url = process.env.KOLLEX_SUPABASE_URL?.trim().replace(/\/$/, "");
  const cle = process.env.KOLLEX_SECRET_KEY?.trim();
  if (!url || !cle) return null;
  if (!urlKollexValide(url, process.env.NEXT_PUBLIC_SUPABASE_URL)) {
    console.warn(`${MODULE} : KOLLEX_SUPABASE_URL invalide ou identique à la base du HUB, création Kollex désactivée.`);
    return null;
  }
  return { url, cle };
}

/** Vrai si le HUB peut créer les CSE dans Kollex (variables présentes et valides). */
export function kollexConfigure(): boolean {
  return config() !== null;
}

function client(c: { url: string; cle: string }) {
  return createClient(c.url, c.cle, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
}

/** Crée (ou complète) le CSE dans Kollex. Ne lève jamais : renvoie un statut à afficher. */
export async function creerCseKollex(d: DemandeKollex): Promise<ResultatKollex> {
  const c = config();
  if (!c) return { statut: "non_configure" };
  const db = client(c);
  try {
    // 0. Compte de l'admin : existe-t-il, et appartient-il déjà à un autre CSE ?
    const { data: orgs, error: e0 } = await db.from("organizations").select("id").eq("subdomain", d.sousDomaine);
    if (e0) throw e0;
    let orgId: string | null = orgs?.[0]?.id ?? null;
    let userId: string | null = null;
    for (let page = 1; !userId; page++) {
      const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) throw error;
      userId = data.users.find((u) => u.email?.toLowerCase() === d.emailAdmin)?.id ?? null;
      if (data.users.length < 1000) break;
    }
    let profil: { org_id: string; role: string } | null = null;
    if (userId) {
      const { data, error } = await db.from("profiles").select("org_id, role").eq("id", userId).maybeSingle();
      if (error) throw error;
      profil = data;
    }
    if (profil && profil.org_id !== orgId) {
      return { statut: "erreur", erreur: `${d.emailAdmin} est déjà membre d'un autre CSE dans Kollex (un compte = un CSE). Rien n'a été créé dans Kollex.` };
    }

    // 1. CSE (gardé tel quel s'il existe)
    const cseExistait = orgId !== null;
    if (!orgId) {
      const { data, error } = await db.from("organizations")
        .insert({ name: d.nom, subdomain: d.sousDomaine, email_domains: d.domaines }).select("id").single();
      if (error) throw error;
      orgId = data.id as string;
    }

    // 2. Collection de base
    const { data: base, error: e2 } = await db.from("sets").select("id").eq("org_id", orgId).eq("is_base", true);
    if (e2) throw e2;
    if (!base?.length) {
      const { error } = await db.from("sets").insert({ org_id: orgId, name: "Collection de base", is_base: true });
      if (error) throw error;
    }

    // 3. Compte de l'admin (sans mot de passe : connexion par lien magique)
    const adminExistait = userId !== null;
    if (!userId) {
      const { data, error } = await db.auth.admin.createUser({ email: d.emailAdmin, email_confirm: true, app_metadata: { created_by: "hub_create_client" } });
      if (error) throw error;
      userId = data.user.id;
    }

    // 4. Profil admin dans ce CSE
    if (!profil) {
      const { error } = await db.from("profiles").insert({ id: userId, org_id: orgId, role: "admin", display_name: nomAfficheKollex(d.emailAdmin) });
      if (error) throw error;
    } else if (profil.role !== "admin") {
      const { error } = await db.from("profiles").update({ role: "admin" }).eq("id", userId).eq("org_id", orgId);
      if (error) throw error;
    }
    return { statut: "cree", cseExistait, adminExistait };
  } catch (e) {
    const detail = e && typeof e === "object" && "message" in e ? String((e as { message: unknown }).message) : String(e);
    console.warn(`${MODULE} : création Kollex refusée (${detail})`);
    return { statut: "erreur", erreur: "Kollex n'a pas répondu comme prévu : le CSE n'a pas pu y être créé. Réessayez dans un instant." };
  }
}

/**
 * Supprime le CSE de ce sous-domaine dans Kollex (après la suppression du client dans le HUB).
 * Ne lève jamais : renvoie un statut à afficher.
 */
export async function supprimerCseKollex(sousDomaine: string): Promise<SuppressionKollex> {
  const c = config();
  if (!c) return { statut: "non_configure" };
  const db = client(c);
  try {
    const { data: org, error: e0 } = await db.from("organizations").select("id").eq("subdomain", sousDomaine).maybeSingle();
    if (e0) throw e0;
    if (!org) return { statut: "absent" };
    const orgId = org.id as string;

    // Membres (avant la cascade) ; un super-admin de Kollex garde son compte.
    const { data: membres, error: e1 } = await db.from("profiles").select("id").eq("org_id", orgId);
    if (e1) throw e1;
    const { data: supers, error: e2 } = await db.from("platform_admins").select("user_id");
    if (e2) throw e2;
    const proteges = new Set((supers ?? []).map((s) => s.user_id as string));

    // Le CSE et toutes ses données (clés étrangères « on delete cascade »).
    const { error: e3 } = await db.from("organizations").delete().eq("id", orgId).eq("subdomain", sousDomaine);
    if (e3) throw e3;

    // Comptes des membres.
    let comptes = 0;
    for (const m of membres ?? []) {
      if (proteges.has(m.id as string)) continue;
      const { error } = await db.auth.admin.deleteUser(m.id as string);
      if (error) console.warn(`${MODULE} : compte Kollex non supprimé (${error.message})`);
      else comptes++;
    }

    // Images des tickets d'or du CSE (gold-tickets/<org_id>/…) : un échec laisse des fichiers privés orphelins.
    try {
      const stockage = db.storage.from("gold-tickets");
      for (;;) {
        const { data: fichiers, error } = await stockage.list(orgId, { limit: 100 });
        if (error) throw error;
        if (!fichiers?.length) break;
        const { error: e4 } = await stockage.remove(fichiers.map((f) => `${orgId}/${f.name}`));
        if (e4) throw e4;
      }
    } catch (e) {
      console.warn(`${MODULE} : images Kollex non supprimées (${e && typeof e === "object" && "message" in e ? String(e.message) : String(e)})`);
    }
    return { statut: "supprime", comptes };
  } catch (e) {
    const detail = e && typeof e === "object" && "message" in e ? String((e as { message: unknown }).message) : String(e);
    console.warn(`${MODULE} : suppression Kollex refusée (${detail})`);
    return { statut: "erreur" };
  }
}
