-- 0015 (safe to run more than once): CRM upgrade. Website and social links, dated 1-5 star ratings with notes, and an activity log (touchpoints).
alter table accounts add column if not exists website text, add column if not exists linkedin text, add column if not exists facebook text, add column if not exists instagram text;
alter table contacts add column if not exists website text, add column if not exists linkedin text, add column if not exists facebook text, add column if not exists instagram text;

create table if not exists crm_ratings (
  id uuid primary key default gen_random_uuid(),
  account_id uuid references accounts (id) on delete cascade,
  contact_id uuid references contacts (id) on delete cascade,
  stars int not null check (stars between 1 and 5),
  note text,
  created_by uuid default auth.uid() references profiles (id),
  created_at timestamptz not null default now(),
  constraint crm_ratings_one_target check ((account_id is null) <> (contact_id is null))
);
create index if not exists crm_ratings_account_idx on crm_ratings (account_id);
create index if not exists crm_ratings_contact_idx on crm_ratings (contact_id);

create table if not exists crm_touchpoints (
  id uuid primary key default gen_random_uuid(),
  account_id uuid references accounts (id) on delete cascade,
  contact_id uuid references contacts (id) on delete cascade,
  kind text not null default 'Note',
  body text not null,
  created_by uuid default auth.uid() references profiles (id),
  created_at timestamptz not null default now(),
  constraint crm_touchpoints_one_target check ((account_id is null) <> (contact_id is null))
);
create index if not exists crm_touchpoints_account_idx on crm_touchpoints (account_id);
create index if not exists crm_touchpoints_contact_idx on crm_touchpoints (contact_id);

do $$
declare t text;
begin
  foreach t in array array['crm_ratings', 'crm_touchpoints'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_sel', t); execute format('drop policy if exists %I on %I', t || '_ins', t); execute format('drop policy if exists %I on %I', t || '_upd', t); execute format('drop policy if exists %I on %I', t || '_del', t);
    execute format('create policy %I on %I for select using (can_view(''crm''))', t || '_sel', t);
    execute format('create policy %I on %I for insert with check (can_edit(''crm''))', t || '_ins', t);
    execute format('create policy %I on %I for update using (can_edit(''crm'')) with check (can_edit(''crm''))', t || '_upd', t);
    execute format('create policy %I on %I for delete using (can_edit(''crm''))', t || '_del', t);
    execute format('revoke all on %I from anon', t);
  end loop;
end $$;
notify pgrst, 'reload schema';
