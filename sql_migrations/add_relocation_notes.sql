alter table public.resume_versions
  add column if not exists relocation_notes text;
