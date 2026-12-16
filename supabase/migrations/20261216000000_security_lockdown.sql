-- LHC OS security lockdown, Dec 16 2026.
-- Apply in the Supabase SQL editor (or `supabase db push`) at the same time as the
-- code change that adds /api/admin/people. Safe to run more than once.

begin;

-- 1. People can edit their own profile, but not their role, active flag,
--    department or email. Admins (and the server, which uses the service key
--    and so has no auth.uid()) still can.
create or replace function public.protect_profile_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  if exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin') then
    return new;
  end if;
  if new.role is distinct from old.role
     or new.is_active is distinct from old.is_active
     or new.department_id is distinct from old.department_id
     or new.email is distinct from old.email
     or new.id is distinct from old.id then
    raise exception 'Only an admin can change role, status, department or email';
  end if;
  return new;
end;
$$;

drop trigger if exists protect_profile_fields on public.profiles;
create trigger protect_profile_fields
  before update on public.profiles
  for each row execute function public.protect_profile_fields();

drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles
  for update to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- 2. Profiles are created only by the server when an invite is accepted,
--    so nobody can create their own profile with a role they pick.
drop policy if exists profiles_insert on public.profiles;

-- 3. Invitations (which hold the sign-up tokens) are visible to admins only.
--    The invite page now checks a token through /api/accept-invite instead.
drop policy if exists invitations_select on public.invitations;
create policy invitations_select on public.invitations
  for select to authenticated
  using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'));

-- 4. Documents: remove the catch-all policies that were added by hand and
--    overrode the intended ones (docs_select, docs_update stay).
drop policy if exists doc_select on public.documents;
drop policy if exists doc_update on public.documents;
drop policy if exists doc_insert on public.documents;
drop policy if exists doc_delete on public.documents;
drop policy if exists docs_delete on public.documents;
create policy docs_delete on public.documents
  for delete to authenticated
  using (public.is_management() or uploaded_by = auth.uid());

commit;
