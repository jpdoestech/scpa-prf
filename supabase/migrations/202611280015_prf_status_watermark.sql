begin;

alter table public.prf_print_settings
  add column show_status_watermark boolean not null default true;

create function public.prf_get_print_settings()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'templates', public.prf_print_templates(),
    'show_status_watermark', show_status_watermark
  )
  from public.prf_print_settings where singleton;
$$;

create function public.prf_save_print_settings(enabled_templates text[], show_watermark boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  -- The existing writer checks super-admin access and validates the templates.
  perform public.prf_save_print_templates(enabled_templates);
  update public.prf_print_settings set show_status_watermark = show_watermark where singleton;
end
$$;

revoke execute on function public.prf_get_print_settings(), public.prf_save_print_settings(text[], boolean) from public, anon;
grant execute on function public.prf_get_print_settings(), public.prf_save_print_settings(text[], boolean) to authenticated;

commit;
