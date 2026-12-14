-- 0004: let logged-in users reach the tables through Supabase's API. Row-level security still decides which rows they can see or change.
-- Newer Supabase projects do not grant this automatically.
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on all functions in schema public to authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;
alter default privileges in schema public grant execute on functions to authenticated;
-- visitors who are not logged in get nothing
revoke all on all tables in schema public from anon;
revoke all on all functions in schema public from anon;
