// Captures d'écran des écrans clés, publiées en artefact par la CI (même quand les
// tests passent) : dossier playwright-captures/.
import type { Page } from "@playwright/test";

export async function capturer(page: Page, nom: string) {
  await page.screenshot({ path: `playwright-captures/${nom}.png`, fullPage: true });
}
