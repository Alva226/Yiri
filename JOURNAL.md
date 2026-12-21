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
- **Parrainage** (`0002_parrainage.sql`) : chaque membre a 3 codes (réglable par l'admin de 0 à 10),
  renouvelés quand ils servent, plafond 10 invitations/mois ; chaque compte garde son parrain ;
  les codes d'un membre suspendu ne marchent plus ; colonnes privées des profils masquées aux membres.
  77 tests passent au total.
- **Ludo intégré** (`0003_ludo.sql`) : défis (ouverts ou adressés), partie à deux jouée dans l'appli,
  dé tiré par le serveur, règles et coups vérifiés par la base (aucune triche possible côté téléphone),
  forfait après 24 h d'inactivité, abandon, classement mensuel (parties abandonnées avant 20 coups exclues),
  onglet Jeux avec pastille « à toi de jouer », bouton « Défier au Ludo » sur les fiches.
  109 tests passent, dont 30 parties complètes simulées. **Aucune mise d'argent** (voir décisions).
- **Discussion dans les parties** (`0004_ludo_messages.sql`) : messages privés entre les deux joueurs (et la personne
  défiée tant que le défi attend), phrases rapides, 300 caractères max, 20 messages/minute max ; même l'admin ne lit
  pas les conversations, sauf les messages signalés (masqués aussitôt, puis tranchés en Modération).
  130 tests passent au total.
- **Tableau de bord des rencontres** (onglet Jeux, sans changement de base) : bouton « Lancer une session » en un
  toucher (ouverte à tout le quartier, le premier qui rejoint joue), sessions ouvertes à rejoindre, compteurs
  (sessions ouvertes, parties en cours, parties du jour), rencontres en cours avec score, derniers résultats du
  quartier, classement ; rafraîchi toutes les 5 s. Une session ouverte depuis plus de 6 h n'est plus proposée.
  Vibration + message quand un voisin rejoint ta session.
- **Tournois gratuits avec lots** (`0005_tournois.sql`) : l'admin crée un tournoi (titre, lot, places, date limite,
  WhatsApp de contact, règlement pré-rempli) ; inscription gratuite après acceptation du règlement ; élimination
  directe avec tirage au sort à chaque tour et exemption si nombre impair ; parties créées et suivies par la base ;
  arbitrage admin d'un match bloqué ; annulation (parties en cours => amicales). **Notifications dans l'appli**
  (cloche) : match prêt, qualifié, éliminé, tournoi lancé/annulé ; le vainqueur reçoit « Vous avez gagné le tournoi…
  Contactez l'équipe YIRI pour recevoir vos cadeaux » avec bouton WhatsApp ; l'admin est prévenu du gagnant.
  163 tests passent, dont un tournoi complet à 5 joueurs simulé (3 tours).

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
| Ludo sans argent | Encaisser des mises et payer le gagnant = organiser des paris (secteur réservé, cf. projet de décret LONAB) ; dette de jeu sans action en justice (art. 1965 C. civ.) ; litiges et fraude. Alternative retenue : jeu intégré + classement ; tournois à lots offerts par des commerçants à valider par un juriste. |
| Tournois gratuits (aucune mise) | Demande d'Alva : « cercle de jeu » pour attirer des inscriptions, prototype en vue de démarches. Version sans argent seulement ; une version payante ne serait codée qu'après autorisation. Le régime des concours gratuits à lots reste à vérifier (le Ludo étant surtout un jeu de hasard). |
| Croissance par parrainage avant l'inscription libre | Gratuit, sans intervention d'Alva, traçable. Inscription libre + SMS seulement pour l'ouverture large (coût ~0,20–0,26 $/SMS chez les fournisseurs internationaux, beaucoup moins en local : devis à demander). |

### Prochaines étapes
1. ~~Comptes GitHub et Supabase, schéma appliqué, « Confirm email » désactivé, code poussé~~ (fait le 21/12).
2. ~~Cloudflare (Worker `yiri`, déploiement automatique depuis `main`, adresse workers.dev activée)~~ (fait le 21/12).
3. **Premier test réel** : vérifier que Supabase accepte l'identifiant technique (voir « Points ouverts »).
4. Alva crée son compte admin avec le code affiché par `seed.sql`, puis génère les premiers codes.
5. Pilote fermé : 10 à 20 voisins, deux semaines, puis bilan.
6. Avant l'ouverture large : passer Supabase en formule Pro (sauvegardes, pas de mise en veille),
   compléter la charte et la politique de confidentialité, faire les démarches auprès de l'autorité
   de protection des données.

### Migrations appliquées en production
- `0001_schema_v1.sql` + `seed.sql` — 21/12/2026
- `0002_parrainage.sql` — appliquée (vérifiée le 21/12)
- `0003_ludo.sql` — appliquée (vérifiée le 21/12)
- `0004_ludo_messages.sql` — appliquée (vérifiée le 21/12)
- `0005_tournois.sql` — **à appliquer par Alva, après 0004** (fichier envoyé le 21/12). Sans elle, la cloche reste à 0
  et la création de tournoi échoue.

### Points ouverts / risques
- **Domaine de l'identifiant technique** (`VITE_LOGIN_DOMAIN`, par défaut `membres.yiri.app`) : si Supabase
  refuse ce format d'adresse, utiliser un domaine qu'Alva possède. À tester au premier déploiement.
- **Photos orphelines** : quand un admin supprime la publication d'un autre membre, les fichiers restent
  dans le stockage (Supabase interdit de les effacer en SQL). Prévoir un nettoyage périodique.
- **Textes légaux** : brouillons dans `src/pages/Legal.tsx`, passages [entre crochets] à compléter.
- **Formule gratuite Supabase** : le projet s'endort après une semaine sans activité. Pro avant l'ouverture.
- **Durée d'une partie de Ludo** : ~160 actions (lancers + coups) en moyenne. Rapide quand les deux joueurs sont
  connectés (rafraîchissement toutes les 2,5 s), longue en différé. Pistes : notifications push, mode « rapide » à 2 pions.
- Taille de l'appli : ~127 Ko compressés au premier chargement (React + Supabase), ensuite en cache.

## Historique
- **21/12/2026** — Démarrage. Schéma, sécurité, application V1, tests. Code dans l'espace de travail de Claude,
  en attente des comptes d'Alva pour la mise en ligne.
- **21/12/2026 (suite)** — Base installée par Alva dans Supabase (vérifié : zones présentes, profils
  inaccessibles sans connexion). Code poussé sur github.com/Alva226/Yiri.
- **21/12/2026 (suite)** — Hébergement Cloudflare en Worker avec fichiers statiques (`wrangler.jsonc`).
  Site en ligne ; vérifié : la page d'inscription interroge bien Supabase (faux code refusé).
  Prochaine action : Alva crée son compte admin avec le code issu de `seed.sql`.
- **21/12/2026 (suite)** — Parrainage codé, testé (25 nouveaux tests) et publié. Migration 0002 à coller
  dans Supabase par Alva. Message de présentation de YIRI rédigé pour les premiers invités.
- **21/12/2026 (suite)** — Demande d'Alva : défis de Ludo avec mises en argent. Partie argent refusée (raisons
  juridiques ci-dessus). Ludo intégré sans argent codé, testé et publié ; migration 0003 à appliquer.
  Le bouton « Publier » de la barre du bas devient un bouton flottant « + » sur le fil ; l'onglet Jeux prend sa place.
- **21/12/2026 (soir)** — Migrations 0002 et 0003 confirmées en production. Discussion entre joueurs codée, testée
  et publiée ; migration 0004 à appliquer.
- **21/12/2026 (soir, suite)** — Onglet Jeux refait en tableau de bord des rencontres (code seul, rien à appliquer
  dans Supabase). Question d'Alva sur l'inscription par e-mail et un nom de domaine court : réponse donnée
  (domaine via l'onglet Domaines de Cloudflare, puis SMTP externe type Brevo/Resend) ; en attente de ses choix.
- **21/12/2026 (soir, fin)** — Tournois gratuits + notifications codés, testés et publiés ; migration 0005 à appliquer.
- **21/12/2026 (soir, fin)** — Vidéo de présentation verticale de 46 s (vrais écrans, musique composée) ; sources dans
  `marketing/video/`. À refaire quand le nom de domaine définitif sera acheté (adresse affichée à la fin).
