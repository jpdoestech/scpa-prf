create sequence public.prf_employee_code_seq;
revoke all on sequence public.prf_employee_code_seq from public, anon, authenticated;

create function public.prf_assign_employee_code()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  serial_number text;
  candidate text;
begin
  if tg_op = 'UPDATE' and nullif(btrim(old.employee_code), '') is not null then
    new.employee_code := old.employee_code;
  end if;

  if nullif(btrim(new.employee_code), '') is null then
    loop
      serial_number := nextval('public.prf_employee_code_seq'::regclass)::text;
      candidate := 'EMP-' || lpad(serial_number, greatest(6, length(serial_number)), '0');
      exit when not exists (
        select 1 from public.prf_employees where employee_code = candidate
      );
    end loop;
    new.employee_code := candidate;
  end if;

  return new;
end;
$$;

revoke all on function public.prf_assign_employee_code() from public, anon, authenticated;

create trigger prf_assign_employee_code
before insert or update of employee_code on public.prf_employees
for each row execute function public.prf_assign_employee_code();

update public.prf_employees set employee_code = null where nullif(btrim(employee_code), '') is null;
alter table public.prf_employees alter column employee_code set not null;
