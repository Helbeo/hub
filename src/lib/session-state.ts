// État de la session d'après le compte et le CSE de l'adresse. Sans dépendance :
// testé seul (tests/unit/session-state.test.ts). La lecture est dans src/lib/session.ts.

export type Membership = {
  user_id: string;
  org_id: string;
  role: "member" | "admin";
  display_name: string;
};

/** CSE d'une adhésion, tel que lu sous RLS (null s'il est illisible). */
export type MembershipOrg = { name: string; subdomain: string };

export type SessionState =
  | { kind: "anonymous" }
  | { kind: "no-org" }
  // Pas le nom de l'autre CSE (T6d) : rien ne doit pouvoir l'afficher.
  | { kind: "wrong-org" }
  | { kind: "ok"; membership: Membership; org: MembershipOrg };

/**
 * - pas de compte connecté → anonymous ;
 * - compte sans adhésion, ou dont le CSE est illisible → no-org (message neutre) ;
 * - adhésion à un autre CSE que celui de l'adresse → wrong-org (sans dire lequel) ;
 * - sinon → ok.
 */
export function classifySession(input: {
  userId: string | null;
  membership: (Membership & { org: MembershipOrg | null }) | null;
  tenantSubdomain: string;
}): SessionState {
  if (!input.userId) return { kind: "anonymous" };
  const m = input.membership;
  if (!m || m.user_id !== input.userId || !m.org) return { kind: "no-org" };
  const { org, ...membership } = m;
  if (org.subdomain !== input.tenantSubdomain) return { kind: "wrong-org" };
  return { kind: "ok", membership, org };
}

/** Espace d'administration (T5c) : compte membre du CSE de l'adresse, avec le rôle admin. */
export function estAdminDuCse<S extends SessionState>(s: S | null | undefined): s is S & { kind: "ok"; membership: Membership & { role: "admin" } } {
  return s?.kind === "ok" && s.membership.role === "admin";
}
