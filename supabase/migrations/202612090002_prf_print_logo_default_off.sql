begin;

alter table public.prf_print_settings
  alter column show_logo set default false;

update public.prf_print_settings
  set show_logo = false
  where singleton and show_logo;

commit;
