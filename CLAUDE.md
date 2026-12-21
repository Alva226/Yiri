# Consignes pour Claude sur le projet YIRI

- Alva porte le projet et n'est pas développeur ; Claude écrit tout le code. Échanges en français,
  explications sans jargon, une action concrète à la fois pour Alva.
- **Lire `JOURNAL.md` avant toute chose** : état, décisions, prochaines étapes, points ouverts.
  Le mettre à jour (section « État » + « Historique ») à la fin de chaque séance de travail.
- La sécurité vit dans la base (`supabase/migrations/`). Toute modification du schéma passe par une
  nouvelle migration numérotée (`0002_…sql`), jamais par une retouche de `0001`, et s'accompagne
  de tests dans `supabase/tests/01_security_tests.sql` (`npm run test:db`).
- Avant chaque envoi sur GitHub : `npm run build` doit passer (vérification des types incluse).
- Les comptes (GitHub, Supabase, Cloudflare) sont au nom d'Alva. Ne jamais demander ni stocker la clé
  secrète Supabase (`service_role` / `sb_secret_…`) ni le mot de passe de la base. La clé
  `sb_publishable_…` est publique par conception et vit dans `.env.production`.
- Production : Supabase projet `nzgjtdrkzznaoekkjlsx` ; code sur github.com/Alva226/Yiri (branche `main`,
  déployée automatiquement par Cloudflare — Worker `yiri`, configuration `wrangler.jsonc`) ;
  site : https://yiri.ouedraogoisaacalvarez.workers.dev/
