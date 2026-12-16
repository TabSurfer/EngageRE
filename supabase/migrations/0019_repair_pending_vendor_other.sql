-- 0019: repairs can be logged from a vendor email as "Pending" (awaiting approval), and a vendor can be typed in as "Other"
alter table repair_requests add column if not exists pending boolean not null default false;
alter table repair_requests add column if not exists vendor_other text;
alter table repair_requests add column if not exists email_from text;
alter table repair_requests add column if not exists email_date date;
alter table repair_requests add column if not exists email_subject text;
