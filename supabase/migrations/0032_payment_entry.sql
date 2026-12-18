-- 0032: accounting enters the payment for a rehab payment request (P-0023...). Entering it adds a line to the property's Accounting tab and marks the payment paid.
-- Safe to run more than once.
alter table rehab_payments add column if not exists paid_at date;                -- the date it was actually paid (paid_date stays the estimated date)
alter table rehab_payments add column if not exists paid_method text;
alter table rehab_payments add column if not exists check_no text;
alter table rehab_payments add column if not exists paid_by text;
alter table rehab_payments add column if not exists paid_stamp timestamptz;
alter table rehab_payments add column if not exists accounting_line_id uuid references accounting_lines (id) on delete set null;
create index if not exists rehab_payments_paid_idx on rehab_payments (paid_at);

create or replace function record_payment(p_payment uuid, p_date date, p_method text, p_check text, p_memo text, p_category text) returns uuid
language plpgsql as $$
declare pay rehab_payments; rep repair_requests; reh rehabs; lid uuid; who text;
begin
  select * into pay from rehab_payments where id = p_payment for update;
  if not found then raise exception 'Payment not found'; end if;
  if pay.paid_at is not null then raise exception 'This payment has already been entered.'; end if;
  select * into rep from repair_requests where id = pay.repair_id;
  select * into reh from rehabs where id = rep.rehab_id;
  insert into accounting_lines (opportunity_id, property_id, source, txn_date, txn_type, num, memo, category, amount)
  values (reh.opportunity_id, reh.property_id, 'manual', p_date, coalesce(nullif(trim(p_method), ''), 'Check'), nullif(trim(p_check), ''),
          coalesce(nullif(trim(p_memo), ''), 'P-' || lpad(pay.pay_no::text, 4, '0') || ' ' || coalesce(pay.description, rep.description)), coalesce(nullif(trim(p_category), ''), 'Rehab'), pay.amount)
  returning id into lid;
  select coalesce(full_name, email) into who from profiles where id = auth.uid();
  update rehab_payments set paid_at = p_date, paid_method = coalesce(nullif(trim(p_method), ''), 'Check'), check_no = nullif(trim(p_check), ''), paid_by = who, paid_stamp = now(), accounting_line_id = lid where id = p_payment;
  return lid;
end $$;

create or replace function unrecord_payment(p_payment uuid) returns void language plpgsql as $$
declare pay rehab_payments;
begin
  select * into pay from rehab_payments where id = p_payment for update;
  if not found then raise exception 'Payment not found'; end if;
  if pay.accounting_line_id is not null then delete from accounting_lines where id = pay.accounting_line_id; end if;
  update rehab_payments set paid_at = null, paid_method = null, check_no = null, paid_by = null, paid_stamp = null, accounting_line_id = null where id = p_payment;
end $$;
revoke all on function record_payment(uuid, date, text, text, text, text) from anon;
revoke all on function unrecord_payment(uuid) from anon;
notify pgrst, 'reload schema';
