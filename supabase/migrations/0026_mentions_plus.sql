-- 0026 (safe to run more than once): replies, urgent, "about" section on messages, and a per-person Done mark for mentions.
alter table messages add column if not exists reply_to uuid references messages (id) on delete set null;
alter table messages add column if not exists urgent boolean not null default false;
alter table messages add column if not exists section text;   -- sec1 / sec3 / sec5 / sec6: where the message points on the property page
create table if not exists message_done (
  profile_id uuid not null default auth.uid() references profiles (id) on delete cascade,
  message_id uuid not null references messages (id) on delete cascade,
  done_at timestamptz not null default now(),
  primary key (profile_id, message_id)
);
alter table message_done enable row level security;
drop policy if exists done_sel on message_done; drop policy if exists done_ins on message_done; drop policy if exists done_del on message_done;
create policy done_sel on message_done for select using (profile_id = auth.uid());
create policy done_ins on message_done for insert with check (profile_id = auth.uid());
create policy done_del on message_done for delete using (profile_id = auth.uid());
revoke all on message_done from anon;
