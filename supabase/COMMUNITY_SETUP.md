# Community features setup

Run the latest `community.sql` in the Supabase SQL Editor after `schema.sql`. It creates profile, friend, comment, notification, group, group-member, and group-message tables and their RLS policies/triggers. If the project already has an earlier version of this SQL, run the latest file again to add the social hub tables.

Run `storage_setup.sql` after `schema.sql` to enable profile-avatar and civilization-image uploads. The profile-avatar bucket allows signed-in users to upload only under their own user-id folder. If profile image upload reports a missing bucket or permission error, rerun this SQL in the Supabase SQL Editor.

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
- Friend-request, group-invite, and group-message events create private notifications for the recipient.
- Users can create groups, invite accepted friends, and exchange messages. Group data is readable only to members; only group owners can invite friends or manage a group.
- `article_comments.article_key` uses the civilization article `id` value, for example `civ_1`.
- Civilization JSON can contain `images: ["https://...", "https://..."]`. The admin portal gallery field writes these URLs into `data.images`.

## Google provider prerequisite

The website cannot complete Google OAuth until a Google OAuth client ID and secret are configured in Supabase. The secret stays in Supabase provider settings; only the Supabase publishable key is used in browser code.
