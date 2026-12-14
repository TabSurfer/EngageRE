-- 0007: notes get a type, a pin (None, Alert, Critical), who to alert, and an optional opportunity.
alter table notes
  add column pin text not null default 'None' check (pin in ('None', 'Alert', 'Critical')),
  add column notify_profile uuid references profiles (id),
  add column opportunity_id uuid references opportunities (id) on delete set null;
alter table notes add constraint notes_type_check check (note_type is null or note_type in ('Drive', 'Inspection', 'Walked', 'Other'));
create index notes_pin_idx on notes (property_id) where pin <> 'None';
