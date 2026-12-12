-- Storage: lab reports (private) and visit audio (private; audio is deleted in the proposed design after transcription).
insert into storage.buckets (id, name, public) values ('lab-reports','lab-reports',false), ('visit-audio','visit-audio',false)
on conflict (id) do nothing;
-- Lab can upload/read reports under its own lab_id folder; patient reads own via signed URLs issued server-side.
create policy lab_reports_lab_rw on storage.objects for all to authenticated
  using (bucket_id = 'lab-reports' and (storage.foldername(name))[1] = public.my_lab_id()::text)
  with check (bucket_id = 'lab-reports' and (storage.foldername(name))[1] = public.my_lab_id()::text);
-- Audio: doctor who recorded, own folder only. Server deletes object right after transcription (api/transcribe).
create policy visit_audio_doctor_rw on storage.objects for all to authenticated
  using (bucket_id = 'visit-audio' and (storage.foldername(name))[1] = public.my_doctor_id()::text)
  with check (bucket_id = 'visit-audio' and (storage.foldername(name))[1] = public.my_doctor_id()::text);
