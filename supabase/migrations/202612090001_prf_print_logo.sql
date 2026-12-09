begin;

alter table public.prf_print_settings
  add column show_logo boolean not null default true;

create or replace function public.prf_get_print_settings()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'templates', public.prf_print_templates(),
    'show_status_watermark', show_status_watermark,
    'show_logo', show_logo
  )
  from public.prf_print_settings where singleton;
$$;

create function public.prf_save_print_settings(enabled_templates text[], show_watermark boolean, show_logo boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.prf_save_print_settings(enabled_templates, show_watermark);
  update public.prf_print_settings settings
  set show_logo = prf_save_print_settings.show_logo
  where settings.singleton;
end
$$;

revoke execute on function public.prf_save_print_settings(text[], boolean, boolean) from public, anon;
grant execute on function public.prf_save_print_settings(text[], boolean, boolean) to authenticated;

commit;
