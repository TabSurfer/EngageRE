-- 0023 (safe to run more than once): how many days a vendor says the bid work will take
alter table repair_bids add column if not exists days_to_complete integer check (days_to_complete is null or days_to_complete >= 0);
notify pgrst, 'reload schema';
