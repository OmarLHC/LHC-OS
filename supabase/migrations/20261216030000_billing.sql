-- Money in: invoices billed and payments received, per project.
-- Admins and managers only, like contract values.
-- source and external_id let an invoicing system or an import feed these tables later
-- without creating duplicates (one row per source + external id).

create table if not exists public.project_invoices (
  id             uuid primary key default gen_random_uuid(),
  project_id     uuid not null references public.projects(id) on delete cascade,
  invoice_number text,
  kind           text not null default 'progress'
                 check (kind in ('advance','progress','final','variation','retention','other')),
  issue_date     date not null default current_date,
  due_date       date,
  amount         numeric(14,2) not null check (amount >= 0),
  currency       text not null default 'EGP' check (currency in ('EGP','USD','EUR','AED','SAR')),
  status         text not null default 'issued' check (status in ('draft','issued','cancelled')),
  notes          text,
  source         text not null default 'manual',
  external_id    text,
  created_by     uuid references public.profiles(id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (source, external_id)
);
create index if not exists project_invoices_project_idx on public.project_invoices(project_id);

create table if not exists public.project_payments (
  id             uuid primary key default gen_random_uuid(),
  project_id     uuid not null references public.projects(id) on delete cascade,
  invoice_id     uuid references public.project_invoices(id) on delete set null,
  received_date  date not null default current_date,
  amount         numeric(14,2) not null check (amount > 0),
  currency       text not null default 'EGP' check (currency in ('EGP','USD','EUR','AED','SAR')),
  method         text not null default 'bank_transfer'
                 check (method in ('bank_transfer','cheque','cash','other')),
  reference      text,
  notes          text,
  source         text not null default 'manual',
  external_id    text,
  created_by     uuid references public.profiles(id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (source, external_id)
);
create index if not exists project_payments_project_idx on public.project_payments(project_id);
create index if not exists project_payments_invoice_idx on public.project_payments(invoice_id);

create trigger trg_project_invoices_updated
  before update on public.project_invoices
  for each row execute function public.update_updated_at();
create trigger trg_project_payments_updated
  before update on public.project_payments
  for each row execute function public.update_updated_at();

alter table public.project_invoices enable row level security;
alter table public.project_payments enable row level security;

create policy project_invoices_select on public.project_invoices
  for select to authenticated using (public.is_management());
create policy project_invoices_insert on public.project_invoices
  for insert to authenticated with check (public.is_management());
create policy project_invoices_update on public.project_invoices
  for update to authenticated using (public.is_management()) with check (public.is_management());
create policy project_invoices_delete on public.project_invoices
  for delete to authenticated using (public.is_management());

create policy project_payments_select on public.project_payments
  for select to authenticated using (public.is_management());
create policy project_payments_insert on public.project_payments
  for insert to authenticated with check (public.is_management());
create policy project_payments_update on public.project_payments
  for update to authenticated using (public.is_management()) with check (public.is_management());
create policy project_payments_delete on public.project_payments
  for delete to authenticated using (public.is_management());
