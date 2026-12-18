-- Row-level security tests. Needs the migrations and seed applied.
delete from auth.users;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000001', 'boss@example.com');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000002', 'agent@example.com');
insert into invites (email, role) values ('rehab@example.com', 'rehab_manager');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000003', 'rehab@example.com');
do $$ begin
  assert (select role from profiles where email = 'boss@example.com') = 'manager' and (select status from profiles where email = 'boss@example.com') = 'active', 'first login should be the manager';
  assert (select status from profiles where email = 'agent@example.com') = 'invited', 'uninvited login must wait for a manager';
  assert (select role from profiles where email = 'rehab@example.com') = 'rehab_manager' and (select status from profiles where email = 'rehab@example.com') = 'active', 'invite not applied';
end $$;
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on all functions in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

set role authenticated;
-- not yet approved: sees nothing
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000002';
do $$ begin assert (select count(*) from properties) = 0, 'invited user can read properties'; end $$;
-- testing mode on: an active rehab manager can edit a listing
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000003';
do $$ begin assert (select count(*) from properties) > 0, 'active user cannot read'; update listings set mls_number = 'X1'; end $$;
-- planned permissions after testing: rehab manager cannot edit listings, but can edit rehabs; cannot self-promote
reset role;
update app_settings set value = 'false'::jsonb where key = 'testing_mode';
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000003';
do $$ declare n int; begin
  update listings set mls_number = 'X2'; get diagnostics n = row_count; assert n = 0, 'rehab manager edited a listing after testing';
  update rehabs set start_date = '2026-07-21'; get diagnostics n = row_count; assert n > 0, 'rehab manager cannot edit rehabs';
  update profiles set role = 'manager' where id = auth.uid(); get diagnostics n = row_count; assert n = 0, 'user promoted themselves';
  assert (select count(*) from admin_tracking) > 0, 'rehab manager should view admin';
end $$;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
do $$ declare n int; begin
  update profiles set role = 'listing_agent', status = 'active' where email = 'agent@example.com'; get diagnostics n = row_count; assert n = 1, 'manager cannot change roles';
  update listings set mls_number = 'X3'; get diagnostics n = row_count; assert n > 0, 'manager cannot edit listings';
end $$;
reset role;
select 'security ok' as result;

-- messages: author is the caller, mentions are stored, seen records are private
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
do $$ declare pid uuid; mid uuid; begin
  select id into pid from properties limit 1;
  insert into messages (property_id, body, tag, mentions) values (pid, 'Rehab starts Monday @rehab', 'Rehab', array['00000000-0000-0000-0000-000000000003']::uuid[]) returning id into mid;
  assert (select author_id from messages where id = mid) = '00000000-0000-0000-0000-000000000001', 'author not set to caller';
  begin insert into messages (property_id, body, author_id) values (pid, 'spoof', '00000000-0000-0000-0000-000000000003'); assert false, 'spoofed author allowed'; exception when insufficient_privilege or check_violation then null; end;
  update messages set pinned = true where id = mid;
end $$;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000003';
do $$ declare mid uuid; begin
  select id into mid from messages where mentions @> array['00000000-0000-0000-0000-000000000003']::uuid[];
  assert mid is not null, 'mentioned user cannot see message';
  insert into message_seen (message_id) values (mid);
  assert (select count(*) from message_seen) = 1, 'seen not recorded';
end $$;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
do $$ begin assert (select count(*) from message_seen) = 0, 'manager can see someone else''s seen records'; raise notice 'messages ok'; end $$;
reset role;

-- reopen a purchase (manager only), blocked once a listing exists
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
do $$ declare pid uuid; oid uuid; o2 uuid; begin
  select id into pid from properties limit 1;
  insert into opportunities (property_id, type, label, stage) values (pid, 'mls_offer', 'Reopen test', 'Offer Submitted') returning id into oid;
  insert into opportunities (property_id, type, label, stage) values (pid, 'direct_offer', 'Reopen test 2', 'Offer Submitted') returning id into o2;
  perform mark_purchased(oid, 500000, current_date);
  begin perform mark_purchased(o2, 1, current_date); assert false, 'second purchase allowed'; exception when unique_violation then null; end;
  perform reopen_opportunity(oid);
  assert (select outcome from opportunities where id = oid) = 'open', 'not reopened';
  assert not exists (select 1 from rehabs where opportunity_id = oid), 'rehab left behind';
  perform mark_purchased(oid, 500000, current_date);
  assert exists (select 1 from listings where opportunity_id = oid), 'purchase did not create the listing template';
  update listings set data = '{"mls":"X"}' where opportunity_id = oid;
  begin perform reopen_opportunity(oid); assert false, 'reopened despite listing'; exception when raise_exception then null; end;
  insert into listing_offers (listing_id, buyer_name, amount, data) select id, 'B', 1, '{"funds":"Yes"}' from listings where opportunity_id = oid;
  raise notice 'reopen ok';
end $$;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000003';
do $$ declare oid uuid; begin
  select id into oid from opportunities where label = 'Reopen test';
  begin perform reopen_opportunity(oid); assert false, 'non-manager reopened'; exception when raise_exception then null; end;
end $$;
