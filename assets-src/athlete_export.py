# DupFit : construit l'athlète du Suivi et l'exporte en athlete.bin (exécuté dans Blender).
# Il faut dans la scène : "ath_bas" (corps, multires niveau 1 appliqué) et "ath_haut" (niveau 3, pour le relief).
# Format athlete.bin (petit-boutiste) :
#   Uint32 [magie 0x32485441 "ATH2" (0x31485441 "ATH1" : sans squelette), nb sommets, nb indices, 0]
#   Float32 [min x,y,z, taille x,y,z]          (repère three.js : y haut, +z devant)
#   Uint16 x3 par sommet  : position quantifiée dans la boîte
#   Int8 x4 par sommet    : normale (x,y,z) * 127, matière
#   Uint8 x4 par sommet   : muscle, poids du muscle, graisse, poils
#   (ATH2 seulement) Uint8 x4 os, Uint8 x4 poids des os (somme 255) : peau du squelette, voir athlete_rig.py
#   Uint16 indices des triangles
# Matières : 0 peau, 1 cheveux, 2 boxer, 3 ceinture du boxer, 4 blanc de l'œil, 5 iris, 6 pupille
import bpy, numpy as np, struct, math, sys, importlib

DOSSIER = r"C:/Users/info/Documents/DupFit/detente-vitesse/"
sys.path.insert(0, DOSSIER + "assets-src")
import athlete_zones as Z
import athlete_rig as R
importlib.reload(Z); importlib.reload(R)


def lisse_val(v, aretes, n_iter):
    n = len(v); a, b = aretes[:, 0], aretes[:, 1]
    deg = np.bincount(a, minlength=n) + np.bincount(b, minlength=n) + 1
    for _ in range(n_iter):
        acc = v.copy(); np.add.at(acc, a, v[b]); np.add.at(acc, b, v[a]); v = acc / deg
    return v


def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t)


def normales(lo, hi):
    for m in list(lo.modifiers):
        lo.modifiers.remove(m)
    dt = lo.modifiers.new("relief", 'DATA_TRANSFER')
    dt.object = hi; dt.use_loop_data = True; dt.data_types_loops = {'CUSTOM_NORMAL'}; dt.loop_mapping = 'POLYINTERP_NEAREST'
    dg = bpy.context.evaluated_depsgraph_get(); ev = lo.evaluated_get(dg); m = ev.to_mesh()
    nl = len(m.loops)
    cn = np.empty(nl * 3, np.float32); m.corner_normals.foreach_get("vector", cn); cn = cn.reshape(-1, 3)
    vi = np.empty(nl, np.int32); m.loops.foreach_get("vertex_index", vi)
    N = np.zeros((len(m.vertices), 3), np.float32); np.add.at(N, vi, cn)
    N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-9
    m.calc_loop_triangles()
    T = np.empty(len(m.loop_triangles) * 3, np.int32); m.loop_triangles.foreach_get("vertices", T)
    ev.to_mesh_clear(); lo.modifiers.remove(dt)
    return N, T.reshape(-1, 3)


def interp_az(az, table):
    k = np.array([a for a, _ in table]); v = np.array([b for _, b in table])
    return np.interp(az, k, v)


def construire(leger=True):
    lo = R.alleger() if leger else bpy.data.objects["ath_bas"]; hi = bpy.data.objects["ath_haut"]; me = lo.data
    n = len(me.vertices)
    P = np.empty(n * 3, np.float32); me.vertices.foreach_get("co", P); P = P.reshape(-1, 3)
    Ed = np.empty(len(me.edges) * 2, np.int32); me.edges.foreach_get("vertices", Ed); Ed = Ed.reshape(-1, 2)
    si, sw, sans = R.poids(lo)
    N, T = normales(lo, hi)
    x, y, z = P[:, 0], P[:, 1], P[:, 2]; ax = np.abs(x)

    lab, region = Z.zones(P)
    idm, w = Z.lisser(lab, Ed)

    # --- Graisse (prise de poids / minceur) ---
    G = {"quad": .55, "ischio": .5, "mollet": .25, "tibia": .12, "fessier": .75, "abdo": 1.0, "lombaire": .8, "dos": .45,
         "pec": .6, "epaule": .3, "biceps": .42, "triceps": .55, "avant": .15, "adducteur": .6, "hanche": .85}
    fat = np.full(n, .3, np.float32)
    for k, v in G.items():
        fat[lab == Z.ID[k]] = v
    for r, v in [("tete", .06), ("cou", .35), ("main", .03), ("pied", .03), ("bras", .3)]:
        fat[region == r] = v
    fat = lisse_val(fat, Ed, 8)

    # --- Cheveux : au-dessus d'une ligne qui dépend de l'angle autour de la tête ---
    yc, zc = -0.05, 1.58
    az = np.degrees(np.arctan2(ax, -(y - yc)))  # 0 devant, 90 côté, 180 derrière
    zl = interp_az(az, [(0, 1.652), (30, 1.646), (55, 1.624), (75, 1.607), (95, 1.603), (110, 1.597), (125, 1.565), (145, 1.515), (165, 1.484), (180, 1.476)])
    oreille = (ax > 0.07) & (z < 1.598) & (az > 70) & (az < 125)
    tete = (z > 1.44) & (ax < 0.11)
    dz = z - zl
    cuir = tete & ~oreille
    peint = smooth(-0.008, 0.0, dz) * (tete & (ax < 0.083))   # ligne des cheveux douce, peinte sur la peau (pas sur les oreilles)
    cheveux = cuir & (dz > -0.004)  # coque large ; son bord exact est découpé au rendu (canal poil = 0..1, découpe à 0,5)
    bord = smooth(0.004, 0.016, dz)
    # épaisseur : nulle au bord, côtés courts, volume coiffé en arrière sur le dessus
    dessus = smooth(1.615, 1.675, z)
    cote = smooth(60, 100, az) * (1 - smooth(120, 170, az))
    avant_ = 1 - smooth(20, 80, az)
    ep = 0.0012 + smooth(0.008, 0.04, dz) * (0.004 + 0.015 * dessus * (1 - 0.6 * cote) + 0.007 * dessus * avant_ + 0.003 * smooth(120, 175, az))

    # --- Sourcils et moustache (assombrissent la peau) ---
    devant = (y < -0.118) & tete
    sx = np.clip((ax - 0.012) / 0.04, 0, 1)
    zs = 1.5915 + 0.0045 * np.sin(sx * math.pi) - 0.002 * sx
    sourcil = devant & (ax > 0.011) & (ax < 0.054) & (np.abs(z - zs) < 0.0042 - 0.0016 * sx)
    # moustache fine qui suit la lèvre supérieure jusqu'aux coins de la bouche
    zm = 1.5232 - 0.0075 * smooth(0.008, 0.03, ax) ** 1.3
    moust = devant & (ax < 0.031) & (np.abs(z - zm) < 0.0032 - 0.0012 * smooth(0.018, 0.031, ax))
    poil = np.zeros(n, np.float32); poil[sourcil] = .8; poil[moust] = .5
    poil = np.clip(lisse_val(poil, Ed, 1) * 1.25, 0, .85)
    poil = np.maximum(poil, peint)                      # le cuir chevelu prend la couleur des cheveux
    # Sous le boxer, ce canal porte le poids (adouci) des fessiers et des fléchisseurs de hanche, teintés sur le tissu
    fab = lisse_val(((lab == Z.ID["fessier"]) | (lab == Z.ID["hanche"])).astype(np.float32), Ed, 7)
    zb = (z > 0.57) & (z < 0.99)
    poil[zb] = np.clip(fab[zb] * 1.3, 0, 1)

    mat = np.zeros(n, np.int8)

    parts = [dict(P=P, N=N, T=T, mat=mat, idm=idm, w=w, fat=fat, poil=poil, si=si, sw=sw)]

    def coque(masque, off, mats):
        f = masque[T].all(1); Tt = T[f]
        u = np.unique(Tt); remap = -np.ones(n, np.int64); remap[u] = np.arange(len(u))
        Pc = P[u] + N[u] * off[u][:, None]
        return dict(P=Pc, N=N[u], T=remap[Tt], mat=mats[u], idm=idm[u], w=w[u], fat=fat[u], poil=bord[u] if mats[u].max() == 1 else np.zeros(len(u), np.float32), si=si[u], sw=sw[u])

    # Coque des cheveux
    parts.append(coque(cheveux, ep, np.ones(n, np.int8)))

    # Boxer : du haut des cuisses jusque sous le nombril
    bas = 0.598 + 0.012 * smooth(0.02, 0.12, ax)  # ourlet un peu plus haut à l'extérieur
    boxer = (z > bas) & (z < 0.968) & (ax < 0.235) & (region != "main") & (region != "bras")
    ceinture = boxer & (z > 0.932)
    off = np.where(ceinture, 0.0075, 0.0048).astype(np.float32)
    mb = np.where(ceinture, 3, 2).astype(np.int8)
    # (le boxer est dessiné par le shader à partir de la position : bord net, pas d'escalier)

    # Yeux
    B = r"C:/Users/info/Documents/VFR/assets-src/human-base-meshes/human-base-meshes-bundle-v1.4.1/human_base_meshes_bundle.blend"
    noms = ['GEO-body_male_realistic.eye.L', 'GEO-body_male_realistic.eye.R']
    yeux = [bpy.data.objects.get(k) for k in noms]
    if not all(yeux):
        with bpy.data.libraries.load(B) as (src, dst): dst.objects = noms
        yeux = dst.objects
    for o in yeux:
        # Hors scène, matrix_world n'est pas calculée : position = inverse du parent x transformation locale (corps à l'origine)
        M = np.array(o.matrix_parent_inverse) @ np.array(o.matrix_basis)
        dec = np.zeros(3)
        v = np.empty(len(o.data.vertices) * 3, np.float32); o.data.vertices.foreach_get("co", v); v = v.reshape(-1, 3)
        Pw = (v @ M[:3, :3].T) + M[:3, 3] - dec
        o.data.calc_loop_triangles()
        Te = np.empty(len(o.data.loop_triangles) * 3, np.int32); o.data.loop_triangles.foreach_get("vertices", Te); Te = Te.reshape(-1, 3)
        c = Pw.mean(0); r = np.linalg.norm(Pw - c, axis=1).max()
        Ne = (Pw - c) / (np.linalg.norm(Pw - c, axis=1, keepdims=True) + 1e-9)
        avant = -(Pw[:, 1] - c[1]) / r
        me_ = np.where(avant > 0.93, 6, np.where(avant > 0.78, 5, 4)).astype(np.int8)
        k = len(Pw)
        parts.append(dict(P=Pw.astype(np.float32), N=Ne.astype(np.float32), T=Te, mat=me_, idm=np.zeros(k, np.uint8), w=np.zeros(k, np.float32), fat=np.zeros(k, np.float32), poil=np.zeros(k, np.float32),
                          si=np.tile(np.array([R.NOMS.index("tete"), 0, 0, 0], np.uint8), (k, 1)), sw=np.tile(np.array([255, 0, 0, 0], np.uint8), (k, 1))))

    # Assemblage
    Ps, Ns, Ts, A, Ms, SI, SW = [], [], [], [], [], [], []
    base = 0
    for p in parts:
        Ps.append(p["P"]); Ns.append(p["N"]); Ts.append(p["T"] + base); Ms.append(p["mat"]); SI.append(p["si"]); SW.append(p["sw"])
        A.append(np.stack([p["idm"].astype(np.float32), np.round(p["w"] * 255), np.round(p["fat"] * 255), np.round(p["poil"] * 255)], 1))
        base += len(p["P"])
    Pa = np.concatenate(Ps); Na = np.concatenate(Ns); Ta = np.concatenate(Ts); Aa = np.concatenate(A).astype(np.uint8); Ma = np.concatenate(Ms)
    # Blender (z haut, -y devant) -> three.js (y haut, +z devant)
    Pt = np.stack([Pa[:, 0], Pa[:, 2], -Pa[:, 1]], 1); Nt = np.stack([Na[:, 0], Na[:, 2], -Na[:, 1]], 1)
    print("sommets sans poids de peau :", sans)
    return Pt, Nt, Ta, Aa, Ma, np.concatenate(SI), np.concatenate(SW)


def ecrire(Pt, Nt, Ta, Aa, Ma, SI, SW, chemin=DOSSIER + "athlete.bin"):
    nv = len(Pt); assert nv < 65536, nv
    mn = Pt.min(0); tl = Pt.max(0) - mn
    q = np.round((Pt - mn) / tl * 65535).astype(np.uint16)
    nn = np.round(np.clip(Nt, -1, 1) * 127).astype(np.int8)
    nm = np.concatenate([nn, Ma[:, None].astype(np.int8)], 1)
    with open(chemin, "wb") as f:
        f.write(struct.pack("<4I", 0x32485441, nv, Ta.size, 0))
        f.write(struct.pack("<6f", *mn, *tl))
        f.write(q.tobytes()); f.write(nm.tobytes()); f.write(Aa.tobytes()); f.write(SI.tobytes()); f.write(SW.tobytes())
        f.write(Ta.astype(np.uint16).tobytes())
    return {"sommets": int(nv), "triangles": int(Ta.size // 3), "octets": 40 + nv * 22 + Ta.size * 2}


def lancer():
    return ecrire(*construire())
