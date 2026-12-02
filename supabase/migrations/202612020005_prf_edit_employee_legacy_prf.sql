create function public.prf_edit_employee_with_legacy_prf(input jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  employee_id uuid;
begin
  if nullif(input->>'employee_id', '') is null
    or nullif(btrim(input->>'legacy_prf'), '') is null then
    raise exception 'Choose an employee and enter a legacy PRF number.';
  end if;

  employee_id := public.prf_workforce_write('save_employee', input);
  perform public.prf_workforce_write('legacy', input);
  return employee_id;
end;
$$;

revoke execute on function public.prf_edit_employee_with_legacy_prf(jsonb) from public, anon;
grant execute on function public.prf_edit_employee_with_legacy_prf(jsonb) to authenticated;
