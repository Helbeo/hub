// Tests de bout en bout dans un vrai navigateur, au format téléphone (repris de Kollex).
// Cible : la base locale jetable UNIQUEMENT (SUPABASE_ENV=local), jamais hub-dev
// ni la prod (vérifié par global-setup).
// Lancement : npm run test:e2e  (construit l'application puis la sert sur le port 3100).
import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;
// Domaine racine du serveur de test : les CSE y sont servis sur <cse>.localhost:3100
// (Chromium envoie *.localhost vers la machine locale). La vérification manuelle,
// elle, se fait sur demo-a.localhost:3000 (npm run dev).
export const ROOT_DOMAIN = `localhost:${PORT}`;

export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    ...devices["iPhone 13"],
    browserName: "chromium",
    locale: "fr-FR",
    timezoneId: "Europe/Paris",
    trace: "off",
  },
  webServer: {
    command: `npx next build && npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/manifest.webmanifest`,
    timeout: 300_000,
    reuseExistingServer: false,
    // Prioritaire sur .env.local (Next.js ne remplace pas une variable déjà définie).
    env: {
      ...Object.fromEntries(Object.entries(process.env).filter((e): e is [string, string] => e[1] !== undefined)),
      ROOT_DOMAIN,
    },
  },
});
