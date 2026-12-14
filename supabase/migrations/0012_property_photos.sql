-- 0012: photos uploaded to a property (Section 2). Files live in a private storage bucket; this table lists them.
create table property_photos (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references properties (id) on delete cascade,
  path text not null unique,                       -- <property_id>/<file>, inside the property-photos bucket
  name text not null default '',
  sort int not null default 0,
  created_by uuid default auth.uid() references profiles (id),
  created_at timestamptz not null default now()
);
create index property_photos_property_idx on property_photos (property_id, sort, created_at);
alter table property_photos enable row level security;
create policy property_photos_sel on property_photos for select using (can_view('properties'));
create policy property_photos_ins on property_photos for insert with check (can_edit('properties'));
create policy property_photos_upd on property_photos for update using (can_edit('properties')) with check (can_edit('properties'));
create policy property_photos_del on property_photos for delete using (can_edit('properties'));
revoke all on property_photos from anon;

-- private bucket, images only, 10 MB each
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('property-photos', 'property-photos', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/heic'])
on conflict (id) do nothing;

create policy property_photos_obj_sel on storage.objects for select to authenticated using (bucket_id = 'property-photos' and can_view('properties'));
create policy property_photos_obj_ins on storage.objects for insert to authenticated with check (bucket_id = 'property-photos' and can_edit('properties'));
create policy property_photos_obj_del on storage.objects for delete to authenticated using (bucket_id = 'property-photos' and can_edit('properties'));

notify pgrst, 'reload schema';
