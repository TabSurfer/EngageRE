-- County, lists, lead source and opportunity contact rules.
do $$
declare r jsonb; pid uuid; oid uuid; n int;
begin
  -- a property needs a county from the Settings list
  begin perform add_property('50 No County St', 'Corona', 'CA', '92881', '555-1'); assert false, 'created without a county';
  exception when others then if sqlerrm like 'assert%' then raise; end if; end;
  begin perform add_property('51 Bad County St', 'Corona', 'CA', '92881', '555-2', null, 'Atlantis'); assert false, 'created with an unknown county';
  exception when others then if sqlerrm like 'assert%' then raise; end if; end;
  r := add_property('52 Good County St', 'Corona', 'CA', '92881', '555-3', null, 'Riverside');
  assert r->>'status' = 'created';
  pid := (r->>'property_id')::uuid;

  -- adding a county to the list makes it usable everywhere
  insert into list_items (kind, value, sort) values ('county', 'Clark', 8);
  update properties set county = 'Clark' where id = pid;
  begin update properties set county = 'Nowhere' where id = pid; assert false, 'bad county accepted on update';
  exception when others then if sqlerrm like 'assert%' then raise; end if; end;

  -- CRM contacts and accounts only take Settings counties
  insert into contacts (name, counties) values ('Test Vendor', array['Orange', 'Riverside']);
  begin insert into accounts (name, counties) values ('Bad Co', array['Orange', 'Atlantis']); assert false, 'account bad county';
  exception when others then if sqlerrm like 'assert%' then raise; end if; end;

  -- lead source comes from the list; offer type and lead source are separate
  insert into opportunities (property_id, type, label, lead_source, source_detail, property_situation, deal_details)
  values (pid, 'wholesaler', 'Wholesaler 1', 'Wholesaler', 'Coastal Wholesale Group', 'REO / bank-owned', '{"deal_structure":"Assignment of contract","assignment_fee":"10000"}') returning id into oid;
  begin insert into opportunities (property_id, type, label, lead_source) values (pid, 'mls_offer', 'MLS 2', 'Carrier pigeon'); assert false, 'bad lead source';
  exception when others then if sqlerrm like 'assert%' then raise; end if; end;

  -- primary contact plus additional contacts with roles; only one primary
  insert into opportunity_contacts (opportunity_id, role, name, company, is_primary) values (oid, 'Wholesaler', 'Elena Ortiz', 'Coastal Wholesale Group', true);
  insert into opportunity_contacts (opportunity_id, role, name) values (oid, 'REO asset manager', 'Sam Park'), (oid, 'Owner of record', 'HU MAY');
  begin insert into opportunity_contacts (opportunity_id, role, name, is_primary) values (oid, 'Agent', 'Second Primary', true); assert false, 'two primaries';
  exception when unique_violation then null; end;
  begin insert into opportunity_contacts (opportunity_id, role, name) values (oid, 'Janitor', 'X'); assert false, 'unknown role';
  exception when check_violation then null; end;
  select count(*) into n from opportunity_contacts where opportunity_id = oid; assert n = 3, 'contacts missing';

  -- the Photo link document type cannot be removed
  begin delete from list_items where kind = 'document_type' and value = 'Photo link'; assert false, 'locked type deleted';
  exception when others then if sqlerrm like 'assert%' then raise; end if; end;
  delete from list_items where kind = 'county' and value = 'Clark' and not exists (select 1 from properties where county = 'Clark') ;
  raise notice 'counties ok';
end $$;
