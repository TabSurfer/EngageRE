-- 0030: close out a purchased opportunity as sold. A sold opportunity no longer blocks a later purchase on the same property.
-- Safe to run more than once.
alter table opportunities add column if not exists sold_date date;
alter table opportunities add column if not exists sold_by text;
drop index if exists one_purchase_per_property;
create unique index one_purchase_per_property on opportunities (property_id) where outcome in ('purchased', 'rental') and sold_date is null;
