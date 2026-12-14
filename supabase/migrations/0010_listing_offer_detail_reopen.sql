-- 0010: room for the full Listing and Offer pages, and a manager-only way to undo a purchase marked by mistake.
alter table listings add column data jsonb not null default '{}'::jsonb;        -- every listing field that does not have its own column
alter table listing_offers add column data jsonb not null default '{}'::jsonb;  -- offer details (buyer, financing, counter, agent, lender, comments)

create or replace function reopen_opportunity(p_opportunity uuid) returns void language plpgsql as $$
declare opp opportunities;
begin
  if current_role_name() is distinct from 'manager' then raise exception 'Only a manager can reopen an opportunity'; end if;
  select * into opp from opportunities where id = p_opportunity for update;
  if not found then raise exception 'Opportunity not found'; end if;
  if opp.outcome = 'open' then return; end if;
  if exists (select 1 from listings where opportunity_id = p_opportunity) then raise exception 'This opportunity already has a listing. Remove the listing first.'; end if;
  if exists (select 1 from rehabs r join repair_requests q on q.rehab_id = r.id join rehab_payments pay on pay.repair_id = q.id where r.opportunity_id = p_opportunity) then
    raise exception 'Rehab payments have been recorded for this opportunity, so it cannot be reopened.';
  end if;
  delete from rehabs where opportunity_id = p_opportunity;
  update opportunities set outcome = 'open', purchase_price = null, purchase_date = null, outcome_date = null, lost_reason = null where id = p_opportunity;
  if not exists (select 1 from opportunities where property_id = opp.property_id and outcome in ('purchased', 'rental')) then
    delete from stage_dates where property_id = opp.property_id and stage = 'acquisition';
  end if;
end $$;
revoke all on function reopen_opportunity(uuid) from anon;

-- make the API pick up the new columns and function right away
notify pgrst, 'reload schema';
