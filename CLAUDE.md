# DupFit — notes pour Claude Code

Appli web d'entraînement athlétique (détente verticale, vitesse, appuis, force, mobilité), en français, pensée pour le téléphone (PWA). Le propriétaire l'appelle **DupFit** (ancien nom : « Détente et vitesse »). Contenu tiré des vidéos Instagram de iamkeen1k._ : on le crédite seulement en pied de page.

## Préférences du propriétaire
- Il écrit en français : réponds en français, simplement, sans jargon.
- Il aime qu'on fasse tout d'un coup, puis qu'on teste et mette en ligne.
- UX avant tout : propre, stylé, pro, même style partout, **pas de surcharge**. On range les nouveautés dans l'existant (modes segmentés, vues) plutôt que d'ajouter des pages.
- Ne jamais écrire de clé secrète dans le code ni dans un commit.

## Fichiers
- `index.html` : toute l'appli (HTML + CSS + JS, ~1700 lignes, sans build). Le JS principal est dans un bloc `{ ... }` : ses constantes ne sont pas globales.
- `moteur.js`, `mouvements.js`, `three.min.js` : moteur 3D des exercices. `Perso` calcule les poses (cinématique inverse, segments `bassin`, `taille`, `buste`, `tete`, `cote[i].cuisse/tibia/pied/bras/avant`) ; quand l'athlète est chargé, ses dimensions `D` prennent celles de l'athlète (`Athlete.DIM`), ses formes simples sont cachées et `Athlete.Corps` (athlète réaliste articulé) suit la pose. Sans `athlete.bin`, l'ancien mannequin simple s'affiche. `charger3()` charge three, moteur, mouvements puis athlete.js + athlete.bin.
- `athlete.js` + `athlete.bin` : **athlète réaliste**, partout (Suivi, exercices, animation de l'accueil). `Athlete.Vue(hote)` (Suivi, il respire doucement) : `.az`, `.teintes({muscle:couleur})`, `.peau(couleur, force)`, `.silhouette(kg, cm)`, `.marques`. `Athlete.Corps(données)` : version à squelette (16 os, ordre de `athlete_rig.py`), `.poser(perso)`, `.muscles(liste)`. Dessinés au pixel dans le shader (d'après la position de repos) : boxer, ligne des cheveux et favoris, sourcils, moustache, grain de peau, mèches.
- `assets-src/` : source de l'athlète. Corps « realistic male » du pack CC0 Blender Human Base Meshes (copie dans `Documents/VFR/assets-src/human-base-meshes`). `athlete_zones.py` (15 zones musculaires), `athlete_rig.py` (allège le corps à ~23 000 sommets, squelette et poids de peau par la méthode de chaleur), `athlete_export.py` (relief = normales du multires niveau 3, cheveux, yeux, écrit `athlete.bin` au format ATH2). Lancer sans interface : `blender -b assets-src/athlete.blend --python <script qui fait import athlete_export as X; X.lancer()>` (le dossier assets-src doit être dans sys.path ; `athlete.blend` n'est pas versionné). Inspiré des photos du propriétaire (silhouette athlétique, cheveux bruns coiffés en arrière, moustache fine, peau hâlée).
- `comptes.js` : comptes Supabase (redirige vers `connexion.html` sans session), fusion locale/serveur des données (`fusion`), sauvegarde `window.DV_push`, groupes `window.DV_G`. Expose `DV_COMPTES`, `DV_USER`, `DV_sb`.
- `config.js` : URL Supabase + clé **publishable** (publique, normale côté client). `supabase.js` : client Supabase.
- `api/coach.js` : fonction serverless Vercel pour l'IA. `package.json` (type module, `@anthropic-ai/sdk`, `zod`), `vercel.json` (maxDuration 300).
- `supabase.sql` : schéma complet à exécuter dans le SQL Editor de Supabase.
- `sw.js` : service worker. **Incrémenter la constante de cache `V` (ex. `dv-12` → `dv-13`) à chaque mise en ligne**, sinon les téléphones gardent l'ancienne version.
- `LISEZMOI.txt` : mise en place pas à pas.

## État de l'appli (`S`)
Gardé dans `localStorage` (clé `DV_KEY`, par utilisateur) et synchronisé dans la table `donnees`. `save()` écrit en local, appelle `DV_push` et publie les stats de groupe. Principaux champs : `h` (historique des séances), `t` (tests), `profil`, `ia` (programmes IA ; `mes` = date d'ajout à Mes programmes), `iaActif` ({id,debut} = programme principal), `iaQ` (fil de questions), `mesC` ({id programme ou "combo": date d'ajout, 0 = retiré}), `nut` ({p profil nutrition, plan (plan utilisé, avec `id`), mes (plans gardés dans Mes programmes), j:{"AAAA-MM-JJ":kcal total}, r:{date:[{i,h heure,l libellé,k kcal,p protéines g|null}]} journal des repas (n.j = somme), o:{date:objectif kcal du jour, pour la courbe objectif}, pds:{date:kg}, cible (poids objectif), ajust (date du dernier ajustement ±150 kcal), rap ({r,p} heures des rappels nutrition)}), `vue` (onglets choisis : `cm` mode du coach, `sv` vue du suivi), `pseudo`, `genP`/`genN` (le serveur a refusé un 2e programme / plan : affiche une note).

## Fonctionnalités
- **Mes programmes** (`#mes`, onglet « Mes plans » ; remplace l'ancien onglet Exercices, dont le code est supprimé ; `#mouvements` et `#videos` y redirigent) : vues *Muscu* (programmes du catalogue, « Mon programme » proposé selon le profil, programmes DupFit IA) et *Nutrition* (plans gardés, « Utiliser ce plan »). Bouton « Ajouter à mes programmes » (`btnMes`, `btnMesN`) sur chaque programme et plan. Suivre / choisir un programme le range aussi. Toute modif d'un programme IA doit mettre à jour `maj`, sinon la fusion avec le compte l'écrase.
- **Accueil** (`accueilJour`) : deux cartes côte à côte (`.duo`) : programme muscu en cours (`carteIAJour` ou `carteJour`) et nutrition du jour (`carteNutriJour` : anneau de calories, barre de protéines `protH`, champ pour ajouter des calories). Le décor 3D de l'accueil se charge après la page (`auRepos`), pas du tout en mode économie de données (`ecoD`).
- Programmes, séances guidées, mouvements en 3D (dans les séances), rappels (.ics / Google Agenda, pas de notifications web).
- **Coach IA** (onglet `#coach`), 3 modes : *Programme* (crée un PROGRAMME de plusieurs semaines et séances, jamais une seule séance ; dictée vocale + photos/vidéo, la vidéo = 4 images), *Nutrition* (calories, macros, repas), *Questions* (conseils sur les exercices de l'appli). « Suivre ce programme » le met en programme principal en haut de l'accueil et du Suivi.
- **Suivi** (`#suivi`), 2 vues : *Entraînement* (bilan de semaine, bloc « Tes muscles » unique : une période `S.vue.pm` pour le mannequin et la liste muscle par muscle) et *Nutrition* (calories et protéines du jour, journal des repas `journalH` avec suppression et « Repas récents » rajoutables sans IA, rappels nutrition .ics `icsNutri`, mannequin qui prend la silhouette taille/poids et se colore selon les calories, poids/IMC, courbe de poids `graphePds` avec poids objectif en pointillés et tendance (`tendanceP`, pente sur 28 jours), conseil ±150 kcal selon l'objectif (`conseilP`, bouton qui ajuste `plan.calories` et sa copie dans `nut.mes`), graphique 14 jours `grapheK` : courbe objectif en pointillés et courbe réelle, info au survol).
- **Groupes** (`#groupes`, version en ligne seulement) : code d'invitation à 8 caractères (anciens codes à 6 encore valables), séances de la semaine de chacun, séries, fil d'activité. Seuls pseudo + résumé des séances sont partagés.

## IA (api/coach.js)
- Modèle `claude-opus-5-5` (Programme, Nutrition) et `claude-sonnet-5-5` (Questions), `client.beta.messages.parse` avec sortie structurée (zod), beta `server-side-fallback-2026-07-01` + `fallbacks: "default"`.
- Corps de requête : `{mode: "programme"|"conseil"|"nutrition"|"repas", demande, contexte, images?, historique?}`. Mode `repas` (Sonnet 5.5, effort low) : calories et protéines d'un repas décrit ou photographié, appelé par `saisieK` (champ « Calories ou repas » de l'accueil et du Suivi ; un nombre seul est ajouté sans IA). Les consignes serveur sont copiées des constantes client `IA_CONSIGNES`, `IA_CONSEIL`, `IA_NUTRI`, `IA_REPAS` de `index.html` : **les garder synchronisées**.
- Vérifie le jeton Supabase (`/auth/v1/user`), **un seul programme et un seul plan nutrition par personne** (RPC `reserver_generation`, table `generations_ia`, réservé avant l'appel, rendu par `rendre_generation` si Claude échoue : 2 fois au plus, dans les 15 min ; erreurs `deja_programme` / `deja_nutrition` ; e-mails exemptés dans la variable facultative `DUPFIT_SANS_LIMITE`, séparés par des virgules), repas et questions sans limite sauf un plafond de sécurité par jour via la RPC `compter_ia` (variable `DUPFIT_IA_LIMITE`, 150 par défaut) et, si `DUPFIT_IA_BUDGET` (euros) est définie, un budget total par personne via `cout_ia_total` (désactivé par défaut : le propriétaire est seul utilisateur). Le coût est toujours noté via `ajouter_cout_ia` (table `cout_ia` ; coût calculé depuis `usage`, 1 $ compté 1 €). Si un compteur ne répond pas, la demande est refusée.
- Clé lue dans `CLE_API_ANTHROPIC` (l'ancienne `ANTHROPIC_API_KEY` a été supprimée de Vercel).

## Hébergement
- GitHub : `Cyriacccc/detente-vitesse`, branche `main`. Chaque push sur `main` redéploie Vercel (projet `cyriac1/dupfit`, https://dupfit.vercel.app) en ~1 minute.
- Supabase : projet `wmefikjvmqealolnunez`. Tables `donnees` (données par utilisateur), `usage_ia` (compteur IA), `generations_ia` (un programme / un plan par personne), `groupes` et `membres` (groupes d'amis), toutes avec RLS. Fonctions : `supprimer_mon_compte`, `compter_ia`, `reserver_generation`, `rendre_generation`, `mes_groupes`, `creer_groupe`, `rejoindre_groupe`. Tout est déjà exécuté en production ; pour un changement de schéma, ajouter le SQL à `supabase.sql` et l'exécuter dans le SQL Editor.
- Il existe aussi une copie « version Claude » (artifact claude.ai, sans comptes ni groupes, IA via `claude.use("sample")`). Elle n'est plus à maintenir depuis VS Code.

## Tester
- Lancer en local : `npx http-server -p 8101 -c-1 .` puis ouvrir http://127.0.0.1:8101 (sans `config.js` valide, l'appli tourne sans comptes). `api/coach` ne tourne qu'avec `vercel dev` et une clé dans l'environnement.
- `node tests/verifier.mjs` : syntaxe de tous les JS (et scripts des pages), fichiers du cache hors ligne, aucune clé secrète. Gratuit, à lancer avant chaque mise en ligne.
- `tests/navigateur/parcours.mjs` : parcours complet dans un navigateur (IA simulée, gratuit) : accueil, journal, poids, conseil, exercice 3D, accessibilité. Mode d'emploi en tête du fichier ; captures dans `tests/sorties/` (ignoré par git). `tests/` et `assets-src/` ne sont pas envoyés à Vercel (`.vercelignore`).
- Vérifier sur téléphone après chaque mise en ligne (vider le cache si besoin).

## Reste à tester
- Dictée vocale sur un vrai téléphone (Safari iOS ne la prend pas toujours en charge).
- Groupes avec un vrai deuxième compte.
- Estimation d'un repas (texte et photo) et limite « un programme / un plan » en production.
- Plan nutrition généré en vrai en ligne (seul le mode Questions a été testé en production).
