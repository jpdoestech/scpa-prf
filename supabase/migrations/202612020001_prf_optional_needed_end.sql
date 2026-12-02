begin;

create or replace function public.prf_validate_form(input jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare
  limits jsonb := '{"position":100,"needed":10,"needed_to":10,"area":100,"headcount":4,"service":20,"service_other":650,"assignment":20,"assignment_description":650,"assignment_remarks":650,"requisition":20,"reason":500,"schedule":120,"salary":36,"allowance":40,"qualifications":650}';
  field text;
  value text;
  normalized jsonb := '{}'::jsonb;
  start_on date;
begin
  if jsonb_typeof(input) is distinct from 'object' then
    raise exception 'Enter the request details.';
  end if;
  for field in select jsonb_object_keys(limits) loop
    if coalesce(jsonb_typeof(input->field), 'string') not in ('string', 'null') then
      raise exception 'Invalid value for %.', field;
    end if;
    value := btrim(coalesce(input->>field, ''));
    if field in ('service_other', 'assignment_description', 'assignment_remarks') then
      value := btrim(value, E' \t\r\n');
    end if;
    if char_length(value) > (limits->>field)::integer then
      raise exception 'The % field is too long.', field;
    end if;
    normalized := normalized || jsonb_build_object(field, value);
  end loop;
  if normalized->>'position' = '' or normalized->>'area' = '' or normalized->>'schedule' = '' then
    raise exception 'Enter the position, assigned area, and work schedule.';
  end if;
  if normalized->>'needed' !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception 'Enter a valid date needed.';
  end if;
  start_on := (normalized->>'needed')::date;
  if not (input ? 'needed_to') then
    normalized := jsonb_set(normalized, '{needed_to}', normalized->'needed');
  end if;
  if normalized->>'needed_to' <> '' then
    if normalized->>'needed_to' !~ '^\d{4}-\d{2}-\d{2}$' then
      raise exception 'Enter a valid end date for Date needed.';
    end if;
    if (normalized->>'needed_to')::date < start_on then
      raise exception 'The Date needed end must be on or after the start.';
    end if;
  end if;
  if normalized->>'headcount' !~ '^[1-9][0-9]{0,3}$' then
    raise exception 'Enter a headcount from 1 to 9999.';
  end if;
  if normalized->>'service' not in ('continuous','year','six_months','three_months','other')
    or normalized->>'assignment' not in ('full_time','part_time','on_call')
    or normalized->>'requisition' not in ('new','replacement','additional','other') then
    raise exception 'Choose a service time frame, work assignment, and requisition type.';
  end if;
  if normalized->>'service' = 'other' and normalized->>'service_other' = '' then
    raise exception 'Describe the service time frame.';
  end if;
  if normalized->>'requisition' <> 'new' and normalized->>'reason' = '' then
    raise exception 'Enter the details for this requisition type.';
  end if;
  if normalized->>'service' <> 'other' then
    normalized := normalized || '{"service_other":""}'::jsonb;
  end if;
  if normalized->>'requisition' = 'new' then
    normalized := normalized || '{"reason":""}'::jsonb;
  end if;
  return normalized;
end
$$;

commit;
