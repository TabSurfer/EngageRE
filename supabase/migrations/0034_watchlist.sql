-- 0034 (safe to run more than once): each person's own watch list (starred properties, rehabs and listings) shown on Today.
-- Private to the person who starred it: nobody else can see or change another person's list.
create table if not exists watchlist (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null default auth.uid() references profiles (id) on delete cascade,
  kind text not null check (kind in ('property', 'rehab', 'listing')),
  item_id uuid not null,                              -- the property, rehab or listing that was starred
  property_id uuid not null references properties (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (profile_id, kind, item_id)
);
create index if not exists watchlist_profile_idx on watchlist (profile_id, created_at);
alter table watchlist enable row level security;
revoke all on watchlist from anon;
drop policy if exists watchlist_sel on watchlist;
drop policy if exists watchlist_ins on watchlist;
drop policy if exists watchlist_del on watchlist;
create policy watchlist_sel on watchlist for select using (profile_id = auth.uid());
create policy watchlist_ins on watchlist for insert with check (profile_id = auth.uid());
create policy watchlist_del on watchlist for delete using (profile_id = auth.uid());
notify pgrst, 'reload schema';
