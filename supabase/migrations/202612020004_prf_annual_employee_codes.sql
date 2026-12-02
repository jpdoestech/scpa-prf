create table public.prf_employee_year_counters (
  code_year integer primary key,
  last_number integer not null check (last_number between 1 and 9999)
);

alter table public.prf_employee_year_counters enable row level security;
revoke all on public.prf_employee_year_counters from public, anon, authenticated;

create or replace function public.prf_assign_employee_code()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  save_year integer := extract(year from statement_timestamp() at time zone 'Asia/Manila');
  year_prefix text := lpad((save_year % 100)::text, 2, '0');
  serial_number integer;
  candidate text;
begin
  if tg_op = 'UPDATE' and old.employee_code is not null then
    new.employee_code := old.employee_code;
    return new;
  end if;

  if nullif(btrim(new.employee_code), '') is not null then
    -- Numeric legacy imports share the allocation lock so generated IDs can skip them.
    if new.employee_code ~ '^[0-9]{2}-[0-9]{4}$' then
      perform pg_advisory_xact_lock(hashtext('prf_employee_code'), 0);
    end if;
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtext('prf_employee_code'), 0);
  loop
    insert into public.prf_employee_year_counters as counter (code_year, last_number)
    values (save_year, 1)
    on conflict (code_year) do update set last_number = counter.last_number + 1
      where counter.last_number < 9999
    returning last_number into serial_number;

    if not found then
      raise exception 'All Employee IDs for % have been issued.', save_year;
    end if;

    candidate := year_prefix || '-' || lpad(serial_number::text, 4, '0');
    exit when not exists (
      select 1 from public.prf_employees where employee_code = candidate
    );
  end loop;

  new.employee_code := candidate;
  return new;
end;
$$;
