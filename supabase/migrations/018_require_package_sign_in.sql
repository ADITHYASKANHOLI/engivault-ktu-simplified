-- Package pages use authenticated Supabase sessions or the server's admin client.
-- Keep anonymous Data API calls from reading package rows and membership.
revoke select on public.material_packages, public.package_materials from public, anon;

alter policy "Public can view published material packages"
  on public.material_packages to authenticated;
alter policy "Public can view eligible package materials"
  on public.package_materials to authenticated;

create policy "Package readers must have a permanent account"
  on public.material_packages as restrictive for select to authenticated
  using ((auth.jwt() ->> 'is_anonymous') is distinct from 'true');
create policy "Package item readers must have a permanent account"
  on public.package_materials as restrictive for select to authenticated
  using ((auth.jwt() ->> 'is_anonymous') is distinct from 'true');
