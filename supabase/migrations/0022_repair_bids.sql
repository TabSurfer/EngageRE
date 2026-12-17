-- 0022 (safe to run more than once): repair bids. A bid is a quote that can be approved into a repair (RR-xxxx).
create table if not exists repair_bids (
  id uuid primary key default gen_random_uuid(),
  rehab_id uuid not null references rehabs (id) on delete cascade,
  code text not null,                              -- BID-0001
  scope text,                                      -- bids for the same job share a scope so they can be compared
  description text not null,
  vendor_contact_id uuid references contacts (id) on delete set null,
  vendor_other text,
  amount numeric(14, 2) not null default 0,
  bid_date date,
  status text not null default 'requested' check (status in ('requested', 'received', 'approved', 'declined')),
  doc_url text,
  notes text,
  repair_id uuid references repair_requests (id) on delete set null,   -- the repair created when the bid was approved
  created_by uuid default auth.uid() references profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (rehab_id, code)
);
create index if not exists repair_bids_rehab_idx on repair_bids (rehab_id);
alter table repair_bids enable row level security;
drop policy if exists repair_bids_sel on repair_bids; drop policy if exists repair_bids_ins on repair_bids; drop policy if exists repair_bids_upd on repair_bids; drop policy if exists repair_bids_del on repair_bids;
create policy repair_bids_sel on repair_bids for select using (can_view('rehabs'));
create policy repair_bids_ins on repair_bids for insert with check (can_edit('rehabs'));
create policy repair_bids_upd on repair_bids for update using (can_edit('rehabs')) with check (can_edit('rehabs'));
create policy repair_bids_del on repair_bids for delete using (can_edit('rehabs'));
revoke all on repair_bids from anon;
notify pgrst, 'reload schema';
