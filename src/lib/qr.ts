// QR code de l'affiche (T5d), produit côté serveur avec la bibliothèque « qr »
// (Paul Miller : aucune dépendance, maintenue ; choix justifié dans plan-t5d.md).
// La matrice est convertie en un seul chemin SVG, rendu par React : pas de HTML injecté.
import encodeQR from "qr";

/** Taille (en modules, marge comprise) et chemin SVG des modules noirs. */
export function qrSvg(texte: string, marge = 4): { taille: number; chemin: string } {
  // Marge blanche (« quiet zone ») comprise dans la matrice.
  const matrice = encodeQR(texte, "raw", { ecc: "medium", border: marge });
  const n = matrice.length;
  const morceaux: string[] = [];
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (!matrice[y][x]) continue;
      // Suite de modules noirs sur la ligne : un seul rectangle.
      let l = 1;
      while (x + l < n && matrice[y][x + l]) l++;
      morceaux.push(`M${x} ${y}h${l}v1h-${l}z`);
      x += l - 1;
    }
  }
  return { taille: n, chemin: morceaux.join("") };
}
