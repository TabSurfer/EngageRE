-- 0033: give every existing purchase (not yet sold) its empty listing template, so Listings shows "Open listing" instead of "Create listing".
-- Safe to run more than once.
insert into listings (opportunity_id, property_id, status)
select o.id, o.property_id, 'coming_soon' from opportunities o
where o.outcome in ('purchased', 'rental') and o.sold_date is null
  and not exists (select 1 from listings l where l.opportunity_id = o.id)
on conflict (opportunity_id) do nothing;
