-- engageRE release 1 schema: people, properties, opportunities, rehabs, listings, admin tracking.
-- Rules from the build brief: one property per address and per APN, many opportunities per property,
-- one rehab and one listing per purchased opportunity, rehab and listing data entered in one place only.

create extension if not exists pgcrypto;

-- ---------- enums ----------
create type user_role as enum ('manager', 'listing_agent', 'rehab_manager');
create type user_status as enum ('invited', 'active', 'deactivated');
create type opp_type as enum ('nts', 'mls_offer', 'direct_offer');
create type opp_outcome as enum ('open', 'purchased', 'rental', 'lost', 'third_party', 'reverted', 'canceled');
create type repair_status as enum ('requested', 'approved', 'in_progress', 'complete', 'complete_paid');
create type listing_status as enum ('coming_soon', 'active', 'pending', 'closed', 'off_market');
create type offer_status as enum ('new', 'countered', 'accepted', 'rejected', 'expired', 'withdrawn');
create type deal_stage as enum ('acquisition', 'eviction', 'hold', 'rehab', 'listing', 'escrow', 'sold');
create type tri_state as enum ('unknown', 'none', 'yes');

-- ---------- helpers ----------
create or replace function set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

-- normalizes a street address so "2356 Crystal Pointe." and "2356 CRYSTAL POINTE" match
create or replace function norm_address(street text, city text) returns text language sql immutable as $$
  select trim(regexp_replace(
           regexp_replace(
             regexp_replace(upper(coalesce(street, '')), '[.,#]', ' ', 'g'),
             '\m(STREET)\M', 'ST', 'g'),
           '\s+', ' ', 'g')) || '|' || upper(trim(coalesce(city, '')))
$$;

create or replace function norm_apn(apn text) returns text language sql immutable as $$
  select nullif(regexp_replace(upper(coalesce(apn, '')), '[^A-Z0-9]', '', 'g'), '')
$$;

-- ---------- editable lists (areas, lost reasons, repair categories, document types) ----------
create table list_items (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('area', 'lost_reason', 'repair_category', 'document_type')),
  value text not null,
  sort int not null default 0,
  unique (kind, value)
);

create table app_settings (
  key text primary key,
  value jsonb not null
);
insert into app_settings values ('testing_mode', 'true'::jsonb);  -- all active roles can edit until set to false

-- ---------- CRM ----------
create table accounts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  types text[] not null default '{}',          -- e.g. Contractor, Brokerage, Escrow, Title
  phone text, email text, notes text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table contacts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text, phone text,
  account_id uuid references accounts (id) on delete set null,
  kinds text[] not null default '{}',          -- Staff, Outside agent, Contractor, Owner, Buyer, Vendor, Other
  notes text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index contacts_kinds_idx on contacts using gin (kinds);
create index contacts_name_idx on contacts (lower(name));

-- one row per login; created automatically for each new auth user
create table profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  contact_id uuid references contacts (id) on delete set null,
  email text,
  role user_role not null default 'listing_agent',
  status user_status not null default 'invited',
  areas text[] not null default '{}',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

-- ---------- properties ----------
create table properties (
  id uuid primary key default gen_random_uuid(),
  street text not null,
  unit text,
  city text not null,
  state text not null default 'CA',
  zip text,
  apn text,
  radar_id text,
  area text,
  owner_name text,
  legal_description text,                      -- Section 2 "Legal"; read-only on the Listing page
  access_codes text,                           -- one shared field: Rehab page and Admin Dashboard
  access_notes text,                           -- Section 5; shown on the Rehab page for non-NTS opportunities
  critical_note text,
  critical_note_by uuid references profiles (id),
  critical_note_at timestamptz,
  data jsonb not null default '{}',            -- record info, Section 1 to 5 fields kept as-is until modeled
  address_key text not null,
  apn_key text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
-- a property exists once per address and once per APN
create unique index properties_address_key_uq on properties (address_key);
create unique index properties_apn_key_uq on properties (apn_key) where apn_key is not null;
create unique index properties_radar_uq on properties (radar_id) where radar_id is not null;
create index properties_search_idx on properties using gin (to_tsvector('simple', street || ' ' || city || ' ' || coalesce(apn, '') || ' ' || coalesce(owner_name, '')));

create or replace function properties_keys() returns trigger language plpgsql as $$
begin
  new.address_key = norm_address(new.street, new.city);
  new.apn_key = norm_apn(new.apn);
  new.updated_at = now();
  return new;
end $$;
create trigger properties_keys_t before insert or update on properties for each row execute function properties_keys();

-- ---------- opportunities ----------
create table opportunities (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references properties (id) on delete cascade,
  type opp_type not null,
  label text not null,                         -- NTS 1, NTS 2, MLS offer, Direct offer
  outcome opp_outcome not null default 'open',
  outcome_date date,
  lost_reason text,
  purchase_price numeric(14, 2),
  purchase_date date,
  est_rehab numeric(14, 2),                    -- Section 5 estimate, read by Rehab page and Rehabs view
  data jsonb not null default '{}',            -- Section 3 to 5 fields
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  constraint lost_needs_reason check (outcome <> 'lost' or lost_reason is not null),
  constraint purchased_needs_price check (outcome not in ('purchased', 'rental') or (purchase_price is not null and purchase_date is not null))
);
create index opportunities_property_idx on opportunities (property_id);
-- only one opportunity per property can be purchased
create unique index one_purchase_per_property on opportunities (property_id) where outcome in ('purchased', 'rental');

-- Section 6 planned scope, copied into the rehab as repair requests at purchase
create table plan_items (
  id uuid primary key default gen_random_uuid(),
  opportunity_id uuid not null references opportunities (id) on delete cascade,
  description text not null,
  amount numeric(14, 2) not null default 0,
  vendor_contact_id uuid references contacts (id) on delete set null,
  sort int not null default 0
);

-- Section 7 deal tracker
create table stage_dates (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references properties (id) on delete cascade,
  stage deal_stage not null,
  start_date date, end_date date,
  unique (property_id, stage)
);

-- ---------- rehabs: one per purchased opportunity ----------
create table rehabs (
  id uuid primary key default gen_random_uuid(),
  opportunity_id uuid not null unique references opportunities (id) on delete cascade,
  property_id uuid not null references properties (id) on delete cascade,
  manager_contact_id uuid references contacts (id) on delete set null,
  crew_contact_id uuid references contacts (id) on delete set null,
  start_date date,
  orig_end_date date,
  ext_end_date date,
  actual_end_date date,
  notes_for_listing_agent text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table repair_requests (
  id uuid primary key default gen_random_uuid(),
  rehab_id uuid not null references rehabs (id) on delete cascade,
  code text not null,                          -- RR-1227
  description text not null,
  category text,
  vendor_contact_id uuid references contacts (id) on delete set null,
  status repair_status not null default 'requested',
  approved_amount numeric(14, 2) not null default 0,
  from_plan boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (rehab_id, code)
);
create table repair_adjustments (
  id uuid primary key default gen_random_uuid(),
  repair_id uuid not null references repair_requests (id) on delete cascade,
  amount numeric(14, 2) not null,
  note text, adj_date date default current_date
);
create table rehab_payments (
  id uuid primary key default gen_random_uuid(),
  repair_id uuid not null references repair_requests (id) on delete cascade,
  amount numeric(14, 2) not null check (amount > 0),
  paid_date date not null default current_date,
  note text
);

-- ---------- listings: one per purchased opportunity ----------
create table listings (
  id uuid primary key default gen_random_uuid(),
  opportunity_id uuid not null unique references opportunities (id) on delete cascade,
  property_id uuid not null references properties (id) on delete cascade,
  status listing_status not null default 'coming_soon',
  agent_contact_id uuid references contacts (id) on delete set null,
  mls_number text,
  list_date date,
  pending_date date,
  est_coe date,
  actual_coe date,
  closed_price numeric(14, 2),
  lockbox_notes text,
  listing_notes text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table listing_prices (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references listings (id) on delete cascade,
  price numeric(14, 2) not null,
  effective_date date not null
);
create table listing_offers (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references listings (id) on delete cascade,
  buyer_name text not null,
  buyer_agent_contact_id uuid references contacts (id) on delete set null,
  offer_date date not null default current_date,
  amount numeric(14, 2) not null,
  seller_credit numeric(14, 2) not null default 0,
  emd numeric(14, 2) not null default 0,
  loan_type text,
  escrow_days int,
  status offer_status not null default 'new',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
-- at most one accepted offer per listing
create unique index one_accepted_offer on listing_offers (listing_id) where status = 'accepted';

-- ---------- Admin Dashboard tracking: one row per property ----------
create table admin_tracking (
  property_id uuid primary key references properties (id) on delete cascade,
  insurance_policy text, insurance_end date, insurance_cancel_date date, insurance_ordered boolean not null default false,
  water_on date, water_off date, gas_on date, gas_off date, elec_on date, elec_off date,
  tdr_date date, deed_requested date, deed_recorded date,
  hoa tri_state not null default 'unknown', hoa_docs text,
  trustee text, held_from text, on_hold_since date,
  updated_at timestamptz not null default now()
);

-- ---------- notes, documents, accounting ----------
create table notes (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references properties (id) on delete cascade,
  author_id uuid references profiles (id),
  note_type text, body text not null,
  created_at timestamptz not null default now()
);
create table documents (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references properties (id) on delete cascade,
  listing_id uuid references listings (id) on delete cascade,
  name text not null, url text not null, doc_type text, note text,
  created_at timestamptz not null default now()
);
create table accounting_entries (          -- read-only in release 1 apart from the Rehab total view
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references properties (id) on delete cascade,
  category text not null, description text, amount numeric(14, 2) not null, entry_date date not null default current_date
);

do $$
declare t text;
begin
  foreach t in array array['accounts','contacts','profiles','opportunities','rehabs','repair_requests','listings','listing_offers'] loop
    execute format('create trigger %I before update on %I for each row execute function set_updated_at()', t || '_upd', t);
  end loop;
end $$;
