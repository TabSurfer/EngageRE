-- 0013: CRM records remember who created them (the owner), and imports keep a history.
alter table accounts add column created_by uuid references profiles (id) default auth.uid();
alter table contacts add column created_by uuid references profiles (id) default auth.uid();
create index contacts_created_by_idx on contacts (created_by);
create index accounts_created_by_idx on accounts (created_by);

create table import_runs (
  id uuid primary key default gen_random_uuid(),
  source text not null,
  file_name text,
  created_by uuid default auth.uid() references profiles (id),
  created_at timestamptz not null default now(),
  new_count int not null default 0,
  updated_count int not null default 0,
  skipped_count int not null default 0
);
alter table import_runs enable row level security;
create policy import_runs_sel on import_runs for select using (can_view('properties'));
create policy import_runs_ins on import_runs for insert with check (can_edit('properties'));
revoke all on import_runs from anon;
notify pgrst, 'reload schema';
