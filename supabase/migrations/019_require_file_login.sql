-- FOLE streams private files after checking its own student or admin session.
update storage.buckets set public = false
where id in ('engivault-materials', 'engivault-videos', 'engivault-package-covers',
             'fole-space-flyers', 'engivault-thumbnails', 'engivault-branding', 'engivault-avatars');

drop policy if exists "Public can view thumbnails" on storage.objects;
drop policy if exists "Public can view avatars" on storage.objects;
create policy "Students can read their own avatar objects" on storage.objects
  for select to authenticated using (
    bucket_id = 'engivault-avatars' and (storage.foldername(name))[1] = auth.uid()::text
    and (auth.jwt() ->> 'is_anonymous') is distinct from 'true'
  );

-- Restrictive policies also apply alongside any older permissive read policies.
create policy "FOLE files require a permanent account" on storage.objects
  as restrictive for select to public using (
    bucket_id not in ('engivault-materials', 'engivault-videos', 'engivault-package-covers',
                      'fole-space-flyers', 'engivault-thumbnails', 'engivault-branding', 'engivault-avatars')
    or (auth.uid() is not null and (auth.jwt() ->> 'is_anonymous') is distinct from 'true')
  );

-- These rows may themselves contain an inline flyer or an external file URL.
do $$
declare target text;
begin
  foreach target in array array['subjects', 'lessons', 'videos', 'materials', 'works_activities', 'space_events']
  loop
    execute format('create policy "File records require a permanent account" on public.%I
      as restrictive for select to public using
      (auth.uid() is not null and (auth.jwt() ->> ''is_anonymous'') is distinct from ''true'')', target);
  end loop;
end $$;
notify pgrst, 'reload schema';
