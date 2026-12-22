# GYMCORE

Responsive, installable web app starter for the GYMCORE multi-gym platform.

## Included
- Responsive dark/neon-green interface
- Supabase email/password sign-in
- Public account registration (metadata includes full_name and phone)
- Reads the signed-in user's `profiles` row
- Role-aware starter dashboard for `super_admin`, `gym_owner`, and `gym_member`
- Basic count queries against the existing `gyms`, `profiles`, `members`, `memberships`, and `payments` tables
- PWA manifest and service worker

## Supabase project
The supplied project URL and publishable key are configured in `config.js`.
A publishable key is intended for browser use. Never place a Supabase secret/service_role key or database password in frontend files.

## Deploy to GitHub Pages
1. Extract this ZIP.
2. Open your `hmntthgnn-art/gymcore` repository.
3. Choose **Add file → Upload files**.
4. Upload the contents of this folder (not the enclosing GYMCORE folder).
5. Commit the files to the `main` branch.
6. In **Settings → Pages**, choose **Deploy from a branch**, select `main` and `/ (root)`, then Save.
7. Wait for GitHub Pages to publish the site.

## Supabase Auth setup
1. In Supabase Dashboard, open Authentication → URL Configuration.
2. Add your published GitHub Pages URL to **Site URL** and **Redirect URLs**.
3. Confirm email settings suit your intended signup flow.
4. The database must have the `public.handle_new_user()` trigger configured to create a profile with the fixed `gym_member` role. This project does not change your database schema.
5. Keep Row Level Security enabled and review policies before real customer data is used.

## Important current limitations
This is a working frontend foundation, not a completed production SaaS. It does not yet implement gym-owner applications/approval, member-to-gym onboarding, attendance entry, package editing, payment processing, workout/diet plans, progress photos, or a full super-admin management console. Those require additional database schema, secure policies/RPCs, and tested workflows. Do not treat the dashboard placeholders as completed business features.

## Supabase CLI
The commands `supabase login`, `supabase init`, and `supabase link --project-ref ...` are only needed when managing migrations, Edge Functions, or local Supabase development. They are not required to upload this static website to GitHub Pages.
