# Nato Novex In-Site Admin

Administration now lives inside the main website. The old `/admin-portal/` path redirects to the main site admin login. The embedded panel uses Supabase Auth and requires an `owner` or `admin` row in `app_roles`.

## Setup

1. Create a Supabase project and run `supabase/schema.sql` in the SQL Editor.
2. Run `supabase/storage_setup.sql` after `schema.sql` to create the public `civilization-images`, `profile-avatars`, and `site-assets` buckets. Public visitors can read images; only owner/admin accounts can manage civilization images and site assets, while signed-in users can manage files in their own profile-avatar folder. Civilization images are limited to 10 MB, site logos to 2 MB, and profile avatars to 5 MB each.
3. If this project was already initialized, rerun the updated `schema.sql` and `storage_setup.sql` so the `site_settings` table and `site-assets` bucket are created.
4. In Supabase Authentication, create the owner account. Public sign-up is intentionally not exposed on the website.
5. Add the owner role in SQL Editor, replacing the email:

```sql
insert into public.app_roles (user_id, role)
select id, 'owner' from auth.users where email = 'OWNER_EMAIL_HERE'
on conflict (user_id) do update set role = excluded.role;
```

6. To add trusted administrators, insert their `auth.users.id` into `app_roles` with role `admin`.
7. Keep the Supabase Project URL and Publishable/anon key in `admin-portal/config.js`, which the main site loads. These browser values are public; database access is restricted by RLS. Never place a `service_role` key in the repository.

## Publishing

- Use the **Admin** button in the main website header. After Supabase Auth verifies the account and its role, the existing in-site panel can save branding and quiz, math, and civilization content to Supabase.
- Admin/owner-created content is approved by default. Only approved content is shown to public visitors.
- After saving content or branding, refresh the public site. It loads approved content and shared branding from Supabase on startup.

## Content format

- `quiz`: `{ "id": "q_...", "difficulty": "normal", "question": "...", "options": ["A", "B", "C", "D"], "correctIndex": 0 }`
- `math`: `{ "id": "math_...", "grade": "ថ្នាក់ទី ៧", "topic": "...", "problem": "...", "options": ["A", "B", "C", "D"], "correctIndex": 0, "hint": "...", "solution": "..." }`
- `civilization`: use the existing site's shape: `title`, `image`, `images`, `content`, `quizQuestion`, `quizOptions`, `quizCorrectIndex`, plus optional `likes`. Uploaded gallery image URLs are saved in `images`.

Only approved items are readable to public visitors. Content previously stored in browser storage is not automatically imported into Supabase; recreate it from the in-site admin panel if it needs to be shared publicly.
