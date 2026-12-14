-- 0009: property messages with tags, pinning and @mentions, plus a per-person "seen" record for the bell.
create table messages (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references properties (id) on delete cascade,
  author_id uuid not null default auth.uid() references profiles (id),
  body text not null check (length(trim(body)) > 0),
  tag text not null default 'General' check (tag in ('General', 'Rehab', 'Listing', 'Escrow', 'Eviction', 'Title')),
  pinned boolean not null default false,
  mentions uuid[] not null default '{}',          -- profile ids tagged with @
  created_at timestamptz not null default now()
);
create index messages_property_idx on messages (property_id, created_at desc);
create index messages_mentions_idx on messages using gin (mentions);

create table message_seen (
  profile_id uuid not null default auth.uid() references profiles (id) on delete cascade,
  message_id uuid not null references messages (id) on delete cascade,
  seen_at timestamptz not null default now(),
  primary key (profile_id, message_id)
);

alter table messages enable row level security;
alter table message_seen enable row level security;
create policy messages_sel on messages for select using (can_view('properties'));
create policy messages_ins on messages for insert with check (can_edit('properties') and author_id = auth.uid());
-- anyone who can edit may pin or unpin; only the author can change the text
create policy messages_upd on messages for update using (can_edit('properties')) with check (can_edit('properties'));
create policy messages_del on messages for delete using (author_id = auth.uid() or current_role_name() = 'manager');
create policy seen_sel on message_seen for select using (profile_id = auth.uid());
create policy seen_ins on message_seen for insert with check (profile_id = auth.uid());
create policy seen_del on message_seen for delete using (profile_id = auth.uid());

revoke all on messages, message_seen from anon;
