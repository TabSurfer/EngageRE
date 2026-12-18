-- 0029: Settings list "NTS sale places" (typed as County | Place). Safe to run more than once.
alter table list_items drop constraint if exists list_items_kind_check;
alter table list_items add constraint list_items_kind_check
  check (kind in ('county', 'lost_reason', 'repair_category', 'document_type', 'account_type', 'lead_source', 'sale_place'));
