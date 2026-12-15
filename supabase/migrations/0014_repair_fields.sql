-- 0014: Rehab page repairs match the Rehab tab mockup.
--  * statuses shown as Open / Complete / Complete - Inv Sent to Accounting (stored as requested / complete / complete_paid;
--    older values approved and in_progress are treated as Open)
--  * "Category" is removed; "Ongoing Repair" checkbox, Initial request date, and a Repairs Requested / Updates note are added
--  * a timestamp is stamped when a repair is set to Complete - Inv Sent to Accounting
--  * adjustments and payments get a description and a visible number (A-0001, P-0001)
alter table repair_requests drop column category;
alter table repair_requests add column ongoing boolean not null default false;
alter table repair_requests add column initial_request_date date not null default current_date;
alter table repair_requests add column notes text;
alter table repair_requests add column invoice_sent_at timestamptz;
update repair_requests set invoice_sent_at = updated_at where status = 'complete_paid';
update repair_requests set status = 'requested' where status in ('approved', 'in_progress');

create or replace function repair_invoice_stamp() returns trigger language plpgsql as $$
begin
  if new.status = 'complete_paid' then
    if tg_op = 'INSERT' or old.status is distinct from 'complete_paid' or new.invoice_sent_at is null then new.invoice_sent_at := now(); end if;
  else
    new.invoice_sent_at := null;
  end if;
  return new;
end $$;
create trigger repair_invoice_stamp_trg before insert or update of status on repair_requests for each row execute function repair_invoice_stamp();

alter table repair_adjustments add column description text;
alter table repair_adjustments add column adj_no bigint generated always as identity;
alter table rehab_payments add column description text;
alter table rehab_payments add column pay_no bigint generated always as identity;
notify pgrst, 'reload schema';
