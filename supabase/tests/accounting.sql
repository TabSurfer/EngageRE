-- Accounting: a confirmed file is closed and the stamp comes from the server.
do $$
declare pid uuid; oid uuid; lid uuid; n int;
begin
  select id into pid from properties limit 1;
  insert into opportunities (property_id, type, label, lead_source) values (pid, 'nts', 'NTS acct', 'Trustee sale (NTS)') returning id into oid;
  insert into accounting_files (opportunity_id, property_id, qb_job) values (oid, pid, 'Rosebrugh Ln 24771');
  insert into accounting_lines (opportunity_id, property_id, source, qb_key, txn_date, memo, category, amount) values (oid, pid, 'quickbooks', 'k1', '2026-02-16', 'Fast Eviction-Eviction', 'Eviction', 250) returning id into lid;
  begin insert into accounting_lines (opportunity_id, property_id, source, qb_key, txn_date, memo, amount) values (oid, pid, 'quickbooks', 'k1', '2026-02-16', 'dup', 1); assert false, 'duplicate QuickBooks key accepted';
  exception when unique_violation then null; end;
  update accounting_files set confirmed_at = '2001-01-01' where opportunity_id = oid;
  assert (select confirmed_at from accounting_files where opportunity_id = oid) > now() - interval '1 minute', 'confirm time must come from the server';
  begin insert into accounting_lines (opportunity_id, property_id, txn_date, memo, amount) values (oid, pid, '2026-03-01', 'late', 5); assert false, 'insert into a closed file accepted';
  exception when check_violation then null; end;
  begin update accounting_lines set category = 'Other' where id = lid; assert false, 'update of a closed file accepted';
  exception when check_violation then null; end;
  begin delete from accounting_lines where id = lid; assert false, 'delete from a closed file accepted';
  exception when check_violation then null; end;
  begin update accounting_files set balance_due = 5 where opportunity_id = oid; assert false, 'balance change on a closed file accepted';
  exception when check_violation then null; end;
  update accounting_files set confirmed_at = null where opportunity_id = oid;   -- reopen
  assert (select confirmed_by from accounting_files where opportunity_id = oid) is null;
  update accounting_lines set category = 'Other' where id = lid;
  select count(*) into n from list_items where kind = 'repair_category' and value in ('Rehab', 'Eviction', 'Insurance', 'Utilities', 'Title / Deed', 'Taxes', 'Other'); assert n = 7, 'accounting categories should be seeded';
  delete from opportunities where id = oid;
  select count(*) into n from accounting_lines where opportunity_id = oid; assert n = 0;
  raise notice 'accounting ok';
end $$;
