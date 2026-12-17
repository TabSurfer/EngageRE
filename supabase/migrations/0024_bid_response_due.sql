-- 0024 (safe to run more than once): when a bid response is expected, and when it came in
alter table repair_bids add column if not exists response_days integer check (response_days is null or response_days >= 0);
alter table repair_bids add column if not exists received_date date;
notify pgrst, 'reload schema';
