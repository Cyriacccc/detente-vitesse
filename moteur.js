/* Personnage 3D articulé : chaque exercice est une suite de poses clés, les membres sont placés par cinématique inverse.
   Repère : x = gauche du personnage, y = haut, z = devant. Unités en mètres.
   Pose : p bassin [x,y,z], r bassin [inclinaison avant, rotation à gauche, inclinaison à droite], s dos (idem, en plus du bassin),
   n tête [inclinaison, rotation], fg/fd pieds [écart, hauteur, avant, talon levé, ouverture], mg/md mains [écart, hauteur, avant] depuis les épaules,
   kg/kd et cg/cd orientation des genoux et des coudes, o objet libre, g distance parcourue. */
window.Moteur = (() => {
const T = THREE, RAD = Math.PI / 180;
const D = { hanche: .095, cuisse: .44, tibia: .43, bras: .29, avant: .27, epaule: .185, hb: .39 };
const BASE = { p: [0, .97, 0], r: [0, 0, 0], s: [0, 0, 0], n: [0, 0], fg: [.11, 0, .1, 0, 6], fd: [.11, 0, .1, 0, 6], mg: [.06, -.52, .06], md: [.06, -.52, .06], kg: [0, 0, 0], kd: [0, 0, 0], cg: [.35, -.2, -1], cd: [.35, -.2, -1], o: [0, 0, 0], g: [0] };
const CH = Object.keys(BASE);

/* Interpolation cubique monotone : fluide, sans dépasser les poses clés (un pied posé ne traverse pas le sol) */
function piste(ts, vs, T0) {
  const n = ts.length; if (n < 2) return () => vs[0];
  const h = [], d = [], m = [];
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; h[i] = (j ? ts[j] : ts[0] + T0) - ts[i]; d[i] = (vs[j] - vs[i]) / (h[i] || 1e-6); }
  for (let i = 0; i < n; i++) { const a = d[(i + n - 1) % n], b = d[i], ha = h[(i + n - 1) % n], hb = h[i]; m[i] = a * b <= 0 ? 0 : 3 * (ha + hb) / ((2 * hb + ha) / a + (hb + 2 * ha) / b); }
  return t => { let i = n - 1; for (let k = 0; k < n; k++) if (t >= ts[k]) i = k; if (t < ts[0]) t += T0;
    const j = (i + 1) % n, u = Math.min(1, (t - ts[i]) / (h[i] || 1e-6)), u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * vs[i] + (u3 - 2 * u2 + u) * h[i] * m[i] + (3 * u2 - 2 * u3) * vs[j] + (u3 - u2) * h[i] * m[j]; };
}
function compiler(ex) {
  if (ex.pret) return ex;
  const k = ex.k.map(([t, po]) => [t, po]), ts = k.map(x => x[0]), P = {};
  CH.forEach(c => { const def = (ex.b && ex.b[c]) || BASE[c]; const L = Math.max(BASE[c].length, 3);
    P[c] = []; for (let i = 0; i < Math.max(L, c[0] === "f" ? 5 : 0); i++) P[c][i] = (c === "g") ? null : piste(ts, k.map(x => { const v = x[1][c] || def; return v[i] ?? def[i] ?? BASE[c][i] ?? 0; }), ex.T); });
  const gs = k.map(x => x[1].g ? x[1].g[0] : 0), tg = ts.concat(ex.T), vg = gs.concat(gs[gs.length - 1]);
  ex.sol = t => { let i = 0; for (let q = 0; q < tg.length - 1; q++) if (t >= tg[q]) i = q; const u = (t - tg[i]) / ((tg[i + 1] - tg[i]) || 1); return vg[i] + (vg[i + 1] - vg[i]) * u; };
  ex.lire = t => { const o = {}; CH.forEach(c => { if (c !== "g") o[c] = P[c].map(f => f(t)); }); o.g = ex.sol(t); return o; };
  ex.pret = true; return ex;
}

const C = { corps: 0x7f93f2, short: 0x141c4d, actif: 0xe2231a, chaussure: 0xffffff, semelle: 0xe2231a, cheveux: 0x141c4d, fonte: 0x232a44, metal: 0xb9c2d6, bois: 0xc3cbef, jaune: 0xf2b81c, tapis: 0x5f77e6, balle: 0x2b3354, bande: 0xf2b81c };
const col = c => new T.Color(c).convertSRGBToLinear();
const mat = (c, r = .62) => new T.MeshStandardMaterial({ color: col(c), roughness: r, metalness: 0 });
const v3 = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);

function tour(profil, phi, arc, m, sz = 1) { const g = new T.LatheGeometry(profil.map(p => new T.Vector2(p[0], p[1])), arc > 4 ? 24 : 14, phi, arc); g.scale(1, 1, sz); g.computeVertexNormals(); const o = new T.Mesh(g, m); o.castShadow = true; return o; }
/* Deux demi-coques : avant et arrière, pour colorer séparément les muscles */
function demi(profil, av, ar, sz) { const G = new T.Group(); G.add(tour(profil, -Math.PI / 2, Math.PI, av, sz), tour(profil, Math.PI / 2, Math.PI, ar, sz)); return G; }
function boule(r, m, sx = 1, sy = 1, sz = 1) { const o = new T.Mesh(new T.SphereGeometry(r, 22, 16), m); o.scale.set(sx, sy, sz); o.castShadow = true; return o; }
function cyl(r, h, m, r2) { const o = new T.Mesh(new T.CylinderGeometry(r2 ?? r, r, h, 24), m); o.castShadow = true; return o; }
function pave(x, y, z, m) { const o = new T.Mesh(new T.BoxGeometry(x, y, z), m); o.castShadow = o.receiveShadow = true; return o; }

const PROFIL = {
  cuisse: [[.05, 0], [.058, .02], [.062, .07], [.078, .2], [.088, .31], [.088, .40], [.07, .45], [0, .47]],
  tibia: [[.034, 0], [.036, .05], [.046, .14], [.062, .27], [.060, .34], [.052, .41], [.0, .455]],
  bras: [[.036, 0], [.040, .03], [.050, .13], [.052, .20], [.047, .28], [0, .31]],
  avant: [[.025, 0], [.028, .03], [.040, .16], [.043, .22], [.036, .27], [0, .29]],
  short: [[.094, .20], [.099, .30], [.100, .40], [.085, .46]],
  taille: [[0, -.12], [.105, -.10], [.128, -.02], [.130, .06], [.135, .13], [.12, .17]],
  buste: [[.125, .02], [.142, .12], [.172, .24], [.186, .32], [.178, .375], [.12, .42], [0, .44]]
};

class Perso {
  constructor() {
    this.g = new T.Group(); const M = this.M = {}; ["quad", "ischio", "mollet", "tibia", "fessier", "abdo", "lombaire", "dos", "pec", "epaule", "biceps", "triceps", "avant", "adducteur", "hanche"].forEach(k => M[k] = mat(C.corps));
    const peau = this.peau = mat(C.corps), sh = mat(C.short, .8), add = o => (this.g.add(o), o);
    this.cote = [1, -1].map(s => {
      const c = { s }; c.cuisse = add(demi(PROFIL.cuisse, M.quad, M.ischio)); c.short = add(demi(PROFIL.short, sh, sh));
      c.adduc = boule(.045, M.adducteur, .55, 2.5, .9); c.adduc.position.set(-s * .056, .2, 0); c.cuisse.add(c.adduc); (this.option = this.option || []).push(['adducteur', c.adduc]);
      c.tibia = add(demi(PROFIL.tibia, M.tibia, M.mollet)); c.genou = add(boule(.056, peau));
      const pied = c.pied = add(new T.Group()); const b = boule(.1, mat(C.chaussure, .5), .5, .48, 1.36); b.position.set(0, .046, -.05); const se = pave(.088, .022, .225, mat(C.semelle, .6)); se.position.set(0, .011, -.05); const ch = boule(.055, mat(C.chaussure, .5), .95, 1.25, 1.15); ch.position.set(0, .075, -.125); pied.add(b, se, ch);
      c.bras = add(demi(PROFIL.bras, M.biceps, M.triceps)); c.avant = add(tour(PROFIL.avant, 0, 6.2832, M.avant)); c.coude = add(boule(.040, peau));
      c.deltoide = add(boule(.066, M.epaule, 1, 1.12, 1)); c.main = add(boule(.04, peau, .8, 1.25, 1)); return c; });
    this.bassin = add(new T.Group()); const cu = boule(.1, sh, 1.62, 1.18, 1.16); this.bassin.add(cu);
    [1, -1].forEach(s => { const f = boule(.088, M.fessier, .95, 1.05, .9); f.position.set(s * .068, -.03, -.062); this.bassin.add(f); const h = boule(.05, M.hanche, .7, 1.25, .5); h.position.set(s * .115, .025, .075); h.rotation.y = s * .6; this.bassin.add(h); (this.option = this.option || []).push(['hanche', h]); });
    this.taille = add(demi(PROFIL.taille, M.abdo, M.lombaire, .74));
    this.buste = add(new T.Group()); this.buste.add(demi(PROFIL.buste, peau, M.dos, .66));
    [1, -1].forEach(s => { const p = boule(.085, M.pec, 1.06, .74, .42); p.position.set(s * .079, .295, .083); p.rotation.y = s * .3; this.buste.add(p); const t = boule(.066, M.dos, 1.5, .62, .78); t.position.set(s * .085, .385, -.022); t.rotation.z = -s * .32; this.buste.add(t); const cl = boule(.06, peau, 1.5, .62, .8); cl.position.set(s * .1, .37, .018); cl.rotation.z = -s * .12; this.buste.add(cl); });
    this.tete = add(new T.Group()); const co = cyl(.056, .14, peau, .05); co.position.y = .045; const cr = boule(.104, peau, .86, 1.16, 1); cr.position.set(0, .185, .012);
    const chv = new T.Mesh(new T.SphereGeometry(.11, 22, 12, 0, 6.2832, 0, 1.45), mat(C.cheveux, .95)); chv.scale.set(.9, 1.14, 1.03); chv.position.set(0, .192, .004); chv.rotation.x = -.28; chv.castShadow = true;
    const nez = boule(.017, peau, .8, 1.1, 1.2); nez.position.set(0, .175, .112); this.tete.add(co, cr, chv, nez);
    [1, -1].forEach(s => { const o = boule(.011, mat(C.cheveux)); o.position.set(s * .036, .2, .098); this.tete.add(o); });
    this.J = {};
  }
  muscles(l) { this.option.forEach(([k, o]) => o.visible = l.includes(k)); Object.entries(this.M).forEach(([k, m]) => m.color.copy(col(l.includes(k) ? C.actif : k === 'fessier' ? C.short : this.base || C.corps))); }
  /* Carte des muscles : une couleur par muscle, le reste neutre */
  teintes(v) { this.option.forEach(([k, o]) => o.visible = true); this.peau.color.copy(col(0xeef0f8)); this.cote.forEach(c => c.short.visible = false); Object.entries(this.M).forEach(([k, m]) => m.color.copy(col(v[k] || "#c9e7ff"))); }
  /* Point de surface d'un muscle et direction vers l'extérieur */
  ancre(m) { const g = this.cote[0], d = this.cote[1], L = { quad: [g.cuisse, 0, .24, .09], ischio: [d.cuisse, 0, .2, -.09], mollet: [g.tibia, 0, .28, -.065], tibia: [d.tibia, 0, .22, .055], adducteur: [d.cuisse, .05, .33, .07], biceps: [g.bras, 0, .15, .055], triceps: [g.bras, 0, .15, -.055], avant: [d.avant, 0, .16, .045], epaule: [d.deltoide, 0, .02, .07], hanche: [this.bassin, .1, .06, .1], fessier: [this.bassin, .075, -.03, -.15], abdo: [this.taille, 0, .05, .1], lombaire: [this.taille, 0, .03, -.1], pec: [this.buste, .085, .295, .125], dos: [this.buste, -.09, .27, -.125] }[m];
    const o = L[0]; o.updateMatrixWorld(true); const p = o.localToWorld(v3(L[1], L[2], L[3])), c = o.localToWorld(v3(0, L[2], 0)); return { p, n: p.clone().sub(c).normalize() }; }
  static ik(a, b, l1, l2, pole) {
    const d = b.clone().sub(a); let L = d.length(); const max = (l1 + l2) * .999; if (L > max) { d.multiplyScalar(max / L); L = max; } const fin = a.clone().add(d), u = d.clone().divideScalar(L || 1);
    const pl = pole.clone().addScaledVector(u, -pole.dot(u)); if (pl.lengthSq() < 1e-6) pl.set(0, 0, 1).addScaledVector(u, -u.z); pl.normalize();
    const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)); return { m: a.clone().addScaledVector(u, x).addScaledVector(pl, h), f: fin, pl };
  }
  static os(o, bas, haut, av) { const y = haut.clone().sub(bas).normalize(), x = y.clone().cross(av).normalize(), z = x.clone().cross(y); o.position.copy(bas); o.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(x, y, z)); }
  poser(P, monde) {
    const E = (r, o = "YXZ") => new T.Quaternion().setFromEuler(new T.Euler(r[0] * RAD, r[1] * RAD, (r[2] || 0) * RAD, o));
    const J = this.J, qb = E(P.r), qs = qb.clone().multiply(E(P.s)), qt = qb.clone().multiply(E([P.s[0] / 2, P.s[1] / 2, P.s[2] / 2])), p = v3(...P.p);
    J.p = p; J.qb = qb; J.qs = qs; const loc = (x, y, z, q, o) => v3(x, y, z).applyQuaternion(q).add(o), lom = loc(0, .08, 0, qb, p);
    this.bassin.position.copy(p); this.bassin.quaternion.copy(qb); this.taille.position.copy(lom); this.taille.quaternion.copy(qt); this.buste.position.copy(lom); this.buste.quaternion.copy(qs);
    this.tete.position.copy(loc(0, .425, 0, qs, lom)); this.tete.quaternion.copy(qs).multiply(E([P.n[0], P.n[1], 0])); J.tete = loc(0, .19, 0, this.tete.quaternion, this.tete.position);
    const ep = J.ep = loc(0, D.hb, 0, qs, lom), avB = v3(0, 0, 1).applyQuaternion(qb);
    this.cote.forEach((c, i) => { const s = c.s, n = i ? "d" : "g", f = P["f" + n], qf = E([f[3], s * f[4], 0]), bal = v3(s * f[0], f[1], f[2]), chv = v3(0, .085, -.125).applyQuaternion(qf).add(bal), ha = loc(s * D.hanche, -.035, 0, qb, p);
      let po = v3(...P["k" + n]); if (po.lengthSq() < .01) po = v3(0, 0, 1).applyEuler(new T.Euler(0, s * f[4] * RAD, 0)).multiplyScalar(.6).add(avB).add(v3(s * .12, 0, 0).applyQuaternion(qb));
      const a = Perso.ik(ha, chv, D.cuisse, D.tibia, po); J["genou" + n] = a.m; J["pied" + n] = a.f; J["bal" + n] = bal;
      Perso.os(c.cuisse, a.m, ha, a.pl); c.short.position.copy(c.cuisse.position); c.short.quaternion.copy(c.cuisse.quaternion); Perso.os(c.tibia, a.f, a.m, a.pl); c.genou.position.copy(a.m);
      c.pied.position.copy(a.f).sub(v3(0, .085, -.125).applyQuaternion(qf)); c.pied.quaternion.copy(qf);
      const e = loc(s * D.epaule, -.02, 0, qs, ep), h = P["m" + n], m = monde.includes(n) ? v3(s * h[0], h[1], h[2]) : loc(s * (D.epaule + h[0]), h[1], h[2], qs, ep), cp = P["c" + n], b = Perso.ik(e, m, D.bras, D.avant, v3(s * cp[0], cp[1], cp[2]).applyQuaternion(qs));
      Perso.os(c.bras, b.m, e, b.pl.clone().negate()); Perso.os(c.avant, b.f, b.m, b.pl.clone().negate()); c.coude.position.copy(b.m); c.deltoide.position.copy(e); c.deltoide.quaternion.copy(c.bras.quaternion);
      const dir = b.f.clone().sub(b.m).normalize(); c.main.position.copy(b.f).addScaledVector(dir, .035); c.main.quaternion.copy(c.avant.quaternion); J["main" + n] = c.main.position.clone(); J["coude" + n] = b.m; J["epaule" + n] = e; });
  }
}

/* Matériel */
const FAB = {
  kb() { const g = new T.Group(), m = mat(C.fonte, .45), b = boule(.098, m); b.position.y = -.15; const a = new T.Mesh(new T.TorusGeometry(.055, .014, 10, 24, Math.PI * 1.25), m); a.rotation.z = -Math.PI * .125; a.position.y = -.045; a.castShadow = true; const r = new T.Mesh(new T.TorusGeometry(.0985, .012, 8, 30), mat(C.jaune)); r.rotation.x = Math.PI / 2; r.position.y = -.15; g.add(b, a, r); return g; },
  disque(o) { const g = new T.Group(), r = o.ray || .2, d = cyl(r, .045, mat(C.fonte, .5)); d.rotation.x = Math.PI / 2; const a = new T.Mesh(new T.TorusGeometry(r * .8, .011, 8, 36), mat(C.jaune)); a.position.z = .018; const b = a.clone(); b.position.z = -.018; const t = cyl(.028, .05, mat(C.metal, .3)); t.rotation.x = Math.PI / 2; g.add(d, a, b, t); return g; },
  haltere() { const g = new T.Group(), m = mat(C.fonte, .5), b = cyl(.014, .16, mat(C.metal, .3)); b.rotation.z = Math.PI / 2; g.add(b); [-1, 1].forEach(s => { const d = cyl(.065, .07, m); d.rotation.z = Math.PI / 2; d.position.x = s * .105; g.add(d); }); return g; },
  barre() { const g = new T.Group(), b = cyl(.014, 1.8, mat(C.metal, .3)); b.rotation.z = Math.PI / 2; g.add(b); [-1, 1].forEach(s => [.66, .72].forEach((x, i) => { const d = cyl(i ? .17 : .21, .05, mat(i ? C.jaune : C.fonte, .5)); d.rotation.z = Math.PI / 2; d.position.x = s * x; g.add(d); })); return g; },
  balle(o) { const g = new T.Group(), r = o.ray || .13; g.add(boule(r, mat(C.balle, .75))); const a = new T.Mesh(new T.TorusGeometry(r * .995, .008, 8, 36), mat(C.jaune)); g.add(a); const b = a.clone(); b.rotation.y = Math.PI / 2; g.add(b); return g; },
  caisse(o) { const g = new T.Group(), [x, y, z] = o.dim, b = pave(x, y, z, mat(C.bois, .85)); b.position.y = y / 2; const l = pave(x * 1.01, .03, z * 1.01, mat(C.jaune)); l.position.y = y - .05; g.add(b, l); return g; },
  banc(o) { const g = new T.Group(), [x, y, z] = o.dim, b = pave(x, .08, z, mat(C.short, .8)); b.position.y = y - .04; g.add(b); [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(([a, c]) => { const p = cyl(.018, y - .08, mat(C.metal, .4)); p.position.set(a * (x / 2 - .05), (y - .08) / 2, c * (z / 2 - .05)); g.add(p); }); return g; },
  step(o) { const g = new T.Group(), [x, y, z] = o.dim, n = Math.max(1, Math.round(y / .1)); for (let i = 0; i < n; i++) { const b = pave(x, y / n - .012, z, mat(i % 2 ? 0x343d63 : C.fonte, .8)); b.position.y = (i + .5) * y / n; g.add(b); } return g; },
  mur(o) { const m = mat(0xc9d2fb, .9); m.transparent = true; m.opacity = .55; const b = pave(...(o.dim || [1.6, 2, .06]), m); b.castShadow = false; b.position.y = (o.dim ? o.dim[1] : 2) / 2; const g = new T.Group(); g.add(b); return g; },
  tapis(o) { const b = pave(...(o.dim || [.7, .02, 1.9]), mat(C.tapis, .95)); b.position.y = .01; const g = new T.Group(); g.add(b); return g; },
  bosu() { const g = new T.Group(), d = new T.Mesh(new T.SphereGeometry(.3, 28, 12, 0, 6.2832, 0, Math.PI / 2), mat(0x4c66e8, .6)); d.scale.y = .62; d.position.y = .03; d.castShadow = true; const b = cyl(.32, .04, mat(C.fonte)); b.position.y = .02; g.add(d, b); return g; },
  tige(o) { const g = new T.Group(), b = cyl(.014, o.long || .5, mat(C.metal, .3)); b.rotation.z = Math.PI / 2; g.add(b); return g; },
  poteau(o) { const b = pave(.08, o.haut, .08, mat(C.fonte)); b.position.y = o.haut / 2; const g = new T.Group(); g.add(b); return g; },
  barrette() { const g = new T.Group(), b = cyl(.013, .95, mat(C.metal, .3)); b.rotation.z = Math.PI / 2; g.add(b); [-1, 1].forEach(s => { const d = cyl(.085, .15, mat(C.fonte, .5)); d.rotation.z = Math.PI / 2; d.position.x = s * .52; g.add(d); const a = cyl(.087, .02, mat(C.jaune)); a.rotation.z = Math.PI / 2; a.position.x = s * .52; g.add(a); }); return g; },
  sac() { const g = new T.Group(), m = mat(C.fonte, .9), b = cyl(.12, .44, m); b.rotation.z = Math.PI / 2; g.add(b); [-1, 1].forEach(s => { const e = boule(.12, m, .55, 1, 1); e.position.x = s * .22; g.add(e); const a = cyl(.123, .03, mat(C.jaune)); a.rotation.z = Math.PI / 2; a.position.x = s * .13; g.add(a); }); return g; },
  rouleau() { const g = new T.Group(), b = cyl(.075, .42, mat(C.fonte, .95)); b.position.y = .21; g.add(b); return g; },
  corde() { const g = new T.Group(); for (let i = 0; i < 16; i++) g.add(cyl(.018, 1, mat(C.fonte, .9))); return g; },
  coussin(o) { const g = new T.Group(); g.add(pave(...o.dim, mat(C.short, .8))); return g; },
  lien(o) { const g = new T.Group(); for (let i = 0; i < o.pts.length - 1; i++) g.add(cyl(o.fin ? .006 : .011, 1, mat(o.fin ? C.metal : C.bande, .6))); return g; }
};

class Vue {
  constructor(hote, opt = {}) {
    this.hote = hote; this.deco = !!opt.deco; const r = this.r = new T.WebGLRenderer({ antialias: true, alpha: !!opt.deco, powerPreference: "low-power" }); r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); r.outputEncoding = T.sRGBEncoding; r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap; hote.appendChild(r.domElement);
    const S = this.S = new T.Scene(), fond = 0xd6deff; S.background = new T.Color(0xdde4ff); S.fog = new T.Fog(0, 7, 15); S.fog.color.set(0xdde4ff); this.cam = new T.PerspectiveCamera(30, 1, .1, 40);
    S.add(new T.HemisphereLight(0xffffff, 0xaab6ee, .78)); const l = this.l = new T.DirectionalLight(0xffffff, .72); l.position.set(2.2, 4.5, 2.6); l.castShadow = true; l.shadow.mapSize.set(1024, 1024); Object.assign(l.shadow.camera, { left: -2, right: 2, top: 2.4, bottom: -1.6, near: .5, far: 10 }); l.shadow.bias = -.0012; l.shadow.normalBias = .02; S.add(l, l.target); const l2 = new T.DirectionalLight(0xdfe6ff, .28); l2.position.set(-3, 2, -2.5); S.add(l2);
    const cv = document.createElement("canvas"); cv.width = cv.height = 128; const x = cv.getContext("2d"); x.fillStyle = "#b9c5f3"; x.fillRect(0, 0, 128, 128); x.strokeStyle = "#a3b1ea"; x.lineWidth = 3; x.strokeRect(0, 0, 128, 128); this.tx = new T.CanvasTexture(cv); this.tx.wrapS = this.tx.wrapT = T.RepeatWrapping; this.tx.repeat.set(60, 60); this.tx.anisotropy = 4; this.tx.encoding = T.sRGBEncoding;
    const sol = new T.Mesh(new T.PlaneGeometry(30, 30), new T.MeshStandardMaterial({ map: this.tx, roughness: 1 })); sol.rotation.x = -Math.PI / 2; sol.receiveShadow = true; S.add(sol);
    if (opt.deco) { S.background = null; S.fog = null; sol.material = new T.ShadowMaterial({ opacity: .3 }); } const AD = window.Athlete && Athlete.A.d; if (AD && AD.si) Object.assign(D, Athlete.DIM); this.perso = new Perso(); if (opt.corps) { this.perso.base = opt.corps; this.perso.peau.color.copy(col(opt.corps)); } S.add(this.perso.g); if (AD && AD.si) { /* athlète réaliste habillé sur le squelette ; le mannequin sert seulement au calcul des poses */ this.corps = new Athlete.Corps(AD); S.add(this.corps.mesh); /* du mannequin, on ne garde que les chaussures */ const pieds = this.perso.cote.map(c => c.pied); this.perso.g.children.forEach(o => o.visible = pieds.includes(o)); pieds.forEach(p => { p.children.forEach(o => o.position.z += .03); p.scale.set(1.12, 1.08, 1.14); }); r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.1; } this.decor = new T.Group(); S.add(this.decor); this.t = 0; this.vit = 1; this.marche = true; this.az = 0; this.el = 8;
    let dep = null; const c = r.domElement; c.style.touchAction = "pan-y"; c.style.display = "block"; c.style.cursor = "grab";
    c.addEventListener("pointerdown", e => { dep = [e.clientX, e.clientY, this.az, this.el, e.pointerType]; c.setPointerCapture?.(e.pointerId); }); c.addEventListener("pointermove", e => { if (!dep) return; this.az = dep[2] - (e.clientX - dep[0]) * .55; if (dep[4] === "mouse") this.el = Math.max(-2, Math.min(60, dep[3] + (e.clientY - dep[1]) * .3)); if (!this.boucle) this.rendre(); }); ["pointerup", "pointercancel"].forEach(n => c.addEventListener(n, () => dep = null));
  }
  charger(ex) {
    this.ex = compiler(ex); this.t = 0; this.perso.muscles(ex.m || []); this.corps?.muscles(ex.m || []); while (this.decor.children.length) { const o = this.decor.children[0]; o.traverse(q => { q.geometry?.dispose(); q.material?.dispose(); }); this.decor.remove(o); }
    this.obj = (ex.obj || []).map(o => { const g = FAB[o.q](o); this.decor.add(g); return { o, g }; });
    this.obj.forEach(x => { const o = x.o; if (o.lache !== undefined) { this.maj(o.lache); x.chute = x.g.position.clone(); x.chute.z += this.ex.sol(o.lache); } if (o.libre) { x.ecart = o.libre.map(t => { this.maj(t); const p = this.prise(o); const q = v3(...this.P.o); return p.sub(q); }); } });
    const b = new T.Box3(); for (let i = 0; i < 24; i++) { this.maj(ex.T * i / 24); const J = this.perso.J; ["tete", "p", "genoug", "genoud", "piedg", "piedd", "maing", "maind"].forEach(k => b.expandByPoint(J[k])); this.obj.forEach(x => { if (!x.o.hors && !x.o.lache) b.expandByPoint(x.g.position); }); }
    b.expandByScalar(.14); b.min.y = -.04; this.obj.forEach(x => { const o = x.o; if (o.pos && o.dim && ['step', 'banc', 'caisse'].includes(o.q)) { b.expandByPoint(v3(o.pos[0] - o.dim[0] * .42, 0, o.pos[2] - o.dim[2] * .45)); b.expandByPoint(v3(o.pos[0] + o.dim[0] * .42, o.dim[1], o.pos[2] + o.dim[2] * .45)); } }); this.cible = b.getCenter(v3()); const s = b.getSize(v3()); this.ext = [Math.hypot(s.x, s.z) * .92, s.y]; this.az = ex.v ?? 35; this.el = ex.el ?? 9; this.maj(0); this.taille();
  }
  /* Mannequin immobile du suivi */
  carte() { this.charger({ T: 1, v: 0, el: 4, m: [], obj: [], k: [[0, { p: [0, .985, 0], fg: [.17, 0, .1, 0, 10], fd: [.17, 0, .1, 0, 10], mg: [.2, -.5, .05], md: [.2, -.5, .05] }]] }); }
  teintes(v) { this.perso.teintes(v); this.rendre(); }
  prise(o) { const J = this.perso.J; return o.a === "g" ? J.maing.clone() : o.a === "d" ? J.maind.clone() : J.maing.clone().add(J.maind).multiplyScalar(.5); }
  maj(t) {
    const ex = this.ex, P = this.P = ex.lire(t), J = this.perso.J; this.perso.poser(P, ex.w || ""); this.corps?.poser(this.perso); this.tx.offset.y = (P.g * 2) % 1; const qs = J.qs;
    (this.obj || []).forEach(x => { const { o, g } = x;
      if (o.q === "lien") { const pt = o.pts.map(k => Array.isArray(k) ? v3(...k) : k === "mains" ? J.maing.clone().add(J.maind).multiplyScalar(.5) : k === "dos" ? v3(0, -.06, -.14).applyQuaternion(qs).add(J.ep) : J[k].clone()); g.children.forEach((c, i) => { const a = pt[i], b = pt[i + 1], d = b.clone().sub(a), L = d.length(); c.scale.y = L; c.position.copy(a).addScaledVector(d, .5); c.quaternion.setFromUnitVectors(v3(0, 1, 0), d.divideScalar(L || 1)); }); return; }
      if (o.q === "corde") { const h = o.a === "g" ? J.maing : J.maind, s = o.a === "g" ? 1 : -1, n = g.children.length, ph = 2 * Math.PI * (t / ex.T + (o.ph || 0)), pt = []; for (let i = 0; i <= n; i++) { const u = i / n; pt.push(v3(h.x + (s * .12 - h.x) * u, Math.max(.02, h.y * (1 - u) * (1 - u) + .03 + .26 * Math.sin(ph - u * 11) * Math.sin(Math.PI * Math.min(1, u * 1.15)) * (1 - u * .6)), h.z + 2.1 * u)); } g.children.forEach((c, i) => { const d = pt[i + 1].clone().sub(pt[i]), L = d.length(); c.scale.y = L * 1.04; c.position.copy(pt[i]).addScaledVector(d, .5); c.quaternion.setFromUnitVectors(v3(0, 1, 0), d.divideScalar(L)); }); return; }
      if (o.pos) { g.position.set(o.pos[0], o.pos[1], o.pos[2] - (o.sol ? P.g : 0)); if (o.rot) g.rotation.set(o.rot[0] * RAD, o.rot[1] * RAD, o.rot[2] * RAD); return; }
      const q0 = new T.Quaternion();
      if (o.lache !== undefined && t >= o.lache && x.chute) { const dt = t - o.lache; g.position.set(x.chute.x, Math.max(o.q === "kb" ? .25 : .2, x.chute.y - 4.9 * dt * dt), x.chute.z - P.g); g.quaternion.copy(q0); return; }
      if (o.libre && x.ecart && t >= o.libre[0] && t <= o.libre[1]) { const u = (t - o.libre[0]) / (o.libre[1] - o.libre[0]); g.position.set(...P.o).add(x.ecart[0].clone().multiplyScalar(Math.max(0, 1 - u * 4))).add(x.ecart[1].clone().multiplyScalar(Math.max(0, u * 4 - 3))); g.rotation.set(u * 8, 0, 0); return; }
      const p = this.prise(o); if (o.dec) p.add(v3(...o.dec).applyQuaternion(qs)); g.position.copy(p);
      if (o.ori === "bras") { const e = o.a === "g" ? J.epauleg : o.a === "d" ? J.epauled : J.ep; g.quaternion.setFromUnitVectors(v3(0, -1, 0), p.clone().sub(e).normalize()); }
      else if (o.ori === "main") { const n = o.a, u = J["main" + n].clone().sub(J["coude" + n]).normalize(), x0 = v3(1, 0, 0).applyQuaternion(qs); x0.addScaledVector(u, -x0.dot(u)).normalize(); x0.applyAxisAngle(u, (o.ang ?? P.o[0]) * RAD * (n === "g" ? 1 : -1)); const z = x0.clone().cross(u); g.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(x0, u, z)); }
      else if (o.ori === "bas") g.quaternion.copy(q0);
      else if (o.ori === "plat") g.quaternion.copy(qs).multiply(new T.Quaternion().setFromEuler(new T.Euler(-Math.PI / 2, 0, 0)));
      else if (o.ori === "mains") { const x1 = J.maing.clone().sub(J.maind).normalize(), y1 = p.clone().sub(J.ep).normalize(), z1 = x1.clone().cross(y1).normalize(); g.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(x1, z1.clone().cross(x1), z1)); if (o.q === "disque") g.rotateX(Math.PI / 2 * (o.couche ? 1 : 0)); }
      else g.quaternion.copy(qs);
      if (o.tour) g.quaternion.multiply(new T.Quaternion().setFromEuler(new T.Euler(o.tour[0] * RAD, o.tour[1] * RAD, o.tour[2] * RAD)));
      if (o.centre) g.position.add(v3(0, .15, 0).applyQuaternion(g.quaternion)); });
  }
  taille() { const w = this.hote.clientWidth || 300, h = this.hote.clientHeight || 300; this.r.setSize(w, h, false); this.r.domElement.style.width = "100%"; this.r.domElement.style.height = "100%"; this.cam.aspect = w / h; const t = Math.tan(15 * RAD); this.dist = Math.max(this.ext[1] / 2 / t, this.ext[0] / 2 / t / this.cam.aspect) * 1.12 + (this.deco ? 0 : .35); this.cam.updateProjectionMatrix(); this.rendre(); }
  rendre() { const a = this.az * RAD, e = this.el * RAD, c = this.cible; this.cam.position.set(c.x + Math.sin(a) * Math.cos(e) * this.dist, c.y + Math.sin(e) * this.dist, c.z + Math.cos(a) * Math.cos(e) * this.dist); this.cam.lookAt(c); this.l.position.set(c.x + 2.2, 4.6, c.z + 2.4); this.l.target.position.set(c.x, .6, c.z); this.r.render(this.S, this.cam); if (this.marques) this.placer(); }
  placer() { const w = this.hote.clientWidth, h = this.hote.clientHeight; this.marques.forEach(({ m, b }) => { const { p, n } = this.perso.ancre(m), vu = n.dot(this.cam.position.clone().sub(p).normalize()) > .12; p.project(this.cam); b.style.visibility = vu ? 'visible' : 'hidden'; b.style.transform = `translate(${(p.x + 1) / 2 * w}px,${(1 - p.y) / 2 * h}px) translate(-50%,-50%)`; }); }
  phase() { const f = this.ex.f || []; let r = f[f.length - 1]; f.forEach(x => { if (this.t >= x[0] - 1e-6) r = x; }); return r ? r[1] : ""; }
  demarrer(cb) { if (this.boucle) return; let av = performance.now(); const pas = n => { this.boucle = requestAnimationFrame(pas); const dt = Math.min(.05, (n - av) / 1000); av = n; if (this.marche) { this.t = (this.t + dt * this.vit) % this.ex.T; this.maj(this.t); } this.rendre(); cb && cb(this); }; this.boucle = requestAnimationFrame(pas); }
  arreter() { cancelAnimationFrame(this.boucle); this.boucle = 0; }
}
return { Vue, BASE, D };
})();
