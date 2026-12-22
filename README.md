# Mon agenda

Agenda fleuri pour iPhone et iPad : une page web hébergée par GitHub Pages, avec les données dans Supabase.

Pour modifier l'appli, lire d'abord `NOTES.md`.

## Mise en place

1. **Supabase** : créer un projet, puis exécuter `supabase.sql` dans SQL Editor.
2. **Compte** : Authentication > Users > Add user > Create new user (e-mail, mot de passe, « Auto Confirm User » coché). Désactiver ensuite les nouvelles inscriptions dans les réglages d'Authentication.
3. **config.js** : coller le Project URL et la clé *publishable*. Jamais la clé secrète.
4. **GitHub Pages** : Settings > Pages > Deploy from a branch > `main` > `/ (root)`.
5. **iPhone et iPad** : ouvrir l'adresse dans Safari, Partager > Sur l'écran d'accueil, activer « Ouvrir comme app web ».

## Rappels (notifications)

1. **SQL Editor** : exécuter `rappels.sql`.
2. **Edge Functions** > Deploy a new function > Via Editor : nom `Rappels` (majuscule comprise), coller `fonction-rappels.ts`, déployer.
3. Dans les réglages de la fonction, désactiver la vérification JWT (la fonction vérifie un secret interne).
4. Après une à deux minutes, dans l'appli : Décorer > Mes rappels > Activer.

## Fichiers

- `index.html` : l'appli
- `cloud.js` : connexion et synchronisation
- `config.js` : adresse et clé publique du projet Supabase
- `sw.js` : ouverture sans réseau
- `supabase.sql` : table et règles d'accès
- `rappels.sql` et `fonction-rappels.ts` : rappels envoyés chaque minute
- `supabase.js` : bibliothèque supabase-js 2.120.0 (licence MIT)
