# Velora — GitHub-ready starter

Mobile-first movie catalogue and membership app built with HTML/CSS/JavaScript and Supabase.

## Features
- Email/password signup and login
- Public movie catalogue, search and genre filter
- Favorites
- 7 / 30 / 90 day membership plans
- UPI ID + UTR payment request submission
- Admin panel for movie/poster/link management
- Admin approval/rejection with atomic membership activation
- Private download-link table protected by RLS

## Important before publishing
1. Review `config.js`. The Supabase URL and publishable key are client-safe. Never add a `service_role` or secret key.
2. Confirm the three plan prices in `config.js`. They are sample amounts, not your confirmed prices.
3. Run `sql/01_make_admin.sql` in Supabase SQL Editor and confirm the result says `admin`.
4. Run `sql/02_secure_functions_and_downloads.sql` in Supabase SQL Editor. It expects the existing tables/columns described below and the existing `public.is_velora_admin()` helper.
5. Confirm the `velora-posters` bucket exists and is public for poster viewing. Existing admin upload policies must allow admins to upload.
6. The app only supports authorized movie distribution links. Do not upload or share copyrighted movies without distribution rights.
7. Configure Supabase Auth email confirmation / redirect URLs for your deployed domain.

## Expected existing schema
- `profiles(id, role)` linked to `auth.users(id, email)` with role `user` or `admin`
- `movies(id, title, poster_url, description, release_year, genre, language, rating, quality, file_size, is_premium, is_featured, is_visible, created_at)`
- `memberships(id, user_id, plan_days, starts_at, expires_at, status, created_at)`
- `payment_requests(id, user_id, plan_days, amount, utr, screenshot_url, status, admin_note, created_at, reviewed_at)`
- `favorites(user_id, movie_id)`
- `is_velora_admin()` security helper

The secure SQL creates a separate `velora_movie_links(movie_id, download_url, created_at)` table. It does not rely on the earlier `movie_downloads` table.

## Deploy with GitHub + Netlify
1. Extract the ZIP.
2. Create a GitHub repository named `velora`.
3. Upload the extracted project files/folders to the repository root (not the ZIP itself).
4. In Netlify, choose **Add new site → Import an existing project** and connect that GitHub repository.
5. Build command: leave blank. Publish directory: `.` (repository root).
6. After deployment, test signup/login, movie catalogue, UTR submission, and admin access.

## Payment safety
Manual UPI verification is performed by an admin. Verify the transaction in your own UPI/bank app before approving. Never approve based only on a screenshot or user-provided claim. The SQL approval function creates membership only after the admin clicks Approve.
