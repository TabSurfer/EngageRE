-- Views, workflow functions, login profiles and row-level security.

-- ---------- invites: a manager lists who may log in, with the role they get ----------
create table invites (
  email text primary key,
  role user_role not null default 'listing_agent',
  areas text[] not null default '{}',
  created_at timestamptz not null default now()
);

-- a profile is created for every new login. The role is never read from the sign-up form:
-- it comes from an invite a manager made, or the very first login becomes the manager.
create or replace function handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
declare inv invites; first_user boolean;
begin
  select not exists (select 1 from profiles) into first_user;
  select * into inv from invites where lower(email) = lower(new.email);
  insert into profiles (id, email, role, status, areas)
  values (new.id, new.email,
          case when first_user then 'manager'::user_role else coalesce(inv.role, 'listing_agent') end,
          case when first_user or inv.email is not null then 'active'::user_status else 'invited'::user_status end,
          coalesce(inv.areas, '{}'));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

-- ---------- permission functions ----------
create or replace function current_role_name() returns user_role language sql stable security definer set search_path = public as $$
  select role from profiles where id = auth.uid() and status = 'active'
$$;

create or replace function testing_mode() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select (value)::boolean from app_settings where key = 'testing_mode'), true)
$$;

-- area names: properties, open_offers, listings, rehabs, accounting, admin, crm, settings
create or replace function can_view(area text) returns boolean language sql stable security definer set search_path = public as $$
  select case
    when current_role_name() is null then false
    when testing_mode() then true
    when current_role_name() = 'manager' then true
    when area in ('properties', 'listings', 'rehabs', 'crm') then true
    when area = 'open_offers' then current_role_name() = 'listing_agent'
    when area in ('accounting', 'admin') then current_role_name() = 'rehab_manager'
    else false end
$$;

create or replace function can_edit(area text) returns boolean language sql stable security definer set search_path = public as $$
  select case
    when current_role_name() is null then false
    when testing_mode() then true
    when current_role_name() = 'manager' then area <> 'accounting'
    when area = 'listings' then current_role_name() = 'listing_agent'
    when area = 'rehabs' then current_role_name() = 'rehab_manager'
    when area = 'crm' then true
    else false end
$$;

-- ---------- derived views (security_invoker so row-level security still applies) ----------
create view rehab_totals with (security_invoker = true) as
select r.id as rehab_id,
       coalesce(sum(rr.approved_amount + coalesce(adj.total, 0)), 0) as approved,
       coalesce(sum(coalesce(pay.total, 0)), 0) as paid,
       coalesce(sum(rr.approved_amount + coalesce(adj.total, 0) - coalesce(pay.total, 0)), 0) as balance,
       count(rr.id) filter (where rr.status <> 'complete_paid') as open_repairs
from rehabs r
left join repair_requests rr on rr.rehab_id = r.id
left join lateral (select sum(amount) total from repair_adjustments a where a.repair_id = rr.id) adj on true
left join lateral (select sum(amount) total from rehab_payments p where p.repair_id = rr.id) pay on true
group by r.id;

create view listing_prices_current with (security_invoker = true) as
select l.id as listing_id,
       (select price from listing_prices p where p.listing_id = l.id order by effective_date asc, id asc limit 1) as original_price,
       (select price from listing_prices p where p.listing_id = l.id order by effective_date desc, id desc limit 1) as current_price,
       case when l.list_date is null then null
            else (coalesce(l.pending_date, current_date) - l.list_date) end as days_on_market
from listings l;

create view property_overview with (security_invoker = true) as
select p.id, p.street, p.unit, p.city, p.state, p.zip, p.apn, p.area, p.owner_name,
       coalesce(array_agg(o.label order by o.created_at) filter (where o.id is not null), '{}') as opportunities,
       case when bool_or(o.outcome in ('purchased', 'rental')) and exists (select 1 from listings l join opportunities o2 on o2.id = l.opportunity_id where o2.property_id = p.id and l.status = 'closed') then 'sold'
            when bool_or(o.outcome in ('purchased', 'rental')) then 'purchased'
            when bool_or(o.outcome = 'open') then 'active_opportunity'
            when count(o.id) > 0 then 'lost'
            else 'no_opportunity' end as status
from properties p left join opportunities o on o.property_id = p.id
group by p.id;

-- ---------- workflow functions ----------
create sequence repair_code_seq start 1000;

-- adds a property unless the address or APN already exists; never creates a duplicate
create or replace function add_property(p_street text, p_city text, p_state text default 'CA', p_zip text default null,
                                        p_apn text default null, p_owner text default null, p_area text default null, p_unit text default null)
returns jsonb language plpgsql as $$
declare hit properties; new_id uuid;
begin
  select * into hit from properties where address_key = norm_address(p_street, p_city);
  if found then return jsonb_build_object('status', 'exists', 'matched_on', 'address', 'property_id', hit.id); end if;
  if norm_apn(p_apn) is not null then
    select * into hit from properties where apn_key = norm_apn(p_apn);
    if found then return jsonb_build_object('status', 'exists', 'matched_on', 'apn', 'property_id', hit.id); end if;
  end if;
  insert into properties (street, unit, city, state, zip, apn, owner_name, area)
  values (p_street, p_unit, p_city, p_state, p_zip, p_apn, p_owner, p_area) returning id into new_id;
  return jsonb_build_object('status', 'created', 'property_id', new_id);
end $$;

-- marks an opportunity purchased, creates its rehab and copies planned scope in as repair requests
create or replace function mark_purchased(p_opportunity uuid, p_price numeric, p_date date, p_rental boolean default false)
returns uuid language plpgsql as $$
declare opp opportunities; new_rehab uuid; pi plan_items;
begin
  select * into opp from opportunities where id = p_opportunity for update;
  if not found then raise exception 'Opportunity not found'; end if;
  if opp.outcome <> 'open' then raise exception 'Only an open opportunity can be marked purchased'; end if;
  update opportunities set outcome = case when p_rental then 'rental'::opp_outcome else 'purchased'::opp_outcome end,
         purchase_price = p_price, purchase_date = p_date, outcome_date = p_date where id = p_opportunity;
  insert into rehabs (opportunity_id, property_id) values (p_opportunity, opp.property_id) returning id into new_rehab;
  for pi in select * from plan_items where opportunity_id = p_opportunity order by sort loop
    insert into repair_requests (rehab_id, code, description, vendor_contact_id, status, approved_amount, from_plan)
    values (new_rehab, 'RR-' || nextval('repair_code_seq'), pi.description, pi.vendor_contact_id, 'approved', pi.amount, true);
  end loop;
  insert into admin_tracking (property_id) values (opp.property_id) on conflict do nothing;
  insert into stage_dates (property_id, stage, start_date) values (opp.property_id, 'acquisition', p_date) on conflict do nothing;
  return new_rehab;
end $$;

create or replace function mark_lost(p_opportunity uuid, p_reason text) returns void language plpgsql as $$
begin
  if coalesce(trim(p_reason), '') = '' then raise exception 'A lost reason is required'; end if;
  update opportunities set outcome = 'lost', lost_reason = p_reason, outcome_date = current_date
   where id = p_opportunity and outcome = 'open';
  if not found then raise exception 'Only an open opportunity can be marked lost'; end if;
end $$;

-- a listing can be created any time after purchase, including while the rehab is running
create or replace function create_listing(p_opportunity uuid, p_price numeric, p_list_date date default null, p_agent uuid default null, p_mls text default null)
returns uuid language plpgsql as $$
declare opp opportunities; lid uuid;
begin
  select * into opp from opportunities where id = p_opportunity;
  if not found or opp.outcome not in ('purchased', 'rental') then raise exception 'The property must be marked purchased before it can be listed'; end if;
  insert into listings (opportunity_id, property_id, status, agent_contact_id, mls_number, list_date)
  values (p_opportunity, opp.property_id, case when p_list_date is null then 'coming_soon'::listing_status else 'active'::listing_status end, p_agent, p_mls, p_list_date) returning id into lid;
  insert into listing_prices (listing_id, price, effective_date) values (lid, p_price, coalesce(p_list_date, current_date));
  insert into stage_dates (property_id, stage, start_date) values (opp.property_id, 'listing', coalesce(p_list_date, current_date)) on conflict do nothing;
  return lid;
end $$;

-- accepting an offer moves the listing to Pending and sets the estimated close of escrow
create or replace function accept_offer(p_offer uuid) returns void language plpgsql as $$
declare o listing_offers;
begin
  select * into o from listing_offers where id = p_offer for update;
  if not found then raise exception 'Offer not found'; end if;
  update listing_offers set status = 'accepted' where id = p_offer;
  update listings set status = 'pending', pending_date = current_date, est_coe = current_date + coalesce(o.escrow_days, 30) where id = o.listing_id;
end $$;

create or replace function undo_accepted_offer(p_offer uuid) returns void language plpgsql as $$
declare o listing_offers;
begin
  select * into o from listing_offers where id = p_offer;
  update listing_offers set status = 'new' where id = p_offer and status = 'accepted';
  update listings set status = 'active', pending_date = null, est_coe = null where id = o.listing_id;
end $$;

-- ---------- row-level security ----------
do $$
declare r record;
begin
  for r in select * from (values
    ('properties','properties'), ('opportunities','properties'), ('plan_items','properties'), ('stage_dates','properties'),
    ('notes','properties'), ('documents','properties'),
    ('rehabs','rehabs'), ('repair_requests','rehabs'), ('repair_adjustments','rehabs'), ('rehab_payments','rehabs'),
    ('listings','listings'), ('listing_prices','listings'), ('listing_offers','listings'),
    ('admin_tracking','admin'), ('accounting_entries','accounting'),
    ('accounts','crm'), ('contacts','crm'),
    ('list_items','settings_read'), ('app_settings','settings_read'), ('invites','settings'), ('profiles','settings')
  ) as t(tbl, area) loop
    execute format('alter table %I enable row level security', r.tbl);
    if r.area = 'settings_read' then
      execute format('create policy %I on %I for select using (current_role_name() is not null)', r.tbl || '_sel', r.tbl);
      execute format('create policy %I on %I for all using (current_role_name() = ''manager'') with check (current_role_name() = ''manager'')', r.tbl || '_mgr', r.tbl);
    elsif r.tbl = 'profiles' then
      execute 'create policy profiles_sel on profiles for select using (id = auth.uid() or current_role_name() is not null)';
      execute 'create policy profiles_upd on profiles for update using (current_role_name() = ''manager'') with check (current_role_name() = ''manager'')';
    elsif r.tbl = 'invites' then
      execute 'create policy invites_all on invites for all using (current_role_name() = ''manager'') with check (current_role_name() = ''manager'')';
    else
      execute format('create policy %I on %I for select using (can_view(%L))', r.tbl || '_sel', r.tbl, r.area);
      execute format('create policy %I on %I for insert with check (can_edit(%L))', r.tbl || '_ins', r.tbl, r.area);
      execute format('create policy %I on %I for update using (can_edit(%L)) with check (can_edit(%L))', r.tbl || '_upd2', r.tbl, r.area, r.area);
      execute format('create policy %I on %I for delete using (can_edit(%L))', r.tbl || '_del', r.tbl, r.area);
    end if;
  end loop;
end $$;
alter table invites enable row level security;
