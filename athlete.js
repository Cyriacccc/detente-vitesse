/* Athlète réaliste du Suivi (modèle fait dans Blender : assets-src/athlete_export.py -> athlete.bin).
   Même usage que l'ancien mannequin : new Athlete.Vue(hote), .az, .teintes({muscle:couleur}), .taille(), .rendre(), .marques.
   En plus : .peau(couleur, force) teinte toute la peau, .silhouette(kg, cm) adapte la carrure ; il respire doucement.
   Athlete.Corps : le même athlète articulé sur le squelette du mannequin des exercices (moteur.js). */
window.Athlete = (() => {
const T = THREE, RAD = Math.PI / 180;
const MUSCLES = ["", "quad", "ischio", "mollet", "tibia", "fessier", "abdo", "lombaire", "dos", "pec", "epaule", "biceps", "triceps", "avant", "adducteur", "hanche"];
/* Côté du corps où poser le numéro de chaque muscle (+1 = gauche du personnage, -1 = droite, 0 = milieu) : on répartit pour éviter les chevauchements */
const COTE = { quad: 1, ischio: -1, mollet: 1, tibia: -1, fessier: 1, abdo: -1, lombaire: 0, dos: -1, pec: 1, epaule: -1, biceps: 1, triceps: 1, avant: -1, adducteur: -1, hanche: 1 };
/* Couleurs : peau hâlée, cheveux bruns presque noirs, boxer noir à ceinture verte, yeux */
const PAL = [0xb98466, 0x1b1411, 0x1c2023, 0x3e5e4c, 0xf2efe9, 0x4a2e1c, 0x0d0a08];
const RUGO = [0.56, 0.72, 0.9, 0.75, 0.12, 0.2, 0.1];

let donnees = null;
function decoder(buf) {
  const h = new Uint32Array(buf, 0, 4), v2 = h[0] === 0x32485441; if (!v2 && h[0] !== 0x31485441) throw new Error("athlete");
  const nv = h[1], ni = h[2], f = new Float32Array(buf, 16, 6); let o = 40;
  const q = new Uint16Array(buf, o, nv * 3); o += nv * 6; const nm = new Int8Array(buf, o, nv * 4); o += nv * 4;
  const at = new Uint8Array(buf, o, nv * 4); o += nv * 4; let si = null, sw = null;
  if (v2) { si = new Uint8Array(buf, o, nv * 4); o += nv * 4; sw = new Uint8Array(buf, o, nv * 4); o += nv * 4; }
  const idx = new Uint16Array(buf, o, ni);
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), info = new Float32Array(nv * 4), fat = new Float32Array(nv);
  for (let i = 0; i < nv; i++) {
    for (let k = 0; k < 3; k++) { pos[i * 3 + k] = f[k] + q[i * 3 + k] / 65535 * f[3 + k]; nor[i * 3 + k] = nm[i * 4 + k] / 127; }
    info[i * 4] = nm[i * 4 + 3]; info[i * 4 + 1] = at[i * 4]; info[i * 4 + 2] = at[i * 4 + 1] / 255; info[i * 4 + 3] = at[i * 4 + 3] / 255; fat[i] = at[i * 4 + 2] / 255;
  }
  /* Point d'ancrage de chaque muscle : le sommet le plus proche du centre de sa zone, du côté choisi */
  const ancres = {};
  MUSCLES.forEach((m, id) => { if (!id) return; const s = COTE[m]; let cx = 0, cy = 0, cz = 0, c = 0; const L = [];
    for (let i = 0; i < nv; i++) { const mt = info[i * 4]; if ((mt !== 0 && mt !== 2) || info[i * 4 + 1] !== id || info[i * 4 + 2] < .85) continue; const x = pos[i * 3]; if (s && x * s < .02) continue; L.push(i); cx += x; cy += pos[i * 3 + 1]; cz += pos[i * 3 + 2]; c++; }
    if (!c) return; cx /= c; cy /= c; cz /= c; let best = L[0], bd = 1e9;
    L.forEach(i => { const d = (pos[i * 3] - cx) ** 2 + (pos[i * 3 + 1] - cy) ** 2 + (pos[i * 3 + 2] - cz) ** 2; if (d < bd) { bd = d; best = i; } }); ancres[m] = best; });
  return { nv, pos, nor, info, fat, idx, ancres, si, sw };
}
const A = { d: null };
function charger() { return donnees || (donnees = fetch("athlete.bin").then(r => { if (!r.ok) throw new Error("athlete"); return r.arrayBuffer(); }).then(decoder).then(d => (A.d = d)).catch(e => { donnees = null; throw e; })); }

function materiau(u) {
  const m = new T.MeshStandardMaterial({ roughness: .56, metalness: 0 });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", `#include <common>
attribute vec4 aInfo; uniform float uSouffle; uniform vec3 uPal[7]; uniform float uRugo[7]; uniform vec3 uMus[16]; uniform float uOn[16]; uniform vec3 uTeinte; uniform float uTeinteF;
varying vec3 vCol; varying vec3 vMus; varying vec3 vFab; varying vec2 vMusA; varying vec3 vP; varying float vRugo; varying float vPeau; varying float vChev; varying float vBord;`).replace("#include <begin_vertex>", `#include <begin_vertex>
int mt = int(aInfo.x + .5); int k = int(aInfo.y + .5);
vec3 c = uPal[0]; float r = uRugo[0];
for (int i = 1; i < 7; i++) { if (i == mt) { c = uPal[i]; r = uRugo[i]; } }
vPeau = mt == 0 ? 1. : 0.; vChev = mt == 1 ? 1. : 0.;
float poil = 0., fab = position.y > .57 && position.y < .99 ? aInfo.w : 0.;
if (mt == 0) { c = mix(c, uTeinte, uTeinteF); c = mix(c, uPal[1], poil); r = mix(r, uRugo[1], poil); }
vBord = mt == 1 ? aInfo.w : 1.;
vec3 mc = vec3(0.); float on = 0.; for (int i = 1; i < 16; i++) { if (i == k) { mc = uMus[i]; on = uOn[i]; } }
vMus = mc; vFab = position.z < 0. ? uMus[5] : uMus[15];
vMusA = mt == 0 ? vec2(on * aInfo.z * (1. - poil), fab * (position.z < 0. ? uOn[5] : uOn[15])) : vec2(0.);
vCol = c; vRugo = r; vP = position;
/* Respiration : la poitrine et le ventre se gonflent, les épaules montent à peine */
float tr = (1. - smoothstep(.15, .22, abs(position.x))) * smoothstep(.95, 1.08, position.y) * (1. - smoothstep(1.36, 1.46, position.y));
transformed += objectNormal * uSouffle * .0055 * tr; transformed.y += uSouffle * .0028 * smoothstep(1.22, 1.4, position.y);`);
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>
uniform vec3 uPal[7];
/* Ligne des cheveux selon l'angle autour de la tête (0 devant, 180 derrière), mesurée sur le modèle */
float zl(float a) {
  if (a < 30.) return mix(1.652, 1.646, a / 30.); if (a < 55.) return mix(1.646, 1.624, (a - 30.) / 25.); if (a < 75.) return mix(1.624, 1.607, (a - 55.) / 20.);
  if (a < 95.) return mix(1.607, 1.603, (a - 75.) / 20.); if (a < 110.) return mix(1.603, 1.597, (a - 95.) / 15.); if (a < 125.) return mix(1.597, 1.565, (a - 110.) / 15.);
  if (a < 145.) return mix(1.565, 1.515, (a - 125.) / 20.); if (a < 165.) return mix(1.515, 1.484, (a - 145.) / 20.); return mix(1.484, 1.476, min(1., (a - 165.) / 15.)); }
float h3(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1, 0, 0)), f.x), mix(h3(i + vec3(0, 1, 0)), h3(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(h3(i + vec3(0, 0, 1)), h3(i + vec3(1, 0, 1)), f.x), mix(h3(i + vec3(0, 1, 1)), h3(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
varying vec3 vCol; varying vec3 vMus; varying vec3 vFab; varying vec2 vMusA; varying vec3 vP; varying float vRugo; varying float vPeau; varying float vChev; varying float vBord;`).replace("vec4 diffuseColor = vec4( diffuse, opacity );", `float axh = abs(vP.x), azh = degrees(atan(axh, vP.z - .05)), dzh = vP.y - zl(azh);
if (vChev > .5 && dzh < .01) discard;
vec3 col = vCol; float rug = vRugo;
/* Boxer noir à ceinture verte, dessiné d'après la position : bord net */
float ax = abs(vP.x), ourlet = .598 + .012 * smoothstep(.02, .12, ax);
float bx = vPeau * smoothstep(ourlet - .0012, ourlet + .0012, vP.y) * (1. - smoothstep(.966, .969, vP.y)) * (1. - smoothstep(.232, .236, ax));
float ce = bx * smoothstep(.931, .934, vP.y);
/* Grain de peau : légères taches de teint, pores, rougeur des joues */
float sk = vPeau * (1. - bx), tache = n3(vP * 34.) * .6 + n3(vP * 120.) * .4, pore = n3(vP * 850.);
col *= mix(1., .94 + .11 * tache, sk); rug += sk * ((pore - .5) * .14 + (tache - .5) * .06);
float joue = sk * smoothstep(.06, .0, length(vec2(abs(vP.x) - .042, vP.y - 1.535))) * step(.06, vP.z);
col = mix(col, col * vec3(1.08, .9, .88), joue * .5);
/* Cheveux : mèches coiffées vers l'arrière (bruit étiré d'avant en arrière) */
vec3 hp = vP * vec3(1300., 650., 70.); float st = n3(hp) * .55 + n3(hp * 2.7) * .45;
col *= mix(1., .72 + .55 * st, vChev); rug = mix(rug, .5 + .3 * st, vChev);
/* Cuir chevelu sous la ligne des cheveux, sourcils et moustache fine qui suit la lèvre */
float fb = smoothstep(66., 74., azh) * (1. - smoothstep(78., 85., azh)), fav = .026 * fb; /* petits favoris devant les oreilles */
float oreille = smoothstep(80., 88., azh) * (1. - smoothstep(118., 126., azh)) * (1. - smoothstep(1.594, 1.603, vP.y));
float pe = (vP.y > 1.44 && axh < .085) ? smoothstep(-.008, 0., dzh + fav) * (1. - oreille) * (1. - .25 * fb * (1. - smoothstep(-.004, .0, dzh))) : 0.;
float sx = clamp((axh - .012) / .04, 0., 1.), zs = 1.5915 + .0045 * sin(sx * 3.14159) - .002 * sx, es = .0034 - .0014 * sx;
float sou = step(.118, vP.z) * smoothstep(.009, .013, axh) * (1. - smoothstep(.051, .056, axh)) * (1. - smoothstep(es - .0011, es + .0002, abs(vP.y - zs))) * (.45 + .45 * n3(vP * vec3(1400., 2600., 1400.)));
float em = .0023 - .0009 * smoothstep(.018, .031, axh), zm = 1.5232 - .0075 * pow(smoothstep(.008, .03, axh), 1.3);
float mou = step(.118, vP.z) * (1. - smoothstep(.028, .033, axh)) * (1. - smoothstep(em - .0009, em + .0002, abs(vP.y - zm))) * (.22 + .3 * n3(vP * vec3(2600., 900., 900.)));
float pf = vPeau * max(pe, max(sou, mou)); col = mix(col, uPal[1], pf); rug = mix(rug, .72, pf);
col = mix(col, mix(uPal[2], uPal[3], ce), bx); rug = mix(rug, .9, bx);
/* Couleur des muscles ; sur le tissu, seulement les muscles qu'il couvre (fessiers, fléchisseurs de hanche) */
col = mix(col, vMus, vMusA.x * .8 * (1. - bx)); col = mix(col, vFab, vMusA.y * .55 * bx);
vec4 diffuseColor = vec4( col, opacity );`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = rug;")
      /* Lumière qui traverse un peu la peau : ombres plus chaudes et plus douces */
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += vPeau * (1. - bx) * col * vec3(.16, .07, .05);");
  };
  return m;
}

class Vue {
  constructor(hote) {
    this.hote = hote; this.az = 0; this.el = 6; this.marques = null;
    const r = this.r = new T.WebGLRenderer({ antialias: true, powerPreference: "low-power" }); r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    r.outputEncoding = T.sRGBEncoding; r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.05; r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap;
    const c = r.domElement; c.style.display = "block"; c.style.touchAction = "pan-y"; c.style.cursor = "grab"; hote.appendChild(c);
    const S = this.S = new T.Scene(); S.background = new T.Color(0xdde4ff); S.fog = new T.Fog(0xdde4ff, 6, 13);
    this.cam = new T.PerspectiveCamera(30, 1, .1, 40);
    S.add(new T.HemisphereLight(0xf4f2ff, 0x9a8f86, .62));
    const cle = this.cle = new T.DirectionalLight(0xfff1e4, 1.05); cle.position.set(1.8, 3.2, 2.6); cle.castShadow = true; cle.shadow.mapSize.set(1024, 1024);
    Object.assign(cle.shadow.camera, { left: -1.2, right: 1.2, top: 2.1, bottom: -.2, near: .5, far: 8 }); cle.shadow.bias = -.0006; cle.shadow.normalBias = .015; S.add(cle);
    const dec = new T.DirectionalLight(0xc9d6ff, .75); dec.position.set(-2.4, 2.2, -2.6); S.add(dec);
    const deb = new T.DirectionalLight(0xffe6d6, .3); deb.position.set(-2.5, 1.2, 2); S.add(deb);
    const sol = new T.Mesh(new T.CircleGeometry(4, 48), new T.MeshStandardMaterial({ color: 0xcfd7fb, roughness: 1 })); sol.rotation.x = -Math.PI / 2; sol.receiveShadow = true; S.add(sol);
    this.g = new T.Group(); S.add(this.g); this.perso = { g: this.g };
    this.u = { uPal: { value: PAL.map(x => new T.Color(x).convertSRGBToLinear()) }, uRugo: { value: RUGO }, uMus: { value: MUSCLES.map(() => new T.Color(0)) }, uOn: { value: MUSCLES.map(() => 0) }, uTeinte: { value: new T.Color(0) }, uTeinteF: { value: 0 }, uSouffle: { value: 0 } };
    this.cible = new T.Vector3(0, .86, 0); this.ext = [1.0, 1.78]; this.taille();
    let dep = null;
    c.addEventListener("pointerdown", e => { dep = [e.clientX, e.clientY, this.az, this.el, e.pointerType]; c.setPointerCapture?.(e.pointerId); });
    c.addEventListener("pointermove", e => { if (!dep) return; this.az = dep[2] - (e.clientX - dep[0]) * .55; if (dep[4] === "mouse") this.el = Math.max(-4, Math.min(45, dep[3] + (e.clientY - dep[1]) * .3)); this.rendre(); });
    ["pointerup", "pointercancel"].forEach(n => c.addEventListener(n, () => dep = null));
    this.pret = charger().then(d => this.monter(d));
    /* Respiration lente, seulement quand l'athlète est à l'écran */
    if (!matchMedia("(prefers-reduced-motion:reduce)").matches) {
      let vu = false, av = 0; const pas = t => { if (!vu || !hote.isConnected) { this.anim = 0; return; } this.anim = requestAnimationFrame(pas); if (t - av < 33) return; av = t;
        this.u.uSouffle.value = .5 - .5 * Math.cos(t / 4200 * 2 * Math.PI); if (this.mesh) this.rendre(); };
      new IntersectionObserver(e => { vu = e[e.length - 1].isIntersecting; if (vu && !this.anim) this.anim = requestAnimationFrame(pas); }).observe(hote);
    }
  }
  monter(d) {
    this.d = d; const g = this.geo = new T.BufferGeometry();
    this.base = d.pos; this.pos = new T.BufferAttribute(d.pos.slice(), 3);
    g.setAttribute("position", this.pos); g.setAttribute("normal", new T.BufferAttribute(d.nor, 3)); g.setAttribute("aInfo", new T.BufferAttribute(d.info, 4)); g.setIndex(new T.BufferAttribute(d.idx, 1));
    const m = this.mesh = new T.Mesh(g, materiau(this.u)); m.castShadow = true; m.receiveShadow = true; this.g.add(m);
    if (this.attente) this.silhouette(...this.attente); else g.computeBoundingSphere();
    this.taille();
  }
  carte() {}
  /* Couleur par muscle ; un muscle absent garde la peau naturelle */
  teintes(v) { MUSCLES.forEach((k, i) => { if (!i) return; const c = v[k]; this.u.uOn.value[i] = c ? 1 : 0; if (c) this.u.uMus.value[i].set(c).convertSRGBToLinear(); }); this.rendre(); }
  peau(c, f = .45) { this.u.uTeinte.value.set(c).convertSRGBToLinear(); this.u.uTeinteF.value = c ? f : 0; this.rendre(); }
  /* Taille et poids : la hauteur suit la taille, la graisse se place d'abord au ventre, aux hanches et au bas du dos */
  silhouette(kg, cm) {
    if (!this.mesh) { this.attente = [kg, cm]; return; }
    const sy = Math.min(1.12, Math.max(.86, cm / 178)), imc = kg / ((cm / 100) ** 2), k = Math.max(-.014, Math.min(.075, (imc - 22.5) * .0062)), lg = 1 + Math.max(0, imc - 27) * .006;
    const b = this.base, n = this.d.nor, f = this.d.fat, p = this.pos.array;
    for (let i = 0; i < f.length; i++) { const a = f[i] * k; p[i * 3] = b[i * 3] + n[i * 3] * a; p[i * 3 + 1] = b[i * 3 + 1] + n[i * 3 + 1] * a; p[i * 3 + 2] = b[i * 3 + 2] + n[i * 3 + 2] * a; }
    this.pos.needsUpdate = true; this.geo.computeBoundingSphere(); this.g.scale.set(lg * (1 + Math.max(0, k) * 1.2), sy, lg * (1 + Math.max(0, k) * 1.2)); this.taille();
  }
  ancre(m) {
    const i = this.d && this.d.ancres[m]; if (i === undefined || !this.mesh) return null; const p = this.pos.array, n = this.d.nor;
    this.mesh.updateMatrixWorld(true); const v = new T.Vector3(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]).applyMatrix4(this.mesh.matrixWorld);
    const nn = new T.Vector3(n[i * 3], n[i * 3 + 1], n[i * 3 + 2]).transformDirection(this.mesh.matrixWorld); return { p: v, n: nn };
  }
  taille() {
    const w = this.hote.clientWidth || 300, h = this.hote.clientHeight || 300; this.r.setSize(w, h, false); this.r.domElement.style.width = "100%"; this.r.domElement.style.height = "100%";
    this.cam.aspect = w / h; const t = Math.tan(15 * RAD), sy = this.g.scale.y, H = this.ext[1] * sy, L = this.ext[0] * this.g.scale.x; this.cible.set(0, H / 2 - .02, 0);
    this.dist = Math.max(H / 2 / t, L / 2 / t / this.cam.aspect) * 1.1 + .4; this.cam.updateProjectionMatrix(); this.rendre();
  }
  rendre() {
    const a = this.az * RAD, e = this.el * RAD, c = this.cible; this.cam.position.set(c.x + Math.sin(a) * Math.cos(e) * this.dist, c.y + Math.sin(e) * this.dist, c.z + Math.cos(a) * Math.cos(e) * this.dist); this.cam.lookAt(c);
    /* La lumière principale tourne avec la caméra : le corps est toujours bien éclairé, de face comme de dos */
    this.cle.position.set(Math.sin(a + .62) * 3.2, 3.2, Math.cos(a + .62) * 3.2);
    this.r.render(this.S, this.cam); if (this.marques) this.placer();
  }
  placer() {
    const w = this.hote.clientWidth, h = this.hote.clientHeight;
    this.marques.forEach(({ m, b }) => { const an = this.ancre(m); if (!an) { b.style.visibility = "hidden"; return; } const { p, n } = an, vu = n.dot(this.cam.position.clone().sub(p).normalize()) > .12; p.project(this.cam);
      b.style.visibility = vu ? "visible" : "hidden"; b.style.transform = `translate(${(p.x + 1) / 2 * w}px,${(1 - p.y) / 2 * h}px) translate(-50%,-50%)`; });
  }
}
/* ---------- Athlète articulé sur le squelette du mannequin des exercices ----------
   Les os sont ceux d'assets-src/athlete_rig.py (même ordre). Chaque os suit un segment du mannequin (moteur.js) :
   matrice = position et orientation du segment x inverse de sa pose de repos sur l'athlète x échelle K. */
const K = 1.075; /* l'athlète (1,68 m) est mis à la taille du mannequin des exercices */
const V3 = (a, s = 1) => new T.Vector3(a[0] * s * K, a[1] * K, a[2] * K);
const R0 = { bassin: [0, .9226, 0], lom: [0, .997, 0], cou: [0, 1.44, 0], hanche: [.09, .89, 0], genou: [.128, .5, 0], cheville: [.17, .085, -.04], epaule: [.18, 1.35, 0], coude: [.31, 1.05, -.01], poignet: [.39, .83, .03] };
/* Dimensions à donner au mannequin pour que ses articulations tombent sur celles de l'athlète */
const DIM = (() => { const d = (a, b) => V3(R0[a]).distanceTo(V3(R0[b])); return { hanche: R0.hanche[0] * K, cuisse: d("hanche", "genou"), tibia: d("genou", "cheville"), bras: d("epaule", "coude"), avant: d("coude", "poignet"), epaule: R0.epaule[0] * K, hb: (R0.epaule[1] - R0.lom[1]) * K + .02 }; })();
const repere = (o, y, av) => { const Y = y.clone().normalize(), X = Y.clone().cross(av).normalize(), Z = X.clone().cross(Y); return new T.Matrix4().makeBasis(X, Y, Z).setPosition(o); };
function repos() {
  const I = o => new T.Matrix4().setPosition(o), av = new T.Vector3(0, 0, 1), L = [I(V3(R0.bassin)), I(V3(R0.lom)), I(V3(R0.lom)), I(V3(R0.cou))];
  [1, -1].forEach(s => { const P = k => V3(R0[k], s), avant = repere(P("poignet"), P("coude").sub(P("poignet")), av);
    L.push(repere(P("genou"), P("hanche").sub(P("genou")), av), repere(P("cheville"), P("genou").sub(P("cheville")), av), I(P("cheville")),
      repere(P("coude"), P("epaule").sub(P("coude")), av), avant, avant.clone()); });
  const S = new T.Matrix4().makeScale(K, K, K); return L.map(m => m.invert().multiply(S));
}
class Corps {
  constructor(d) {
    const g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(d.pos, 3)); g.setAttribute("normal", new T.BufferAttribute(d.nor, 3)); g.setAttribute("aInfo", new T.BufferAttribute(d.info, 4));
    g.setAttribute("skinIndex", new T.BufferAttribute(d.si, 4)); g.setAttribute("skinWeight", new T.BufferAttribute(d.sw, 4, true)); g.setIndex(new T.BufferAttribute(d.idx, 1));
    this.u = { uPal: { value: PAL.map(x => new T.Color(x).convertSRGBToLinear()) }, uRugo: { value: RUGO }, uMus: { value: MUSCLES.map(() => new T.Color(0)) }, uOn: { value: MUSCLES.map(() => 0) }, uTeinte: { value: new T.Color(0) }, uTeinteF: { value: 0 }, uSouffle: { value: 0 } };
    const m = materiau(this.u); m.skinning = true;
    this.os = Array.from({ length: 16 }, () => { const b = new T.Bone(); b.matrixAutoUpdate = false; return b; }); this.inv = repos();
    const me = this.mesh = new T.SkinnedMesh(g, m); me.bind(new T.Skeleton(this.os, this.os.map(() => new T.Matrix4())), new T.Matrix4());
    me.castShadow = true; me.receiveShadow = true; me.frustumCulled = false; this.v = new T.Vector3(); this.un = new T.Vector3(1, 1, 1);
  }
  /* Muscles qui travaillent dans l'exercice, en rouge */
  muscles(l) { MUSCLES.forEach((k, i) => { if (!i) return; const on = l.includes(k); this.u.uOn.value[i] = on ? 1 : 0; if (on) this.u.uMus.value[i].set(0xe2231a).convertSRGBToLinear(); }); }
  /* Suit la pose calculée par le mannequin (Perso de moteur.js) */
  poser(p) {
    const os = this.os, inv = this.inv, M = (i, pos, q) => os[i].matrixWorld.compose(pos, q, this.un).multiply(inv[i]);
    M(0, p.bassin.position, p.bassin.quaternion); M(1, p.taille.position, p.taille.quaternion); M(2, p.buste.position, p.buste.quaternion);
    M(3, this.v.set(0, (R0.cou[1] - R0.lom[1]) * K, 0).applyQuaternion(p.buste.quaternion).add(p.buste.position), p.tete.quaternion);
    p.cote.forEach((c, i) => { const b = 4 + i * 6, n = i ? "d" : "g";
      M(b, c.cuisse.position, c.cuisse.quaternion); M(b + 1, c.tibia.position, c.tibia.quaternion); M(b + 2, p.J["pied" + n], c.pied.quaternion);
      M(b + 3, c.bras.position, c.bras.quaternion); M(b + 4, c.avant.position, c.avant.quaternion); M(b + 5, c.avant.position, c.avant.quaternion); });
  }
}
return { Vue, charger, Corps, DIM, A };
})();
