-- 0003: County (replaces Area), the shared Settings lists, lead sources, opportunity contacts with roles, investors.
-- Every dropdown in the app reads list_items. Counties are validated against it.

-- ---------- lists ----------
alter table list_items drop constraint if exists list_items_kind_check;
update list_items set kind = 'county' where kind = 'area';
alter table list_items add constraint list_items_kind_check
  check (kind in ('county', 'lost_reason', 'repair_category', 'document_type', 'account_type', 'lead_source'));
alter table list_items add column locked boolean not null default false;   -- locked rows cannot be deleted (Photo link)

create or replace function list_items_guard() returns trigger language plpgsql as $$
begin
  if old.locked then raise exception '% is required by the app and cannot be removed', old.value; end if;
  return old;
end $$;
create trigger list_items_guard_t before delete on list_items for each row execute function list_items_guard();

create or replace function list_has(p_kind text, p_value text) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from list_items where kind = p_kind and value = p_value)
$$;

insert into list_items (kind, value, sort) select 'county', v, n from unnest(array['Riverside','San Bernardino','Orange','San Diego','Los Angeles','Maricopa','Washoe']) with ordinality as t(v, n) on conflict do nothing;
insert into list_items (kind, value, sort) select 'lost_reason', v, n from unnest(array['Outbid','Seller declined','Withdrawn','Failed inspection','Financing','Title issue']) with ordinality as t(v, n) on conflict do nothing;
insert into list_items (kind, value, sort) select 'repair_category', v, n from unnest(array['Interior','Exterior','Roof','Plumbing','Electrical','HVAC','Landscape']) with ordinality as t(v, n) on conflict do nothing;
insert into list_items (kind, value, sort) select 'document_type', v, n from unnest(array['Document','Photo link','Title','Disclosures','Contract','Inspection','Termite report','NHD','Home warranty (HW)','Deed','Insurance','Invoice','Permit','Other']) with ordinality as t(v, n) on conflict do nothing;
insert into list_items (kind, value, sort) select 'account_type', v, n from unnest(array['Contractor','Agent','Brokerage','Wholesaler','Investor','Owner / Seller','Escrow','Escrow officer','Title','Lender','Transaction coordinator','Eviction attorney','Property manager','Landscaping','Concrete','Paving','Architect','Pool','Trash out','Sign vendor','Solar','Insurance','HOA','HOA management','Utility','Client','Other']) with ordinality as t(v, n) on conflict do nothing;
insert into list_items (kind, value, sort) select 'lead_source', v, n from unnest(array['MLS listing','Agent direct','Wholesaler','Marketing mailer','Driving for dollars','Referral','Trustee sale (NTS)','Repeat seller','Online / website','Other']) with ordinality as t(v, n) on conflict do nothing;
update list_items set locked = true where kind = 'document_type' and value = 'Photo link';

-- ---------- Area becomes County ----------
alter table properties rename column area to county;
alter table profiles rename column areas to counties;
alter table invites rename column areas to counties;
alter table accounts add column counties text[] not null default '{}';   -- counties served
alter table contacts add column counties text[] not null default '{}';   -- where they work or are located

create or replace function counties_guard() returns trigger language plpgsql as $$
declare c text;
begin
  if tg_table_name = 'properties' then
    if new.county is not null and not list_has('county', new.county) then raise exception 'County "%" is not in the Settings County list', new.county; end if;
    return new;
  end if;
  foreach c in array coalesce(new.counties, '{}') loop
    if c <> 'All counties' and not list_has('county', c) then raise exception 'County "%" is not in the Settings County list', c; end if;
  end loop;
  return new;
end $$;
create trigger properties_county_t before insert or update of county on properties for each row execute function counties_guard();
create trigger accounts_county_t before insert or update of counties on accounts for each row execute function counties_guard();
create trigger contacts_county_t before insert or update of counties on contacts for each row execute function counties_guard();
create trigger profiles_county_t before insert or update of counties on profiles for each row execute function counties_guard();
create trigger invites_county_t before insert or update of counties on invites for each row execute function counties_guard();

create or replace function handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
declare inv invites; first_user boolean;
begin
  select not exists (select 1 from profiles) into first_user;
  select * into inv from invites where lower(email) = lower(new.email);
  insert into profiles (id, email, role, status, counties)
  values (new.id, new.email,
          case when first_user then 'manager'::user_role else coalesce(inv.role, 'listing_agent') end,
          case when first_user or inv.email is not null then 'active'::user_status else 'invited'::user_status end,
          case when first_user then array['All counties'] else coalesce(inv.counties, '{}') end);
  return new;
end $$;

drop view property_overview;
create view property_overview with (security_invoker = true) as
select p.id, p.street, p.unit, p.city, p.state, p.zip, p.apn, p.county, p.owner_name,
       coalesce(array_agg(o.label order by o.created_at) filter (where o.id is not null), '{}') as opportunities,
       case when bool_or(o.outcome in ('purchased', 'rental')) and exists (select 1 from listings l join opportunities o2 on o2.id = l.opportunity_id where o2.property_id = p.id and l.status = 'closed') then 'sold'
            when bool_or(o.outcome in ('purchased', 'rental')) then 'purchased'
            when bool_or(o.outcome = 'open') then 'active_opportunity'
            when count(o.id) > 0 then 'lost'
            else 'no_opportunity' end as status
from properties p left join opportunities o on o.property_id = p.id
group by p.id;

-- a property needs a county from the Settings list. Duplicates are reported before the county is checked.
drop function add_property(text, text, text, text, text, text, text, text);
create or replace function add_property(p_street text, p_city text, p_state text default 'CA', p_zip text default null,
                                        p_apn text default null, p_owner text default null, p_county text default null, p_unit text default null)
returns jsonb language plpgsql as $$
declare hit properties; new_id uuid;
begin
  select * into hit from properties where address_key = norm_address(p_street, p_city);
  if found then return jsonb_build_object('status', 'exists', 'matched_on', 'address', 'property_id', hit.id); end if;
  if norm_apn(p_apn) is not null then
    select * into hit from properties where apn_key = norm_apn(p_apn);
    if found then return jsonb_build_object('status', 'exists', 'matched_on', 'apn', 'property_id', hit.id); end if;
  end if;
  if p_county is null or not list_has('county', p_county) then raise exception 'Choose a county from the Settings County list'; end if;
  insert into properties (street, unit, city, state, zip, apn, owner_name, county)
  values (p_street, p_unit, p_city, p_state, p_zip, p_apn, p_owner, p_county) returning id into new_id;
  return jsonb_build_object('status', 'created', 'property_id', new_id);
end $$;

-- ---------- investors (chosen from Settings, with members who can see their deals) ----------
create table investors (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  kind text not null default 'Entity' check (kind in ('Entity', 'Person')),
  created_at timestamptz not null default now()
);
create table investor_members (
  investor_id uuid not null references investors (id) on delete cascade,
  profile_id uuid not null references profiles (id) on delete cascade,
  primary key (investor_id, profile_id)
);

-- ---------- opportunities: offer types, lead source, situation, deal details ----------
alter type opp_type add value if not exists 'agent_direct';
alter type opp_type add value if not exists 'wholesaler';
alter type opp_type add value if not exists 'marketing_lead';
alter table opportunities
  add column lead_source text,
  add column source_detail text,
  add column property_situation text check (property_situation in ('REO / bank-owned', 'Probate / estate', 'Short sale', 'Tenant occupied', 'Other')),
  add column deal_details jsonb not null default '{}',   -- mls_number, listing_status, deal_structure, assignment_fee, owner_of_record, campaign, how_contacted, owner_representative
  add column referrer_name text,
  add column referral_fee numeric(14, 2),
  add column investor_id uuid references investors (id);

create or replace function opportunities_lead_guard() returns trigger language plpgsql as $$
begin
  if new.lead_source is not null and not list_has('lead_source', new.lead_source) then
    raise exception 'Lead source "%" is not in the Settings list', new.lead_source;
  end if;
  return new;
end $$;
create trigger opportunities_lead_t before insert or update of lead_source on opportunities for each row execute function opportunities_lead_guard();
create index opportunities_lead_idx on opportunities (lead_source);

-- ---------- opportunity contacts: a primary contact plus any number of others, each with a role ----------
create table opportunity_contacts (
  id uuid primary key default gen_random_uuid(),
  opportunity_id uuid not null references opportunities (id) on delete cascade,
  contact_id uuid references contacts (id) on delete set null,
  role text not null check (role in ('Listing agent', 'Agent', 'Brokerage / broker', 'Owner of record', 'Co-owner / spouse', 'Representative (POA / attorney)',
        'Heir / executor', 'REO asset manager', 'Wholesaler', 'Referrer (fee payee)', 'Property manager', 'Tenant', 'Other')),
  name text not null, company text, phone text, email text,
  is_primary boolean not null default false,
  sort int not null default 0,
  created_at timestamptz not null default now()
);
create index opportunity_contacts_opp_idx on opportunity_contacts (opportunity_id);
create unique index one_primary_contact on opportunity_contacts (opportunity_id) where is_primary;

-- ---------- row-level security for the new tables ----------
alter table investors enable row level security;
alter table investor_members enable row level security;
alter table opportunity_contacts enable row level security;
create policy investors_sel on investors for select using (current_role_name() is not null);
create policy investors_mgr on investors for all using (current_role_name() = 'manager') with check (current_role_name() = 'manager');
create policy investor_members_sel on investor_members for select using (current_role_name() is not null);
create policy investor_members_mgr on investor_members for all using (current_role_name() = 'manager') with check (current_role_name() = 'manager');
create policy opp_contacts_sel on opportunity_contacts for select using (can_view('properties'));
create policy opp_contacts_ins on opportunity_contacts for insert with check (can_edit('properties'));
create policy opp_contacts_upd on opportunity_contacts for update using (can_edit('properties')) with check (can_edit('properties'));
create policy opp_contacts_del on opportunity_contacts for delete using (can_edit('properties'));
