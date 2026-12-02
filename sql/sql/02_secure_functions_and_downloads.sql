-- Velora: secure payment approval and private movie-link access.
-- Run after the existing Velora schema. This script creates a separate link table
-- so it does not depend on the internal columns of any earlier movie_downloads table.

create table if not exists public.velora_movie_links (
  movie_id uuid primary key references public.movies(id) on delete cascade,
  download_url text not null,
  created_at timestamptz not null default now()
);

alter table public.velora_movie_links enable row level security;

drop policy if exists "velora admins manage movie links" on public.velora_movie_links;
create policy "velora admins manage movie links"
on public.velora_movie_links for all to authenticated
using (public.is_velora_admin())
with check (public.is_velora_admin());

drop policy if exists "active members read movie links" on public.velora_movie_links;
create policy "active members read movie links"
on public.velora_movie_links for select to authenticated
using (
  exists (
    select 1
    from public.movies movie
    where movie.id = velora_movie_links.movie_id
      and (
        movie.is_premium = false
        or exists (
          select 1 from public.memberships membership
          where membership.user_id = auth.uid()
            and membership.status = 'active'
            and membership.expires_at > now()
        )
      )
  )
);

-- Approval is atomic: lock a pending request, mark it approved, and activate membership.
create or replace function public.velora_admin_approve_payment(request_id uuid)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_user_id uuid;
  v_plan_days integer;
begin
  if not public.is_velora_admin() then
    raise exception 'Admin access required';
  end if;

  select user_id, plan_days
    into v_user_id, v_plan_days
  from public.payment_requests
  where id = request_id and status = 'pending'
  for update;

  if v_user_id is null then
    raise exception 'Pending payment request not found';
  end if;

  if v_plan_days not in (7, 30, 90) then
    raise exception 'Invalid membership plan';
  end if;

  update public.payment_requests
  set status = 'approved',
      reviewed_at = now(),
      admin_note = coalesce(admin_note, 'Approved by admin')
  where id = request_id and status = 'pending';

  if not found then
    raise exception 'Request was already reviewed';
  end if;

  insert into public.memberships (user_id, plan_days, starts_at, expires_at, status)
  values (v_user_id, v_plan_days, now(), now() + make_interval(days => v_plan_days), 'active');
end;
$$;

create or replace function public.velora_admin_reject_payment(request_id uuid)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if not public.is_velora_admin() then
    raise exception 'Admin access required';
  end if;

  update public.payment_requests
  set status = 'rejected',
      reviewed_at = now(),
      admin_note = coalesce(admin_note, 'Rejected by admin')
  where id = request_id and status = 'pending';

  if not found then
    raise exception 'Pending payment request not found or already reviewed';
  end if;
end;
$$;

revoke all on function public.velora_admin_approve_payment(uuid) from public;
revoke all on function public.velora_admin_reject_payment(uuid) from public;
grant execute on function public.velora_admin_approve_payment(uuid) to authenticated;
grant execute on function public.velora_admin_reject_payment(uuid) to authenticated;

-- Expire memberships whose expiry time has passed.
update public.memberships
set status = 'expired'
where status = 'active' and expires_at <= now();
