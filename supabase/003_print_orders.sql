-- Filamint update 003: 3D Print as a Service (3DPAS).
-- Customers upload their own model, pick colours and get a quote from real slicing results.
-- Run once in Supabase (SQL Editor -> New query -> paste -> Run) AFTER 002. Safe to run again.

create table if not exists public.print_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  file_path text not null,                         -- private 'print-uploads' bucket: <user_id>/<uuid>.<ext>
  file_name text not null check (char_length(file_name) between 1 and 200),
  file_bytes bigint,
  colours text[] not null check (array_length(colours, 1) between 1 and 4),
  quantity int not null default 1 check (quantity between 1 and 20),
  notes text check (char_length(notes) <= 1000),
  -- Rough in-browser estimate from the STL's volume. Display only, never charged.
  est_grams numeric(10,2),
  est_cents int,
  -- quoting: waiting for the slicer on the shop's PC. review: slicer couldn't do it, a person checks.
  status text not null default 'quoting'
    check (status in ('quoting','review','quoted','paid','printing','ready','shipped','cancelled')),
  sliced_grams numeric(10,2),                      -- one copy, from the slicer
  sliced_seconds int,                              -- one copy, from the slicer
  plates int,
  shop_note text check (char_length(shop_note) <= 1000),
  price_cents int check (price_cents > 0),         -- computed by the server from the slicing results
  price_breakdown jsonb,
  currency text not null default 'aud',
  quoted_at timestamptz,
  stripe_session_id text,
  amount_paid_cents int,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists print_orders_user_idx on public.print_orders(user_id, created_at desc);
create index if not exists print_orders_status_idx on public.print_orders(status, created_at);
alter table public.print_orders enable row level security;
drop policy if exists "read own print orders" on public.print_orders;
create policy "read own print orders" on public.print_orders for select to authenticated using (user_id = auth.uid());
-- No insert/update policies: only the server (service role) writes, so prices can't be edited by customers.
-- Explicit grants: newer Supabase projects don't expose new tables to the API automatically.
grant select on public.print_orders to authenticated;
grant all on public.print_orders to service_role;

insert into storage.buckets (id, name, public) values ('print-uploads', 'print-uploads', false) on conflict (id) do nothing;
-- No storage policies: uploads use one-time signed URLs from the server, and only the slicer reads them.

-- Make the API see the new table straight away.
notify pgrst, 'reload schema';
