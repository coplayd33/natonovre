create table if not exists public.profiles (
    user_id uuid primary key references auth.users (id) on delete cascade,
    username text not null unique check (username ~ '^[A-Za-z0-9_]{3,24}$'),
    display_name text not null default 'សមាជិក' check (char_length(display_name) between 1 and 60),
    avatar_url text check (avatar_url is null or char_length(avatar_url) <= 2048),
    bio text not null default '' check (char_length(bio) <= 180),
    profile_background text not null default 'blue'
        check (profile_background in ('blue', 'mint', 'violet', 'rose', 'amber', 'slate')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists public.article_comments (
    id uuid primary key default gen_random_uuid(),
    article_key text not null check (char_length(article_key) between 1 and 120),
    user_id uuid not null references public.profiles (user_id) on delete cascade,
    body text not null check (char_length(trim(body)) between 1 and 1500),
    is_hidden boolean not null default false,
    created_at timestamptz not null default now()
);

create index if not exists article_comments_public_idx
    on public.article_comments (article_key, created_at)
    where is_hidden = false;

create table if not exists public.friend_requests (
    id uuid primary key default gen_random_uuid(),
    requester_id uuid not null references public.profiles (user_id) on delete cascade,
    target_id uuid not null references public.profiles (user_id) on delete cascade,
    status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
    created_at timestamptz not null default now(),
    responded_at timestamptz,
    constraint friend_request_not_self check (requester_id <> target_id),
    constraint friend_request_pair_unique unique (requester_id, target_id)
);

create index if not exists friend_requests_target_pending_idx
    on public.friend_requests (target_id, created_at desc)
    where status = 'pending';

create or replace function public.set_profile_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
    new.updated_at = now();
    return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function public.set_profile_updated_at();

create or replace function public.create_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    base_name text;
    default_username text;
    user_display_name text;
begin
    base_name := lower(regexp_replace(
        coalesce(new.raw_user_meta_data->>'preferred_username', split_part(coalesce(new.email, 'member'), '@', 1)),
        '[^a-z0-9_]', '', 'g'
    ));
    if char_length(base_name) < 3 then base_name := 'member'; end if;
    default_username := left(base_name, 16) || '_' || left(replace(new.id::text, '-', ''), 6);
    user_display_name := left(coalesce(
        nullif(new.raw_user_meta_data->>'full_name', ''),
        nullif(new.raw_user_meta_data->>'name', ''),
        'សមាជិក'
    ), 60);

    insert into public.profiles (user_id, username, display_name)
    values (new.id, default_username, user_display_name)
    on conflict (user_id) do nothing;
    return new;
end;
$$;

drop trigger if exists auth_user_create_profile on auth.users;
create trigger auth_user_create_profile
after insert on auth.users
for each row execute function public.create_profile_for_new_user();

insert into public.profiles (user_id, username, display_name)
select
    u.id,
    'member_' || left(replace(u.id::text, '-', ''), 8),
    left(coalesce(nullif(u.raw_user_meta_data->>'full_name', ''), nullif(u.raw_user_meta_data->>'name', ''), 'សមាជិក'), 60)
from auth.users u
on conflict (user_id) do nothing;

create or replace function public.respond_to_friend_request(p_request_id uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
    update public.friend_requests
    set status = case when p_accept then 'accepted' else 'rejected' end,
        responded_at = now()
    where id = p_request_id
      and target_id = auth.uid()
      and status = 'pending';

    if not found then
        raise exception 'Friend request not found, already answered, or not addressed to this user.';
    end if;
end;
$$;

revoke all on function public.respond_to_friend_request(uuid, boolean) from public, anon;
grant execute on function public.respond_to_friend_request(uuid, boolean) to authenticated;

alter table public.profiles enable row level security;
alter table public.article_comments enable row level security;
alter table public.friend_requests enable row level security;

revoke all on public.profiles, public.article_comments, public.friend_requests from anon, authenticated;
grant select on public.profiles to anon, authenticated;
grant insert, update on public.profiles to authenticated;
grant select on public.article_comments to anon, authenticated;
grant insert, update, delete on public.article_comments to authenticated;
grant select, insert, delete on public.friend_requests to authenticated;

drop policy if exists "profiles are publicly readable" on public.profiles;
create policy "profiles are publicly readable"
    on public.profiles for select to anon, authenticated
    using (true);

drop policy if exists "users create their own profile" on public.profiles;
create policy "users create their own profile"
    on public.profiles for insert to authenticated
    with check (user_id = auth.uid());

drop policy if exists "users update their own profile" on public.profiles;
create policy "users update their own profile"
    on public.profiles for update to authenticated
    using (user_id = auth.uid())
    with check (user_id = auth.uid());

drop policy if exists "read visible article comments" on public.article_comments;
create policy "read visible article comments"
    on public.article_comments for select to anon, authenticated
    using (is_hidden = false or public.current_app_role() in ('owner', 'admin'));

drop policy if exists "signed-in users post as themselves" on public.article_comments;
create policy "signed-in users post as themselves"
    on public.article_comments for insert to authenticated
    with check (user_id = auth.uid() and is_hidden = false);

drop policy if exists "comment owners delete their comments" on public.article_comments;
create policy "comment owners delete their comments"
    on public.article_comments for delete to authenticated
    using (user_id = auth.uid() or public.current_app_role() in ('owner', 'admin'));

drop policy if exists "admins moderate article comments" on public.article_comments;
create policy "admins moderate article comments"
    on public.article_comments for update to authenticated
    using (public.current_app_role() in ('owner', 'admin'))
    with check (public.current_app_role() in ('owner', 'admin'));

drop policy if exists "participants read friend requests" on public.friend_requests;
create policy "participants read friend requests"
    on public.friend_requests for select to authenticated
    using (requester_id = auth.uid() or target_id = auth.uid());

drop policy if exists "users send friend requests as themselves" on public.friend_requests;
create policy "users send friend requests as themselves"
    on public.friend_requests for insert to authenticated
    with check (requester_id = auth.uid() and status = 'pending');

drop policy if exists "requesters cancel pending requests" on public.friend_requests;
create policy "requesters cancel pending requests"
    on public.friend_requests for delete to authenticated
    using (requester_id = auth.uid() and status = 'pending');
