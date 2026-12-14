# engageRE (release 1 prototype)

Supabase (database, logins, permissions) plus a React web app. Release 1 covers MLS and Direct opportunities from acquisition to closing.

## What is in here
- `supabase/migrations/` numbered database changes. Run in order. Never edit one after it is applied; add a new number.
- `supabase/seed.sql` sample data for the TEST project only.
- `supabase/tests/` rule and security tests; `supabase/run_tests.sh` runs them against a scratch Postgres.
- `web/` the app (Vite, React, TypeScript). Built so far: login, approval gate, navigation, live Properties page with search and duplicate-safe add.

## Rules enforced in the database
- A property address or APN exists once (add_property reports "exists" instead of duplicating).
- Unlimited opportunities per property, one purchase per property.
- Lost needs a reason. Listing needs a purchased opportunity. Accepting an offer sets Pending and estimated close.
- The first login becomes Manager. Others get the role from a manager invite. While `testing_mode` is true (app_settings) every active user can edit everything; set it to false to apply the role matrix.

## Deploy
1. GitHub: create a private repository under your own login, upload this folder.
2. Supabase: create two projects, `engagere-test` and `engagere-prod`. In each, open SQL Editor and run `0001_core_schema.sql`, `0002_views_functions_security.sql`, `0003_counties_lists_contacts.sql`, then `0004_api_grants.sql`, then `0005_opportunity_owner_stage.sql`, then `0006_user_names.sql`, then `0007_note_types_pins.sql`, then `0008_flag_drive_log.sql`. In test only, run `seed.sql`. (Later: Supabase CLI `supabase db push`.)
3. Supabase Authentication settings: turn email confirmation on or off as you prefer for testers; add your site URL under URL Configuration.
4. Host (Vercel or Netlify, check current terms): import the GitHub repo, root directory `web`, build command `npm run build`, output `dist`. Add environment variables `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (Project Settings, API; use the anon key only, never the service_role key).
5. Domain: add your domain in the host, then create the DNS record it shows.
6. Sign in once yourself first so you become the Manager, then invite testers in the `invites` table (Settings page comes in the next slice).

## Local
`cd web && npm install && cp .env.example .env.local && npm run dev`

## Tests
`PGHOST=... PGPORT=... PGUSER=postgres supabase/run_tests.sh`
