import { accountViewFetch } from './account-view.js';
import { createClient } from '@supabase/supabase-js';
import { canDecide, canEditRequest, skippedApproval } from './model.js';

export const config = __PUBLIC_CONFIG__;
export const supabase = config.demo ? null : createClient(config.url, config.key, { global: { fetch: accountViewFetch } });
export const pageSize = 10;
const demoPeople = {
  employee: { id: 'demo-employee', name: 'Mika Reyes', branch: 'Metro Manila', approver: true, role: 'employee' },
  coordinator: { id: 'demo-coordinator', name: 'Jemarie Balunos', branch: 'Metro Manila', approver: false, role: 'coordinator' },
  agency_team_leader: { id: 'demo-agency-team-leader', name: 'Casey Cruz', branch: 'Metro Manila', approver: false, role: 'agency_team_leader' },
  agency_supervisor: { id: 'demo-agency-supervisor', name: 'Jose P. Rizal', branch: 'Metro Manila', approver: false, role: 'agency_supervisor' },
  supervisor: { role: 'supervisor', id: 'demo-supervisor', name: 'Alex Garcia', branch: 'Metro Manila', approver: true, canOverrideApproval: true },
  hrd: { id: 'demo-hrd', name: 'Jamie Santos', branch: 'Main Office', approver: true, role: 'hrd', canOverrideApproval: true },
};
const demoNames = {
  requester_id: demoPeople.employee.id, requester_name: demoPeople.employee.name, branch_name: 'Metro Manila',
  supervisor_id: demoPeople.supervisor.id, supervisor_name: demoPeople.supervisor.name,
  hrd_id: demoPeople.hrd.id, hrd_name: demoPeople.hrd.name,
};
const sampleForm = {
  area: 'Quezon City', headcount: '1', service: 'six_months', service_other: '', assignment: 'full_time',
  requisition: 'new', reason: '', schedule: 'Monday to Saturday, 8 AM–5 PM', salary: '', allowance: '', qualifications: '',
};
const seedRows = [
  ['Warehouse Assistant', 'supervisor', '2026-12-10', '2'],
  ['Sales Promodiser', 'hrd', '2026-12-08', '3'],
  ['Store Associate', 'approved', '2026-12-03', '1'],
  ['Inventory Clerk', 'returned', '2026-12-15', '1'],
];

function seed() {
  const base = new Date('2026-11-26T02:00:00Z').getTime();
  const iso = offset => new Date(base + offset * 3_600_000).toISOString();
  return seedRows.map(([position, status, needed, headcount], i) => {
    const submitted = iso(-i * 30);
    const reviewed = iso(-i * 30 + 5);
    const final = iso(-i * 30 + 10);
    const events = [{ action: 'submitted', actor_name: demoPeople.employee.name, stage: 'requester', occurred_at: submitted }];
    if (status === 'hrd' || status === 'approved') {
      events.push({ action: 'approved', actor_name: demoPeople.supervisor.name, stage: 'supervisor', occurred_at: reviewed });
    }
    if (status === 'approved') {
      events.push({ action: 'approved', actor_name: demoPeople.hrd.name, stage: 'hrd', occurred_at: final });
    }
    if (status === 'returned') {
      events.push({ action: 'returned', actor_name: demoPeople.supervisor.name, stage: 'supervisor',
        occurred_at: reviewed, note: 'Please confirm the exact work schedule.' });
    }
    return {
      ...demoNames, id: `demo-${i + 1}`, number: status === 'approved' ? `PRF-2026-000${24 - i}` : null, status, version: events.length,
      form: { ...sampleForm, position, needed, headcount }, submitted_at: submitted,
      updated_at: events.at(-1).occurred_at, supervisor_at: ['hrd', 'approved'].includes(status) ? reviewed : null,
      hrd_at: status === 'approved' ? final : null, events,
    };
  });
}
function savedDemo() {
  try { return JSON.parse(localStorage.getItem('scpa-prf-demo-v1')) ?? seed(); }
  catch { return seed(); }
}
let demoRows = config.demo ? savedDemo() : [];
let demoRole = 'employee';
let demoDrafts = [];
if (config.demo) {
  try { demoDrafts = JSON.parse(localStorage.getItem('scpa-prf-demo-drafts')) ?? []; }
  catch { /* The demo can run without browser storage. */ }
}
function saveDemo() {
  try { localStorage.setItem('scpa-prf-demo-v1', JSON.stringify(demoRows)); } catch {
    // The sample workflow still works in memory when browser storage is disabled.
  }
}
const mine = r => r.requester_id === demoPeople[demoRole].id;
const queue = r => canDecide(r, demoPeople[demoRole].id);

export function setDemoRole(role) {
  if (demoPeople[role]) demoRole = role;
}
export function currentDemoRole() {
  return demoRole;
}
function unwrap(result) {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}
export async function context() {
  return config.demo ? demoPeople[demoRole] : unwrap(await supabase.rpc('prf_portal_context'));
}

export async function approverRequestSettings() {
  return unwrap(await supabase.rpc('prf_get_approver_request_settings'));
}

export async function saveApproverRequestSettings(allowSupervisor, allowHrd) {
  return unwrap(await supabase.rpc('prf_save_approver_request_settings', {
    allow_supervisor: allowSupervisor, allow_hrd: allowHrd,
  }));
}

export async function dateNeededSettings() {
  return unwrap(await supabase.rpc('prf_get_date_needed_settings'));
}

export async function saveDateNeededSettings(allowText) {
  return unwrap(await supabase.rpc('prf_save_date_needed_settings', { allow_text: allowText }));
}

export async function printSettings() {
  return config.demo ? { templates: ['original', 'wrapped'], show_status_watermark: true, show_logo: false }
    : unwrap(await supabase.rpc('prf_get_print_settings'));
}

export async function savePrintSettings(templates, showWatermark, showLogo) {
  return unwrap(await supabase.rpc('prf_save_print_settings', {
    enabled_templates: templates, show_watermark: showWatermark, show_logo: showLogo,
  }));
}

export async function saveOwnName(name, adminOnly) {
  if (adminOnly) {
    const { user } = unwrap(await supabase.auth.updateUser({ data: { prf_display_name: name } }));
    return user.user_metadata.prf_display_name;
  }
  return unwrap(await supabase.rpc('prf_update_own_name', { display_name: name }));
}

export async function updateOwnPassword(email, currentPassword, password) {
  unwrap(await supabase.auth.signInWithPassword({ email, password: currentPassword }));
  const { user } = unwrap(await supabase.auth.updateUser({ password }));
  return user;
}

const avatars = 'prf-avatars';
const avatarPath = id => `${id}/avatar.jpg`;

export async function loadOwnPhoto(id) {
  const result = await supabase.storage.from(avatars).download(avatarPath(id));
  return result.error ? null : result.data;
}

export async function saveOwnPhoto(id, file) {
  if (!file?.size || file.size > 12 * 1024 * 1024) throw new Error('Choose a photo under 12 MB.');
  const supported = file.type ? /^image\/(jpeg|png|webp|avif|heic|heif)$/i.test(file.type)
    : /\.(jpe?g|png|webp|avif|heic|heif)$/i.test(file.name);
  if (!supported) throw new Error('Choose a JPEG, PNG, WebP, AVIF, or HEIC photo.');
  const source = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = source;
    try { await image.decode(); } catch { throw new Error('Choose a photo your browser can open.'); }
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 384;
    const ctx = canvas.getContext('2d');
    const size = Math.min(image.naturalWidth, image.naturalHeight);
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 384, 384);
    ctx.drawImage(image, (image.naturalWidth - size) / 2, (image.naturalHeight - size) / 2, size, size, 0, 0, 384, 384);
    const photo = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.85));
    if (!photo || photo.type !== 'image/jpeg' || photo.size > 262144) throw new Error('Could not prepare this photo.');
    unwrap(await supabase.storage.from(avatars).upload(avatarPath(id), photo, {
      contentType: 'image/jpeg', upsert: true, cacheControl: '0',
    }));
    return photo;
  } finally {
    URL.revokeObjectURL(source);
  }
}

const demoOptionsKey = 'scpa-prf-demo-options-v1';
const demoOptions = { branch: ['Main Office', 'Metro Manila'], position: seedRows.map(([name]) => name), area: [sampleForm.area] };

export async function requestOptions() {
  if (!config.demo) return unwrap(await supabase.rpc('prf_request_options'));
  try { Object.assign(demoOptions, JSON.parse(localStorage.getItem(demoOptionsKey))); } catch {
    // The demo remains usable without browser storage.
  }
  return { ...demoOptions, officers: [{ id: demoPeople.employee.id, name: demoPeople.employee.name, code: 'MR', branches: ['Metro Manila'] }] };
}

export async function optionDirectory(kind) {
  if (kind === 'department') return unwrap(await supabase.rpc('prf_department_directory'));
  return unwrap(await supabase.rpc('prf_option_directory', { option_kind: kind }));
}

export async function editRequestOption(kind, id, action, name = null) {
  if (kind === 'department') return unwrap(await supabase.rpc('prf_edit_department', {
    department_key: id, department_action: action, department_name: name,
  }));
  unwrap(await supabase.rpc('prf_edit_request_option', {
    option_kind: kind, option_id: id, option_action: action, option_name: name,
  }));
}

export async function addRequestOption(kind, name) {
  if (kind === 'department') return unwrap(await supabase.rpc('prf_add_department', { department_name: name })).name;
  if (!config.demo) return unwrap(await supabase.rpc('prf_add_request_option', {
    option_kind: kind, option_name: name,
  }));
  const names = demoOptions[kind];
  const existing = names.find(value => value.toLowerCase() === name.toLowerCase());
  if (existing) return existing;
  names.push(name);
  try { localStorage.setItem(demoOptionsKey, JSON.stringify(demoOptions)); } catch {
    // Keep the option available in memory.
  }
  return name;
}

export async function adminAccounts(values) {
  const result = await supabase.functions.invoke('prf-admin', values
    ? { method: 'POST', body: values }
    : { method: 'GET' });
  if (result.error?.context instanceof Response) {
    const body = await result.error.context.json().catch(() => null);
    if (body?.error) throw new Error(body.error);
  }
  return unwrap(result);
}

export async function userPage(directory, search, role, offset, limit, signal) {
  return unwrap(await supabase.rpc('prf_user_page', {
    directory, search_query: search, role_filter: role, page_offset: offset, page_size: limit,
  }).abortSignal(signal));
}

export async function employeeDirectory() {
  return unwrap(await supabase.rpc('prf_employee_directory'));
}

export async function saveEmployeeBranches(id, branches) {
  return unwrap(await supabase.rpc('prf_save_employee_branches', { employee_id: id, branch_ids: branches }));
}

function approvalScope(query, id, view) {
  const officer = `officer_ids.cs.{${id}}`;
  const supervisor = `supervisor_ids.cs.{${id}}`;
  const hrd = `hrd_ids.cs.{${id}}`;
  if (view === 'override') return query.neq('requester_id', id).eq('officer_skipped_supervisor', false).or(
    `and(status.in.(supervisor,hrd),${supervisor}),and(status.eq.supervisor,${hrd})`);
  if (view === 'assigned') return query.or(`${officer},${supervisor},${hrd}`);
  const pending = `and(status.eq.officer,${officer}),and(status.eq.supervisor,${supervisor}),and(status.eq.hrd,${hrd})`;
  return view === 'transactions' ? query.or(`requester_id.eq.${id},not.or(${pending})`)
    : query.neq('requester_id', id).or(pending);
}

export async function saveOfficerAutoApproval(enabled) {
  if (config.demo) { demoPeople.employee.officerAutoApprove = enabled; return; }
  unwrap(await supabase.rpc('prf_set_officer_auto_approval', { enabled }));
}

export async function unreadAgencyRequests(id) {
  if (config.demo) return demoRows.filter(row => row.notified_officer_ids?.includes(id) && !row.read_officer_ids?.includes(id)).length;
  const result = await supabase.from('requests').select('id', { count: 'exact', head: true })
    .contains('notified_officer_ids', [id]).not('read_officer_ids', 'cs', `{${id}}`);
  unwrap(result);
  return result.count;
}

export async function markAgencyRequestRead(row, id) {
  if (!row.notified_officer_ids?.includes(id) || row.read_officer_ids?.includes(id)) return false;
  if (config.demo) {
    const saved = demoRows.find(request => request.id === row.id);
    if (saved) (saved.read_officer_ids ??= []).push(id);
    saveDemo();
  }
  else unwrap(await supabase.rpc('prf_mark_agency_request_read', { request_id: row.id }));
  return true;
}

export async function pendingApprovals(id) {
  if (config.demo) return demoRows.filter(queue).length;
  const result = await approvalScope(supabase.from('requests').select('id', { count: 'exact', head: true }), id);
  unwrap(result);
  return result.count;
}

export async function myRequestSummary(signal) {
  if (!config.demo) return unwrap(await supabase.rpc('prf_my_request_summary').abortSignal(signal));
  const rows = demoRows.filter(mine);
  return [rows.length, rows.filter(row => ['officer', 'supervisor', 'hrd'].includes(row.status)).length,
    rows.filter(row => row.status === 'approved').length,
    rows.filter(row => ['returned', 'disapproved'].includes(row.status)).length];
}

export const requestSorts = Object.freeze({
  newest: { label: 'Newest requested', column: 'submitted_at', ascending: false },
  oldest: { label: 'Oldest requested', column: 'submitted_at', ascending: true },
  number: { label: 'PRF number', column: 'number', ascending: true },
  status: { label: 'Status', column: 'status', ascending: true },
  branch: { label: 'Branch', column: 'branch_name', ascending: true },
  requester: { label: 'Requester', column: 'requester_name', ascending: true },
});

export async function dashboard({ mode, id, status, search, page, branchIds = [], rowsPerPage = pageSize, inboxStatus = '', sort = 'newest', signal }) {
  const order = Object.hasOwn(requestSorts, sort) ? requestSorts[sort] : requestSorts.newest;
  if (config.demo) {
    const demoId = demoPeople[demoRole].id;
    const assigned = r => [r.officer_id, r.supervisor_id, r.hrd_id].includes(demoId);
    const override = r => demoPeople[demoRole].canOverrideApproval && skippedApproval(r, demoId);
    const scoped = r => assigned(r) || mine(r) || r.notified_officer_ids?.includes(demoId)
      || (['supervisor', 'hrd'].includes(demoRole) && r.branch_name === demoPeople[demoRole].branch);
    const views = { assigned, override, tagged: r => r.notified_officer_ids?.includes(demoId) };
    const candidates = demoRows.filter(mode === 'requests' ? mine : mode === 'inbox' ? queue
      : r => scoped(r) && !queue(r) && (!views[status] || views[status](r)));
    const matches = (r, s) => !s || ['assigned', 'override', 'all', 'tagged'].includes(s) || r.status === s ||
      (s === 'active' && ['officer', 'supervisor', 'hrd'].includes(r.status)) ||
      (s === 'closed' && ['returned', 'disapproved'].includes(r.status));
    const visible = candidates.filter(r => matches(r, status) && (!inboxStatus || r.status === inboxStatus) &&
      [r.number, r.form.position, r.form.area, r.requester_name].join(' ').toLowerCase().includes(search.toLowerCase()))
      .sort((a, b) => {
        const left = a[order.column], right = b[order.column];
        if (left == null || right == null) return (left == null ? 1 : 0) - (right == null ? 1 : 0) || a.id.localeCompare(b.id);
        return String(left).localeCompare(String(right)) * (order.ascending ? 1 : -1) || a.id.localeCompare(b.id);
      });
    return {
      rows: visible.slice(page * rowsPerPage, (page + 1) * rowsPerPage),
      total: visible.length,
    };
  }

  function query(s, term) {
    let q = supabase.from('requests').select(
      'id,number,requester_name,status,submitted_at,branch_name,department_name:form->>department_name,position:form->>position,area:form->>area,headcount:form->>headcount,needed:form->>needed,needed_to:form->>needed_to,needed_text:form->>needed_text',
      { count: 'exact' },
    );
    if (mode === 'requests') q = q.eq('requester_id', id);
    else if (mode === 'transactions') {
      q = approvalScope(q, id, 'transactions');
      if (s === 'tagged') q = q.contains('notified_officer_ids', [id]);
      else if (s) q = approvalScope(q, id, s);
    } else if (s === 'all') q = q.in('branch_id', branchIds);
    else q = approvalScope(q, id);
    if (s === 'active') q = q.in('status', ['officer', 'supervisor', 'hrd']);
    else if (s === 'closed') q = q.in('status', ['returned', 'disapproved']);
    else if (s && !['assigned', 'override', 'all', 'tagged'].includes(s)) q = q.eq('status', s);
    if (inboxStatus) q = q.eq('status', inboxStatus);
    if (term) q = q.ilike('search_text', `%${term.replace(/[\\%_]/g, '\\$&')}%`);
    return q;
  }

  let request = query(status, search).order(order.column, { ascending: order.ascending, nullsFirst: false }).order('id')
    .range(page * rowsPerPage, (page + 1) * rowsPerPage - 1);
  if (signal) request = request.abortSignal(signal);
  const result = await request;
  if (page > 0 && result.status === 416 && result.error?.code === 'PGRST103') {
    let countRequest = query(status, search).limit(0);
    if (signal) countRequest = countRequest.abortSignal(signal);
    const reset = await countRequest;
    unwrap(reset);
    return { rows: [], total: reset.count };
  }
  const rows = unwrap(result).map(({ position, area, headcount, needed, needed_to, needed_text, ...row }) => ({
    ...row, form: { position, area, headcount, needed, needed_to, needed_text },
  }));
  return { rows, total: result.count };
}

export async function record(id) {
  if (config.demo) {
    const row = demoRows.find(r => r.id === id);
    if (!row || ![row.requester_id, ...(row.notified_officer_ids ?? []), row.officer_id, row.supervisor_id, row.hrd_id].includes(demoPeople[demoRole].id)
      && !(['supervisor', 'hrd'].includes(demoRole) && row.branch_name === demoPeople[demoRole].branch)) {
      throw new Error('Request unavailable.');
    }
    return { row, events: row.events };
  }
  const eventPage = offset => supabase.from('request_events').select('*').eq('request_id', id)
    .order('id').range(offset, offset + 249);
  const [request, firstPage] = await Promise.all([
    supabase.from('requests').select('*').eq('id', id).maybeSingle(), eventPage(0),
  ]);
  const row = unwrap(request);
  if (!row) throw new Error('Request unavailable.');
  const events = unwrap(firstPage);
  for (let offset = 250; events.length === offset; offset += 250) {
    events.push(...unwrap(await eventPage(offset)));
  }
  return { row, events };
}

function nextDemoPrfNumber(at) {
  const year = new Intl.DateTimeFormat('en-US', { year: 'numeric', timeZone: 'Asia/Manila' }).format(new Date(at));
  const last = Math.max(24, ...demoRows.map(item => Number(item.number?.split('-').at(-1)) || 0));
  return `PRF-${year}-${String(last + 1).padStart(5, '0')}`;
}

const draftExpiry = 30 * 24 * 60 * 60 * 1000;
const ownedDraft = row => row.owner_id === demoPeople[demoRole].id && Date.parse(row.expires_at) > Date.now();
function saveDemoDrafts() {
  demoDrafts = demoDrafts.filter(row => Date.parse(row.expires_at) > Date.now());
  try { localStorage.setItem('scpa-prf-demo-drafts', JSON.stringify(demoDrafts)); }
  catch { /* The demo can run without browser storage. */ }
}

export async function listDrafts() {
  if (config.demo) {
    saveDemoDrafts();
    return demoDrafts.filter(ownedDraft).sort((a, b) => b.updated_at.localeCompare(a.updated_at))
      .map(row => ({ ...row, position: row.form.position }));
  }
  const rows = [];
  for (let offset = 0; ; offset += 100) {
    const batch = unwrap(await supabase.from('prf_request_drafts').select('id,position:form->>position,updated_at,expires_at,version')
      .order('updated_at', { ascending: false }).order('id').range(offset, offset + 99));
    rows.push(...batch);
    if (batch.length < 100) return rows;
  }
}

export async function readDraft(id) {
  const draft = config.demo ? demoDrafts.find(row => row.id === id && ownedDraft(row))
    : unwrap(await supabase.from('prf_request_drafts').select('id,form,expires_at,version').eq('id', id).maybeSingle());
  if (!draft) throw new Error('This draft has expired or is unavailable.');
  return draft;
}

export async function saveDraft({ id, form, version }) {
  if (!config.demo) return unwrap(await supabase.rpc('prf_save_draft', {
    draft_id: id, input: form, expected_version: version ?? null,
  }));
  const previous = demoDrafts.find(row => row.id === id);
  if ((previous && (!ownedDraft(previous) || previous.version !== version)) || (!previous && version != null)
    || demoRows.some(row => row.id === id)) throw new Error('This draft has expired or changed.');
  const saved = { id, owner_id: demoPeople[demoRole].id, form, version: (version ?? 0) + 1,
    updated_at: new Date().toISOString(), expires_at: new Date(Date.now() + draftExpiry).toISOString() };
  demoDrafts = [...demoDrafts.filter(row => row.id !== id), saved];
  saveDemoDrafts();
  return saved;
}

export async function deleteDraft(id, version) {
  if (!config.demo) {
    const deleted = unwrap(await supabase.from('prf_request_drafts').delete().eq('id', id).eq('version', version).select('id'));
    if (deleted.length) return;
  } else if (demoDrafts.some(row => row.id === id && row.version === version && ownedDraft(row))) {
    demoDrafts = demoDrafts.filter(row => row.id !== id);
    saveDemoDrafts();
    return;
  }
  throw new Error('This draft has expired or changed. Reopen Drafts to refresh.');
}

export async function submitDraft({ id, form, version }) {
  if (!config.demo) return unwrap(await supabase.rpc('prf_submit_draft', {
    draft_id: id, input: form, expected_version: version,
  }));
  const submitted = demoRows.find(row => row.id === id && mine(row));
  if (submitted) return submitted;
  const draft = await readDraft(id);
  if (draft.version !== version) throw new Error('This draft has changed. Open it again from Drafts.');
  const row = await submit({ id, form });
  await deleteDraft(id, version);
  return row;
}

export async function submit({ id, form, version }) {
  if (!config.demo) return unwrap(await supabase.rpc('prf_submit', {
    request_id: id, input: form, expected_version: version ?? null,
  }));
  let row = demoRows.find(r => r.id === id);
  const at = new Date().toISOString();
  const action = row ? (row.status === 'returned' ? 'resubmitted' : 'edited') : 'submitted';
  const agencyRequester = ['coordinator', 'agency_team_leader', 'agency_supervisor'].includes(demoRole);
  if (!row && demoRole !== 'employee' && !agencyRequester) throw new Error('Switch to Recruitment Officer or an agency requester to submit a sample request.');
  if (row && (!canEditRequest(row, demoPeople[demoRole].id) || row.version !== version)) {
    throw new Error('This request has changed. Refresh it before submitting.');
  }
  const { branch, officer_ids: officerIds, officer_id: officerId, ...details } = form;
  const delegate = row?.officer_id ?? officerIds?.[0] ?? officerId;
  if (agencyRequester && ((delegate && delegate !== demoPeople.employee.id) || branch !== 'Metro Manila')) {
    throw new Error('Choose an assigned Officer/Agent for this branch.');
  }
  if (!row) {
    row = { ...demoNames, id, number: null,
      submitted_at: at, version: 0, events: [] };
    if (agencyRequester) Object.assign(row, { requester_id: demoPeople[demoRole].id,
      requester_name: demoPeople[demoRole].name, notified_officer_ids: [demoPeople.employee.id] });
    if (delegate) Object.assign(row, { officer_id: delegate, officer_ids: [delegate],
      officer_name: demoPeople.employee.name, requester_name: `${demoPeople[demoRole].name} (${demoPeople.employee.name})` });
    demoRows.unshift(row);
  }
  const changes = {};
  if (action === 'resubmitted' || action === 'edited') {
    const before = { ...row.form, branch_name: row.branch_name };
    const after = { ...details, branch_name: branch || row.branch_name };
    for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
      const from = before[key] ?? '';
      const to = after[key] ?? '';
      if (from !== to) changes[key] = { from, to };
    }
  }
  if (branch) row.branch_name = branch;
  Object.assign(row, { form: details, status: row.officer_id && !demoPeople.employee.officerAutoApprove ? 'officer' : 'supervisor',
    version: row.version + 1, updated_at: at, officer_at: row.officer_id && demoPeople.employee.officerAutoApprove ? at : null, supervisor_at: null, hrd_at: null });
  row.events.push({ action, actor_name: demoPeople[demoRole].name, stage: 'requester', occurred_at: at, changes });
  saveDemo();
  return row;
}

export async function decide({ id, version, decision, note }) {
  if (!config.demo) return unwrap(await supabase.rpc('prf_decide', {
    request_id: id, expected_version: version, decision, remark: note,
  }));
  const row = demoRows.find(r => r.id === id);
  const override = decision === 'override';
  const eligible = row && (override ? demoPeople[demoRole].canOverrideApproval && skippedApproval(row, demoPeople[demoRole].id) : queue(row));
  if (!eligible || version !== row.version) throw new Error('This request is no longer awaiting your decision.');
  if (override && !note?.trim()) throw new Error('Enter a reason for the approval override.');
  const stage = override ? demoRole : row.status;
  const at = new Date().toISOString();
  if (decision === 'approve' || override) {
    row[`${stage}_at`] ??= at;
    row.status = override ? 'approved' : { officer: 'supervisor', supervisor: 'hrd', hrd: 'approved' }[stage];
    if (row.status === 'approved' && row.number === null) {
      row.number = nextDemoPrfNumber(at);
    }
  } else {
    row.status = decision === 'return' ? 'returned' : 'disapproved';
  }
  row.updated_at = at;
  row.version += 1;
  row.events.push({ stage, occurred_at: at, actor_name: demoPeople[demoRole].name, note,
    action: { approve: 'approved', return: 'returned', disapprove: 'disapproved', override: 'approval_override' }[decision] });
  saveDemo();
  return row;
}

export async function agencyContext() {
  return config.demo ? null : unwrap(await supabase.rpc('prf_agency_context'));
}

export async function workforcePage(search, employeeOffset, requestOffset, limit) {
  return unwrap(await supabase.rpc('prf_workforce_page', {
    search_query: search, employee_offset: employeeOffset, request_offset: requestOffset, page_size: limit,
  }));
}

export async function workforceView(view, id = null, search = '') {
  return unwrap(await supabase.rpc('prf_workforce_view', { view_name: view, item_id: id, search_query: search }));
}

export async function workforceWrite(action, input) {
  if (action === 'edit_employee_with_legacy_prf') {
    return unwrap(await supabase.rpc('prf_edit_employee_with_legacy_prf', { input }));
  }
  return unwrap(await supabase.rpc('prf_workforce_write', { action, input }));
}

export async function saveAgencyAccount(data, id = '') {
  if (id) return unwrap(await supabase.rpc('prf_agency_save_account', {
    target: id, account_name: data.name, account_role: data.role, branch_ids: data.branches, enabled: data.active,
  }));
  const result = await supabase.functions.invoke('prf-agency', { body: data });
  if (!result.error) return result.data;
  const response = await result.error.context?.json?.().catch(() => null);
  throw new Error(response?.error ?? 'Could not create the agency account.');
}

export async function accountViewChoices() {
  return unwrap(await supabase.rpc('prf_account_view_choices'));
}
