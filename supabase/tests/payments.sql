-- Entering a rehab payment adds an Accounting line and marks the payment paid; undoing removes both; a closed accounting file blocks it.
do $$
declare pid uuid; oid uuid; rid uuid; rr uuid; pay uuid; lid uuid; n int;
begin
  insert into properties (street, city, county) values ('99 Payment Test Rd', 'Hemet', 'Riverside') returning id into pid;
  insert into opportunities (property_id, type, label, lead_source) values (pid, 'nts', 'NTS pay', 'Trustee sale (NTS)') returning id into oid;
  perform mark_purchased(oid, 100000, current_date);
  select id into rid from rehabs where opportunity_id = oid;
  insert into repair_requests (rehab_id, code, description, status, approved_amount) values (rid, 'RR-9001', 'Paint', 'complete_paid', 1500) returning id into rr;
  insert into rehab_payments (repair_id, amount, description) values (rr, 1500, 'Paint final') returning id into pay;
  lid := record_payment(pay, '2026-12-18', 'Check', '1042', '', 'Rehab');
  assert (select paid_at from rehab_payments where id = pay) = '2026-12-18', 'payment not marked paid';
  assert (select check_no from rehab_payments where id = pay) = '1042';
  assert (select amount from accounting_lines where id = lid) = 1500, 'line amount';
  assert (select num from accounting_lines where id = lid) = '1042', 'line check number';
  begin perform record_payment(pay, '2026-12-19', 'Check', '1', '', 'Rehab'); assert false, 'entered twice'; exception when raise_exception then null; end;
  perform unrecord_payment(pay);
  assert (select paid_at from rehab_payments where id = pay) is null, 'undo left it paid';
  select count(*) into n from accounting_lines where id = lid; assert n = 0, 'undo left the line';
  insert into accounting_files (opportunity_id, property_id) values (oid, pid);
  update accounting_files set confirmed_at = now() where opportunity_id = oid;
  begin perform record_payment(pay, '2026-12-18', 'Check', '1043', '', 'Rehab'); assert false, 'entered into a closed file'; exception when check_violation then null; end;
  assert (select paid_at from rehab_payments where id = pay) is null, 'failed entry left it paid';
  delete from opportunities where id = oid; delete from properties where id = pid;
  raise notice 'payments ok';
end $$;
