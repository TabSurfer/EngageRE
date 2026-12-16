-- 0018 (safe to run more than once): a short description on each note, shown beside the type so long notes can be scanned.
alter table notes add column if not exists description text;
notify pgrst, 'reload schema';
