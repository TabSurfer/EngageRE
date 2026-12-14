-- 0008: record flag color and the Drive Log.
alter table properties add column flag text not null default 'none' check (flag in ('none', 'green', 'yellow', 'red'));

create sequence drive_seq start 1000;
create table drive_logs (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references properties (id) on delete cascade,
  opportunity_id uuid references opportunities (id) on delete set null,
  name text not null default ('Drive-' || nextval('drive_seq')),
  drive_date date not null default current_date,
  driven_by uuid references profiles (id),
  crew_on_site boolean not null,
  time_driven text not null,
  notes text,
  photos_url text,
  doc_url text,
  created_at timestamptz not null default now()
);
create index drive_logs_property_idx on drive_logs (property_id);

alter table drive_logs enable row level security;
create policy drive_logs_sel on drive_logs for select using (can_view('properties'));
create policy drive_logs_ins on drive_logs for insert with check (can_edit('properties'));
create policy drive_logs_upd on drive_logs for update using (can_edit('properties')) with check (can_edit('properties'));
create policy drive_logs_del on drive_logs for delete using (can_edit('properties'));
