const readRpcs = new Set([
  'prf_context', 'prf_agency_context', 'prf_get_approver_request_settings', 'prf_get_print_settings',
  'prf_request_options', 'prf_option_directory', 'prf_employee_directory', 'prf_workforce_view',
  'prf_agency_user_directory', 'prf_portal_context', 'prf_my_request_summary', 'prf_user_page', 'prf_workforce_page',
]);
const writeRpcs = new Set([
  'prf_edit_request_option', 'prf_add_request_option', 'prf_save_employee_branches', 'prf_set_officer_auto_approval',
  'prf_mark_agency_request_read', 'prf_save_draft', 'prf_submit_draft', 'prf_submit', 'prf_decide',
  'prf_edit_employee_with_legacy_prf', 'prf_workforce_write', 'prf_agency_save_account',
]);
const readTables = new Set(['requests', 'request_events', 'prf_request_drafts']);
export const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function accountViewRoute(path: string, method: string, targetId: string) {
  const part = path.split('/');
  if (part[1] === 'rest' && part[2] === 'v1') {
    if (part.length === 4 && readTables.has(part[3])) {
      if (['GET', 'HEAD'].includes(method)) return { write: false, operation: part[3] };
      if (method === 'DELETE' && part[3] === 'prf_request_drafts') return { write: true, operation: 'delete_draft' };
    }
    if (part.length === 5 && part[3] === 'rpc' && method === 'POST') {
      if (readRpcs.has(part[4])) return { write: false, operation: part[4] };
      if (writeRpcs.has(part[4])) return { write: true, operation: part[4] };
    }
  }
  if (path === '/functions/v1/prf-admin' && ['GET', 'POST'].includes(method)) {
    return { write: method === 'POST', operation: 'prf-admin' };
  }
  if (path === '/functions/v1/prf-agency' && method === 'POST') {
    return { write: true, operation: 'prf-agency' };
  }
  if (method === 'GET' && [
    '/storage/v1/object/prf-avatars/', '/storage/v1/object/authenticated/prf-avatars/',
  ].some(prefix => path === prefix + targetId + '/avatar.jpg')) {
    return { write: false, operation: 'profile_photo' };
  }
  return null;
}
