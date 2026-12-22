// Vérifications rapides, sans navigateur ni IA (gratuit) : node tests/verifier.mjs
// - syntaxe de chaque fichier JS et des scripts intégrés aux pages HTML
// - fichiers listés dans le cache hors ligne (sw.js) présents
// - aucune clé secrète Anthropic écrite dans le code
import { readFileSync, readdirSync, writeFileSync, mkdtempSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const R = join(dirname(fileURLToPath(import.meta.url)), "..");
const tmp = mkdtempSync(join(tmpdir(), "dupfit-"));
let ko = 0;
const ok = (c, m) => { console.log((c ? "OK   " : "ERREUR ") + m); if (!c) ko++; };
const syntaxe = (f, nom) => { try { execFileSync(process.execPath, ["--check", f], { stdio: "pipe" }); ok(true, "syntaxe " + nom); } catch (e) { ok(false, "syntaxe " + nom + "\n" + String(e.stderr).slice(0, 400)); } };

for (const f of ["athlete.js", "comptes.js", "moteur.js", "mouvements.js", "sw.js", "api/coach.js", "api/rappels.js"]) syntaxe(join(R, f), f);
for (const h of ["index.html", "connexion.html"]) {
  const s = readFileSync(join(R, h), "utf8"); let i = 0;
  for (const m of s.matchAll(/<script>([\s\S]*?)<\/script>/g)) { const f = join(tmp, h + i + ".js"); writeFileSync(f, m[1]); syntaxe(f, h + " script " + ++i); }
}
const sw = readFileSync(join(R, "sw.js"), "utf8");
const F = JSON.parse(sw.match(/F=(\[[^\]]*\])/)[1]);
ok(F.filter(f => f !== "./").every(f => existsSync(join(R, f))), "fichiers du cache hors ligne présents (" + F.length + ")");
ok(/const V = "dv-\d+"/.test(sw), "version du cache (sw.js) : " + (sw.match(/dv-\d+/) || ["?"])[0]);

const cle = /sk-ant-[A-Za-z0-9_-]{20,}/;
const fichiers = d => readdirSync(join(R, d), { withFileTypes: true }).flatMap(e => e.name === "node_modules" || e.name.startsWith(".") ? [] : e.isDirectory() ? fichiers(join(d, e.name)) : /\.(js|mjs|html|json|sql|md|txt|py)$/.test(e.name) ? [join(d, e.name)] : []);
const fuites = fichiers("").filter(f => cle.test(readFileSync(join(R, f), "utf8")));
ok(!fuites.length, "aucune clé secrète dans le code" + (fuites.length ? " : " + fuites.join(", ") : ""));

console.log(ko ? `\n${ko} problème(s).` : "\nTout est bon.");
process.exit(ko ? 1 : 0);
