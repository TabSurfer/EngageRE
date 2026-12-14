-- 0006: people are shown by name, not email. The name comes from the invite, or from what they type when they sign up.
alter table profiles add column full_name text;
alter table invites add column full_name text;

create or replace function handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
declare inv invites; first_user boolean;
begin
  select not exists (select 1 from profiles) into first_user;
  select * into inv from invites where lower(email) = lower(new.email);
  -- the role is never read from the sign-up form; only the display name is
  insert into profiles (id, email, full_name, role, status, counties)
  values (new.id, new.email,
          coalesce(nullif(trim(inv.full_name), ''), nullif(trim(new.raw_user_meta_data ->> 'full_name'), '')),
          case when first_user then 'manager'::user_role else coalesce(inv.role, 'listing_agent') end,
          case when first_user or inv.email is not null then 'active'::user_status else 'invited'::user_status end,
          case when first_user then array['All counties'] else coalesce(inv.counties, '{}') end);
  return new;
end $$;
