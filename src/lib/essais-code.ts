// Limite des codes de connexion et des liens faux (audit de sécurité du 13/12/2026).
// Le code à 6 chiffres et le lien sont vérifiés par le serveur auprès de Supabase Auth,
// qui ne voit que l'IP du serveur : sa propre limite est partagée par tous les visiteurs
// (un inconnu pourrait bloquer la connexion de tout le monde) et ne plafonne pas les
// essais sur une même adresse. Ici, avant tout appel à Supabase :
//   • au plus CODE_ECHECS_PAR_IP échecs par heure pour une même IP (empreinte HMAC) ;
//   • au plus CODE_ECHECS_PAR_EMAIL échecs par heure pour une même adresse (empreinte HMAC).
// Seuls les échecs comptent (record_join_attempt après un refus) ; la lecture
// (count_join_attempts, migration 35) n'enregistre rien. Doute (clé absente, base
// injoignable) : essai refusé, comme l'étape 1 qui n'envoie alors aucun e-mail.
import "server-only";
import { headers } from "next/headers";
import { clientIp, empreintesEchecsCode, essaiCodePermis } from "@/lib/adhesion";
import { countJoinAttempts, recordJoinAttempt } from "@/lib/supabase/admin";

async function empreintes(email: string | null) {
  const secret = process.env.JOIN_ATTEMPT_SECRET ?? "";
  if (!secret) return null;
  const h = await headers();
  return empreintesEchecsCode(clientIp((n) => h.get(n)), email, secret);
}

/** Vrai si un nouvel essai (code ou lien) est permis sur ce CSE (« admin » pour la plateforme). */
export async function essaiPermis(subdomain: string, email: string | null): Promise<boolean> {
  try {
    const e = await empreintes(email);
    if (!e) {
      console.error("Connexion : JOIN_ATTEMPT_SECRET absente, essai refusé.");
      return false;
    }
    const [ip, mail] = await Promise.all([
      countJoinAttempts(e.ip, subdomain),
      e.email ? countJoinAttempts(e.email, subdomain) : Promise.resolve(null),
    ]);
    return essaiCodePermis({ ip, email: mail });
  } catch (err) {
    console.error(`Connexion, compteur d'essais : ${err instanceof Error ? err.message : "erreur"}`);
    return false;
  }
}

/** Enregistre un échec (code faux ou expiré, lien invalide). Sans adresse ni IP en clair. */
export async function noterEchec(subdomain: string, email: string | null): Promise<void> {
  try {
    const e = await empreintes(email);
    if (!e) return;
    await Promise.all([recordJoinAttempt(e.ip, subdomain), e.email ? recordJoinAttempt(e.email, subdomain) : null]);
  } catch (err) {
    console.error(`Connexion, compteur d'essais : ${err instanceof Error ? err.message : "erreur"}`);
  }
}
