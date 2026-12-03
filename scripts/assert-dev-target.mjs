// Garde-fou : refuse toute écriture vers un projet Supabase qui n'est pas hub-dev.
// Usage : node scripts/assert-dev-target.mjs   (ou npm run db:check-dev)
import { assertDevTarget, loadEnvLocal } from "./lib/dev-guard.mjs";

loadEnvLocal();
assertDevTarget();
