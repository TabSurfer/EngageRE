-- 0021 (safe to run more than once): a repair logged from a vendor email keeps links to the invoice file and the Drive folder
alter table repair_requests add column if not exists email_file_url text;
alter table repair_requests add column if not exists email_folder_url text;
notify pgrst, 'reload schema';
