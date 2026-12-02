-- Filamint database schema. Run once in Supabase: SQL Editor -> New query -> paste -> Run.
-- Every table has row-level security ON. Writes to billing, quota and purchase data only
-- happen from the server using the service-role key, never from the browser.

create extension if not exists pgcrypto;

-- ---------- profiles ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  is_admin boolean not null default false,
  stripe_customer_id text unique,
  subscription_status text,            -- mirrors Stripe: active, trialing, past_due, canceled...
  subscription_id text,
  current_period_end timestamptz,
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
drop policy if exists "read own profile" on public.profiles;
create policy "read own profile" on public.profiles for select to authenticated using (id = auth.uid());
-- No insert/update/delete policies: users can never set is_admin or subscription fields.

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email) values (new.id, new.email) on conflict do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- generations (AI models) ----------
create table if not exists public.generations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('text','image')),
  prompt text,
  provider_task_id text,
  status text not null default 'pending' check (status in ('pending','processing','succeeded','failed')),
  model_path text,          -- path inside private 'models' bucket
  error text,
  created_at timestamptz not null default now()
);
create index if not exists generations_user_idx on public.generations(user_id, created_at desc);
alter table public.generations enable row level security;
drop policy if exists "read own generations" on public.generations;
create policy "read own generations" on public.generations for select to authenticated using (user_id = auth.uid());

-- Atomic quota check + reservation. Locks the profile row so parallel requests can't
-- both slip under the limit. Failed generations don't count against the user.
create or replace function public.reserve_generation(p_user uuid, p_kind text, p_prompt text,
  p_free_limit int, p_sub_monthly_limit int)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  prof public.profiles;
  used_total int;
  used_month int;
  is_sub boolean;
  new_id uuid;
begin
  select * into prof from public.profiles where id = p_user for update;
  if not found then raise exception 'NO_PROFILE'; end if;

  is_sub := prof.subscription_status in ('active','trialing')
            and (prof.current_period_end is null or prof.current_period_end > now());

  if is_sub then
    select count(*) into used_month from public.generations
      where user_id = p_user and status <> 'failed' and created_at > now() - interval '30 days';
    if used_month >= p_sub_monthly_limit then raise exception 'MONTHLY_LIMIT'; end if;
  else
    select count(*) into used_total from public.generations
      where user_id = p_user and status <> 'failed';
    if used_total >= p_free_limit then raise exception 'FREE_LIMIT'; end if;
  end if;

  insert into public.generations (user_id, kind, prompt) values (p_user, p_kind, p_prompt)
    returning id into new_id;
  return new_id;
end $$;

-- ---------- store ----------
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 120),
  description text check (char_length(description) <= 2000),
  price_cents int not null default 200 check (price_cents >= 50),
  currency text not null default 'aud',
  file_path text not null,      -- private 'products' bucket
  preview_path text,            -- public 'previews' bucket
  published boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.products enable row level security;
drop policy if exists "anyone reads published products" on public.products;
create policy "anyone reads published products" on public.products for select to anon, authenticated using (published);

create table if not exists public.purchases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  stripe_session_id text not null unique,
  amount_cents int not null,
  created_at timestamptz not null default now(),
  unique (user_id, product_id)
);
alter table public.purchases enable row level security;
drop policy if exists "read own purchases" on public.purchases;
create policy "read own purchases" on public.purchases for select to authenticated using (user_id = auth.uid());

-- Stripe webhook idempotency
create table if not exists public.stripe_events (
  id text primary key,
  created_at timestamptz not null default now()
);
alter table public.stripe_events enable row level security; -- no policies: server only

-- ---------- rate limiting (fixed window, server only) ----------
create table if not exists public.rate_limits (
  key text not null,
  window_start timestamptz not null,
  count int not null default 0,
  primary key (key, window_start)
);
alter table public.rate_limits enable row level security; -- no policies: server only

create or replace function public.hit_rate_limit(p_key text, p_max int, p_window_seconds int)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  w timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  c int;
begin
  insert into public.rate_limits (key, window_start, count) values (p_key, w, 1)
    on conflict (key, window_start) do update set count = public.rate_limits.count + 1
    returning count into c;
  delete from public.rate_limits where window_start < now() - interval '1 day' and random() < 0.01;
  return c <= p_max;   -- true = allowed
end $$;

-- Only the server (service role) may call these functions.
revoke all on function public.reserve_generation(uuid, text, text, int, int) from public, anon, authenticated;
revoke all on function public.hit_rate_limit(text, int, int) from public, anon, authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;
grant execute on function public.reserve_generation(uuid, text, text, int, int) to service_role;
grant execute on function public.hit_rate_limit(text, int, int) to service_role;

-- ---------- storage buckets ----------
insert into storage.buckets (id, name, public) values ('models', 'models', false) on conflict (id) do nothing;
insert into storage.buckets (id, name, public) values ('products', 'products', false) on conflict (id) do nothing;
insert into storage.buckets (id, name, public) values ('previews', 'previews', true) on conflict (id) do nothing;
-- No storage policies are created for 'models' or 'products', so only the service role can
-- read/write them. Customers get short-lived signed URLs after a server-side ownership check.

-- Make yourself admin after you first sign in (replace the email):
-- update public.profiles set is_admin = true where email = 'you@example.com';
