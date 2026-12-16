-- 0017 (safe to run more than once): every note carries a section tag. Existing notes become 'all' so nothing disappears.
alter table notes add column if not exists scope text not null default 'all';
alter table notes drop constraint if exists notes_scope_chk;
alter table notes add constraint notes_scope_chk check (scope in ('all', 'acquisition', 'rehab', 'listing'));
notify pgrst, 'reload schema';
