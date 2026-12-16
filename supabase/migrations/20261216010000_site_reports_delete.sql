-- Site reports had no delete rule, so the Delete button silently did nothing.
-- Management, or the person who submitted the report, can delete it.
drop policy if exists site_reports_delete on public.site_reports;
create policy site_reports_delete on public.site_reports
  for delete to authenticated
  using (public.is_management() or submitted_by = auth.uid());
