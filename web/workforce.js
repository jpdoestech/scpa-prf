import { workforceView } from './data.js';
import { dateTime, day, statuses } from './model.js';

const fields = {
  first_name: 'First name', middle_name: 'Middle name', last_name: 'Last name', birthday: 'Date of birth',
  hired_on: 'Date hired', branches: 'Assigned branches', department: 'Department', position: 'Position',
};
const permissions = {
  history: 'View employee history', request_change: 'Request substitution or relief',
  onboard: 'Add and edit employees', deploy: 'Deploy employees', status: 'Change employee status',
  pool: 'Manage private candidate shortlist', share: 'Share employee remarks with the client',
};
const roles = {
  employee: 'Recruitment Officer', coordinator: 'Agency Coordinator', agency_team_leader: 'Agency Team Leader',
  agency_supervisor: 'Agency Supervisor', supervisor: 'Recruitment Supervisor', hrd: 'HRD Approver',
  other: 'Other staff', agency_admin: 'Agency Admin', agency_staff: 'Agency Staff',
};

const employeeName = employee => [employee.first_name, employee.middle_name, employee.last_name].filter(Boolean).join(' ') || 'Employee';
const optionalDay = value => value ? day(value) : '';
const values = form => Object.fromEntries(new FormData(form));
const currentDay = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

function importRows(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"') {
      if (quoted && text[i + 1] === '"') { cell += '"'; i++; }
      else if (quoted || !cell.length) quoted = !quoted;
      else throw new Error('Check the quotation marks in the CSV.');
    } else if (!quoted && (char === ',' || char === '\n' || char === '\r')) {
      row.push(cell.trim());
      cell = '';
      if (char !== ',') {
        if (row.some(Boolean)) rows.push(row);
        row = [];
        if (char === '\r' && text[i + 1] === '\n') i++;
      }
    } else cell += char;
  }
  if (quoted) throw new Error('A quoted CSV field was left open.');
  row.push(cell.trim());
  if (row.some(Boolean)) rows.push(row);
  const header = rows.shift() ?? [];
  const allowed = ['legacy_prf', 'employee_code', 'first_name', 'middle_name', 'last_name', 'birthday', 'hired_on', 'department', 'position'];
  if (!['first_name','last_name'].every(name => header.includes(name)) || new Set(header).size !== header.length
    || header.some(name => !allowed.includes(name)) || !rows.length || rows.length > 200
    || rows.some(row => row.length !== header.length || !row[header.indexOf('first_name')] || !row[header.indexOf('last_name')])) {
    throw new Error('Use the listed columns, include a first and last name per row, and upload 1 to 200 rows.');
  }
  return rows.map(row => Object.fromEntries(header.map((key, i) => [key, row[i]])));
}

export function workforceControls({ escape, icon, button, backButton, submitButton, field, assignmentChecklist, optionDialog, optionDialogFooter, write, saveAgencyAccount }) {
  const entry = (label, value) => value ? `<div><dt>${label}</dt><dd>${escape(value)}</dd></div>` : '';
  const attrs = id => `data-id="${escape(id)}"`;
  const action = (name, label, image, id = '') => button(name, label, 'secondary', image, attrs(id));
  const input = (name, label, value = '', type = 'text', extra = '') => field('workforce-' + name, label,
    `<input type="${type}" name="${name}" value="${escape(value)}" ${extra}>`);
  const select = (name, label, entries, selected = '', required = true) => field('workforce-' + name, label,
    `<select name="${name}" aria-label="${escape(label)}" ${required ? 'required' : ''}><option value="">Choose an option</option>${entries.map(([id, title]) =>
      `<option value="${escape(id)}" ${String(id) === String(selected) ? 'selected' : ''}>${escape(title)}</option>`).join('')}</select>`);
  const check = (name, label, value, checked = false) =>
    `<label class="branch-check"><input type="checkbox" name="${name}" value="${escape(value)}" ${checked ? 'checked' : ''}>${escape(label)}</label>`;
  const checks = (name, label, entries, selected = []) =>
    `<fieldset class="print-template-settings"><legend>${label}</legend>${entries.map(([id, title]) => check(name, title, id, selected.includes(id))).join('')}</fieldset>`;
  const branches = data => data.branches.map(({ id, name }) => [id, name]);
  const remarks = canShare => field('workforce-remarks','Remarks', '<textarea name="remarks" maxlength="1000" rows="3"></textarea>')
    + (canShare ? '<p class="muted small">Remarks are Agency only by default.</p>'
      + check('shared','Share this remark with authorized client users','yes') : '');
  const list = (rows, missing) => rows.length ? `<ul class="workforce-list">${rows.join('')}</ul>` : `<p class="muted">${missing}</p>`;
  const title = label => `<div class="heading"><h1 tabindex="-1">${label}</h1></div>`;
  const save = (label, html, target, callback, buttonLabel = 'Save', mode = 'edit') => {
    const actionLabel = buttonLabel === 'Save' ? 'Save changes' : buttonLabel;
    const destructive = mode === 'confirmation';
    return optionDialog(label, `${html}${optionDialogFooter('save', buttonLabel, destructive ? 'trash' : 'check', destructive)}`, target, {
      save: callback, alert: mode === 'confirmation',
      confirmationIcon: destructive ? 'trash' : undefined,
      confirmation: mode === 'edit' ? form => form.elements.remove?.checked ? {
        title: 'Remove access rule?', message: 'The remaining role and user access rules will apply.', label: 'Remove rule', destructive: true,
      } : {
        title: actionLabel + '?', message: 'This will record the changes you just entered.', label: actionLabel,
      } : undefined,
    });
  };
  const closeButton = () => `<div class="actions option-dialog-footer">${button('dismiss-option-dialog','Close','secondary','close','autofocus')}</div>`;
  const saveEntry = (name, data, form, extra = {}) => write(name, { ...values(form), shared: Boolean(form.elements.shared?.checked), ...data, ...extra });

  function employeeDirectory(data, term, admin, paging) {
    const employeeRows = data.employees.map((employee, index) => {
      const name = employeeName(employee);
      const summary = [employee.branches?.join(', '), employee.department, employee.position].filter(Boolean).join(' - ');
      const statusClass = { active:'approved', inactive:'disapproved' }[employee.status] ?? '';
      const history = data.can_history ? action('employee-history','History','clock',employee.id) : '';
      const manage = data.can_onboard || data.can_status
        ? button('workforce-employee-actions','Manage','secondary','more',`${attrs(employee.id)} aria-label="Manage ${escape(name)}" aria-haspopup="dialog"`) : '';
      return `<tr role="row"><td role="cell" class="employee-directory-number">${paging.employeeOffset + index + 1}</td>
        <td role="cell" class="employee-directory-person"><div class="employee-directory-name"><strong>${escape(name)}</strong>
        ${employee.status ? `<span class="badge ${statusClass}">${escape(employee.status)}</span>` : ''}</div>
        ${summary ? `<p class="muted small employee-directory-meta">${escape(summary)}</p>` : ''}</td>
        <td role="cell" class="employee-directory-actions">${history}${manage}</td></tr>`;
    });
    const searchLabel = data.agency ? 'Search employees or PRFs' : 'Search employees';
    const count = data.employees.length;
    return `<section class="panel employee-directory" aria-labelledby="employee-directory-heading">
      <div class="workforce-panel-header"><h2 id="employee-directory-heading">${icon('users')}Employee directory</h2>
        <div class="actions">
          ${data.can_onboard ? button('workforce-add','Add employee','primary','plus') + action('workforce-import','Import CSV','plus') : ''}
          ${admin ? action('workforce-permissions','Employee access','lock') : ''}
        </div>
      </div>
      <form id="workforce-search"><label class="field" for="workforce-search-field">${searchLabel}
        <span class="search workforce-search-input">${icon('search')}<input id="workforce-search-field" type="search" name="search" value="${escape(term)}" maxlength="100"></span></label>
        <div class="actions">${submitButton('Search','search','secondary')}
          ${term ? action('workforce-clear-search','Clear','close') : ''}</div>
        <p class="workforce-result-count" role="status">${data.employee_total} ${data.employee_total === 1 ? 'employee' : 'employees'}</p>
      </form>
      ${count ? `<table class="employee-directory-table" role="table" aria-label="Employee directory">
        <thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col">No.</th><th role="columnheader" scope="col">Employee</th>
          <th role="columnheader" scope="col"><span class="sr-only">Actions</span></th></tr></thead>
        <tbody role="rowgroup">${employeeRows.join('')}</tbody></table>`
        : `<p class="empty">${term ? 'No employees match your search.' : 'No employees are available in this view.'}</p>`}
      ${paging.employees}
    </section>`;
  }

  function workspace(data, term, admin, paging) {
    return `${title('Employees')}${employeeDirectory(data,term,admin,paging)}
      ${data.agency ? `<section class="panel workforce-record-panel" aria-labelledby="workforce-queue-heading">
        <div class="workforce-panel-header"><h2 id="workforce-queue-heading">${icon('inbox')}Staffing requests and pooling</h2></div>
        <div class="workforce-panel-body">${list(data.requests.map(request => `<li><div>
        <div class="employee-directory-name"><strong>${escape(request.position)}</strong>
        <span class="badge ${escape(request.status)}">${escape(statuses[request.status])}</span></div>
        <p class="muted small">${[request.number, request.branch_name, request.headcount + ' requested'].filter(Boolean).map(escape).join(' · ')}</p>
        </div>${action('workforce-request','Open staffing','next',request.id)}</li>`),'No scoped pending or approved PRFs.')}</div>
        ${paging.staffing}
      </section>` : ''}`;
  }

  function accounts(data, { addAgencyAccount, addRequester, pagination = '' }) {
    const branchNames = new Map(branches(data));
    return `<section class="panel agency-user-list" aria-label="Agency user accounts">
      <header class="workforce-panel-header"><h2>${icon('building')}Agency users</h2>
      <div class="actions">${addRequester ? button('new-agency-requester','Add agency requester','secondary','plus') : ''}
      ${addAgencyAccount ? button('workforce-account','Add agency account','primary','plus') : ''}</div></header>
      ${list(data.accounts.map(account => `<li><div class="agency-account-identity"><span class="avatar user-avatar" aria-hidden="true">${icon('person')}</span>
      <div><strong>${escape(account.name)}</strong><p class="muted small">${escape(account.email)}</p>
      <p class="muted small">${escape(roles[account.role])} · ${escape(account.branches.map(id => branchNames.get(id) ?? id).join(', ') || 'No branches')}</p></div></div>
      <span class="badge ${account.active ? 'approved' : 'option-inactive'}">${account.active ? 'Active' : 'Inactive'}</span>
      ${button(account.requester ? 'manage-user' : 'workforce-account','Manage','secondary row-button','edit',`${attrs(account.id)} aria-label="Manage ${escape(account.name)}"`)}</li>`),'No agency accounts in scope.')}${pagination}</section>`;
  }

  function staffing(data, inDetails = false) {
    const request = data.request;
    const filled = new Set(data.deployments.filter(d => d.kind !== 'relief' && (!d.ends_on || d.ends_on >= currentDay())).map(d => d.slot)).size;
    const headcount = Number(request.headcount);
    const heading = `${backButton('workforce','Back to Employees')}${title(escape(request.position))}
      <p class="muted">${[request.number,request.branch,statuses[request.status]].filter(Boolean).map(escape).join(' · ')}</p>`;
    return `${inDetails ? '' : heading}<section class="panel workforce-record-panel" aria-label="Staffing"><div class="workforce-panel-header"><h2>${icon('users')}Staffing</h2>
      ${data.can_deploy ? button('workforce-deploy','Deploy employee','primary','plus') : ''}</div>
      <div class="workforce-panel-body"><dl class="workforce-staffing-counts"><div><dt>Requested</dt><dd>${headcount}</dd></div><div><dt>Filled</dt><dd>${filled}</dd></div><div><dt>Open</dt><dd>${headcount - filled}</dd></div></dl>
      ${list(data.deployments.map(d => `<li><div>
      ${data.can_history ? action('employee-history',escape(employeeName(d.employee)),'clock',d.employee.id) : `<strong>${escape(employeeName(d.employee))}</strong>`}
      <p class="muted small">Slot ${d.slot} · ${escape(d.kind)} · ${optionalDay(d.starts_on)}${d.ends_on ? ' – ' + optionalDay(d.ends_on) : ''}</p></div>
      ${data.can_request_change && d.kind !== 'relief' && (!d.ends_on || d.ends_on >= currentDay()) && !data.changes.some(c => c.deployment_id === d.id && !c.resolved_deployment_id)
        ? action('workforce-change','Request substitution or relief','edit',d.id) : ''}</li>`),'No employees deployed yet.')}
      ${data.changes.length ? `<h3>Substitution and relief requests</h3>${list(data.changes.map(c => `<li><div>
        <strong>${escape(c.kind)} · ${c.resolved_deployment_id ? 'Completed' : 'Open'}</strong><p class="workforce-remarks">${escape(c.instructions)}</p>
        </div>${data.can_deploy && !c.resolved_deployment_id ? action('workforce-deploy','Assign employee','plus',c.id) : ''}</li>`),'')}` : ''}</div></section>
      ${data.can_pool ? `<section class="panel workforce-record-panel" aria-label="Candidate shortlist"><div class="workforce-panel-header"><div><h2>${icon('inbox')}Candidate shortlist</h2>
        <p class="muted small">Agency only</p></div>${action('workforce-candidate','Add candidate','plus')}</div><div class="workforce-panel-body">
        ${list(data.candidates.map(c => `<li><div><strong>${escape(c.candidate_name)}</strong><p class="workforce-remarks">${escape(c.remarks)}</p></div>
        ${action('workforce-remove-candidate','Remove','close',c.id)}</li>`),'No candidates shortlisted.')}</div></section>` : ''}`;
  }

  async function history(id, target) {
    const data = await workforceView('history', id);
    const entries = data.history.slice(0, 50);
    let historyPage = data;
    while (historyPage.history.length > 50 && target.isConnected) {
      historyPage = await workforceView('history', id, String(entries.at(-1).id));
      entries.push(...historyPage.history.slice(0, 50));
    }
    if (!target.isConnected) return;
    const employee = data.employee;
    const details = Object.entries(fields).map(([key,label]) =>
      entry(label, key === 'branches' ? employee[key]?.join(', ') : ['birthday','hired_on'].includes(key) ? optionalDay(employee[key]) : employee[key])).join('');
    const timeline = entries.length ? `<ol class="timeline">${entries.map(item => `<li><strong>${escape(item.event)}</strong>
      <p class="timeline-meta">${[item.effective_on ? optionalDay(item.effective_on) : dateTime(item.recorded_at),item.branch,item.prf_number].filter(Boolean).map(escape).join(' · ')}</p>
      ${item.remarks ? `<p class="timeline-note">${escape(item.remarks)}</p>
      ${data.can_share ? check('shared_entries','Share this remark with authorized client users',item.id,item.shared) : ''}` : ''}</li>`).join('')}</ol>`
      : '<p class="muted">No history entries are available.</p>';
    const content = `<div class="workforce-history">${details ? `<dl class="details">${details}</dl>` : ''}
      <h3 class="workforce-history-heading">Activity</h3>${timeline}</div>`;
    const name = employeeName(employee);
    if (data.can_share && entries.some(item => item.remarks)) {
      await save(name + ' · Employee history', content, target, form => {
        const shared = new Set(new FormData(form).getAll('shared_entries'));
        const changes = entries.filter(item => item.remarks && shared.has(String(item.id)) !== item.shared)
          .map(item => ({ id: item.id, shared: shared.has(String(item.id)) }));
        return write('share_remarks', { employee_id: id, changes });
      }, 'Save remark visibility');
    } else await optionDialog(name + ' · Employee history', content + closeButton(), target);
  }

  async function permissionsDialog(target) {
    const data = await workforceView('permissions');
    const subjectOptions = [...Object.entries(roles), ...data.users.map(user => ['user:' + user.id, user.label])];
    const chosen = await save('Employee access', select('subject','Apply rules to',subjectOptions), target, form => values(form).subject, 'Continue', 'read');
    if (!chosen) return null;
    const subject = chosen.value;
    const policy = data.rules.find(rule => rule.subject === subject);
    const role = subject.startsWith('user:') ? data.users.find(user => 'user:' + user.id === subject)?.role : subject;
    const initial = policy ?? data.rules.find(rule => rule.subject === role);
    const agency = ['agency_admin','agency_staff'].includes(role);
    const workspaceAllowed = policy?.can_open_workspace ?? data.rules.find(rule => rule.subject === role)?.can_open_workspace ?? agency;
    const actionNames = agency ? Object.keys(permissions).filter(key => key !== 'request_change') : ['history','request_change'];
    return save('Edit employee access',
      '<p class="muted">User rules replace role defaults and apply only to assigned branches.</p>'
      + '<fieldset class="print-template-settings"><legend>Workspace access</legend>'
      + check('can_open_workspace','Open Employees workspace','yes',workspaceAllowed)
      + '<p class="muted small">Turning this off hides Employees and blocks employee records and staffing in requests.</p></fieldset>'
      + (agency || role === 'super_admin' ? '' : checks('fields','Employee fields',Object.entries(fields),initial?.fields))
      + (role === 'super_admin' ? '' : checks('actions','Permissions',actionNames.map(key => [key,permissions[key]]),initial?.actions))
      + (policy ? check('remove','Remove this rule','yes') : ''), target, form => {
        const formData = new FormData(form);
        return write(form.elements.remove?.checked ? 'delete_permission' : 'save_permission',
          { subject, fields: formData.getAll('fields'), actions: formData.getAll('actions'),
            can_open_workspace: formData.has('can_open_workspace') });
      }, 'Save access rule');
  }

  async function edit(target, context, type = target.dataset.action) {
    const { id } = target.dataset;
    const { data, staffing: req, admin } = context;
    const employee = data?.employees?.find(item => item.id === id);
    const employeeId = employee?.id;
    if (type === 'workforce-permissions') return permissionsDialog(target);
    if (type === 'workforce-employee-actions' && employee) {
      const choices = [];
      if (data.can_onboard) choices.push(['workforce-edit','Edit employee','edit'],['workforce-legacy','Add legacy PRF','plus']);
      if (data.can_status) choices.push(['workforce-status','Change status','edit']);
      const selected = await optionDialog(employeeName(employee),
        `<div class="option-sheet-actions">${choices.map(([value,label,glyph]) =>
          `<button type="submit" class="button secondary" value="${value}">${icon(glyph)}${label}</button>`).join('')}</div>${closeButton()}`,
        target,{sheet:true,compact:true});
      return selected ? edit(target,context,selected.action) : null;
    }
    if (type === 'workforce-add' || type === 'workforce-edit') {
      const employeeField = (key, type = 'text', extra = 'maxlength="150"') =>
        input(key, fields[key], employee?.[key] ?? '', type, extra);
      const assigned = assignmentChecklist('branches', 'Assigned branches', data.branches, employee?.branch_ids ?? []);
      const legacyBranch = form => {
        const branchIds = new FormData(form).getAll('branches');
        return form.elements.branch_id.value || (branchIds.length === 1 ? branchIds[0] : '');
      };
      const content = `<div class="option-editor-fields employee-editor-fields">
        <fieldset class="employee-form-section"><legend>Personal information</legend>
          <div class="employee-form-grid">
            ${employeeField('first_name', 'text', 'required maxlength="100"')}
            ${employeeField('middle_name')}
            ${employeeField('last_name', 'text', 'required maxlength="100"')}
            ${employeeField('birthday', 'date')}
          </div>
        </fieldset>
        <fieldset class="employee-form-section"><legend>Employment</legend>
          ${assigned}
          <p id="employee-branch-error" class="employee-branch-error" role="alert" hidden>Select at least one branch.</p>
          <div class="employee-form-grid">
            ${employee?.employee_code
              ? input('employee_code', 'Employee ID', employee.employee_code, 'text', 'readonly')
              : '<div class="field"><strong>Employee ID</strong><small>Assigned automatically when saved.</small></div>'}
            ${employeeField('hired_on', 'date')}
            ${employeeField('department')}
            ${employeeField('position')}
          </div>
        </fieldset>
        <fieldset class="employee-form-section"><legend>${employee ? 'Add legacy PRF' : 'PRF and remarks'}</legend>
          ${input('legacy_prf', 'Legacy PRF number (optional)', '', 'text', 'maxlength="80"')}
          ${employee
            ? select('branch_id', 'PRF branch', branches(data), '', false)
              + '<p class="muted small">Choose an assigned branch if the employee has more than one.</p>'
              + '<p id="employee-prf-branch-error" class="employee-branch-error" role="alert" hidden>Choose one of the assigned branches for this PRF.</p>'
            : remarks(data.can_share)}
        </fieldset>
      </div>`;
      const label = employee ? 'Save changes' : 'Add employee';
      return optionDialog(employee ? 'Edit employee' : 'Add employee',
        content + optionDialogFooter('save', label, employee ? 'check' : 'plus'), target, {
          alert: false,
          validate: form => {
            const branchIds = new FormData(form).getAll('branches');
            if (branchIds.length) {
              if (!employee) return true;
              const branchField = form.elements.branch_id;
              const error = form.querySelector('#employee-prf-branch-error');
              const valid = !form.elements.legacy_prf.value.trim() || branchIds.includes(legacyBranch(form));
              error.hidden = valid;
              if (valid) {
                branchField.removeAttribute('aria-invalid');
                branchField.removeAttribute('aria-describedby');
                return true;
              }
              branchField.setAttribute('aria-invalid', 'true');
              branchField.setAttribute('aria-describedby', error.id);
              branchField.focus();
              return false;
            }
            const picker = form.querySelector('.assignment-picker');
            picker.open = true;
            picker.querySelector('.assignment-checklist').setAttribute('aria-describedby', 'employee-branch-error');
            form.querySelector('#employee-branch-error').hidden = false;
            picker.querySelector('summary').focus();
            return false;
          },
          confirmation: form => {
            const { first_name, middle_name, last_name, legacy_prf } = values(form);
            const name = employeeName({ first_name: first_name.trim(), middle_name: middle_name.trim(), last_name: last_name.trim() });
            const count = new FormData(form).getAll('branches').length;
            const scope = `${count} assigned ${count === 1 ? 'branch' : 'branches'}`;
            const message = employee ? `Save changes to ${name} with ${scope}.` : `Add ${name} to the employee directory with ${scope}.`;
            return {
              title: employee ? 'Save employee changes?' : 'Add employee?',
              message: employee && legacy_prf.trim() ? `${message} Record PRF ${legacy_prf.trim()} in the employee\u2019s history.` : message,
              label, glyph: employee ? 'check' : 'plus',
            };
          },
          save: form => {
            const input = { employee_id: employeeId, branches: new FormData(form).getAll('branches') };
            if (employee && form.elements.legacy_prf.value.trim()) {
              return saveEntry('edit_employee_with_legacy_prf', { ...input, branch_id: legacyBranch(form) }, form);
            }
            return saveEntry('save_employee', input, form);
          },
        });
    }
    if (type === 'workforce-import') {
      return save('Import employees',
        '<p class="muted">CSV headers <code>first_name, last_name</code> are required. Optional headers <code>employee_code, middle_name, birthday, hired_on, department, position, legacy_prf</code>. Use YYYY-MM-DD dates and select the branches for this batch.</p>'
        + field('workforce-csv','CSV file','<input type="file" name="file" accept=".csv,text/csv" required>')
        + checks('branches','Assigned branches',branches(data)),target,async form => {
          const file = form.elements.file.files[0];
          if (!file || file.size > 1024 * 1024) throw new Error('Choose a CSV file up to 1 MB.');
          return write('import',{ employees:importRows(await file.text()),branches:new FormData(form).getAll('branches') });
        },'Import');
    }
    if (type === 'workforce-status' || type === 'workforce-legacy') {
      if (!employee) return null;
      const branchInput = select('branch_id','Branch',branches(data).filter(([branch]) => employee.branch_ids.includes(branch)));
      return save(type === 'workforce-status' ? 'Change employee status' : 'Record legacy PRF',
        branchInput + (type === 'workforce-status'
          ? select('status','Status',[['onboarding','Onboarding'],['active','Active'],['inactive','Inactive']],employee.status)
          : input('legacy_prf','Legacy PRF number','','text','required maxlength="80"') + input('effective_on','Effective date','','date'))
        + remarks(data.can_share),target,form => saveEntry(type === 'workforce-status' ? 'status' : 'legacy',{employee_id:employeeId},form),
        type === 'workforce-status' ? 'Update status' : 'Record PRF');
    }
    if (type === 'workforce-account') {
      const account = data.accounts.find(account => account.id === id);
      return save(account ? 'Manage agency account' : 'Add agency account',
        input('name','Name',account?.name,'text','required maxlength="100"')
        + (account ? '' : input('email','Email','','email','required autocomplete="off"')
          + input('password','Temporary password','','password','required minlength="12" maxlength="72" autocomplete="new-password"'))
        + select('role','Role',Object.entries(roles).filter(([role]) => role === 'agency_staff' || (admin && role === 'agency_admin')),
          account?.role ?? 'agency_staff')
        + checks('branches','Assigned branches',branches(data),account?.branches)
        + (account ? check('active','Active account','yes',account.active) : ''),target,form =>
          saveAgencyAccount({ ...values(form), branches:new FormData(form).getAll('branches'),active:Boolean(form.elements.active?.checked) },account?.id),
        account ? 'Save agency account' : 'Create agency account');
    }
    if (!req) return null;
    const request_id = req.request.id;
    if (type === 'workforce-change') return save('Request substitution or relief',
      select('kind','Change needed',[['substitution','Permanent substitution'],['relief','Temporary relief']])
      + field('workforce-instructions','Instructions and dates','<textarea name="instructions" required maxlength="1000" rows="4"></textarea>'),
      target,form => saveEntry('request_change',{request_id,deployment_id:id},form),'Send request');
    if (type === 'workforce-candidate') return save('Add private candidate',
      input('candidate_name','Candidate name','','text','required maxlength="160"') + remarks(false),
      target,form => saveEntry('pool',{request_id},form),'Add candidate');
    if (type === 'workforce-remove-candidate') return save('Remove candidate?',
      '<p id="option-dialog-description">This removes the candidate from the private shortlist.</p>',target,() => write('remove_candidate',{request_id,candidate_id:id}),'Remove candidate','confirmation');
    if (type === 'workforce-deploy') {
      const change = req.changes.find(change => change.id === id);
      const found = await save('Find an employee',
        input('employee_search','Name or employee ID','','search','maxlength="100"'),target,async form => {
          const directory = await workforceView('workspace',request_id,values(form).employee_search.trim());
          if (!directory.employees.length) throw new Error('No active employees match in this PRF branch.');
          return directory.employees;
        },'Find employees','read');
      if (!found) return null;
      const capacity = req.request.headcount;
      return save(change ? 'Assign substitute or reliever' : 'Deploy employee',
        select('employee_id','Employee',found.value.map(employee => [employee.id,employeeName(employee)]))
        + (change ? '' : input('slot','Staffing slot','','number',`required min="1" max="${Number(capacity)}"`))
        + input('starts_on','Start date',req.request.needed || currentDay(),'date','required')
        + (change?.kind === 'substitution' ? '' : input('ends_on','End date','','date',change?.kind === 'relief' ? 'required' : ''))
        + remarks(req.can_share),target,form => saveEntry('deploy',{request_id,change_id:change?.id},form),'Confirm deployment');
    }
    return null;
  }
  return { accounts, workspace, staffing, history, edit };
}
