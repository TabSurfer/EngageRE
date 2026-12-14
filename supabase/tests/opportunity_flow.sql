-- The New opportunity flow: opportunity with stage and owner defaults, a CRM contact, and its contacts with roles.
do $$
declare pid uuid; oid uuid; cid uuid; n int;
begin
  select id into pid from properties where street = '3105 W Saguaro Dr';
  insert into opportunities (property_id, type, label, lead_source, source_detail)
  values (pid, 'agent_direct', 'Agent Direct 1', 'Agent direct', 'Pocket listing from Dana') returning id into oid;
  assert (select stage from opportunities where id = oid) = 'Comp-ARV', 'starting stage should be Comp-ARV';
  begin update opportunities set stage = 'Closing' where id = oid; assert false, 'bad stage accepted';
  exception when check_violation then null; end;
  insert into contacts (name, counties) values ('Dana Ruiz', array['Maricopa']) returning id into cid;
  insert into opportunity_contacts (opportunity_id, contact_id, role, name, is_primary) values (oid, cid, 'Agent', 'Dana Ruiz', true);
  insert into opportunity_contacts (opportunity_id, role, name) values (oid, 'Owner of record', 'K. Whitfield');
  select count(*) into n from opportunity_contacts where opportunity_id = oid; assert n = 2;
  -- contacts are removed with the opportunity
  delete from opportunities where id = oid;
  select count(*) into n from opportunity_contacts where opportunity_id = oid; assert n = 0, 'contacts should go with the opportunity';
  raise notice 'opportunity flow ok';
end $$;

-- names: from the invite, else from sign-up; the role never comes from sign-up
do $$
declare u uuid := gen_random_uuid(); u2 uuid := gen_random_uuid();
begin
  if not exists (select 1 from profiles) then insert into auth.users (id, email) values (gen_random_uuid(), 'first@example.com'); end if;  -- the first login is always the manager
  insert into invites (email, full_name, role) values ('named@example.com', 'Named Tester', 'rehab_manager');
  insert into auth.users (id, email, raw_user_meta_data) values (u, 'named@example.com', '{"full_name":"Typed Name","role":"manager"}');
  assert (select full_name from profiles where id = u) = 'Named Tester', 'invite name should win';
  assert (select role from profiles where id = u) = 'rehab_manager', 'role must come from the invite';
  insert into auth.users (id, email, raw_user_meta_data) values (u2, 'typed@example.com', '{"full_name":"Typed Name","role":"manager"}');
  assert (select full_name from profiles where id = u2) = 'Typed Name';
  assert (select role from profiles where id = u2) <> 'manager', 'sign-up must not choose the role';
  raise notice 'names ok';
end $$;

do $$
declare pid uuid; nid uuid;
begin
  select id into pid from properties limit 1;
  insert into notes (property_id, note_type, body, pin) values (pid, 'Drive', 'Roof damage visible', 'Critical') returning id into nid;
  assert (select pin from notes where id = nid) = 'Critical';
  begin insert into notes (property_id, note_type, body, pin) values (pid, 'Drive', 'x', 'Urgent'); assert false, 'bad pin';
  exception when check_violation then null; end;
  begin insert into notes (property_id, note_type, body) values (pid, 'Gossip', 'x'); assert false, 'bad type';
  exception when check_violation then null; end;
  raise notice 'notes ok';
end $$;

do $$
declare pid uuid; a text; b text;
begin
  select id into pid from properties limit 1;
  insert into drive_logs (property_id, crew_on_site, time_driven) values (pid, true, '20 min') returning name into a;
  insert into drive_logs (property_id, crew_on_site, time_driven) values (pid, false, '5 min') returning name into b;
  assert a like 'Drive-%' and a <> b, 'drive names should be unique';
  begin insert into drive_logs (property_id, time_driven) values (pid, '1 min'); assert false, 'crew required';
  exception when not_null_violation then null; end;
  begin update properties set flag = 'purple' where id = pid; assert false, 'bad flag';
  exception when check_violation then null; end;
  update properties set flag = 'red' where id = pid;
  raise notice 'drive log ok';
end $$;

do $$
declare pid uuid; oid uuid;
begin
  select id into pid from properties limit 1;
  insert into opportunities (property_id, label, type) values (pid, 'Status test', 'mls_offer') returning id into oid;
  update opportunities set outcome = 'third_party', outcome_date = current_date where id = oid;
  assert (select outcome from opportunities where id = oid) = 'third_party';
  update opportunities set outcome = 'reverted' where id = oid;
  update opportunities set outcome = 'canceled' where id = oid;
  raise notice 'closing statuses ok';
end $$;

