create table if not exists public.profiles (
    user_id uuid primary key references auth.users (id) on delete cascade,
    username text not null unique check (username ~ '^[A-Za-z0-9_]{3,24}$'),
    display_name text not null default 'សមាជិក' check (char_length(display_name) between 1 and 60),
    avatar_url text check (avatar_url is null or char_length(avatar_url) <= 2048),
    bio text not null default '' check (char_length(bio) <= 180),
    profile_background text not null default 'blue'
        check (profile_background in ('blue', 'mint', 'violet', 'rose', 'amber', 'slate')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    is_verified boolean not null default false
);

create table if not exists public.article_comments (
    id uuid primary key default gen_random_uuid(),
    article_key text not null check (char_length(article_key) between 1 and 120),
    user_id uuid not null references public.profiles (user_id) on delete cascade,
    body text not null check (char_length(trim(body)) between 1 and 1500),
    is_hidden boolean not null default false,
    created_at timestamptz not null default now(),
    parent_id uuid references public.article_comments(id) on delete cascade,
    image_url text
);

alter table public.profiles
    add column if not exists is_verified boolean not null default false;

alter table public.article_comments
    add column if not exists parent_id uuid references public.article_comments(id) on delete cascade,
    add column if not exists image_url text;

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

create table if not exists public.notifications (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references public.profiles (user_id) on delete cascade,
    actor_id uuid references public.profiles (user_id) on delete set null,
    kind text not null check (kind in ('friend_request', 'friend_accepted', 'group_invite', 'group_message')),
    entity_id uuid,
    payload jsonb not null default '{}'::jsonb,
    read_at timestamptz,
    created_at timestamptz not null default now()
);

create index if not exists notifications_user_created_idx
    on public.notifications (user_id, created_at desc);

create table if not exists public.social_groups (
    id uuid primary key default gen_random_uuid(),
    name text not null check (char_length(trim(name)) between 2 and 60),
    description text not null default '' check (char_length(description) <= 240),
    owner_id uuid not null references public.profiles (user_id) on delete cascade,
    created_at timestamptz not null default now()
);

create table if not exists public.social_group_members (
    group_id uuid not null references public.social_groups (id) on delete cascade,
    user_id uuid not null references public.profiles (user_id) on delete cascade,
    role text not null default 'member' check (role in ('owner', 'member')),
    joined_at timestamptz not null default now(),
    primary key (group_id, user_id)
);

create index if not exists social_group_members_user_idx
    on public.social_group_members (user_id, joined_at desc);

create table if not exists public.social_group_messages (
    id uuid primary key default gen_random_uuid(),
    group_id uuid not null references public.social_groups (id) on delete cascade,
    user_id uuid not null references public.profiles (user_id) on delete cascade,
    body text not null check (char_length(trim(body)) between 1 and 1500),
    created_at timestamptz not null default now()
);

create index if not exists social_group_messages_recent_idx
    on public.social_group_messages (group_id, created_at desc);

create or replace function public.is_social_group_member(p_group_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
    select exists (
        select 1 from public.social_group_members
        where group_id = p_group_id and user_id = auth.uid()
    )
$$;

revoke all on function public.is_social_group_member(uuid) from public, anon;
grant execute on function public.is_social_group_member(uuid) to authenticated;

alter table public.notifications enable row level security;
alter table public.social_groups enable row level security;
alter table public.social_group_members enable row level security;
alter table public.social_group_messages enable row level security;

revoke all on public.notifications, public.social_groups, public.social_group_members, public.social_group_messages from anon, authenticated;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
grant select, insert, update, delete on public.social_groups to authenticated;
grant select, insert, delete on public.social_group_members to authenticated;
grant select, insert on public.social_group_messages to authenticated;

drop policy if exists "users read their notifications" on public.notifications;
create policy "users read their notifications"
    on public.notifications for select to authenticated
    using (user_id = auth.uid());

drop policy if exists "users mark their notifications read" on public.notifications;
create policy "users mark their notifications read"
    on public.notifications for update to authenticated
    using (user_id = auth.uid())
    with check (user_id = auth.uid());

drop policy if exists "users read groups they belong to" on public.social_groups;
create policy "users read groups they belong to"
    on public.social_groups for select to authenticated
    using (owner_id = auth.uid() or public.is_social_group_member(id));

drop policy if exists "users create groups as owner" on public.social_groups;
create policy "users create groups as owner"
    on public.social_groups for insert to authenticated
    with check (owner_id = auth.uid());

drop policy if exists "group owners update their groups" on public.social_groups;
create policy "group owners update their groups"
    on public.social_groups for update to authenticated
    using (owner_id = auth.uid())
    with check (owner_id = auth.uid());

drop policy if exists "group owners delete their groups" on public.social_groups;
create policy "group owners delete their groups"
    on public.social_groups for delete to authenticated
    using (owner_id = auth.uid());

drop policy if exists "members read group membership" on public.social_group_members;
create policy "members read group membership"
    on public.social_group_members for select to authenticated
    using (public.is_social_group_member(group_id));

drop policy if exists "owners add themselves or friends" on public.social_group_members;
create policy "owners add themselves or friends"
    on public.social_group_members for insert to authenticated
    with check (
        (
            user_id = auth.uid()
            and role = 'owner'
            and exists (select 1 from public.social_groups g where g.id = group_id and g.owner_id = auth.uid())
        )
        or (
            role = 'member'
            and exists (select 1 from public.social_groups g where g.id = group_id and g.owner_id = auth.uid())
            and exists (
                select 1 from public.friend_requests f
                where f.status = 'accepted'
                  and ((f.requester_id = auth.uid() and f.target_id = user_id)
                    or (f.target_id = auth.uid() and f.requester_id = user_id))
            )
        )
    );

drop policy if exists "users leave groups and owners remove members" on public.social_group_members;
create policy "users leave groups and owners remove members"
    on public.social_group_members for delete to authenticated
    using (
        user_id = auth.uid()
        or exists (select 1 from public.social_groups g where g.id = group_id and g.owner_id = auth.uid())
    );

drop policy if exists "members read group messages" on public.social_group_messages;
create policy "members read group messages"
    on public.social_group_messages for select to authenticated
    using (public.is_social_group_member(group_id));

drop policy if exists "members send group messages as themselves" on public.social_group_messages;
create policy "members send group messages as themselves"
    on public.social_group_messages for insert to authenticated
    with check (user_id = auth.uid() and public.is_social_group_member(group_id));

create or replace function public.notify_friend_request()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
    if tg_op = 'INSERT' and new.status = 'pending' then
        insert into public.notifications (user_id, actor_id, kind, entity_id, payload)
        values (new.target_id, new.requester_id, 'friend_request', new.id, '{}'::jsonb);
    elsif tg_op = 'UPDATE' and old.status = 'pending' and new.status = 'accepted' then
        insert into public.notifications (user_id, actor_id, kind, entity_id, payload)
        values (new.requester_id, new.target_id, 'friend_accepted', new.id, '{}'::jsonb);
    end if;
    return new;
end;
$$;

drop trigger if exists friend_request_notify on public.friend_requests;
create trigger friend_request_notify
after insert or update of status on public.friend_requests
for each row execute function public.notify_friend_request();

create or replace function public.notify_group_member_added()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    group_name text;
begin
    if new.role <> 'owner' and new.user_id <> auth.uid() then
        select name into group_name from public.social_groups where id = new.group_id;
        insert into public.notifications (user_id, actor_id, kind, entity_id, payload)
        values (new.user_id, auth.uid(), 'group_invite', new.group_id, jsonb_build_object('group_name', group_name));
    end if;
    return new;
end;
$$;

drop trigger if exists social_group_member_notify on public.social_group_members;
create trigger social_group_member_notify
after insert on public.social_group_members
for each row execute function public.notify_group_member_added();

create or replace function public.notify_group_message()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
    insert into public.notifications (user_id, actor_id, kind, entity_id, payload)
    select m.user_id, new.user_id, 'group_message', new.group_id,
           jsonb_build_object('message_id', new.id, 'preview', left(new.body, 120))
    from public.social_group_members m
    where m.group_id = new.group_id and m.user_id <> new.user_id;
    return new;
end;
$$;

drop trigger if exists social_group_message_notify on public.social_group_messages;
create trigger social_group_message_notify
after insert on public.social_group_messages
for each row execute function public.notify_group_message();

create table if not exists public.article_comment_reactions (
    comment_id uuid not null references public.article_comments(id) on delete cascade,
    user_id uuid not null references public.profiles(user_id) on delete cascade,
    emoji text not null check (char_length(emoji) between 1 and 16),
    created_at timestamptz not null default now(),
    primary key (comment_id, user_id, emoji)
);

create index if not exists article_comments_parent_idx on public.article_comments(parent_id, created_at);
alter table public.article_comment_reactions enable row level security;
revoke all on public.article_comment_reactions from anon, authenticated;
grant select on public.article_comment_reactions to anon, authenticated;
grant insert, delete on public.article_comment_reactions to authenticated;

drop policy if exists "comment reactions are public" on public.article_comment_reactions;
create policy "comment reactions are public" on public.article_comment_reactions for select to anon, authenticated using (true);

drop policy if exists "users react to comments as themselves" on public.article_comment_reactions;
create policy "users react to comments as themselves" on public.article_comment_reactions for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "users remove their own reactions" on public.article_comment_reactions;
create policy "users remove their own reactions" on public.article_comment_reactions for delete to authenticated using (user_id = auth.uid());

update public.profiles p
set is_verified = true
from auth.users u
where p.user_id = u.id
  and lower(u.email) = 'swen93562@gmail.com';

create index if not exists article_comments_public_idx
    on public.article_comments (article_key, created_at)
    where is_hidden = false;
