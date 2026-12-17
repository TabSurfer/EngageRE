-- 0025 (safe to run more than once): bids collected BEFORE purchase belong to the opportunity.
-- When the property is purchased and the rehab exists, the rehab page adopts them (rehab_id is filled in).
alter table repair_bids add column if not exists opportunity_id uuid references opportunities (id) on delete cascade;
alter table repair_bids alter column rehab_id drop not null;
alter table repair_bids drop constraint if exists repair_bids_owner_chk;
alter table repair_bids add constraint repair_bids_owner_chk check (rehab_id is not null or opportunity_id is not null);
create index if not exists repair_bids_opp_idx on repair_bids (opportunity_id);
