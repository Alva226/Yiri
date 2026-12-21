# Mettre YIRI en ligne

Trois services gratuits pour démarrer : **GitHub** (le code), **Supabase** (la base, les comptes, les
photos), **Cloudflare Pages** (le site). Tous les comptes sont au nom d'Alva.

## 1. Supabase — la base de données

1. Sur supabase.com : *New project* → nom `yiri` → région **West EU (Paris)** ou **Central EU (Frankfurt)**.
   Garder le mot de passe de la base dans un endroit sûr.
2. *SQL Editor* → *New query* → coller tout le contenu de `supabase/migrations/0001_schema_v1.sql` → *Run*.
3. Nouvelle requête → coller `supabase/seed.sql` → *Run*. **Le résultat affiche le code admin** (8 caractères,
   valable 7 jours). C'est avec lui qu'Alva crée son compte.
4. *Authentication* → *Sign In / Providers* → *Email* : laisser activé, **désactiver « Confirm email »**.
5. *Authentication* → *Policies* (ou *Passwords*) : longueur minimale du mot de passe **8**.
6. *Project Settings* → *API* : noter l'**URL du projet** et la clé **anon / publishable**. Cette clé est
   publique par conception (elle finit dans l'appli) ; la sécurité repose sur les règles de la base.
   Ne jamais partager la clé `service_role` / `secret`.

## 2. Les réglages de l'appli

Créer `.env.production` à la racine (il peut être versionné : il ne contient que des valeurs publiques) :

```
VITE_SUPABASE_URL=https://<projet>.supabase.co
VITE_SUPABASE_ANON_KEY=<clé anon ou publishable>
VITE_LOGIN_DOMAIN=membres.yiri.app
```

## 3. Cloudflare Pages — le site

1. Cloudflare → *Workers & Pages* → *Create* → *Pages* → *Connect to Git* → choisir le dépôt `yiri`.
2. Build command : `npm run build` — Output directory : `dist`.
3. *Save and deploy*. L'adresse ressemble à `https://yiri.pages.dev`.
4. Retour dans Supabase → *Authentication* → *URL Configuration* → *Site URL* = cette adresse.

Chaque modification poussée sur GitHub redéploie le site automatiquement.

## 4. Premier lancement

1. Ouvrir le site → *J'ai un code d'invitation* → code admin → créer le compte d'Alva.
2. *Modération* → *Invitations* → créer quelques codes → les envoyer par WhatsApp.
3. Sur Android : *Profil* → *Installer l'application*. Sur iPhone : *Partager* → *Sur l'écran d'accueil*.

## Mises à jour de la base

Chaque nouveau fichier `supabase/migrations/000X_….sql` se colle une seule fois dans *SQL Editor* → *Run*,
dans l'ordre des numéros. Le journal indique lesquels sont déjà appliqués.

## Opérations courantes

| Besoin | Où |
|---|---|
| Un membre a oublié son mot de passe | Sa fiche → *Options* → *Réinitialiser son mot de passe* |
| Nommer un modérateur | Sa fiche → *Options* → *Nommer modérateur* |
| Suspendre un compte | Sa fiche → *Options* → *Suspendre* |
| Voir les signalements | Onglet *Modération* |
| Régler le parrainage (codes par membre) | *Modération* → *Invitations* → « Parrainage par les membres » |
| Voir qui a invité qui | *Modération* → *Membres* |
| Rejouer les tests de sécurité (développeur) | `npm run test:db` avec un PostgreSQL + PostGIS local |
