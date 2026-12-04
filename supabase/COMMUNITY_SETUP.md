# Community features setup

Run `community.sql` in the Supabase SQL Editor after `schema.sql`.

## Google sign-in

1. In Supabase, open **Authentication → Sign In / Providers → Google** and enable Google.
2. Create OAuth credentials in Google Cloud Console. Copy the callback URL shown by Supabase into the Google OAuth client's authorized redirect URIs.
3. Enter the Google Client ID and Client Secret in the Supabase Google provider settings only. Do not put the Google Client Secret in this repository or browser config.
4. In **Authentication → URL Configuration**, set the Site URL to `https://rokika.shop` and add the exact redirect URLs for the main site and the admin site after it is hosted, such as `https://rokika.shop/**` and `https://admin.rokika.shop/**`.

The main site has a Google login button. A user profile row is created automatically when the OAuth user is first created. Users can update their display name, unique username, HTTPS avatar URL, background preset, bio, and set a password while signed in.

## Profiles, friends, and comments

- Profiles are public; only the authenticated profile owner can edit their own profile.
- Authenticated users can post comments as themselves. Comments are public unless hidden by an owner/admin.
- Friend requests are visible to their participants. The recipient can accept or reject through the `respond_to_friend_request` function.
- `article_comments.article_key` uses the civilization article `id` value, for example `civ_1`.
- Civilization JSON can contain `images: ["https://...", "https://..."]`. The admin portal gallery field writes these URLs into `data.images`.

## Google provider prerequisite

The website cannot complete Google OAuth until a Google OAuth client ID and secret are configured in Supabase. The secret stays in Supabase provider settings; only the Supabase publishable key is used in browser code.
