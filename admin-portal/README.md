# Nato Novex Admin Portal

This folder is the separate admin/contributor site intended for `admin.rokika.shop`. It uses Supabase Auth and the `content_items` table defined in `../supabase/schema.sql`.

## Setup

1. Create a Supabase project and run `supabase/schema.sql` in the SQL Editor.
2. Run `supabase/storage_setup.sql` after `schema.sql` to create the public `civilization-images` and `profile-avatars` buckets. Public visitors can read images; only owner/admin accounts can manage civilization images, while signed-in users can manage files in their own profile-avatar folder. Civilization images are limited to 10 MB and profile avatars to 5 MB each.
3. In Authentication, create the owner account and invite contributor accounts. Public sign-up is intentionally not exposed in this portal.
4. Add the owner role in SQL Editor, replacing the email:

```sql
insert into public.app_roles (user_id, role)
select id, 'owner' from auth.users where email = 'OWNER_EMAIL_HERE'
on conflict (user_id) do update set role = excluded.role;
```

5. Add contributors as needed by inserting their `auth.users.id` with role `contributor`. Use role `admin` for trusted full administrators.
6. Copy the Supabase Project URL and Publishable/anon key into `config.js`. These browser values are public; database access is restricted by RLS. Never place a `service_role` key in this folder.
7. Create a separate GitHub repository for this portal, upload the contents of this folder to its root, enable GitHub Pages, and set its custom domain to `admin.rokika.shop`.
8. In Porkbun DNS, add a CNAME for host `admin` pointing to `coplayd33.github.io`, then enable HTTPS in that repository's Pages settings after DNS validates.

## Content format

- `quiz`: `{ "id": "q_...", "difficulty": "normal", "question": "...", "options": ["A", "B", "C", "D"], "correctIndex": 0 }`
- `math`: `{ "id": "math_...", "grade": "ថ្នាក់ទី ៧", "topic": "...", "problem": "...", "options": ["A", "B", "C", "D"], "correctIndex": 0, "hint": "...", "solution": "..." }`
- `civilization`: use the existing site's shape: `title`, `image`, `images`, `content`, `quizQuestion`, `quizOptions`, `quizCorrectIndex`, plus optional `likes`. Uploaded gallery image URLs are saved in `images`.

Contributors can submit quiz and math items but cannot read submissions or access the management list. Only approved items are readable to public visitors. The main site still needs its Supabase read adapter and a one-time content import before this portal can sync live data; do not enable it against the public site until those steps are complete.
