-- 0031: marking an opportunity purchased now also creates its (empty) listing template, so Listings only links to it.
-- Safe to run more than once. Existing purchases are not changed.
create or replace function mark_purchased(p_opportunity uuid, p_price numeric, p_date date, p_rental boolean default false)
returns uuid language plpgsql as $$
declare opp opportunities; new_rehab uuid; pi plan_items;
begin
  select * into opp from opportunities where id = p_opportunity for update;
  if not found then raise exception 'Opportunity not found'; end if;
  if opp.outcome <> 'open' then raise exception 'Only an open opportunity can be marked purchased'; end if;
  update opportunities set outcome = case when p_rental then 'rental'::opp_outcome else 'purchased'::opp_outcome end,
         purchase_price = p_price, purchase_date = p_date, outcome_date = p_date where id = p_opportunity;
  insert into rehabs (opportunity_id, property_id) values (p_opportunity, opp.property_id) returning id into new_rehab;
  for pi in select * from plan_items where opportunity_id = p_opportunity order by sort loop
    insert into repair_requests (rehab_id, code, description, vendor_contact_id, status, approved_amount, from_plan)
    values (new_rehab, 'RR-' || nextval('repair_code_seq'), pi.description, pi.vendor_contact_id, 'approved', pi.amount, true);
  end loop;
  insert into admin_tracking (property_id) values (opp.property_id) on conflict do nothing;
  insert into stage_dates (property_id, stage, start_date) values (opp.property_id, 'acquisition', p_date) on conflict do nothing;
  insert into listings (opportunity_id, property_id, status) values (p_opportunity, opp.property_id, 'coming_soon') on conflict (opportunity_id) do nothing;
  return new_rehab;
end $$;

-- creating a listing now fills in the template that purchase created (or makes one if there is none)
create or replace function create_listing(p_opportunity uuid, p_price numeric, p_list_date date default null, p_agent uuid default null, p_mls text default null)
returns uuid language plpgsql as $$
declare opp opportunities; lid uuid;
begin
  select * into opp from opportunities where id = p_opportunity;
  if not found or opp.outcome not in ('purchased', 'rental') then raise exception 'The property must be marked purchased before it can be listed'; end if;
  insert into listings (opportunity_id, property_id, status, agent_contact_id, mls_number, list_date)
  values (p_opportunity, opp.property_id, case when p_list_date is null then 'coming_soon'::listing_status else 'active'::listing_status end, p_agent, p_mls, p_list_date)
  on conflict (opportunity_id) do update set status = excluded.status, agent_contact_id = coalesce(excluded.agent_contact_id, listings.agent_contact_id),
    mls_number = coalesce(excluded.mls_number, listings.mls_number), list_date = coalesce(excluded.list_date, listings.list_date)
  returning id into lid;
  insert into listing_prices (listing_id, price, effective_date) values (lid, p_price, coalesce(p_list_date, current_date));
  insert into stage_dates (property_id, stage, start_date) values (opp.property_id, 'listing', coalesce(p_list_date, current_date)) on conflict do nothing;
  return lid;
end $$;

-- reopening a purchase is allowed while its listing is still the empty template (the template is removed with it)
create or replace function reopen_opportunity(p_opportunity uuid) returns void language plpgsql as $$
declare opp opportunities; lst listings;
begin
  if current_role_name() is distinct from 'manager' then raise exception 'Only a manager can reopen an opportunity'; end if;
  select * into opp from opportunities where id = p_opportunity for update;
  if not found then raise exception 'Opportunity not found'; end if;
  if opp.outcome = 'open' then return; end if;
  select * into lst from listings where opportunity_id = p_opportunity;
  if found then
    if lst.status = 'coming_soon' and lst.list_date is null and lst.mls_number is null and lst.agent_contact_id is null and lst.data = '{}'::jsonb
       and not exists (select 1 from listing_prices where listing_id = lst.id) and not exists (select 1 from listing_offers where listing_id = lst.id) then
      delete from listings where id = lst.id;
    else raise exception 'This opportunity already has a listing. Remove the listing first.'; end if;
  end if;
  if exists (select 1 from rehabs r join repair_requests q on q.rehab_id = r.id join rehab_payments pay on pay.repair_id = q.id where r.opportunity_id = p_opportunity) then
    raise exception 'Rehab payments have been recorded for this opportunity, so it cannot be reopened.';
  end if;
  delete from rehabs where opportunity_id = p_opportunity;
  update opportunities set outcome = 'open', purchase_price = null, purchase_date = null, outcome_date = null, lost_reason = null where id = p_opportunity;
  if not exists (select 1 from opportunities where property_id = opp.property_id and outcome in ('purchased', 'rental')) then
    delete from stage_dates where property_id = opp.property_id and stage = 'acquisition';
  end if;
end $$;
