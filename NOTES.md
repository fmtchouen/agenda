# Carnet de bord

À lire avant toute modification. Contexte technique complet du projet.

## Vue d'ensemble

- **Front-end** : une page web statique, sans étape de construction, servie par GitHub Pages (branche `main`, racine) sur https://fmtchouen.github.io/agenda/. Elle s'installe depuis Safari (Partager > Sur l'écran d'accueil).
- **Back-end** : un projet Supabase gratuit (connexion, base, fonction d'envoi des rappels, tâche chaque minute).
- Tout est en français, tutoiement, ton doux, textes courts. Priorité : simple et joli, pensé pour iPhone puis iPad.

## Fichiers

| Fichier | Rôle |
|---|---|
| `index.html` | Toute l'appli : styles, dessins SVG, vues, formulaires, jeux, journal, synchronisation |
| `cloud.js` | `window.agendaCloud` : écran de connexion, lecture et écriture Supabase, notifications |
| `config.js` | Adresse du projet et clé *publishable* (publique). **Ne jamais y mettre de clé secrète, ne pas l'écraser** |
| `sw.js` | Ouverture hors ligne (réseau d'abord, copie sinon) et réception des notifications. Changer `agenda-2` si la liste des fichiers change |
| `supabase.sql` | Table `items` et règles d'accès |
| `rappels.sql` | Tables `rappels` et `abonnements`, schéma `private`, tâche cron |
| `fonction-rappels.ts` | Fonction Supabase qui envoie les notifications |

## Repères dans `index.html`

- `S` : données ; `U` : vue affichée. `commit()` enregistre et redessine, `persist()` enregistre seulement.
- `V.*` : pages (`day`, `cal`, `gar`, `bud`, `deco`, `jou`). `SEC.*` : blocs de la page du jour. `K.*` : formulaires. `A.*` : actions des boutons (`data-a`).
- `FLO` : thèmes (rose par défaut, avocat, pivoine, cosmos, tulipe, marguerite, lavande, bleuet). `FONTS` : écritures. `DEF` : dessins.
- **Thème avocat** (`AV()`) : volontairement sans fleurs ni pétales. Verger, avocats qui tombent, bocal de guacamole pour le budget, et dans le jeu un personnage qui mange (`girl()`), avec bâton de manioc à 1 point et avocat à 3 points.
- Habitudes : autant de fruits ou de parts de fleur que de jours visés par semaine (pas 7 d'office).
- Arbre de l'année : une feuille par habitude cochée. Décembre 2026 compte pour l'arbre 2027.
- Ciel de l'en-tête : suit l'heure (matin 6 h, jour 9 h, soir 18 h, nuit 21 h).

## Synchronisation

- Un document par élément dans `items` (`coll`, `id`, `data`). Collections : `LISTS` + `meta` (`set`, `photo`).
- Fusion à trois voies entre la copie locale, la dernière version commune (`agenda-base-v1`) et le serveur. En cas de conflit, la modification locale gagne ; les habitudes fusionnent jour par jour.
- Ajouter une collection : la mettre dans `blank()`, `norm()`, `LISTS`, et vérifier l'import d'anciennes sauvegardes.

## Journal intime

- Chiffré sur l'appareil : AES-GCM, clé protégée par le code (PBKDF2, 400 000 tours). La base ne contient que du texte illisible.
- Le code n'est stocké nulle part. Code oublié = pages perdues, c'est voulu. **Ne jamais ajouter de moyen de contourner ce code ni d'envoyer le texte en clair.**

## Rappels

- L'appli calcule les rappels des 45 prochains jours (`reminders()`) et les envoie avec `poser_rappels`.
- Chaque minute, `private.reveiller()` appelle la fonction s'il y a un rappel dû.
- Piège : la fonction s'appelle **`Rappels`**, avec une majuscule, et l'adresse y est sensible.
- La vérification JWT de la fonction est désactivée ; l'appel est protégé par un secret interne de la table `private.reglages`. Les clés de notification s'y créent toutes seules.
- Sur iPhone, les notifications ne marchent que depuis l'icône installée (iOS 16.4 ou plus).

## Modifier et mettre en ligne

1. Modifier les fichiers en gardant `config.js`.
2. Tester dans un navigateur à 390 px et 1024 px de large, en clair et en sombre, avec le thème rose et le thème avocat. Pour la connexion, utiliser un faux serveur Supabase plutôt que le vrai compte.
3. Pousser sur `main` : le site se met à jour en une minute environ. Fermer et rouvrir l'appli pour voir la nouvelle version.
4. Les données ne sont jamais touchées par une mise en ligne. Une modification SQL ou de la fonction se colle à la main dans Supabase.

## À surveiller

- Le projet Supabase gratuit peut se mettre en pause après une semaine sans activité : le relancer depuis le tableau de bord.
- Pas de sauvegarde automatique dans la version gratuite : Décorer > Réglages avancés > Copier mes données.

## Idées laissées de côté, pour garder l'appli simple

Humeur du jour, bocal à souvenirs, séries de jours d'affilée, suivi du sommeil, bibliothèque.
