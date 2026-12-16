-- 0016 (safe to run more than once): a company profile (account) can name a default agent, used when the company is the listing company.
alter table accounts add column if not exists default_agent_contact_id uuid references contacts (id) on delete set null;
notify pgrst, 'reload schema';
