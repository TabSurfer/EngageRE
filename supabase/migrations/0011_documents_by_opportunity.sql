-- 0011: documents and attachments belong to an opportunity (notes and drive logs already do), so a closed deal keeps its own records.
alter table documents add column opportunity_id uuid references opportunities (id) on delete set null;
create index documents_opportunity_idx on documents (opportunity_id);
notify pgrst, 'reload schema';
