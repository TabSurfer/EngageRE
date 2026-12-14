-- 0005: who owns an opportunity, and where it is in the acquisition pipeline.
alter table opportunities
  add column owner_id uuid references profiles (id) default auth.uid(),
  add column stage text not null default 'Comp-ARV'
    check (stage in ('Comp-ARV', 'Verbal Negotiation', 'Inspection', 'Offer Submitted', 'Acquisition Escrow'));
create index opportunities_owner_idx on opportunities (owner_id);
create index opportunities_stage_idx on opportunities (stage);
