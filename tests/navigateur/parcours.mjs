// Parcours de l'appli dans un navigateur sans écran. L'IA est simulée : aucun appel payant.
// 1. Lancer le site en local :  npx -y http-server -p 8101 -c-1 -s .
// 2. Lancer le parcours (outil browser-automation de Claude Code) :
//    node <browser-automation>/browser.mjs http://127.0.0.1:8101/manifest.webmanifest --script tests/navigateur/parcours.mjs
// Les captures d'écran vont dans tests/sorties/ (ignoré par git). Le résultat liste chaque vérification : ok true/false.
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
const SORTIE = fileURLToPath(new URL("../sorties/", import.meta.url)); mkdirSync(SORTIE, { recursive: true });
const BASE = "http://127.0.0.1:8101/";

export default async function run(page) {
  // Sans comptes (config vide) ; l'IA répond par une estimation de repas fixe.
  await page.route("**/config.js", r => r.fulfill({ contentType: "text/javascript", body: "window.DV_CONFIG={}" }));
  await page.addInitScript(() => { window.claude = { use: async () => ({ json: async () => ({ aliments: [{ nom: "Œufs au plat", quantite: "2 œufs", kcal: 180, proteines: 12, glucides: 1, lipides: 14 }, { nom: "Pain complet", quantite: "2 tranches", kcal: 160, proteines: 7, glucides: 28, lipides: 2 }], total: 340, proteines: 19, glucides: 29, lipides: 16, remarque: "" }) }) }; });
  const erreurs = []; page.on("pageerror", e => erreurs.push(String(e)));
  await page.setViewportSize({ width: 400, height: 860 });
  const txt = async l => (await l.innerText()).replace(/[\s\u00a0\u202f]+/g, " "), R = {}, v = (nom, c, info) => { R[nom] = info === undefined ? !!c : { ok: !!c, info }; };

  // Données de départ, écrites avant que l'appli ne s'ouvre (sinon elle les écrase en partant).
  await page.goto(BASE + "manifest.webmanifest");
  await page.evaluate(() => {
    const k = d => { d = new Date(d); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
    const pds = {}; [[40, 81.2], [24, 80.9], [19, 80.8], [12, 80.9], [5, 80.7], [0, 80.8]].forEach(([b, x]) => pds[k(Date.now() - b * 864e5)] = x);
    const plan = { id: "nx", titre: "Sèche légère", calories: 2400, proteines: 150, glucides: 260, lipides: 75, repas: [{ nom: "Midi", kcal: 700, idees: ["a"] }], conseils: [], date: Date.now() };
    localStorage.clear(); localStorage.setItem("detente-vitesse-1", JSON.stringify({ mesInit: 2, vue: { sv: "nutri" }, nut: { p: { taille: 180, poids: 80.8, obj: "seche" }, plan, mes: [{ ...plan }], j: {}, pds, cible: 76 } }));
  });

  // Accueil : carte nutrition, ajout d'un nombre puis d'un repas estimé par l'IA.
  await page.goto(BASE); await page.waitForSelector(".nujour");
  await page.fill("#kcalH input[type=text]", "450"); await page.click("#kcalH button"); await page.waitForTimeout(300);
  v("accueil : ajout de 450 kcal", (await page.locator(".nujour .anneau").innerText()).includes("450"));
  await page.fill("#kcalH input[type=text]", "2 oeufs et du pain"); await page.click("#kcalH button"); await page.waitForSelector("[data-kc-ok]");
  await page.click("[data-kc-ok]"); await page.waitForTimeout(300);
  const acc = await page.locator(".nujour").innerText();
  v("accueil : repas estimé ajouté (790 kcal)", acc.includes("790"), acc.split("\n").slice(2, 4).join(" "));
  v("accueil : jauges protéines, glucides, lipides", acc.includes("19 / 150 g") && acc.includes("29 / 260 g") && acc.includes("16 / 75 g"));
  await page.locator(".nujour").screenshot({ path: SORTIE + "accueil-nutrition.png" });

  // Suivi nutrition : journal, repas récents, suppression, poids, conseil, rappels.
  await page.goto(BASE + "#suivi"); await page.waitForSelector(".jrn");
  v("suivi : journal avec 2 repas", await page.locator(".jrn li").count() === 2);
  await page.click(".recR button"); await page.waitForTimeout(300);
  v("suivi : repas récent rajouté (1 130 kcal)", (await txt(page.locator(".nj .anneau"))).includes("1 130"));
  await page.click("[data-rm-r]"); await page.waitForTimeout(300);
  v("suivi : repas retiré (680 kcal)", (await txt(page.locator(".nj .anneau"))).includes("680"));
  await page.screenshot({ path: SORTIE + "suivi-journal.png", fullPage: false });
  v("suivi : courbe de poids", await page.locator("#pdsG path").count() > 3);
  const conseil = await txt(page.locator(".conseilP")).catch(() => "");
  v("suivi : conseil de calories (−150)", conseil.includes("2 250"), conseil.slice(-90));
  await page.click("[data-ajust]"); await page.waitForTimeout(300);
  const cal = await page.evaluate(() => { const S = JSON.parse(localStorage.getItem("detente-vitesse-1")); return [S.nut.plan.calories, S.nut.mes[0].calories]; });
  v("suivi : plan ajusté à 2 250 kcal (et dans Mes plans)", cal[0] === 2250 && cal[1] === 2250);
  v("suivi : réglages des rappels nutrition", await page.locator("#rapN1").count() === 1 && await page.locator("[data-rapn]").count() === 2);
  await page.locator("#pdsG").scrollIntoViewIfNeeded(); await page.screenshot({ path: SORTIE + "suivi-poids.png" });

  // Exercice : l'athlète 3D s'affiche dans la fenêtre d'un mouvement.
  await page.goto(BASE + "#detente"); await page.waitForSelector("#detail [data-mouv]");
  await page.locator("#detail [data-mouv]").first().click(); await page.waitForTimeout(5000);
  v("exercice : athlète 3D affiché", await page.locator("#dlg canvas").count() > 0);
  await page.locator("#dlg .cv").screenshot({ path: SORTIE + "exercice.png" }); await page.keyboard.press("Escape");

  // Accessibilité de base sur chaque onglet : boutons nommés, champs avec étiquette.
  for (const h of ["programmes", "suivi", "coach", "mes", "groupes"]) {
    await page.goto(BASE + "#" + h); await page.waitForTimeout(1200);
    const pb = await page.evaluate(() => {
      const vis = e => e.getClientRects().length && getComputedStyle(e).visibility !== "hidden" && !(e.closest("details:not([open])") && !e.closest("summary"));
      const nom = e => (e.getAttribute("aria-label") || e.innerText || e.title || "").trim();
      return [...[...document.querySelectorAll("button,a[href]")].filter(vis).filter(e => !nom(e)).map(e => e.outerHTML.slice(0, 80)),
        ...[...document.querySelectorAll("input:not([type=hidden]):not([hidden]),select,textarea")].filter(vis).filter(e => !e.labels?.length && !e.getAttribute("aria-label")).map(e => e.outerHTML.slice(0, 80))];
    });
    v("accessibilité : " + h, !pb.length, pb.length ? pb : undefined);
  }
  v("aucune erreur JavaScript", !erreurs.length, erreurs.length ? erreurs : undefined);
  const echecs = Object.entries(R).filter(([, x]) => !(x === true || x?.ok)).map(([k]) => k);
  return { resultat: echecs.length ? "ÉCHEC : " + echecs.join(" ; ") : "Tout est bon (" + Object.keys(R).length + " vérifications)", ...R };
}
