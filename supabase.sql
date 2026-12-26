-- Run this whole script in Supabase SQL Editor.
create table if not exists public.generations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  prompt text not null,
  image_path text not null,
  kind text not null check (kind in ('generated', 'edited')),
  favorite boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.generations enable row level security;

drop policy if exists "Users can read their own generations" on public.generations;
create policy "Users can read their own generations"
  on public.generations for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can add their own generations" on public.generations;
create policy "Users can add their own generations"
  on public.generations for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own generations" on public.generations;
create policy "Users can update their own generations"
  on public.generations for update to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own generations" on public.generations;
create policy "Users can delete their own generations"
  on public.generations for delete to authenticated
  using (auth.uid() = user_id);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('pixora-images', 'pixora-images', false, 20971520, array['image/png','image/jpeg','image/webp'])
on conflict (id) do nothing;

drop policy if exists "Users can read own Pixora files" on storage.objects;
create policy "Users can read own Pixora files"
  on storage.objects for select to authenticated
  using (bucket_id = 'pixora-images' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Users can upload own Pixora files" on storage.objects;
create policy "Users can upload own Pixora files"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'pixora-images' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Users can delete own Pixora files" on storage.objects;
create policy "Users can delete own Pixora files"
  on storage.objects for delete to authenticated
  using (bucket_id = 'pixora-images' and (storage.foldername(name))[1] = auth.uid()::text);
