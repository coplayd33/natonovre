insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
    'civilization-images',
    'civilization-images',
    true,
    10485760,
    array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
    'site-assets',
    'site-assets',
    true,
    2097152,
    array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
    'profile-avatars',
    'profile-avatars',
    true,
    5242880,
    array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
    'article-comment-images',
    'article-comment-images',
    true,
    5242880,
    array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public can view profile avatars" on storage.objects;
create policy "Public can view profile avatars"
    on storage.objects for select to public
    using (bucket_id = 'profile-avatars');

drop policy if exists "Users upload own profile avatars" on storage.objects;
create policy "Users upload own profile avatars"
    on storage.objects for insert to authenticated
    with check (
        bucket_id = 'profile-avatars'
        and (storage.foldername(name))[1] = auth.uid()::text
    );

drop policy if exists "Users update own profile avatars" on storage.objects;
create policy "Users update own profile avatars"
    on storage.objects for update to authenticated
    using (
        bucket_id = 'profile-avatars'
        and (storage.foldername(name))[1] = auth.uid()::text
    )
    with check (
        bucket_id = 'profile-avatars'
        and (storage.foldername(name))[1] = auth.uid()::text
    );

drop policy if exists "Users delete own profile avatars" on storage.objects;
create policy "Users delete own profile avatars"
    on storage.objects for delete to authenticated
    using (
        bucket_id = 'profile-avatars'
        and (storage.foldername(name))[1] = auth.uid()::text
    );

drop policy if exists "Public can view civilization images" on storage.objects;
create policy "Public can view civilization images"
    on storage.objects for select to public
    using (bucket_id = 'civilization-images');

drop policy if exists "Admins upload civilization images" on storage.objects;
create policy "Admins upload civilization images"
    on storage.objects for insert to authenticated
    with check (
        bucket_id = 'civilization-images'
        and public.is_site_owner()
        and public.current_app_role() in ('owner', 'admin')
    );

drop policy if exists "Admins update civilization images" on storage.objects;
create policy "Admins update civilization images"
    on storage.objects for update to authenticated
    using (
        bucket_id = 'civilization-images'
        and public.is_site_owner()
        and public.current_app_role() in ('owner', 'admin')
    )
    with check (
        bucket_id = 'civilization-images'
        and public.is_site_owner()
        and public.current_app_role() in ('owner', 'admin')
    );

drop policy if exists "Admins delete civilization images" on storage.objects;
create policy "Admins delete civilization images"
    on storage.objects for delete to authenticated
    using (
        bucket_id = 'civilization-images'
        and public.is_site_owner()
        and public.current_app_role() in ('owner', 'admin')
    );

drop policy if exists "Public can view site assets" on storage.objects;
create policy "Public can view site assets"
    on storage.objects for select to public
    using (bucket_id = 'site-assets');

drop policy if exists "Admins upload site assets" on storage.objects;
create policy "Admins upload site assets"
    on storage.objects for insert to authenticated
    with check (
        bucket_id = 'site-assets'
        and public.is_site_owner()
        and public.current_app_role() in ('owner', 'admin')
    );

drop policy if exists "Admins update site assets" on storage.objects;
create policy "Admins update site assets"
    on storage.objects for update to authenticated
    using (
        bucket_id = 'site-assets'
        and public.is_site_owner()
        and public.current_app_role() in ('owner', 'admin')
    )
    with check (
        bucket_id = 'site-assets'
        and public.is_site_owner()
        and public.current_app_role() in ('owner', 'admin')
    );

drop policy if exists "Admins delete site assets" on storage.objects;
create policy "Admins delete site assets"
    on storage.objects for delete to authenticated
    using (
        bucket_id = 'site-assets'
        and public.is_site_owner()
        and public.current_app_role() in ('owner', 'admin')
    );

drop policy if exists "Public can view article comment images" on storage.objects;
create policy "Public can view article comment images"
    on storage.objects for select to public
    using (bucket_id = 'article-comment-images');

drop policy if exists "Users upload article comment images" on storage.objects;
create policy "Users upload article comment images"
    on storage.objects for insert to authenticated
    with check (
        bucket_id = 'article-comment-images'
        and (storage.foldername(name))[1] = auth.uid()::text
    );

drop policy if exists "Users delete article comment images" on storage.objects;
create policy "Users delete article comment images"
    on storage.objects for delete to authenticated
    using (
        bucket_id = 'article-comment-images'
        and (storage.foldername(name))[1] = auth.uid()::text
    );