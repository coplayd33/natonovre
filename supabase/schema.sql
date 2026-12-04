create table if not exists public.app_roles (
    user_id uuid primary key references auth.users (id) on delete cascade,
    role text not null check (role in ('owner', 'admin', 'contributor')) default 'contributor',
    created_at timestamptz not null default now()
);

create table if not exists public.content_items (
    id uuid primary key default gen_random_uuid(),
    content_type text not null check (content_type in ('quiz', 'math', 'civilization')),
    data jsonb not null,
    approved boolean not null default false,
    created_by uuid references auth.users (id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists public.site_settings (
    key text primary key,
    value jsonb not null,
    updated_by uuid references auth.users (id) on delete set null,
    updated_at timestamptz not null default now()
);

create index if not exists content_items_public_idx
    on public.content_items (content_type, created_at)
    where approved = true;

create or replace function public.current_app_role()
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
    select role from public.app_roles where user_id = auth.uid()
$$;

create or replace function public.is_site_owner()
returns boolean
language sql
stable
security definer
set search_path = public, auth, pg_temp
as $$
    select exists (
        select 1
        from auth.users
        where id = auth.uid()
          and lower(email) = 'swen93562@gmail.com'
    )
$$;

create or replace function public.set_content_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
    new.updated_at = now();
    return new;
end;
$$;

drop trigger if exists content_items_set_updated_at on public.content_items;
create trigger content_items_set_updated_at
before update on public.content_items
for each row execute function public.set_content_updated_at();

drop trigger if exists site_settings_set_updated_at on public.site_settings;
create trigger site_settings_set_updated_at
before update on public.site_settings
for each row execute function public.set_content_updated_at();

alter table public.app_roles enable row level security;
alter table public.content_items enable row level security;
alter table public.site_settings enable row level security;

revoke all on public.app_roles from anon, authenticated;
revoke all on public.content_items from anon, authenticated;
revoke all on public.site_settings from anon, authenticated;
grant select on public.app_roles to authenticated;
grant select on public.content_items to anon, authenticated;
grant insert, update, delete on public.content_items to authenticated;
grant select on public.site_settings to anon, authenticated;
grant insert, update on public.site_settings to authenticated;

drop policy if exists "users read own role" on public.app_roles;
create policy "users read own role"
    on public.app_roles for select to authenticated
    using (user_id = auth.uid() or public.current_app_role() in ('owner', 'admin'));

drop policy if exists "visitors read approved content" on public.content_items;
create policy "visitors read approved content"
    on public.content_items for select to anon
    using (approved = true);

drop policy if exists "admins read all content" on public.content_items;
create policy "admins read all content"
    on public.content_items for select to authenticated
    using (public.is_site_owner() and public.current_app_role() in ('owner', 'admin'));

drop policy if exists "admins manage all content" on public.content_items;
create policy "admins manage all content"
    on public.content_items for all to authenticated
    using (public.is_site_owner() and public.current_app_role() in ('owner', 'admin'))
    with check (public.is_site_owner() and public.current_app_role() in ('owner', 'admin'));

drop policy if exists "contributors submit questions" on public.content_items;
create policy "contributors submit questions"
    on public.content_items for insert to authenticated
    with check (
        public.current_app_role() = 'contributor'
        and content_type in ('quiz', 'math')
        and approved = false
        and created_by = auth.uid()
    );

drop policy if exists "visitors read site settings" on public.site_settings;
create policy "visitors read site settings"
    on public.site_settings for select to anon, authenticated
    using (true);

drop policy if exists "admins manage site settings" on public.site_settings;
create policy "admins manage site settings"
    on public.site_settings for all to authenticated
    using (public.is_site_owner() and public.current_app_role() in ('owner', 'admin'))
    with check (public.is_site_owner() and public.current_app_role() in ('owner', 'admin'));

-- After creating the owner's account, run this once with the real account email:
-- insert into public.app_roles (user_id, role)
-- select id, 'owner' from auth.users where email = 'OWNER_EMAIL_HERE'
-- on conflict (user_id) do update set role = excluded.role;
