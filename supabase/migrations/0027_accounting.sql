-- 0027 (safe to run more than once): Accounting tab. QuickBooks lines (loaded from a file now, from the API later) and manual lines
-- for an opportunity. Confirming the file stamps who and when and closes it: lines can no longer be added, changed or removed until it is reopened.
create table if not exists accounting_files (
  opportunity_id uuid primary key references opportunities (id) on delete cascade,
  property_id uuid not null references properties (id) on delete cascade,
  qb_job text,                                       -- the QuickBooks job / customer name, e.g. Rosebrugh Ln 24771
  balance_due numeric(14, 2) not null default 0,     -- balance still due from the rehab
  confirmed_by uuid references profiles (id),
  confirmed_at timestamptz,
  last_synced timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists accounting_lines (
  id uuid primary key default gen_random_uuid(),
  opportunity_id uuid not null references opportunities (id) on delete cascade,
  property_id uuid not null references properties (id) on delete cascade,
  source text not null default 'manual' check (source in ('quickbooks', 'manual')),
  qb_key text,                                       -- identifies a QuickBooks line so a second load never duplicates it
  txn_date date not null,
  txn_type text not null default 'Check',
  num text,
  memo text not null check (length(trim(memo)) > 0),
  category text not null default 'Other',
  amount numeric(14, 2) not null,
  created_by uuid default auth.uid() references profiles (id),
  created_at timestamptz not null default now()
);
create unique index if not exists accounting_lines_qb_idx on accounting_lines (opportunity_id, qb_key) where qb_key is not null;
create index if not exists accounting_lines_opp_idx on accounting_lines (opportunity_id, txn_date);

-- a confirmed file is closed
create or replace function accounting_closed_guard() returns trigger language plpgsql as $$
declare oid uuid := coalesce(new.opportunity_id, old.opportunity_id);
begin
  if exists (select 1 from accounting_files where opportunity_id = oid and confirmed_at is not null) then
    raise exception 'This accounting file is confirmed and closed. Reopen it to make changes.' using errcode = 'check_violation';
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists accounting_lines_closed on accounting_lines;
create trigger accounting_lines_closed before insert or update or delete on accounting_lines for each row execute function accounting_closed_guard();

-- the balance due and QuickBooks job are locked too once confirmed; only the confirm / reopen change itself gets through
create or replace function accounting_file_guard() returns trigger language plpgsql as $$
begin
  if old.confirmed_at is not null and new.confirmed_at is not null
     and (new.balance_due is distinct from old.balance_due or new.qb_job is distinct from old.qb_job) then
    raise exception 'This accounting file is confirmed and closed. Reopen it to make changes.' using errcode = 'check_violation';
  end if;
  if new.confirmed_at is not null and old.confirmed_at is null then new.confirmed_by := auth.uid(); new.confirmed_at := now(); end if;  -- the stamp always comes from the server
  if new.confirmed_at is null then new.confirmed_by := null; end if;
  return new;
end $$;
drop trigger if exists accounting_files_guard on accounting_files;
create trigger accounting_files_guard before update on accounting_files for each row execute function accounting_file_guard();
create or replace function accounting_file_ins() returns trigger language plpgsql as $$
begin if new.confirmed_at is not null then new.confirmed_by := auth.uid(); new.confirmed_at := now(); end if; return new; end $$;
drop trigger if exists accounting_files_ins on accounting_files;
create trigger accounting_files_ins before insert on accounting_files for each row execute function accounting_file_ins();

alter table accounting_files enable row level security; alter table accounting_lines enable row level security;
drop policy if exists acf_sel on accounting_files; drop policy if exists acf_ins on accounting_files; drop policy if exists acf_upd on accounting_files; drop policy if exists acf_del on accounting_files;
drop policy if exists acl_sel on accounting_lines; drop policy if exists acl_ins on accounting_lines; drop policy if exists acl_upd on accounting_lines; drop policy if exists acl_del on accounting_lines;
create policy acf_sel on accounting_files for select using (can_view('accounting'));
create policy acf_ins on accounting_files for insert with check (can_edit('accounting'));
create policy acf_upd on accounting_files for update using (can_edit('accounting') or current_role_name() = 'manager') with check (can_edit('accounting') or current_role_name() = 'manager');
create policy acf_del on accounting_files for delete using (current_role_name() = 'manager');
create policy acl_sel on accounting_lines for select using (can_view('accounting'));
create policy acl_ins on accounting_lines for insert with check (can_edit('accounting'));
create policy acl_upd on accounting_lines for update using (can_edit('accounting')) with check (can_edit('accounting'));
create policy acl_del on accounting_lines for delete using (can_edit('accounting'));
revoke all on accounting_files, accounting_lines from anon;

-- the accounting categories live in Settings > Repair categories
insert into list_items (kind, value, sort)
select 'repair_category', v, 100 + n from unnest(array['Rehab', 'Eviction', 'Insurance', 'Utilities', 'Title / Deed', 'Taxes', 'Other']) with ordinality as t(v, n)
on conflict do nothing;
