-- Rule tests. Run against a database that has the migrations and seed applied. Raises an error on any failure.
do $$
declare r jsonb; opp uuid; opp2 uuid; rid uuid; lid uuid; pid uuid; n int; off uuid;
begin
  -- 1. duplicates by address (different spelling) and by APN
  r := add_property('2356 CRYSTAL POINTE.', 'chino hills');
  assert r->>'status' = 'exists' and r->>'matched_on' = 'address', 'address duplicate not caught';
  r := add_property('1 Brand New Rd', 'Chino Hills', 'CA', null, '1032-541-31-0000');
  assert r->>'status' = 'exists' and r->>'matched_on' = 'apn', 'apn duplicate not caught';
  begin insert into properties (street, city) values ('2356 Crystal Pointe', 'Chino Hills'); assert false, 'unique address not enforced';
  exception when unique_violation then null; end;
  r := add_property('9 New Way', 'Corona', 'CA', '92881', '999-1', null, 'Riverside');
  assert r->>'status' = 'created';

  -- 2. several opportunities on one property, only one purchase
  select id into pid from properties where street = '2356 Crystal Pointe';
  select id into opp from opportunities where property_id = pid;
  insert into opportunities (property_id, type, label) values (pid, 'nts', 'NTS 2') returning id into opp2;
  insert into plan_items (opportunity_id, description, amount, sort) values (opp, 'Kitchen', 12000, 1), (opp, 'Paint', 3000, 2);
  rid := mark_purchased(opp, 268968, '2026-06-10');
  select count(*) into n from repair_requests where rehab_id = rid and from_plan;
  assert n = 2, 'planned scope not copied into the rehab';
  begin perform mark_purchased(opp2, 1000, '2026-06-11'); assert false, 'second purchase allowed';
  exception when unique_violation then null; end;
  begin perform mark_purchased(opp, 1000, '2026-06-11'); assert false, 'purchased twice';
  exception when others then if sqlerrm like 'assert%' or sqlerrm like '%allowed%' then raise; end if; end;

  -- 3. rehab totals: approved + adjustment - payments
  insert into repair_adjustments (repair_id, amount) select id, 500 from repair_requests where rehab_id = rid and description = 'Kitchen';
  insert into rehab_payments (repair_id, amount) select id, 4000 from repair_requests where rehab_id = rid and description = 'Kitchen';
  select approved into n from rehab_totals where rehab_id = rid; assert n = 15500, 'approved total wrong: ' || n;
  select paid into n from rehab_totals where rehab_id = rid; assert n = 4000, 'paid wrong';
  select balance into n from rehab_totals where rehab_id = rid; assert n = 11500, 'balance wrong';

  -- 4. lost needs a reason
  select id into opp from opportunities where label = 'MLS offer';
  begin perform mark_lost(opp, ' '); assert false, 'lost without reason';
  exception when others then if sqlerrm like 'assert%' then raise; end if; end;
  perform mark_lost(opp, 'Outbid');
  assert (select lost_reason from opportunities where id = opp) = 'Outbid';

  -- 5. listings need a purchase; listing can start while the rehab runs
  begin perform create_listing(opp, 500000); assert false, 'listed a lost opportunity';
  exception when others then if sqlerrm like 'assert%' then raise; end if; end;
  select id into opp from opportunities where property_id = pid and label = 'NTS 1';
  lid := create_listing(opp, 560000, '2026-09-25');
  assert (select actual_end_date from rehabs where id = rid) is null, 'rehab should still be running';
  insert into listing_prices (listing_id, price, effective_date) values (lid, 550000, '2026-10-22');
  assert (select current_price from listing_prices_current where listing_id = lid) = 550000;
  assert (select original_price from listing_prices_current where listing_id = lid) = 560000;

  -- 6. offers: one accepted, listing goes pending
  insert into listing_offers (listing_id, buyer_name, amount, escrow_days) values (lid, 'Boites', 505000, 25) returning id into off;
  perform accept_offer(off);
  assert (select status from listings where id = lid) = 'pending';
  assert (select est_coe from listings where id = lid) = current_date + 25;
  begin insert into listing_offers (listing_id, buyer_name, amount, status) values (lid, 'Other', 1, 'accepted'); assert false, 'two accepted offers';
  exception when unique_violation then null; end;
  perform undo_accepted_offer(off);
  assert (select status from listings where id = lid) = 'active';
end $$;
select 'rules ok' as result;
