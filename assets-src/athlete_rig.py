# DupFit : allège le corps de l'athlète et calcule ses poids de peau (exécuté dans Blender).
# Les os reprennent les segments du mannequin des exercices (moteur.js) : bassin, taille, buste, tête,
# et de chaque côté cuisse, tibia, pied, bras, avant-bras, main. Repère Blender : z haut, -y devant, +x gauche.
import bpy, numpy as np

# Articulations du côté gauche (+x), mesurées sur le corps « ath_bas »
J = {
    "bassin": (0, 0, .93), "lombes": (0, 0, 1.02), "poitrine": (0, 0, 1.15), "cou": (0, 0, 1.44), "crane": (0, -.01, 1.70),
    "hanche": (.09, 0, .89), "genou": (.128, 0, .50), "cheville": (.17, .04, .085), "orteils": (.19, -.12, .02),
    "epaule": (.18, 0, 1.35), "coude": (.31, .01, 1.05), "poignet": (.39, -.03, .83), "doigts": (.43, -.07, .66),
}
# os : (nom, tête, queue, parent) ; les os de membre vont de l'articulation haute vers la basse
OS = [("bassin", "bassin", "lombes", None), ("taille", "lombes", "poitrine", "bassin"), ("buste", "poitrine", "cou", "taille"),
      ("tete", "cou", "crane", "buste")]
for c in ("L", "R"):
    OS += [(f"cuisse.{c}", "hanche", "genou", "bassin"), (f"tibia.{c}", "genou", "cheville", f"cuisse.{c}"), (f"pied.{c}", "cheville", "orteils", f"tibia.{c}"),
           (f"bras.{c}", "epaule", "coude", "buste"), (f"avant.{c}", "coude", "poignet", f"bras.{c}"), (f"main.{c}", "poignet", "doigts", f"avant.{c}")]
NOMS = [o[0] for o in OS]


def pt(nom, cote):
    x, y, z = J[nom]
    return (-x if cote == "R" else x, y, z)


def alleger(src="ath_bas", dst="ath_leger", ratio=.5):
    if dst in bpy.data.objects:
        bpy.data.objects.remove(bpy.data.objects[dst], do_unlink=True)
    o = bpy.data.objects[src]; c = o.copy(); c.data = o.data.copy(); c.name = dst; c.data.name = dst
    bpy.context.scene.collection.objects.link(c)
    for m in list(c.modifiers):
        c.modifiers.remove(m)
    d = c.modifiers.new("allege", 'DECIMATE'); d.decimate_type = 'COLLAPSE'; d.ratio = ratio; d.use_symmetry = True; d.symmetry_axis = 'X'
    dg = bpy.context.evaluated_depsgraph_get(); ev = c.evaluated_get(dg)
    me = bpy.data.meshes.new_from_object(ev); c.modifiers.clear(); old = c.data; c.data = me; me.name = dst
    bpy.data.meshes.remove(old)
    return c


def squelette():
    if "squelette" in bpy.data.objects:
        bpy.data.objects.remove(bpy.data.objects["squelette"], do_unlink=True)
    a = bpy.data.armatures.new("squelette"); o = bpy.data.objects.new("squelette", a); bpy.context.scene.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o; bpy.ops.object.mode_set(mode='EDIT')
    for nom, t, q, par in OS:
        c = nom[-1] if "." in nom else "L"
        b = a.edit_bones.new(nom); b.head = pt(t, c); b.tail = pt(q, c)
        if par:
            b.parent = a.edit_bones[par]
    bpy.ops.object.mode_set(mode='OBJECT')
    return o


def poids(corps):
    """Poids de peau par sommet : 4 os au plus, par la méthode de chaleur de Blender."""
    arm = squelette()
    for m in list(corps.modifiers):
        corps.modifiers.remove(m)
    corps.vertex_groups.clear()
    for ob in bpy.context.view_layer.objects:
        ob.select_set(False)
    corps.select_set(True); arm.select_set(True); bpy.context.view_layer.objects.active = arm
    bpy.ops.object.parent_set(type='ARMATURE_AUTO')
    n = len(corps.data.vertices); W = np.zeros((n, len(NOMS)), np.float32)
    gi = {g.index: NOMS.index(g.name) for g in corps.vertex_groups if g.name in NOMS}
    for v in corps.data.vertices:
        for g in v.groups:
            if g.group in gi:
                W[v.index, gi[g.group]] = g.weight
    vide = W.sum(1) < 1e-4
    if vide.any():  # sommets sans poids : os le plus proche
        P = np.array([v.co[:] for v in corps.data.vertices], np.float32)
        S = []
        for nom, t, q, par in OS:
            c = nom[-1] if "." in nom else "L"; S.append((np.array(pt(t, c)), np.array(pt(q, c))))
        for i in np.where(vide)[0]:
            d = [np.linalg.norm(P[i] - (a + np.clip(np.dot(P[i] - a, b - a) / np.dot(b - a, b - a), 0, 1) * (b - a))) for a, b in S]
            W[i, int(np.argmin(d))] = 1
    idx = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, idx, 1)
    w /= w.sum(1, keepdims=True)
    # quantification sur 255 en gardant une somme exacte
    q = np.floor(w * 255).astype(np.int32); q[:, 0] += 255 - q.sum(1)
    corps.parent = None; corps.modifiers.clear()
    return idx.astype(np.uint8), q.astype(np.uint8), int(vide.sum())
