-- 0035 (safe to run more than once): a trustee sale (NTS) has no offer stages. It is Active until the sale, then Purchased, 3rd Party,
-- Reverted or Canceled. Imported auction properties came in with the offer-stage default (Comp-ARV) and, in some cases, deal-stage data.
-- 1) NTS opportunities carry the stage "NTS" (the offer stages are not used), and a trigger keeps it so for new ones.
-- 2) The deal-stage data saved on a NTS that is still open is removed (nothing was entered on them yet). Purchased NTS keep their Section 7 stage history.
alter table opportunities drop constraint if exists opportunities_stage_check;
alter table opportunities add constraint opportunities_stage_check check (stage in ('Comp-ARV', 'Verbal Negotiation', 'Inspection', 'Offer Submitted', 'Acquisition Escrow', 'NTS'));
create or replace function nts_stage_default() returns trigger language plpgsql as $$
begin
  if new.type = 'nts' then new.stage := 'NTS'; end if;
  return new;
end $$;
drop trigger if exists opportunities_nts_stage on opportunities;
create trigger opportunities_nts_stage before insert or update of type, stage on opportunities for each row execute function nts_stage_default();
update opportunities set stage = 'NTS' where type = 'nts' and stage <> 'NTS';
update opportunities set data = (data - 'ds') - 'stageAt' where type = 'nts' and outcome = 'open' and (data ? 'ds' or data ? 'stageAt');
-- 'rental' is not an NTS result: a rental purchase is only for the other opportunity types
