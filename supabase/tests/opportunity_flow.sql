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
