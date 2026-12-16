-- 0020 (safe to run more than once): Invoice Inbox. Emailed invoices (from the staging sheet) land here to be reviewed, then approved into the property.
create table if not exists email_inbox (
  id uuid primary key default gen_random_uuid(),
  email_id text not null unique,                 -- the mailbox message id, so the same email is never added twice
  sender_name text, sender_email text,
  email_date date, email_time text,
  subject text, body text,
  drive_folder_url text, drive_file_url text,
  property_address text, vendor_name text,
  invoice_number text, invoice_date date, due_date date,
  category text,
  line_items jsonb not null default '[]'::jsonb,
  total_amount numeric(14, 2),
  status text not null default 'new' check (status in ('new', 'imported', 'skipped')),
  property_id uuid references properties (id) on delete set null,
  opportunity_id uuid references opportunities (id) on delete set null,
  repair_id uuid references repair_requests (id) on delete set null,
  filed_as text,                                 -- what approving it created: 'repair' or 'property file'
  raw jsonb,
  created_by uuid default auth.uid() references profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists email_inbox_status_idx on email_inbox (status, created_at desc);
alter table email_inbox enable row level security;
drop policy if exists email_inbox_sel on email_inbox; drop policy if exists email_inbox_ins on email_inbox; drop policy if exists email_inbox_upd on email_inbox; drop policy if exists email_inbox_del on email_inbox;
create policy email_inbox_sel on email_inbox for select using (can_view('rehabs'));
create policy email_inbox_ins on email_inbox for insert with check (can_edit('rehabs'));
create policy email_inbox_upd on email_inbox for update using (can_edit('rehabs')) with check (can_edit('rehabs'));
create policy email_inbox_del on email_inbox for delete using (can_edit('rehabs'));
revoke all on email_inbox from anon;
notify pgrst, 'reload schema';
