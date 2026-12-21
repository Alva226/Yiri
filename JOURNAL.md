# Journal du projet YIRI

> À lire en premier à chaque reprise du travail. Mis à jour à la fin de chaque séance.
> Équipe : Alva (porteur du projet, décisions, comptes) et Claude (développement).

## État au 21 décembre 2026

**Version :** 0.1 — pilote Somgandé. **En ligne : https://yiri.ouedraogoisaacalvarez.workers.dev/**

### Ce qui est fait
- Base de données complète (`supabase/migrations/0001_schema_v1.sql`) : zones, profils, invitations,
  publications, photos, commentaires, j'aime, signalements, modération, suppression de compte.
- Sécurité entièrement côté base (RLS + droits par colonne). 52 tests passent
  (`supabase/tests/01_security_tests.sql`, lancés avec `npm run test:db` sur un PostgreSQL local avec PostGIS).
- Application PWA (React + Vite) : accueil, inscription sur code, connexion, fil, publication
  avec jusqu'à 4 photos compressées, commentaires, j'aime, annuaire des artisans, fiches profil,
  mon profil, espace modération (signalements, invitations, membres), charte et confidentialité.
- Vérification visuelle de tous les écrans sur un téléphone simulé (390 × 844), sans erreur.

### Décisions prises (et pourquoi)
| Décision | Raison |
|---|---|
| Un seul quartier : Somgandé | Choix d'Alva. La base gère déjà la hiérarchie pays > … > quartier pour la suite. |
| PWA, pas d'appli Play Store au début | Légère, mise à jour instantanée, rien à installer depuis un store. |
| Supabase (PostgreSQL + PostGIS + Auth + stockage) | Peu de pièces à maintenir pour une équipe de deux. |
| Pas de NestJS, MongoDB ni Redis en V1 | Inutiles à l'échelle d'un quartier ; la logique vit dans PostgreSQL. |
| Inscription sur **code d'invitation** | Alva contrôle qui entre pendant le pilote. |
| Connexion numéro + mot de passe, **sans SMS** | Zéro coût. Le numéro est converti en identifiant technique `226XXXXXXXX@<VITE_LOGIN_DOMAIN>`. |
| Mot de passe oublié → réinitialisé par l'admin | Pas de SMS ni d'e-mail pendant le pilote. |
| Photos dans un stockage public, chemins impossibles à deviner | Simple, rapide, consultable hors connexion. |
| Masquage automatique après 3 signalements | Protège le fil quand aucun modérateur n'est disponible. |
| Pas de GPS, pas d'alertes sécurité en V1 | Moins de données sensibles ; risques de fausses alertes. |

### Prochaines étapes
1. ~~Comptes GitHub et Supabase, schéma appliqué, « Confirm email » désactivé, code poussé~~ (fait le 21/12).
2. ~~Cloudflare (Worker `yiri`, déploiement automatique depuis `main`, adresse workers.dev activée)~~ (fait le 21/12).
3. **Premier test réel** : vérifier que Supabase accepte l'identifiant technique (voir « Points ouverts »).
4. Alva crée son compte admin avec le code affiché par `seed.sql`, puis génère les premiers codes.
5. Pilote fermé : 10 à 20 voisins, deux semaines, puis bilan.
6. Avant l'ouverture large : passer Supabase en formule Pro (sauvegardes, pas de mise en veille),
   compléter la charte et la politique de confidentialité, faire les démarches auprès de l'autorité
   de protection des données.

### Points ouverts / risques
- **Domaine de l'identifiant technique** (`VITE_LOGIN_DOMAIN`, par défaut `membres.yiri.app`) : si Supabase
  refuse ce format d'adresse, utiliser un domaine qu'Alva possède. À tester au premier déploiement.
- **Photos orphelines** : quand un admin supprime la publication d'un autre membre, les fichiers restent
  dans le stockage (Supabase interdit de les effacer en SQL). Prévoir un nettoyage périodique.
- **Textes légaux** : brouillons dans `src/pages/Legal.tsx`, passages [entre crochets] à compléter.
- **Formule gratuite Supabase** : le projet s'endort après une semaine sans activité. Pro avant l'ouverture.
- Taille de l'appli : ~127 Ko compressés au premier chargement (React + Supabase), ensuite en cache.

## Historique
- **21/12/2026** — Démarrage. Schéma, sécurité, application V1, tests. Code dans l'espace de travail de Claude,
  en attente des comptes d'Alva pour la mise en ligne.
- **21/12/2026 (suite)** — Base installée par Alva dans Supabase (vérifié : zones présentes, profils
  inaccessibles sans connexion). Code poussé sur github.com/Alva226/Yiri.
- **21/12/2026 (suite)** — Hébergement Cloudflare en Worker avec fichiers statiques (`wrangler.jsonc`).
  Site en ligne ; vérifié : la page d'inscription interroge bien Supabase (faux code refusé).
  Prochaine action : Alva crée son compte admin avec le code issu de `seed.sql`.
