-- Filamint update 002: idea requests with revisions, 3 free changes per day, and the
-- daily-models gallery fed by the 3D model designer project.
-- Run once in Supabase (SQL Editor -> New query -> paste -> Run) AFTER schema.sql.
-- Safe to run again.

-- ---------- design requests (one per customer idea, revisable) ----------
create table if not exists public.design_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 80),
  latest_prompt text not null check (char_length(latest_prompt) between 3 and 600),
  revision_count int not null default 1,
  -- Set by the 3D model designer project through /api/designer/requests/:id
  designer_status text not null default 'new' check (designer_status in ('new','in_progress','done')),
  designer_note text check (char_length(designer_note) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists design_requests_user_idx on public.design_requests(user_id, updated_at desc);
create index if not exists design_requests_updated_idx on public.design_requests(updated_at);
alter table public.design_requests enable row level security;
drop policy if exists "read own design requests" on public.design_requests;
create policy "read own design requests" on public.design_requests for select to authenticated using (user_id = auth.uid());

-- Each generation of a request is one revision.
alter table public.generations add column if not exists request_id uuid references public.design_requests(id) on delete cascade;
alter table public.generations add column if not exists revision int;
create index if not exists generations_request_idx on public.generations(request_id, revision);

-- ---------- daily quota ----------
-- Start of "today" in the shop's time zone, as a timestamptz.
create or replace function public.day_start(p_tz text) returns timestamptz
language sql stable set search_path = public as $$
  select (date_trunc('day', now() at time zone p_tz)) at time zone p_tz
$$;

create or replace function public.changes_used_today(p_user uuid, p_tz text) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.generations
  where user_id = p_user and status <> 'failed' and created_at >= public.day_start(p_tz)
$$;

-- Atomic quota check + reservation. Locks the profile row so parallel requests can't
-- both slip under the limit. Failed generations don't count. Every generation (a new idea,
-- a change to an idea, or a photo model) is one "change".
-- p_sub_monthly_limit <= 0 means unlimited for subscribers.
create or replace function public.reserve_design_change(p_user uuid, p_kind text, p_prompt text,
  p_request uuid, p_free_daily int, p_sub_monthly_limit int, p_tz text)
returns table (generation_id uuid, request_id uuid, revision int)
language plpgsql security definer set search_path = public as $$
declare
  prof public.profiles;
  is_sub boolean;
  used int;
  req_id uuid := null;
  rev int := null;
  gen_id uuid;
begin
  select * into prof from public.profiles where id = p_user for update;
  if not found then raise exception 'NO_PROFILE'; end if;

  is_sub := prof.subscription_status in ('active','trialing')
            and (prof.current_period_end is null or prof.current_period_end > now());

  if is_sub then
    if p_sub_monthly_limit > 0 then
      select count(*) into used from public.generations g
        where g.user_id = p_user and g.status <> 'failed' and g.created_at > now() - interval '30 days';
      if used >= p_sub_monthly_limit then raise exception 'MONTHLY_LIMIT'; end if;
    end if;
  else
    used := public.changes_used_today(p_user, p_tz);
    if used >= p_free_daily then raise exception 'DAILY_LIMIT'; end if;
  end if;

  if p_kind = 'text' then
    if p_request is null then
      insert into public.design_requests (user_id, title, latest_prompt)
        values (p_user, left(p_prompt, 80), p_prompt) returning id into req_id;
      rev := 1;
    else
      update public.design_requests d
        set latest_prompt = p_prompt, revision_count = d.revision_count + 1,
            designer_status = 'new', updated_at = now()
        where d.id = p_request and d.user_id = p_user
        returning d.id, d.revision_count into req_id, rev;
      if req_id is null then raise exception 'NO_REQUEST'; end if;
    end if;
  end if;

  insert into public.generations (user_id, kind, prompt, request_id, revision)
    values (p_user, p_kind, p_prompt, req_id, rev) returning id into gen_id;
  return query select gen_id, req_id, rev;
end $$;

-- The old lifetime "3 free models" rule is replaced by 3 free changes per day.
drop function if exists public.reserve_generation(uuid, text, text, int, int);

revoke all on function public.reserve_design_change(uuid, text, text, uuid, int, int, text) from public, anon, authenticated;
revoke all on function public.changes_used_today(uuid, text) from public, anon, authenticated;
grant execute on function public.reserve_design_change(uuid, text, text, uuid, int, int, text) to service_role;
grant execute on function public.changes_used_today(uuid, text) to service_role;

-- ---------- daily models gallery (home page) ----------
create table if not exists public.daily_models (
  id uuid primary key default gen_random_uuid(),
  source_ref text unique,             -- the designer project's own id, so re-sending updates instead of duplicating
  title text not null check (char_length(title) between 1 and 120),
  description text check (char_length(description) <= 2000),
  made_on date not null default (now() at time zone 'Australia/Sydney')::date,
  preview_path text not null,         -- public 'previews' bucket
  product_id uuid references public.products(id) on delete set null,  -- optional link to the store
  published boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists daily_models_day_idx on public.daily_models(made_on desc, created_at desc);
alter table public.daily_models enable row level security;
drop policy if exists "anyone reads published daily models" on public.daily_models;
create policy "anyone reads published daily models" on public.daily_models for select to anon, authenticated using (published);
