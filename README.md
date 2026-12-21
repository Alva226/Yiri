# YIRI

Réseau social de quartier, géo-contextualisé, pour le Burkina Faso. Pilote : Somgandé (Ouagadougou).

- **État du projet, décisions, prochaines étapes :** [JOURNAL.md](JOURNAL.md)
- **Mise en ligne pas à pas :** [DEPLOIEMENT.md](DEPLOIEMENT.md)

## Technique

| Partie | Outil |
|---|---|
| Application | PWA React 19 + Vite, TypeScript strict, routeur par ancre (#) |
| Base, comptes, photos | Supabase : PostgreSQL + PostGIS, Auth, Storage |
| Sécurité | Row Level Security + droits par colonne ; actions sensibles en fonctions SQL |
| Hébergement | Cloudflare Pages (site statique) |

```
supabase/
  migrations/0001_schema_v1.sql   schéma, règles d'accès, fonctions
  seed.sql                        Somgandé + code admin
  tests/                          tests de sécurité (PostgreSQL local)
src/
  lib/        accès aux données, session, formats, compression d'images
  components/ éléments d'interface
  pages/      écrans
```

```bash
npm install
cp .env.example .env.local   # renseigner l'URL et la clé anon Supabase
npm run dev                  # développement
npm run build                # vérification des types + version de production
npm run test:db              # tests de sécurité (PGHOST/PGPORT/PGUSER vers un PostgreSQL avec PostGIS)
```
