// Arguments de « npm run module:dev -- <sous-domaine> <module> on|off » (T6a),
// vérifiés avant tout envoi : seules des valeurs de format sûr entrent dans la requête.

export const USAGE = "Usage : npm run module:dev -- <sous-domaine> <module> on|off   (ex. : npm run module:dev -- demo pronos on)";

/** { ok: true, subdomain, module, enabled } ou { ok: false, erreur }. */
export function parseModuleArgs(args) {
  if (args.length !== 3) return { ok: false, erreur: USAGE };
  const [sub, mod, etat] = args.map((a) => String(a).trim().toLowerCase());
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(sub)) return { ok: false, erreur: `Sous-domaine invalide : « ${args[0]} ».` };
  if (!/^[a-z][a-z0-9_]{1,30}$/.test(mod)) return { ok: false, erreur: `Module invalide : « ${args[1]} ».` };
  if (etat !== "on" && etat !== "off") return { ok: false, erreur: `État invalide : « ${args[2]} » (on ou off).` };
  return { ok: true, subdomain: sub, module: mod, enabled: etat === "on" };
}

/** Requête : appel de platform.set_org_module, puis l'état du module pour ce CSE. */
export function moduleSql({ subdomain, module, enabled }) {
  return `select platform.set_org_module('${subdomain}', '${module}', ${enabled}) as etat,
  (select json_build_object('enabled_at', om.enabled_at, 'disabled_at', om.disabled_at)
     from platform.org_modules om join platform.organizations o on o.id = om.org_id
    where o.subdomain = '${subdomain}' and om.module = '${module}') as ligne`;
}
