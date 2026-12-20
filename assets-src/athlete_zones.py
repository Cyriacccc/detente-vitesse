# DupFit : découpe du corps en zones musculaires (exécuté dans Blender sur l'objet "ath_bas").
# Repère Blender : z = haut, -y = devant, +x = gauche du personnage. Unités : mètres (personnage de 1,68 m).
import bpy, numpy as np

MUSCLES = ["", "quad", "ischio", "mollet", "tibia", "fessier", "abdo", "lombaire", "dos", "pec",
           "epaule", "biceps", "triceps", "avant", "adducteur", "hanche"]
ID = {m: i for i, m in enumerate(MUSCLES)}

# Repères du squelette (côté gauche, +x), mesurés sur le modèle
S = np.array([0.19, 0.0, 1.38])    # épaule
E = np.array([0.316, 0.0, 1.04])   # coude
W = np.array([0.394, -0.03, 0.83]) # poignet


def seg(p, a, b):
    ab = b - a
    t = ((p - a) @ ab) / (ab @ ab)
    tc = np.clip(t, 0, 1)
    d = np.linalg.norm(p - (a + tc[:, None] * ab), axis=1)
    return t, d


def centres(P, masque, pas=0.01, col=(0, 1)):
    """Centre (x, y) des points masqués, par tranche de hauteur."""
    z = P[:, 2]
    b = np.floor(z / pas).astype(int)
    out = {}
    for k in np.unique(b[masque]):
        m = masque & (b == k)
        out[k] = P[m][:, list(col)].mean(0)
    keys = np.array(sorted(out))
    vals = np.array([out[k] for k in keys])
    def f(zz):
        kk = np.floor(zz / pas)
        return np.stack([np.interp(kk, keys, vals[:, i]) for i in range(vals.shape[1])], 1)
    return f


def zones(P):
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    ax = np.abs(x)
    Pm = P.copy(); Pm[:, 0] = ax
    n = len(P)
    lab = np.zeros(n, np.int16)
    region = np.full(n, "", object)  # tete, main, pied, cou, bras...

    # Bras et mains
    tu, du = seg(Pm, S, E)
    tf, df = seg(Pm, E, W)
    tw = ((Pm - E) @ (W - E)) / ((W - E) @ (W - E))
    main = (ax > 0.3) & (tw > 0.97) & (np.linalg.norm(Pm - W, axis=1) < 0.24) & (z < 0.9)
    bras = ~main & (ax > 0.15) & (((tu > 0.15) & (du < 0.056)) | ((tf >= 0) & (tf <= 1) & (df < 0.052)))
    dS = np.linalg.norm(Pm - S, axis=1)
    deltoide = (ax > 0.15) & (z > 1.25) & (dS < 0.105) & ~main
    region[main] = "main"

    # Tronc
    tronc_c = centres(P, (ax < 0.12) & (z > 0.72) & (z < 1.47), col=(1,))
    yc = tronc_c(z)[:, 0]
    fr = yc - y  # > 0 devant
    tete = (z > 1.455) & (ax < 0.12)
    cou = (z > 1.41) & (z <= 1.455) & (ax < 0.075)
    region[tete] = "tete"; region[cou] = "cou"

    # Jambes
    jc = centres(P, (x > 0.015) & (ax < 0.26) & (z < 0.82), col=(0, 1))
    c = jc(z)
    dx = ax - c[:, 0]           # vers l'extérieur
    dy = y - c[:, 1]            # vers l'arrière
    ang = np.degrees(np.arctan2(-dy, dx))  # 90 devant, -90 derrière, 0 dehors, ±180 dedans
    pied = z < 0.085
    region[pied & ~main] = "pied"

    libre = ~(main | tete | cou | pied)

    def poser(m, nom):
        nonlocal libre
        m = m & libre
        lab[m] = ID[nom]
        libre = libre & ~m

    poser(deltoide, "epaule")
    poser(bras & (tu <= 1.02) & (tf <= 0.02) & (y < -0.004), "biceps")
    poser(bras & (tu <= 1.02) & (tf <= 0.02), "triceps")
    poser(bras & (tf > 0.0) & (tf <= 1.0), "avant")
    autres_bras = bras & libre
    region[autres_bras] = "bras"; libre &= ~autres_bras

    T = libre & (z > 0.72) & (z < 1.455) & (ax < 0.2)
    poser(T & (fr > 0) & (z >= 1.16) & (z < 1.40) & (ax < 0.205), "pec")
    poser(T & (fr > 0) & (z >= 0.93) & (z < 1.16) & (ax < 0.135), "abdo")
    poser(T & (z >= 0.95) & (z < 1.17) & (ax >= 0.105) & (np.abs(fr) < 0.06), "abdo")  # obliques
    poser(T & (fr <= 0) & (z >= 1.08), "dos")
    poser(T & (fr > 0) & (z >= 1.30) & (ax > 0.06), "dos")  # trapèzes vus de face
    poser(T & (fr <= 0) & (z >= 0.95) & (z < 1.08), "lombaire")
    poser(T & (fr <= 0.01) & (z >= 0.72) & (z < 0.95) & (ax < 0.21), "fessier")
    poser(T & (fr > 0) & (z >= 0.80) & (z < 0.93) & (ax > 0.045) & (ax < 0.17), "hanche")

    L = libre & (z < 0.80) & (ax < 0.27)
    cuisse = L & (z >= 0.50)
    poser(cuisse & (np.abs(ang) > 128) & (z > 0.56), "adducteur")
    poser(cuisse & (ang < -38) & (ang > -150), "ischio")
    poser(cuisse, "quad")
    tibia = L & (z >= 0.095) & (z < 0.455)
    poser(tibia & (ang < -25) & (ang > -155) & (z > 0.15), "mollet")
    poser(tibia & (ang > 35) & (ang < 125), "tibia")
    return lab, region


def lisser(lab, aretes, n_iter=6, nb=len(MUSCLES)):
    """Adoucit les frontières : renvoie (id, poids 0-1)."""
    n = len(lab)
    M = np.zeros((n, nb), np.float32); M[np.arange(n), lab] = 1
    a, b = aretes[:, 0], aretes[:, 1]
    deg = np.bincount(a, minlength=n) + np.bincount(b, minlength=n) + 1
    for _ in range(n_iter):
        acc = M.copy()
        np.add.at(acc, a, M[b]); np.add.at(acc, b, M[a])
        M = acc / deg[:, None]
    M[:, 0] = 0
    idm = M.argmax(1); w = M[np.arange(n), idm]
    idm[w < 0.02] = 0
    w = np.clip(w * 1.35, 0, 1)
    return idm.astype(np.uint8), w
