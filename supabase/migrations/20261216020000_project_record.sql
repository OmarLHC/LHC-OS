-- Richer project record.
-- Everyone who can see a project sees where it is and who the client contact is.
-- The contract money lives in its own table that only admins and managers can read or change,
-- so site staff never see contract values. This table is also the base for the BD dashboard.

alter table public.projects
  add column if not exists location text,
  add column if not exists client_contact_name text,
  add column if not exists client_contact_phone text,
  add column if not exists client_contact_email text;

create table if not exists public.project_contracts (
  project_id     uuid primary key references public.projects(id) on delete cascade,
  contract_value numeric(14,2) check (contract_value is null or contract_value >= 0),
  currency       text not null default 'EGP' check (currency in ('EGP','USD','EUR','AED','SAR')),
  signed_date    date,
  payment_terms  text,
  notes          text,
  updated_by     uuid references public.profiles(id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

drop trigger if exists trg_project_contracts_updated on public.project_contracts;
create trigger trg_project_contracts_updated
  before update on public.project_contracts
  for each row execute function public.update_updated_at();

alter table public.project_contracts enable row level security;

drop policy if exists project_contracts_select on public.project_contracts;
create policy project_contracts_select on public.project_contracts
  for select to authenticated using (public.is_management());

drop policy if exists project_contracts_insert on public.project_contracts;
create policy project_contracts_insert on public.project_contracts
  for insert to authenticated with check (public.is_management());

drop policy if exists project_contracts_update on public.project_contracts;
create policy project_contracts_update on public.project_contracts
  for update to authenticated using (public.is_management()) with check (public.is_management());

drop policy if exists project_contracts_delete on public.project_contracts;
create policy project_contracts_delete on public.project_contracts
  for delete to authenticated using (public.is_management());

revoke all on public.project_contracts from anon;
