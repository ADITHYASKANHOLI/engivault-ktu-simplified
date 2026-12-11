-- ============================================================================
-- Migration 017: FOLE Packages (Curated Study Material Package Management System)
--
-- Features:
-- 1. public.material_packages table with lifecycle status (draft, published, archived),
--    immutable slug, cover flyer metadata, optimistic concurrency version, and soft-delete.
-- 2. public.package_materials junction table with unique (package_id, material_id),
--    safe cascade behaviour (never deleting original study materials), and display_order.
-- 3. Dedicated private storage bucket 'engivault-package-covers' + admin-only policies
--    (public views stream validated assets cleanly via server routes).
-- 4. Strict Row Level Security (RLS) and least-privilege grants.
-- 5. Hardened SECURITY DEFINER atomic RPCs (revoked from PUBLIC/anon/authenticated,
--    executable ONLY by service_role) validating canonical academic hierarchy
--    (material -> lesson -> module -> subject) and optimistic locking.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Tables & Constraints
-- ----------------------------------------------------------------------------
create table if not exists public.material_packages (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects(id) on delete restrict,
  title text not null,
  slug text not null unique,
  description text,
  cover_image_path text,
  cover_image_alt text,
  cover_image_width integer check (cover_image_width is null or cover_image_width > 0),
  cover_image_height integer check (cover_image_height is null or cover_image_height > 0),
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  version integer not null default 1 check (version >= 1),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz,
  archived_at timestamptz,
  deleted_at timestamptz
);

create table if not exists public.package_materials (
  id uuid primary key default gen_random_uuid(),
  package_id uuid not null references public.material_packages(id) on delete cascade,
  material_id uuid not null references public.materials(id) on delete cascade,
  display_order integer not null default 1 check (display_order >= 0),
  added_at timestamptz not null default now(),
  constraint unique_package_material unique (package_id, material_id)
);

-- ----------------------------------------------------------------------------
-- 2. Indexes
-- ----------------------------------------------------------------------------
create index if not exists idx_material_packages_subject_status
  on public.material_packages (subject_id, status, deleted_at);

create index if not exists idx_material_packages_slug
  on public.material_packages (slug);

create index if not exists idx_material_packages_status_updated
  on public.material_packages (status, deleted_at, updated_at desc);

create index if not exists idx_package_materials_package_order
  on public.package_materials (package_id, display_order);

create index if not exists idx_package_materials_material
  on public.package_materials (material_id);

-- ----------------------------------------------------------------------------
-- 3. Updated-at Trigger
-- ----------------------------------------------------------------------------
drop trigger if exists trg_material_packages_updated_at on public.material_packages;
create trigger trg_material_packages_updated_at
  before update on public.material_packages
  for each row execute procedure public.handle_updated_at();

-- ----------------------------------------------------------------------------
-- 4. Storage Bucket & Policies for Package Cover Flyers
-- ----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'engivault-package-covers',
  'engivault-package-covers',
  false,
  10485760, -- 10MB max configurable ceiling
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Admins can upload package covers" on storage.objects;
create policy "Admins can upload package covers"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'engivault-package-covers' and public.is_admin());

drop policy if exists "Admins can manage package covers" on storage.objects;
create policy "Admins can manage package covers"
  on storage.objects for all
  to authenticated
  using (bucket_id = 'engivault-package-covers' and public.is_admin())
  with check (bucket_id = 'engivault-package-covers' and public.is_admin());

-- ----------------------------------------------------------------------------
-- 5. Row Level Security (RLS) & Explicit Least-Privilege Grants
-- ----------------------------------------------------------------------------
alter table public.material_packages enable row level security;
alter table public.package_materials enable row level security;

drop policy if exists "Public can view published material packages" on public.material_packages;
create policy "Public can view published material packages"
  on public.material_packages for select
  using (
    (
      status = 'published'
      and deleted_at is null
      and exists (
        select 1 from public.subjects s
        where s.id = material_packages.subject_id
          and s.published = true
      )
    )
    or public.is_admin()
  );

drop policy if exists "Admins can insert material packages" on public.material_packages;
create policy "Admins can insert material packages"
  on public.material_packages for insert
  with check (public.is_admin());

drop policy if exists "Admins can update material packages" on public.material_packages;
create policy "Admins can update material packages"
  on public.material_packages for update
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admins can delete material packages" on public.material_packages;
create policy "Admins can delete material packages"
  on public.material_packages for delete
  using (public.is_admin());

drop policy if exists "Public can view eligible package materials" on public.package_materials;
create policy "Public can view eligible package materials"
  on public.package_materials for select
  using (
    (
      exists (
        select 1 from public.material_packages mp
        join public.subjects ps on ps.id = mp.subject_id
        where mp.id = package_materials.package_id
          and mp.status = 'published'
          and mp.deleted_at is null
          and ps.published = true
      )
      and exists (
        select 1 from public.materials m
        join public.lessons l on l.id = m.lesson_id
        join public.modules mod on mod.id = l.module_id
        join public.subjects s on s.id = mod.subject_id
        where m.id = package_materials.material_id
          and m.published = true
          and m.deleted_at is null
          and l.published = true
          and mod.published = true
          and s.published = true
      )
    )
    or public.is_admin()
  );

drop policy if exists "Admins can manage package materials" on public.package_materials;
create policy "Admins can manage package materials"
  on public.package_materials for all
  using (public.is_admin())
  with check (public.is_admin());

grant usage on schema public to anon, authenticated;
grant select on public.material_packages, public.package_materials to anon, authenticated;
grant all on public.material_packages, public.package_materials to service_role;

-- ----------------------------------------------------------------------------
-- 6. Hardened Atomic Server-Side RPCs
-- ----------------------------------------------------------------------------

-- Helper inside app_private to resolve canonical subject via material -> lesson -> module
create or replace function app_private.get_material_canonical_subject(p_material_id uuid)
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select mod.subject_id
  from public.materials m
  join public.lessons l on l.id = m.lesson_id
  join public.modules mod on mod.id = l.module_id
  where m.id = p_material_id
    and m.deleted_at is null
  limit 1;
$$;

revoke all on function app_private.get_material_canonical_subject(uuid) from public, anon, authenticated;
grant execute on function app_private.get_material_canonical_subject(uuid) to service_role;

-- Atomic RPC 1: Attach materials to a package with strict same-subject enforcement
create or replace function public.rpc_package_add_materials(
  p_package_id uuid,
  p_material_ids uuid[],
  p_expected_version integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, app_private, pg_temp
as $$
declare
  v_pkg public.material_packages%rowtype;
  v_mat_id uuid;
  v_mat_subject_id uuid;
  v_max_order integer := 0;
  v_added_ids uuid[] := array[]::uuid[];
  v_skipped_ids uuid[] := array[]::uuid[];
  v_exists boolean;
begin
  select * into v_pkg
  from public.material_packages
  where id = p_package_id
    and deleted_at is null
  for update;

  if not found then
    raise exception 'NOT_FOUND: Package % does not exist.', p_package_id;
  end if;

  if p_expected_version is not null and v_pkg.version <> p_expected_version then
    raise exception 'CONFLICT: Package version mismatch (expected %, actual %).', p_expected_version, v_pkg.version;
  end if;

  if p_material_ids is null or array_length(p_material_ids, 1) is null or array_length(p_material_ids, 1) = 0 then
    raise exception 'VALIDATION: At least one material ID must be provided.';
  end if;

  if array_length(p_material_ids, 1) > 250 then
    raise exception 'VALIDATION: Cannot attach more than 250 materials in a single request.';
  end if;

  select coalesce(max(display_order), 0) into v_max_order
  from public.package_materials
  where package_id = p_package_id;

  foreach v_mat_id in array p_material_ids loop
    if v_mat_id is null then
      continue;
    end if;

    v_mat_subject_id := app_private.get_material_canonical_subject(v_mat_id);

    if v_mat_subject_id is null then
      raise exception 'VALIDATION: Study material % was not found or has been deleted.', v_mat_id;
    end if;

    if v_mat_subject_id <> v_pkg.subject_id then
      raise exception 'CROSS_SUBJECT: Study material % belongs to a different academic subject than package %.', v_mat_id, p_package_id;
    end if;

    select exists (
      select 1 from public.package_materials
      where package_id = p_package_id
        and material_id = v_mat_id
    ) into v_exists;

    if v_exists then
      v_skipped_ids := array_append(v_skipped_ids, v_mat_id);
    else
      v_max_order := v_max_order + 1;
      insert into public.package_materials (package_id, material_id, display_order)
      values (p_package_id, v_mat_id, v_max_order)
      on conflict (package_id, material_id) do nothing;
      v_added_ids := array_append(v_added_ids, v_mat_id);
    end if;
  end loop;

  update public.material_packages
  set
    version = version + 1,
    updated_at = now()
  where id = p_package_id
  returning * into v_pkg;

  return jsonb_build_object(
    'success', true,
    'package_id', p_package_id,
    'version', v_pkg.version,
    'added_ids', to_jsonb(v_added_ids),
    'skipped_ids', to_jsonb(v_skipped_ids)
  );
end;
$$;

revoke all on function public.rpc_package_add_materials(uuid, uuid[], integer) from public, anon, authenticated;
grant execute on function public.rpc_package_add_materials(uuid, uuid[], integer) to service_role;

-- Atomic RPC 2: Reorder package materials cleanly with two-phase offset update
create or replace function public.rpc_package_reorder_materials(
  p_package_id uuid,
  p_ordered_material_ids uuid[],
  p_expected_version integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, app_private, pg_temp
as $$
declare
  v_pkg public.material_packages%rowtype;
  v_submitted_count integer;
  v_distinct_count integer;
  v_existing_count integer;
  v_mismatched_count integer;
  v_seq integer;
  v_mat_id uuid;
begin
  select * into v_pkg
  from public.material_packages
  where id = p_package_id
    and deleted_at is null
  for update;

  if not found then
    raise exception 'NOT_FOUND: Package % does not exist.', p_package_id;
  end if;

  if p_expected_version is not null and v_pkg.version <> p_expected_version then
    raise exception 'CONFLICT: Package version mismatch (expected %, actual %).', p_expected_version, v_pkg.version;
  end if;

  if p_ordered_material_ids is null or array_length(p_ordered_material_ids, 1) is null or array_length(p_ordered_material_ids, 1) = 0 then
    raise exception 'VALIDATION: Ordered material IDs cannot be empty.';
  end if;

  v_submitted_count := array_length(p_ordered_material_ids, 1);

  select count(distinct id) into v_distinct_count
  from unnest(p_ordered_material_ids) as id;

  if v_distinct_count <> v_submitted_count then
    raise exception 'VALIDATION: Duplicate material IDs are prohibited in reorder sequence.';
  end if;

  select count(*) into v_existing_count
  from public.package_materials pm
  join public.materials m on m.id = pm.material_id
  where pm.package_id = p_package_id
    and m.deleted_at is null;

  if v_existing_count <> v_submitted_count then
    raise exception 'VALIDATION: Reorder sequence must include every active material in package % (expected %, got %).',
      p_package_id, v_existing_count, v_submitted_count;
  end if;

  select count(*) into v_mismatched_count
  from unnest(p_ordered_material_ids) as sid
  where not exists (
    select 1 from public.package_materials pm
    join public.materials m on m.id = pm.material_id
    where pm.package_id = p_package_id
      and pm.material_id = sid
      and m.deleted_at is null
  );

  if v_mismatched_count > 0 then
    raise exception 'VALIDATION: Submitted sequence contains material IDs that do not belong to package %.', p_package_id;
  end if;

  -- Two-phase order swap (using integer negation offset before setting 1..N)
  update public.package_materials
  set display_order = -display_order - 1000
  where package_id = p_package_id;

  for v_seq in 1..v_submitted_count loop
    v_mat_id := p_ordered_material_ids[v_seq];
    update public.package_materials
    set display_order = v_seq
    where package_id = p_package_id
      and material_id = v_mat_id;
  end loop;

  update public.material_packages
  set
    version = version + 1,
    updated_at = now()
  where id = p_package_id
  returning * into v_pkg;

  return jsonb_build_object(
    'success', true,
    'package_id', p_package_id,
    'version', v_pkg.version,
    'count', v_submitted_count
  );
end;
$$;

revoke all on function public.rpc_package_reorder_materials(uuid, uuid[], integer) from public, anon, authenticated;
grant execute on function public.rpc_package_reorder_materials(uuid, uuid[], integer) to service_role;

-- Atomic RPC 3: Publish package after verifying subject, flyer, hierarchy, and explicit material opt-ins
create or replace function public.rpc_package_publish(
  p_package_id uuid,
  p_publish_material_ids uuid[] default null,
  p_expected_version integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, app_private, pg_temp
as $$
declare
  v_pkg public.material_packages%rowtype;
  v_subject_published boolean;
  v_mat_count integer := 0;
  v_invalid_hierarchy_count integer := 0;
  v_unpublished_count integer := 0;
  v_cross_subject_count integer := 0;
begin
  select * into v_pkg
  from public.material_packages
  where id = p_package_id
    and deleted_at is null
  for update;

  if not found then
    raise exception 'NOT_FOUND: Package % does not exist.', p_package_id;
  end if;

  if p_expected_version is not null and v_pkg.version <> p_expected_version then
    raise exception 'CONFLICT: Package version mismatch (expected %, actual %).', p_expected_version, v_pkg.version;
  end if;

  if length(trim(coalesce(v_pkg.title, ''))) < 2 then
    raise exception 'VALIDATION: Package title is required before publication.';
  end if;

  if length(trim(coalesce(v_pkg.cover_image_path, ''))) = 0 then
    raise exception 'VALIDATION: Valid cover flyer image is required before publication.';
  end if;

  select published into v_subject_published
  from public.subjects
  where id = v_pkg.subject_id;

  if v_subject_published is not true then
    raise exception 'VALIDATION: Selected subject must be published before publishing this package.';
  end if;

  -- Explicitly confirmed materials to publish WITH the package (strictly scoped to this package and subject)
  if p_publish_material_ids is not null and array_length(p_publish_material_ids, 1) > 0 then
    update public.materials m
    set
      published = true,
      updated_at = now()
    where m.id = any(p_publish_material_ids)
      and m.deleted_at is null
      and exists (
        select 1 from public.package_materials pm
        where pm.package_id = p_package_id
          and pm.material_id = m.id
      )
      and app_private.get_material_canonical_subject(m.id) = v_pkg.subject_id;
  end if;

  select count(*) into v_mat_count
  from public.package_materials pm
  join public.materials m on m.id = pm.material_id
  where pm.package_id = p_package_id
    and m.deleted_at is null;

  if v_mat_count = 0 then
    raise exception 'VALIDATION: At least one non-deleted study material is required before publishing.';
  end if;

  -- Verify canonical same-subject rule for all attached active materials
  select count(*) into v_cross_subject_count
  from public.package_materials pm
  join public.materials m on m.id = pm.material_id
  where pm.package_id = p_package_id
    and m.deleted_at is null
    and app_private.get_material_canonical_subject(m.id) is distinct from v_pkg.subject_id;

  if v_cross_subject_count > 0 then
    raise exception 'CROSS_SUBJECT: Package contains study material(s) that no longer belong to the selected subject.';
  end if;

  -- Verify parent lesson & module publication hierarchy (never auto-publish unrelated modules/lectures)
  select count(*) into v_invalid_hierarchy_count
  from public.package_materials pm
  join public.materials m on m.id = pm.material_id
  join public.lessons l on l.id = m.lesson_id
  join public.modules mod on mod.id = l.module_id
  where pm.package_id = p_package_id
    and m.deleted_at is null
    and (l.published is not true or mod.published is not true);

  if v_invalid_hierarchy_count > 0 then
    raise exception 'HIERARCHY_UNPUBLISHED: One or more included materials belong to an unpublished lecture or module.';
  end if;

  -- Check remaining unpublished materials not explicitly confirmed
  select count(*) into v_unpublished_count
  from public.package_materials pm
  join public.materials m on m.id = pm.material_id
  where pm.package_id = p_package_id
    and m.deleted_at is null
    and m.published is not true;

  if v_unpublished_count > 0 then
    raise exception 'UNPUBLISHED_MATERIALS: Package still contains % unpublished material(s) not explicitly approved for publication.', v_unpublished_count;
  end if;

  update public.material_packages
  set
    status = 'published',
    published_at = coalesce(published_at, now()),
    archived_at = null,
    version = version + 1,
    updated_at = now()
  where id = p_package_id
  returning * into v_pkg;

  return jsonb_build_object(
    'success', true,
    'package_id', v_pkg.id,
    'slug', v_pkg.slug,
    'status', v_pkg.status,
    'version', v_pkg.version,
    'published_at', v_pkg.published_at
  );
end;
$$;

revoke all on function public.rpc_package_publish(uuid, uuid[], integer) from public, anon, authenticated;
grant execute on function public.rpc_package_publish(uuid, uuid[], integer) to service_role;

-- ----------------------------------------------------------------------------
-- 7. Refresh PostgREST schema cache
-- ----------------------------------------------------------------------------
notify pgrst, 'reload schema';
