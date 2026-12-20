import { ux, setPreference, preferenceSelect, setupRequestSteps } from './ux.js';
import { accountViewCommand, currentAccountView, setAccountView } from './account-view.js';
import {
  config, supabase, context, adminAccounts, dashboard, requestSorts, myRequestSummary, userPage, pendingApprovals, record, requestOptions, unreadAgencyRequests, markAgencyRequestRead, saveOfficerAutoApproval,
  optionDirectory, editRequestOption, addRequestOption, submit, decide, listDrafts, readDraft, saveDraft, deleteDraft, submitDraft, setDemoRole, currentDemoRole,
  pageSize, saveOwnName, updateOwnPassword, loadOwnPhoto, saveOwnPhoto, employeeDirectory, saveEmployeeBranches,
  printSettings, savePrintSettings, approverRequestSettings, saveApproverRequestSettings, dateNeededSettings, saveDateNeededSettings,
  workforceView, workforcePage, workforceWrite, saveAgencyAccount, accountViewChoices,
} from './data.js';
import { statuses, services, assignments, assignmentRemarkEntries, requisitions, canDecide, canEditRequest, skippedApproval, nextActor, eventTitle, correctionHistory, neededDateRange, dateTime, approvalTime, prfNumber } from './model.js';
import { enhanceSelects, focusSelect, syncTapSelect } from './search-select.js';
import { openAnchoredMenus, setupAnchoredMenus } from './anchored-menu.js';
import { appToolsButton, appToolsNotice, startAppTools } from './pwa.js';

const app = document.querySelector('#app');
setupAnchoredMenus(app, prepareWorkspaceMenu);
const paths = {
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 5-2 6-2 8h16c0-2-2-3-2-8m-8 11a2 2 0 0 0 4 0"/>',
  list: '<rect x="5" y="4" width="14" height="16" rx="2"/><path d="M9 9h6m-6 4h6m-6 4h4"/>',
  users: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2m2-15a3 3 0 0 1 0 6m4 9v-2a6 6 0 0 0-3-5"/>',
  inbox: '<path d="M4 12 7 5h10l3 7v6a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z"/><path d="M4 12h5l1 3h4l1-3h5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 4 4"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 8v5l3 2"/>',
  check: '<circle cx="12" cy="12" r="8"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
  archive: '<rect x="4" y="5" width="16" height="4" rx="1"/><path d="M6 9v10h12V9m-8 4h4"/>',
  print: '<path d="M7 8V4h10v4M7 16H4V9h16v7h-3m-10-2h10v6H7zM16 11h1"/>',
  exit: '<path d="M10 5H5v14h5m3-3 4-4-4-4m-4 4h8"/>',
  enter: '<path d="M14 5h5v14h-5m-3-11 4 4-4 4m4-4H5"/>',
  back: '<path d="m11 6-6 6 6 6M5 12h14"/>',
  previous: '<path d="m14 6-6 6 6 6"/>',
  next: '<path d="m10 6 6 6-6 6"/>',
  open: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  sliders: '<path d="M4 6h4m4 0h8M4 12h10m4 0h2M4 18h3m4 0h9"/><circle cx="10" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="9" cy="18" r="2"/>',
  filter: '<path d="M4 5h16l-6 7v5l-4 2v-7z"/>',
  sort: '<path d="M8 19V5m-4 4 4-4 4 4m4-4v14m-4-4 4 4 4-4"/>',
  person: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20v-1a7 7 0 0 1 14 0v1"/>',
  eye: '<path d="M2 12s3.7-6 10-6 10 6 10 6-3.7 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="2.5"/>',
  edit: '<path d="m4 16-1 5 5-1L20 8l-4-4L4 16Zm9-9 4 4"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  retry: '<path d="M4 11a8 8 0 1 1 2 6M4 5v6h6"/>',
  lock: '<rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v2"/>',
  send: '<path d="m3 4 18 8-18 8 3-8-3-8Zm3 8h15"/>',
  image: '<rect x="4" y="4" width="16" height="16" rx="2"/><circle cx="9" cy="9" r="1.5"/><path d="m4 17 5-5 3 3 3-4 5 5"/>',
  up: '<path d="M12 20V5m-6 6 6-6 6 6"/>',
  download: '<path d="M12 4v11m-4-4 4 4 4-4M5 16v4h14v-4"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  pin: '<path d="M19 10c0 5-7 10-7 10S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2"/>',
  building: '<path d="M4 20h16M6 20V5h9v15m0-11h3v11M9 8h3m-3 4h3m-3 4h3"/>',
  briefcase: '<rect x="4" y="7" width="16" height="13" rx="2"/><path d="M9 7V5h6v2M4 12a18 18 0 0 0 16 0m-8 1v2"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5m4-5v5"/>',
};
const icon = key => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[key]}</svg>`;
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));
const appTitle = `<div class="brand"><img src="/assets/strellas-wordmark.png" width="600" height="133" alt="Strellas Labor Service Cooperative"></div>`;
const button = (name, label, style, glyph, attrs = '') =>
  `<button class="button ${style}" type="button" data-action="${name}" ${attrs}>${icon(glyph)}${label}</button>`;
const workspaceMenu = (kind, action, label, title, style, glyph, indicator = '') => `<details class="workspace-menu" data-workspace-menu="${kind}">
  <summary class="button secondary ${style}" data-action="${action}" aria-label="${label}" title="${label}">${icon(glyph)}${indicator}</summary>
  <div class="workspace-menu-panel" role="group" aria-label="${title}"><p class="workspace-menu-title">${title}</p><div data-workspace-menu-items></div></div>
</details>`;
const backButton = (action, label) => button(action, `<span class="back-label">${label}</span>`, 'secondary back', 'back', `aria-label="${escape(label)}" title="${escape(label)}"`);
const submitButton = (label, glyph, style = 'primary') =>
  `<button class="button ${style}" type="submit" data-mutation>${icon(glyph)}${label}</button>`;
const spinner = '<span class="progress-spinner" aria-hidden="true"></span>';
const progress = message => `<p class="operation-progress" role="status">${spinner}<span>${escape(message)}</span></p>`;
const loadingPanel = (message, rows = 0) => `<div class="loading-panel">${progress(message)}${rows
  ? `<div class="list-skeleton" aria-hidden="true">${'<span></span>'.repeat(rows)}</div>` : ''}</div>`;

function pendingLabel(label) {
  const verb = label.trim().split(' ')[0];
  const state = {
    Activate:'Activating', Add:'Adding', Approve:'Approving', Change:'Updating', Confirm:'Saving assignment', Copy:'Copying',
    Create:'Creating', Deactivate:'Deactivating', Delete:'Deleting', Disable:'Disabling',
    Disapprove:'Disapproving', Download:'Preparing download', Enable:'Enabling', Exit:'Closing account view',
    Find:'Searching', Import:'Importing', Open:'Opening', Record:'Recording', Remove:'Removing', Rename:'Renaming', Reset:'Resetting password',
    Resubmit:'Resubmitting', Return:'Returning for correction', Save:'Saving', Search:'Searching',
    Send:'Sending', Sign:label === 'Sign out' ? 'Signing out' : 'Signing in', Submit:'Submitting', Update:'Updating',
  }[verb];
  return `${state ?? 'Applying changes'}…`;
}

function showButtonProgress(control, message) {
  if (!control?.matches('button')) return () => {};
  const original = [...control.childNodes];
  const label = document.createElement('span');
  label.className = 'pending-button-label';
  label.textContent = message;
  control.setAttribute('aria-busy', 'true');
  control.innerHTML = spinner;
  control.append(label);
  return () => {
    control.replaceChildren(...original);
    control.removeAttribute('aria-busy');
  };
}
const badge = status => `<span class="badge ${escape(status)}">${escape(statuses[status])}</span>`;
const initials = name => name.trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase()).join('');

let person;
let accountUser;
let authenticatedUserId;
let accountViewTimer;
const inReadMode = () => currentAccountView()?.mode === 'read';
const viewedRoleName = role => ({ agency_admin: 'Agency Admin', agency_staff: 'Agency Staff' }[role] ?? roleLabels[role] ?? role);
let avatarUrl;
let profileReturn;
let screen = 'requests';
const requestScreens = ['requests', 'inbox', 'transactions'];
let result;
let detail;
let edit;
let draft;
let fromDrafts = false;
let requestDirty = false;
let page = 0;
let filter = '';
let inboxStatus = '';
let search = '';
let listRevision = 0;
let routeRevision = 0;
let busy = false;
let pendingId;
let workforceData;
let workforceRequest;
let workforceSearch = '';
let employeePage = 0;
let staffingPage = 0;
let agencyUserPage = 0;
let agencySearch = '';
let printTools;
const directoryPageSize = 25;
let listController;
let summaryController;
let userPageController;
let agencyAccountsDirectory;
let paper = 'A4';
let searchTimer;
let requestListReturn;
let requestSort = 'newest';
const listMemory = new Map();
const rememberList = () => {
  if (requestScreens.includes(screen) && app.querySelector('#request-list')) {
    listMemory.set(screen, { mode: screen, page, filter, inboxStatus, search, sort: requestSort, scroll: window.scrollY });
  }
};
const optionKinds = { branch: 'Branch', position: 'Position title', area: 'Assigned area', department: 'Department' };
const adminOption = kind => ['branch', 'department'].includes(kind);
let optionKind = 'branch';
let optionOrigin;
const printPreview = document.getElementById('print-preview');
const printTemplateLabels = { original: 'Original PRF', wrapped: 'Wrapped PRF' };
let printReturn;
const canCopyImage = Boolean(navigator.clipboard?.write && window.ClipboardItem);
let approvalCount = 0;
let approvalCountKnown = false;
let approvalRevision = 0;
let approvalLoading = false;
const pageSizes = [pageSize, 25, 50, 100];
let rowsPerPage = pageSize;
let compact = true;
try {
  const saved = Number(localStorage.getItem('prf-rows-per-page'));
  if (pageSizes.includes(saved)) rowsPerPage = saved;
  compact = localStorage.getItem('prf-table-density') !== 'comfortable';
} catch { /* Browser preferences are optional. */ }

function saveViewPreference(key, value) {
  try { localStorage.setItem(key, value); } catch { /* Keep the setting for this session. */ }
}

const avatarImage = () => avatarUrl ? `<img alt="" src="${escape(avatarUrl)}">` : escape(initials(person.name));

function refreshProfileHeader() {
  for (const avatar of app.querySelectorAll('[data-own-avatar]')) avatar.innerHTML = avatarImage();
  for (const label of app.querySelectorAll('[data-own-name]')) label.textContent = person.name;
}

function setProfilePhoto(photo) {
  if (avatarUrl) URL.revokeObjectURL(avatarUrl);
  avatarUrl = photo ? URL.createObjectURL(photo) : undefined;
  if (person) refreshProfileHeader();
}

const adminDisplayName = () => {
  const name = accountUser?.user_metadata?.prf_display_name;
  return typeof name === 'string' && name.trim() ? name.trim().slice(0, 100) : 'System Admin';
};

let agencyUnreadCount = 0;
const navigationCount = count => count > 99 ? '99+' : count;
function renderApprovalCount() {
  const count = document.querySelector('[data-queue-count]');
  if (count) count.textContent = approvalCountKnown ? approvalCount : '–';
  const agencyBadge = document.getElementById('pending-agency-count');
  if (agencyBadge) {
    agencyBadge.hidden = !agencyUnreadCount;
    agencyBadge.textContent = navigationCount(agencyUnreadCount);
  }
  const agencyOption = document.querySelector('#filter option[value="tagged"]');
  if (agencyOption) agencyOption.textContent = `Agency requests${agencyUnreadCount ? ` (${agencyUnreadCount} new)` : ''}`;
  const badge = document.getElementById('pending-approval-count');
  if (!badge) return;
  const message = approvalCount === 1 ? '1 request awaiting your approval' : `${approvalCount} requests awaiting your approval`;
  const summary = document.getElementById('pending-approval-summary');
  const description = agencyUnreadCount ? `${message}. ${agencyUnreadCount} new agency requests.` : message;
  const notification = app.querySelector('.account-notifications');
  if (notification) {
    const count = (approvalCountKnown ? approvalCount : 0) + agencyUnreadCount;
    const marker = notification.querySelector('.pending-count');
    marker.hidden = !count;
    marker.textContent = navigationCount(count);
    notification.setAttribute('aria-label', count ? `Notifications: ${description}` : 'Notifications');
  }
  for (const marker of app.querySelectorAll('[data-notification-count]')) {
    marker.textContent = marker.dataset.notificationCount === 'agency' ? agencyUnreadCount
      : approvalCountKnown ? approvalCount : 'Unavailable';
  }
  if (summary.textContent === description) return;
  badge.hidden = !approvalCount;
  badge.textContent = approvalCount ? navigationCount(approvalCount) : '';
  summary.textContent = description;
}

function resetApprovalCount() {
  ++approvalRevision;
  approvalLoading = false;
  approvalCount = 0;
  approvalCountKnown = false;
  agencyUnreadCount = 0;
}

async function refreshApprovalCount(force = false, queueTotal) {
  if (document.hidden || !person?.approver || (approvalLoading && !force)) return;
  const revision = ++approvalRevision;
  approvalLoading = true;
  try {
    const [count, unread] = await Promise.all([
      queueTotal ?? pendingApprovals(person.id), person.role === 'employee' ? unreadAgencyRequests(person.id) : 0,
    ]);
    if (revision !== approvalRevision) return;
    approvalCount = count ?? 0;
    approvalCountKnown = count != null;
    agencyUnreadCount = unread ?? 0;
    renderApprovalCount();
  } catch { /* Retry on the next scheduled refresh. */ }
  finally { if (revision === approvalRevision) approvalLoading = false; }
}

let dismissNotice;
let noticePopup;
function popupNotice(message = '', error = false, host = printPreview.hidden ? document.body : printPreview) {
  dismissNotice?.();
  if (!message) return;

  const popup = document.createElement('div');
  popup.className = `popup-notice${error ? ' error' : ''}`;
  popup.setAttribute('popover', 'manual');
  popup.innerHTML = `<p role="${error ? 'alert' : 'status'}" aria-atomic="true"></p>
    ${button('dismiss-notice', '', 'popup-notice-dismiss', 'close', 'aria-label="Dismiss notification"')}`;
  const region = popup.querySelector('p');
  const focused = document.activeElement;
  const viewport = window.visualViewport;
  const fit = () => {
    popup.style.setProperty('--notice-top', `${viewport?.offsetTop ?? 0}px`);
    popup.style.setProperty('--notice-width', `${viewport?.width ?? window.innerWidth}px`);
    popup.style.setProperty('--notice-right', `${Math.max(0, window.innerWidth - (viewport?.offsetLeft ?? 0) - (viewport?.width ?? window.innerWidth))}px`);
  };
  const show = requestAnimationFrame(() => { region.textContent = message; });
  const timeout = setTimeout(close, 3500);
  function close() {
    const restoreFocus = popup.contains(document.activeElement);
    cancelAnimationFrame(show);
    clearTimeout(timeout);
    viewport?.removeEventListener('resize', fit);
    viewport?.removeEventListener('scroll', fit);
    window.removeEventListener('resize', fit);
    popup.remove();
    dismissNotice = noticePopup = undefined;
    if (restoreFocus && focused?.isConnected) focused.focus({ preventScroll: true });
  }
  dismissNotice = close;
  noticePopup = popup;
  popup.querySelector('button').addEventListener('click', close);
  popup.querySelector('button').addEventListener('mousedown', event => event.preventDefault());
  host.append(popup);
  fit();
  if (popup.showPopover) popup.showPopover();
  else popup.classList.add('popup-notice-fallback');
  viewport?.addEventListener('resize', fit);
  viewport?.addEventListener('scroll', fit);
  window.addEventListener('resize', fit);
}
let stopBusyProgress;
function markBusy(value, control, message) {
  busy = value;
  if (value && message) stopBusyProgress = showButtonProgress(control, message);
  if (!value) {
    stopBusyProgress?.();
    stopBusyProgress = undefined;
  }
  for (const node of app.querySelectorAll('[data-mutation]')) node.disabled = value;
  appTools.refresh();
}

function renderLogin(message = '', inactive = false) {
  app.setAttribute('aria-busy', 'false');
  app.innerHTML = `<div class="login"><div class="login-shell"><div class="login-masthead">${appTitle}${appToolsButton}</div><article aria-labelledby="sign-in-heading">
    ${appToolsNotice}
    <h1 id="sign-in-heading">${inactive ? 'Staff access required' : 'Sign in'}</h1>
    ${inactive ? '<p class="muted">Ask your PRF administrator to activate your staff profile.</p>' : ''}
    <p id="login-error" class="login-feedback" role="alert" tabindex="-1" hidden></p>
    ${inactive ? button('signout', 'Sign out', 'secondary', 'exit') :
      `<form id="login-form">
        <label class="field">Email<input type="email" name="email" autocomplete="username" required></label>
        <label class="field">Password<input type="password" name="password" autocomplete="current-password" required></label>
        ${submitButton('Sign in', 'enter')}
      </form>`}
    ${inactive ? '' : '<p class="login-help muted small">For account access or a password reset, contact your PRF administrator.</p>'}
  </article></div></div>`;
  showLoginError(message);
}

function showLoginError(message = '') {
  const feedback = document.getElementById('login-error');
  feedback.hidden = !message;
  feedback.textContent = message;
  if (message) feedback.focus();
}

function renderFrame(content) {
  if (!requestScreens.includes(screen)) listController?.abort();
  if (screen !== 'requests') summaryController?.abort();
  if (!['admin', 'agency-users'].includes(screen)) userPageController?.abort();
  app.setAttribute('aria-busy', 'false');
  const viewed = currentAccountView();
  const mode = inReadMode() ? 'Read mode' : 'Edit mode';
  const modeAction = `${mode}. Switch to ${inReadMode() ? 'Edit mode' : 'Read mode'}`;
  const section = ['detail', 'new'].includes(screen) ? screenOrigin : screen === 'options' ? optionOrigin?.mode
    : screen === 'drafts' ? 'requests' : screen === 'workforce-request' ? 'workforce' : screen === 'agency-users' ? 'admin' : screen;
  const approverNavigation = person.approver && !person.agency;
  const notificationButton = approverNavigation ? workspaceMenu('notifications', 'notifications', 'Notifications', 'Notifications',
    'account-notifications', 'bell', '<span class="pending-count" aria-hidden="true" hidden></span>') : '';
  const nav = (name, label, glyph, mobileLabel = label) => `<button data-action="${name}" aria-label="${label}" title="${label}" ${section === name ? 'aria-current="page"' : ''}
    ${name === 'inbox' && approverNavigation ? 'aria-describedby="pending-approval-summary"' : ''}><span class="nav-icon">${icon(glyph)}</span><span class="nav-label">${label}</span>
    <span class="nav-mobile-label">${mobileLabel}</span>
    ${name === 'inbox' && approverNavigation ? '<span id="pending-approval-count" class="pending-count" aria-hidden="true" hidden></span>' : ''}
    ${name === 'inbox' && person.role === 'employee' ? '<span id="pending-agency-count" class="pending-count agency-unread-count" aria-hidden="true" hidden></span>' : ''}
  </button>`;
  app.innerHTML = `<div class="frame"><aside class="sidebar">${appTitle}
    <nav class="nav${approverNavigation ? ' approver-nav' : ''}" aria-label="Main navigation">${showMyRequests() ? nav('requests', 'My requests', 'list', 'Requests') : ''}
      ${approverNavigation || person.agency ? nav('inbox', person.agency ? 'Requests' : 'Approval inbox', 'inbox', 'Inbox') : ''}
      ${approverNavigation ? nav('transactions', 'Transactions', 'clock', 'History') : ''}
      ${person.superAdmin || person.canManageOptions || canManageAgencyUsers() ? nav('admin', 'Users', 'users') : ''}
      ${canAccessEmployees() ? nav('workforce', 'Employees', 'person') : ''}</nav>
    ${approverNavigation ? '<span id="pending-approval-summary" class="sr-only" role="status"></span>' : ''}
    <header class="page-top"><div class="account${viewed ? ' account-view-controls' : ''}">
      ${viewed ? button('account-view-mode', '', `secondary account-view-mode ${viewed.mode}`,
        inReadMode() ? 'eye' : 'edit', `aria-label="${modeAction}" title="${modeAction}" aria-haspopup="dialog" ${Date.parse(viewed.expiresAt) <= Date.now() ? 'disabled' : ''}`) : ''}
      ${config.demo ? `<select id="demo-role" aria-label="Demo role">
        ${Object.entries(roleLabels).filter(([key]) => key !== 'other')
          .map(([key, label]) => `<option value="${key}" ${key === currentDemoRole() ? 'selected' : ''}>${label}</option>`).join('')}
      </select>${button('workspace-finder', '', 'secondary demo-settings', 'search', 'aria-label="Find across workspaces" aria-haspopup="dialog"')}
      ${button('settings', '', 'secondary demo-settings', 'sliders', 'aria-label="Settings" title="Settings" aria-haspopup="dialog"')}
        <button class="button secondary demo-settings" type="button" data-pwa-action="settings" aria-label="App settings" title="App settings" aria-haspopup="dialog">${icon('download')}</button>${notificationButton}` : `<details class="account-menu">
        <summary class="button secondary profile-button" aria-label="Account menu">
        <span class="avatar account-avatar" data-own-avatar aria-hidden="true">${avatarImage()}</span>
        <span class="account-name" data-own-name>${escape(person.name)}</span>${icon('next')}</summary>
        <div class="account-menu-panel">
          <p class="account-full-name" data-own-name>${escape(person.name)}</p>
          ${viewed ? `<p class="account-view-summary">${escape(viewedRoleName(person.role))} · ${mode}</p>`
            : button('profile', 'My account', 'secondary', 'person', screen === 'profile' ? 'aria-current="page"' : '')}
          ${person.superAdmin ? button('account-view-start', 'Use another account', 'secondary', 'users', 'aria-haspopup="dialog"') : ''}
          ${button('workspace-finder', 'Find across workspaces', 'secondary', 'search', 'aria-haspopup="dialog"')}
          ${requestScreens.includes(screen) ? button('request-insights','Request insights','secondary','list','aria-haspopup="dialog"') : ''}
          ${!viewed && !person.superAdmin && !person.agency ? button('push-settings','Device notifications','secondary','bell','aria-haspopup="dialog"') : ''}
          ${button('settings', 'Settings', 'secondary', 'sliders', 'aria-haspopup="dialog"')}
          ${appToolsButton}
          ${viewed ? button('account-view-stop', 'Exit account view', 'secondary', 'back', 'aria-haspopup="dialog"') : ''}
        </div>
      </details>${notificationButton}
        ${button('signout', '', 'secondary signout', 'exit', 'aria-label="Sign out" title="Sign out"')}`}
    </div></header>
  </aside><div class="page${inReadMode() ? ' account-view-read' : ''}" data-density="${compact ? 'compact' : 'comfortable'}" data-register="${ux.register}" data-dates="${ux.dates}" data-branch-column="${ux.branchColumn}" data-needed-column="${ux.neededColumn}">
    ${appToolsNotice}
    ${screen === 'detail' && result?.rows?.length && requestListReturn?.mode === screenOrigin
      ? `<div class="master-detail"><aside class="panel master-list" aria-label="Requests on this page"><h2>Requests on this page</h2>
        ${result.rows.map(row => button('split-record', `<span><strong>${escape(row.form.position)}</strong><small>${escape(prfNumber(row))} · ${escape(statuses[row.status])}</small></span>`, 'secondary master-record', 'list', `data-id="${escape(row.id)}" ${detail?.row.id === row.id ? 'aria-current="true"' : ''}`)).join('')}</aside><div class="master-content">${content}</div></div>`
      : content}
  </div></div>`;
  syncScrollControls();
  renderApprovalCount();
  enhanceSelects(app);
}

function currentBackButton() {
  return (printPreview.hidden ? app : printPreview).querySelector('button.back');
}

function syncScrollControls() {
  const scrollRange = document.documentElement.scrollHeight - window.innerHeight;
  scrollTopButton.hidden = window.scrollY < Math.min(320, Math.max(64, scrollRange / 2));
  const back = mobileNavigation.matches ? currentBackButton() : null;
  floatingBackButton.hidden = !back;
  if (back) {
    floatingBackButton.disabled = back.disabled;
    const label = back.getAttribute('aria-label') ?? back.textContent.trim();
    if (floatingBackButton.getAttribute('aria-label') !== label) {
      floatingBackButton.setAttribute('aria-label', label);
      floatingBackButton.title = label;
    }
  }
}

function openProfile() {
  ++routeRevision;
  ++listRevision;
  clearTimeout(searchTimer);
  screen = 'profile';
  const password = (name, label, autocomplete) => field(name, label,
    `<input type="password" name="${name}" autocomplete="${autocomplete}" required ${autocomplete === 'new-password' ? 'minlength="12" maxlength="72"' : ''}
      ${name === 'new_password' ? 'aria-describedby="profile-password-help"' : ''}>`);
  renderFrame(`<div class="heading register-heading profile-heading"><h1 tabindex="-1">My account</h1>${backButton('close-profile', 'Back to workspace')}</div>
    <div class="profile-layout">
      <div class="profile-identity">
        <section class="panel request-panel" aria-labelledby="profile-name-heading"><h2 id="profile-name-heading">${icon('users')}Personal details</h2>
          <form id="profile-name" class="account-form">
            <dl class="profile-email"><dt>Sign-in email</dt><dd>${escape(accountUser.email)}</dd></dl>
            ${field('display-name', 'Display name', `<input name="display_name" value="${escape(person.name)}" maxlength="100" autocomplete="name" required>`)}
            <div class="actions">${submitButton('Save name', 'check')}</div>
          </form>
        </section>
        <section class="panel request-panel" aria-labelledby="profile-photo-heading"><h2 id="profile-photo-heading">${icon('image')}Profile picture</h2>
          <form id="profile-photo" class="account-form">
            <div class="photo-settings">
              <span class="avatar profile-avatar" data-own-avatar aria-hidden="true">${avatarImage()}</span>
              <div class="photo-choice">
                <label class="button secondary file-picker">${icon('image')}Choose photo<input type="file" name="photo" accept="image/*" aria-describedby="profile-photo-selection" required></label>
                <output id="profile-photo-selection" class="small muted photo-selection" aria-live="polite"></output>
              </div>
            </div>
            <div class="actions">${submitButton('Save photo', 'check')}</div>
          </form>
        </section>
      </div>
      <section class="panel request-panel" aria-labelledby="profile-password-heading"><h2 id="profile-password-heading">${icon('lock')}Change password</h2>
        <form id="profile-password" class="account-form">
          ${password('current_password', 'Current password', 'current-password')}
          ${password('new_password', 'New password', 'new-password')}
          ${password('confirm_password', 'Confirm new password', 'new-password')}
          <small id="profile-password-help" class="muted">Use at least 12 characters.</small>
          <div class="actions">${submitButton('Change password', 'lock')}</div>
        </form>
      </section>
    </div>`);
  window.scrollTo(0, 0);
  app.querySelector('h1').focus({ preventScroll: true });
}

const groups = ['Total requests', 'In review', 'Approved', 'Returned / disapproved'];
const statusOptions = Object.fromEntries(Object.entries(statuses).map(([value, label]) => [value, label.replace(/ review$/, '')]));
function densityControl() {
  return `<fieldset class="density-switch" aria-labelledby="list-density-heading">
    ${Object.entries({ compact: 'Compact', comfortable: 'Comfortable' }).map(([value, label]) => `<label class="density-option">
      <input type="radio" name="list-density" value="${value}" ${compact === (value === 'compact') ? 'checked' : ''}>
      <span>${icon('check')}${label}</span></label>`).join('')}
  </fieldset>`;
}

// The finder uses only current navigation permissions and existing scoped reads.
async function openWorkspaceFinder(trigger) {
  const owner = person;
  const revision = routeRevision;
  const menu = trigger.closest('.account-menu');
  const launcher = menu?.querySelector('summary') ?? trigger;
  if (menu) menu.open = false;
  if (hasUnsavedAppWork()) {
    popupNotice('Finish or save your current changes before using Find.');
    return;
  }
  const destinations = [...app.querySelectorAll('.nav button[data-action]')].map(node => ({
    action: node.dataset.action, label: node.getAttribute('aria-label'),
  }));
  const scopes = destinations.filter(item => requestScreens.includes(item.action)).map(item => ({...item, kind:'request'}));
  if (!config.demo && destinations.some(item => item.action === 'admin')) {
    if (owner.superAdmin || owner.canManageOptions || canManageScpaUsers()) scopes.push({action:'client', label:'Client users', kind:'user'});
    if (canManageAgencyUsers() || canManageScpaUsers()) scopes.push({action:'agency', label:'Agency users', kind:'user'});
  }
  if (canAccessEmployees() && destinations.some(item => item.action === 'workforce')) scopes.push({action:'workforce', label:'Employees and staffing', kind:'employee'});
  if (screen === 'requests' && canStartRequest()) destinations.push({ action:'new', label:'New request' }, { action:'drafts', label:'Private drafts' });
  const choices = destinations.map(item => `<button type="submit" class="button secondary finder-item" value="${escape(item.action)}">${escape(item.label)}${icon('next')}</button>`).join('');
  const choice = await optionDialog('Find and navigate', `<div class="finder-list">${scopes.length ? '<button type="submit" class="button primary" value="search">' + icon('search') + (scopes.some(scope=>scope.kind !== 'request') ? 'Search accessible records' : 'Search accessible requests') + '</button>' : ''}
    ${choices}</div><div class="actions option-dialog-footer">${button('dismiss-option-dialog','Close','secondary','close','autofocus')}</div>`, launcher, { compact: true, alert: false });
  if (person !== owner || routeRevision !== revision || !choice) return;
  if (choice.action !== 'search') {
    const action = destinations.find(item => item.action === choice.action)?.action;
    if (action) app.querySelector(`button[data-action="${action}"]`)?.click();
    return;
  }
  const found = await optionDialog('Search records', `<label class="field">PRF number, name or position<input name="term" type="search" maxlength="80" required autofocus></label>
    ${optionDialogFooter('search','Search','search',false,false)}`, launcher, { compact:true, alert:false,
    save: async form => {
      const term = form.elements.term.value.trim();
      if (!term) throw new Error('Enter a search term.');
      const hits = await Promise.allSettled(scopes.map(async item => {
        if (item.kind === 'user') {
          const data = await userPage(item.action, term, '', 0, 5, new AbortController().signal);
          return { rows: data.accounts.map(row => ({ id:row.id, title:row.name || 'Account', subtitle:row.branch || '' })), total:data.total };
        }
        if (item.kind === 'employee') {
          const data = await workforcePage(term,0,0,5);
          return { rows: [...data.employees.map(row=>({id:row.id,title:[row.first_name,row.middle_name,row.last_name].filter(Boolean).join(' ') || 'Employee',subtitle:'Employee directory'})),
            ...data.requests.map(row=>({id:row.id,title:row.position,subtitle:'Staffing request'}))],total:data.employee_total+data.request_total };
        }
        return dashboard({ mode:item.action, id:owner.id, branchIds:owner.branchIds, status:owner.agency ? 'all' : '', search:term, page:0, rowsPerPage:5 });
      }));
      return { term, hits };
    } });
  if (!found || person !== owner || routeRevision !== revision) return;
  const available = new Map();
  const { term, hits } = found.value;
  const groups = hits.map((hit,index) => {
    const scope = scopes[index];
    if (hit.status !== 'fulfilled') return `<p class="muted small">${escape(scope.label)} could not be searched.</p>`;
    const matches = hit.value.rows.map(row => {
      const key = String(available.size);
      available.set(key, { row, mode:scope.action, kind:scope.kind });
      return `<button type="submit" class="button secondary finder-item" value="${key}"><span><strong>${escape(scope.kind === 'request' ? row.form.position : row.title)}</strong><small>${scope.kind === 'request' ? escape(prfNumber(row)) + ' · ' + escape(statuses[row.status]) : escape(row.subtitle)}</small></span>${icon('next')}</button>`;
    }).join('');
    return `<section class="finder-group"><h3>${escape(scope.label)} · ${hit.value.total}</h3>${matches || '<p class="muted small">No matching records.</p>'}
      ${hit.value.total > hit.value.rows.length ? `<button type="submit" class="button secondary" value="all:${scope.action}">View all matches</button>` : ''}</section>`;
  }).join('');
  const selected = await optionDialog('Search results', `<div class="finder-list">${groups}</div><div class="actions option-dialog-footer">${button('dismiss-option-dialog','Close','secondary','close','autofocus')}</div>`, launcher, { sheet:true, alert:false });
  if (!selected || person !== owner || routeRevision !== revision) return;
  const entry = available.get(selected.action);
  const mode = entry?.mode ?? scopes.find(item => 'all:' + item.action === selected.action)?.action;
  if (!mode) return;
  if (mode === 'client') {
    adminSearch = term; adminRole = ''; clientUserPage = 0;
    agencyAccountOrigin = false; await openClientUsers(); return;
  }
  if (mode === 'agency') { agencySearch = term; agencyUserPage = 0; await openAgencyUsers(); return; }
  if (mode === 'workforce') { workforceSearch = term; employeePage = staffingPage = 0; await openWorkforce(); return; }
  const nextRevision = routeRevision + 1;
  await goList(mode, false, null, { mode, filter:owner.agency ? 'all' : '', search:term, scroll:0 });
  if (entry && person === owner && screen === mode && routeRevision === nextRevision) {
    requestListReturn = { mode, id:entry.row.id, page, filter, inboxStatus, search, sort:requestSort, scroll:window.scrollY };
    await openRecord(entry.row.id, mode);
  }
}

async function pushCommand(body) {
  const result = await supabase.functions.invoke('prf-push', { body });
  if (result.error) {
    const detail = await result.error.context?.json?.().catch(() => null);
    throw new Error(detail?.error || 'Device notifications are temporarily unavailable.');
  }
  return result.data;
}

async function disableLocalPush() {
  try {
    const registration = await navigator.serviceWorker?.getRegistration();
    const subscription = await registration?.pushManager?.getSubscription();
    if (!subscription) return;
    try {
      await Promise.race([pushCommand({action:'disable',endpoint:subscription.endpoint}), new Promise(resolve=>setTimeout(resolve,1500))]);
    } catch { /* Sign-out must remain available offline. */ }
    await subscription.unsubscribe();
  } catch { /* Expired sessions and subscriptions are removed server-side. */ }
}

async function openPushSettings(trigger) {
  if (config.demo || currentAccountView() || person.superAdmin || person.agency) return;
  const owner = person, revision = routeRevision;
  const menu = trigger.closest('.account-menu'), launcher = menu?.querySelector('summary') ?? trigger;
  if (menu) menu.open = false;
  const close = message => optionDialog('Device notifications', '<p id="option-dialog-description">'+escape(message)+'</p><div class="actions option-dialog-footer">'+button('dismiss-option-dialog','Close','secondary','close','autofocus')+'</div>',launcher,{compact:true,alert:false});
  let registration, subscription, status, settings, serverUnavailable = false;
  try {
    if (!window.isSecureContext || !('PushManager' in window) || !('Notification' in window)) return close('Notifications require a supported browser and secure connection. On iPhone or iPad, install the portal to your Home Screen first.');
    registration = await navigator.serviceWorker.getRegistration();
    if (!registration?.active) return close('Install or reload the portal before enabling device notifications.');
    subscription = await registration.pushManager.getSubscription();
  } catch (error) { return close(error.message); }
  try {
    settings = await pushCommand({action:'config'});
    status = subscription ? await pushCommand({action:'status',endpoint:subscription.endpoint}) : {enabled:false};
  } catch (error) {
    if (!subscription) return close(error.message);
    serverUnavailable = true;
  }
  if (person !== owner || revision !== routeRevision) return;
  if (!subscription && !settings.publicKey) return close('Device notifications have not been configured by your administrator.');
  if (!subscription && Notification.permission === 'denied') return close('Notifications are blocked. Allow them in your browser or device settings, then try again.');
  const message = serverUnavailable ? 'Server status is unavailable. You can still disable notifications on this device.'
    : status.enabled ? 'Enabled on this device until '+new Date(status.expiresAt).toLocaleDateString()+'. Disable and enable again to renew.'
    : subscription ? 'An inactive or expired subscription exists. Remove it before enabling notifications again.'
    : 'Receive a generic alert for eligible PRF updates even when the portal is closed. Request details stay inside the signed-in portal. Alerts expire after 30 days.';
  const selected = await optionDialog('Device notifications', '<p id="option-dialog-description">'+escape(message)+'</p>'+optionDialogFooter(subscription?'disable':'enable',subscription?'Disable':'Enable','bell'),launcher,{compact:true,alert:false,save:async()=>{
    if (person !== owner || routeRevision !== revision || currentAccountView()) throw new Error('Account changed. Try again.');
    if (subscription) {
      let confirmed = false;
      try {
        confirmed = await Promise.race([pushCommand({action:'disable',endpoint:subscription.endpoint}).then(()=>true), new Promise(resolve=>setTimeout(()=>resolve(false),1500))]);
      } catch { /* Local unsubscribe remains available offline. */ }
      await subscription.unsubscribe();
      if (await registration.pushManager.getSubscription()) throw new Error('Could not disable notifications on this device. Try again.');
      return confirmed ? 'Disabled on this device.' : 'Disabled on this device. Server cleanup could not be confirmed.';
    }
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') throw new Error('Notification permission was not granted.');
    if (person !== owner || routeRevision !== revision || currentAccountView()) throw new Error('Account changed. Try again.');
    const raw = atob(settings.publicKey.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(settings.publicKey.length/4)*4,'='));
    const created = await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:Uint8Array.from(raw,c=>c.charCodeAt(0))});
    try {
      if (person !== owner || routeRevision !== revision || currentAccountView()) throw new Error('Account changed. Try again.');
      const {endpoint,keys} = created.toJSON();
      await pushCommand({action:'enable',endpoint,p256dh:keys.p256dh,auth:keys.auth});
    } catch (error) { await created.unsubscribe().catch(()=>{}); throw error; }
    return 'Device notifications enabled.';
  }});
  if (selected) popupNotice(selected.value);
}

async function openSettings(trigger) {
  const menu = trigger.closest('.account-menu');
  const launcher = menu?.querySelector('summary') ?? trigger;
  if (menu) menu.open = false;
  const result = await optionDialog('Settings', `<div class="profile-settings">
    <p id="option-dialog-description">Personalize the portal on this browser.</p>
    <section class="settings-group" aria-labelledby="appearance-heading">
      <h3 id="appearance-heading">${icon('sliders')} Display</h3>
      ${preferenceSelect('theme', 'Appearance', { light: 'Light', dark: 'Dark', system: 'System' })}
      <div class="settings-density"><h4 id="list-density-heading">List density</h4>${densityControl()}</div>
      ${preferenceSelect('register', 'Request list layout', { auto: 'Adaptive table / cards', cards: 'Cards on every screen' })}
    </section>
    <section class="settings-group" aria-labelledby="workflow-heading">
      <h3 id="workflow-heading">${icon('list')} Request preferences</h3>
      ${preferenceSelect('editor', 'Request editor', { auto: 'Adaptive (guided on phones)', guided: 'Guided', full: 'Full form' })}
      ${preferenceSelect('autosave', 'Private draft autosave', { off: 'Off — save manually', on: 'On — save changes automatically' })}
      ${preferenceSelect('landing', 'Opening workspace', { auto: 'Automatic (approval first)', requests: 'My requests (if available)', transactions: 'Transactions (if available)' })}
      ${preferenceSelect('dates', 'Desktop requested date', { all: 'Show', needed: 'Hide' })}
      ${preferenceSelect('neededColumn', 'Desktop needed date', { show:'Show', hide:'Hide' })}
      ${preferenceSelect('branchColumn', 'Desktop branch column', { show:'Show', hide:'Hide' })}
      ${preferenceSelect('quick', 'Desktop insights shortcut', { insights:'Show', off:'Hide' })}
      ${preferenceSelect('insights', 'Insights display', { status:'Status breakdown', overview:'Totals only' })}
      ${preferenceSelect('refresh', 'Request list auto-refresh', { on: 'On', off: 'Off' })}
      ${person.role === 'employee' && !inReadMode() ? `<label class="branch-check setting-switch"><input type="checkbox" role="switch" name="officer-auto-approval" ${person.officerAutoApprove ? 'checked' : ''}>
      <span><strong>Auto-approve Recruitment Officer review</strong><small>Applies to branch-only PRFs that name you.</small></span></label>` : ''}
    </section></div>
    ${optionDialogFooter('apply', 'Apply', 'check')}`, launcher,
    { compact: true, alert: false, save: async form => {
      const settings = new FormData(form);
      const enabled = settings.has('officer-auto-approval');
      if (!inReadMode() && person.role === 'employee' && enabled !== Boolean(person.officerAutoApprove)) {
        await saveOfficerAutoApproval(enabled);
        person.officerAutoApprove = enabled;
      }
      return Object.fromEntries(settings);
    } });
  if (!result) return;
  const preferences = result.value;
  compact = preferences['list-density'] === 'compact';
  app.querySelector('.page').dataset.density = preferences['list-density'];
  saveViewPreference('prf-table-density', preferences['list-density']);
  for (const key of ['theme', 'editor', 'autosave', 'register', 'landing', 'dates', 'refresh', 'neededColumn', 'branchColumn', 'quick', 'insights']) setPreference(key, preferences[key]);
  app.querySelector('.page').dataset.register = ux.register;
  app.querySelector('.page').dataset.dates = ux.dates;
  app.querySelector('.page').dataset.neededColumn = ux.neededColumn;
  app.querySelector('.page').dataset.branchColumn = ux.branchColumn;
  const quick = app.querySelector('.quick-action');
  if (quick) quick.innerHTML = insightsShortcut();
}

function pagination() {
  return `<nav class="pagination" aria-label="Request pagination" hidden>
    <label class="page-size"><span>Rows<span class="page-label-extra"> per page</span></span> <select id="rows-per-page">${pageSizes.map(size =>
      `<option value="${size}" ${rowsPerPage === size ? 'selected' : ''}>${size}</option>`).join('')}</select></label>
    <div class="page-navigation"><span id="row-range" role="status"></span>
      ${button('previous', '', 'secondary page-step', 'previous', 'aria-label="Previous page" title="Previous page" disabled')}
      ${button('next', '', 'secondary page-step', 'next', 'aria-label="Next page" title="Next page" disabled')}
    </div>
  </nav>`;
}

const showMyRequests = () => Boolean(person && !person.superAdmin && !person.agency
  && (!['supervisor', 'hrd'].includes(person.role) || person.canCreateRequest === true));
const canStartRequest = () => showMyRequests() && !inReadMode();
const allowedRequestList = mode => mode === 'requests' && !showMyRequests() ? 'inbox' : mode;
const requestListTitle = () => person.agency ? 'Requests'
  : { inbox: 'Approval inbox', transactions: 'Request transactions', requests: 'My requests' }[screen];
const requestBackLabel = origin => origin === 'inbox' && !person.agency ? 'Back to approval inbox'
  : origin === 'transactions' ? 'Back to transactions' : 'Back to requests';

function insightsShortcut() {
  return ux.quick !== 'off' ? button('request-insights','Insights','secondary','list','aria-haspopup="dialog"') : '';
}

function prepareWorkspaceMenu(menu) {
  const kind = menu.dataset.workspaceMenu;
  if (!kind) return;
  const items = menu.querySelector('[data-workspace-menu-items]');
  if (kind === 'notifications') {
    items.innerHTML = `<button type="button" data-action="notification-destination" data-id="inbox" class="button secondary workspace-menu-row">
      ${icon('inbox')}<span>Awaiting my decision</span><span class="workspace-menu-count" data-notification-count="inbox"></span></button>
      ${person.role === 'employee' ? `<button type="button" data-action="notification-destination" data-id="transactions" class="button secondary workspace-menu-row">
      ${icon('bell')}<span>New agency requests</span><span class="workspace-menu-count" data-notification-count="agency"></span></button>` : ''}`;
    renderApprovalCount();
    void refreshApprovalCount(true);
    return;
  }
  const selects = kind === 'sort' ? [app.querySelector('#request-sort')] : [...app.querySelectorAll('#request-filters select')].reverse();
  items.innerHTML = selects.map(select => `<section class="workspace-menu-group" aria-label="${escape(select.getAttribute('aria-label'))}">
    ${selects.length > 1 ? `<h3>${escape(select.getAttribute('aria-label'))}</h3>` : ''}
    ${[...select.options].map(option => `<button type="button" class="button secondary workspace-menu-row" data-action="request-list-choice"
      data-select="${select.id}" data-value="${escape(option.value)}" aria-pressed="${option.selected}">
      <span>${escape(option.textContent)}</span>${option.selected ? icon('check') : ''}</button>`).join('')}
    </section>`).join('');
}

async function openRequestInsights(trigger) {
  const owner = person, revision = routeRevision, mode = screen;
  if (!requestScreens.includes(mode)) return;
  const states = ux.insights === 'status' ? ['officer', 'supervisor', 'hrd', 'approved', 'returned', 'disapproved'] : [];
  const scope = { mode, id:owner.id, branchIds:owner.branchIds, status:owner.agency ? 'all' : '', search:'', page:0, rowsPerPage:1 };
  const data = await Promise.allSettled([dashboard(scope), ...states.map(inboxStatus=>dashboard({...scope,inboxStatus}))]);
  if (person !== owner || revision !== routeRevision) return;
  const count = index => data[index].status === 'fulfilled' ? data[index].value.total : null;
  const total = count(0);
  const content = `<div class="insights-summary"><p class="muted small">All accessible requests in this workspace, without list filters.</p><div class="insights-total"><span>Total</span><strong>${total ?? 'Unavailable'}</strong></div>
    ${states.map((status,index)=>{const value=count(index+1);return `<div class="insight-row"><span>${escape(statuses[status])}</span><strong>${value ?? '–'}</strong>${value !== null && total ? `<meter min="0" max="${Math.max(total,value)}" value="${value}" aria-label="${escape(statuses[status])}"></meter>` : ''}</div>`;}).join('')}</div>`;
  await optionDialog('Request insights', content + `<div class="actions option-dialog-footer">${button('dismiss-option-dialog','Close','secondary','close','autofocus')}</div>`, trigger,{compact:true,alert:false});
}

function listView() {
  const mine = screen === 'requests';
  const queue = screen === 'inbox' && !person.agency;
  const transactions = screen === 'transactions';
  renderFrame(`<div class="heading register-heading request-heading${mine ? '' : ' inbox-heading'}">
    <h1 tabindex="-1">${requestListTitle()}</h1>
    <div class="actions">${person.canManageOptions ? button('request-options', '<span class="request-options-label">Request options</span>', mine ? 'secondary' : 'secondary inbox-options', 'sliders', 'aria-label="Request options" title="Request options"') : ''}
      ${!mine ? '' : button('drafts', 'Drafts', 'secondary', 'archive')
        + (canStartRequest() ? button('new', '<span class="new-request-label">New request</span>', 'primary new-request-launch', 'plus', 'aria-label="New request" title="New request"') : '')}</div>
    </div>
    ${queue ? '<div class="queue-summary panel"><div><span>Awaiting your decision</span><strong data-queue-count role="status">–</strong></div></div>' : ''}
    ${mine ? `<dl class="stats" aria-label="Request summary">${groups.map((label, i) =>
      `<div class="stat"><dt>${label}</dt><dd id="count-${i}">–</dd></div>`).join('')}</dl>` : ''}
    <section class="panel register ${mine ? '' : 'register-inbox'}" aria-label="${requestListTitle()}">
      <header class="panel-header request-toolbar${queue ? ' request-toolbar-search-only' : ''}">
      <label class="search">${icon('search')}<input id="search" type="search" maxlength="80" aria-label="Search requests" placeholder="Search" value="${escape(search)}"></label>
      <div class="mobile-list-actions">
        ${queue ? '' : workspaceMenu('filter', 'request-filters', 'Filters', 'Filter requests', 'filter-toggle', 'filter')}
        ${workspaceMenu('sort', 'request-sort-menu', 'Sort requests', 'Sort requests', 'sort-toggle', 'sort')}
        ${button('retry-list', '', 'secondary', 'retry', 'aria-label="Refresh requests" title="Refresh requests"')}
      </div>
      ${queue ? '' : `<div id="request-filters" class="request-filters">
      ${!mine ? `${transactions ? `<select id="filter" aria-label="Transaction view">
        <option value="">All transactions</option><option value="assigned" ${filter === 'assigned' ? 'selected' : ''}>Assigned to me</option>
        ${person.role === 'employee' ? `<option value="tagged" ${filter === 'tagged' ? 'selected' : ''}>Agency requests${agencyUnreadCount ? ` (${agencyUnreadCount} new)` : ''}</option>` : ''}
        ${person.canOverrideApproval ? `<option value="override" ${filter === 'override' ? 'selected' : ''}>Can override</option>` : ''}
      </select>` : ''}<select id="inbox-status" aria-label="Request status">
        <option value="">All statuses</option>${Object.entries(statusOptions).map(([value, label]) =>
          `<option value="${value}" ${value === inboxStatus ? 'selected' : ''}>${label}</option>`).join('')}
      </select>` : `<select id="filter" aria-label="Filter by status">${Object.entries({ '': 'All statuses', active: 'In review', ...statusOptions }).map(([v, l]) =>
        `<option value="${v}" ${v === filter ? 'selected' : ''}>${l}</option>`).join('')}</select>`}
      </div>`}
      </header>
      <div class="list-tools">
        <label class="list-sort"><span>Sort</span><select id="request-sort" aria-label="Sort requests">${Object.entries(requestSorts).map(([value, item]) => `<option value="${value}" ${value === requestSort ? 'selected' : ''}>${item.label}</option>`).join('')}</select></label>
        ${button('retry-list', 'Refresh', 'secondary', 'retry')}
        <span class="quick-action">${insightsShortcut()}</span>
      </div>
      <span class="muted small" id="list-refresh-state" role="status"></span>
      <p id="applied-request-filters" class="applied-request-filters muted small" hidden></p>
      <div id="request-list" aria-busy="true">${loadingPanel(queue ? 'Loading your approval queue…' : transactions ? 'Loading request transactions…' : 'Loading your requests…', 3)}</div>
      ${pagination()}
    </section>`);
}

function renderList() {
  const target = document.querySelector('#request-list');
  if (!target || !result) return;
  const applied = document.getElementById('applied-request-filters');
  if (applied) {
    const labels = [...app.querySelectorAll('#request-filters select')].filter(select => select.value && select.value !== 'all').map(select => select.selectedOptions[0]?.textContent.trim());
    applied.textContent = labels.join(' · ');
    applied.hidden = !labels.length;
    app.querySelector('.filter-toggle')?.classList.toggle('has-selection', labels.length > 0);
  }
  const sortToggle = app.querySelector('.sort-toggle');
  sortToggle?.classList.toggle('has-selection', requestSort !== 'newest');
  sortToggle?.setAttribute('aria-label', `Sort requests, ${requestSorts[requestSort].label}`);
  const footer = app.querySelector('.pagination');
  footer.hidden = false;
  const start = page * rowsPerPage;
  footer.querySelector('#row-range').textContent = result.rows.length
    ? `${start + 1}–${start + result.rows.length} of ${result.total}` : '0 requests';
  footer.querySelector('[data-action="previous"]').disabled = page === 0;
  footer.querySelector('[data-action="next"]').disabled = start + result.rows.length >= result.total;
  if (!result.rows.length) {
    target.innerHTML = `<p class="empty">${search || inboxStatus || (!person.agency && filter) ? 'No requests match these filters.' :
      person.agency ? 'No requests in your assigned branches.' : screen === 'transactions' ? 'No request transactions to display.'
        : screen === 'inbox' ? 'No requests are waiting for your decision.' : 'You haven’t submitted a request yet.'}</p>`;
    return;
  }
  const inbox = screen !== 'requests';
  const action = (!person.agency && screen === 'inbox') || filter === 'override' ? 'Review' : 'Open';
  target.innerHTML = `<table class="data-table request-table${inbox ? ' inbox-table' : ''}" role="table" aria-label="${requestListTitle()}">
    <thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">PRF number</th>
      <th scope="col" role="columnheader">Position / ${inbox ? 'requester' : 'assigned area'}</th>
      ${inbox ? '<th scope="col" role="columnheader" class="inbox-branch">Branch</th>' : ''}
      <th scope="col" role="columnheader" class="request-submitted">Date requested</th>
      <th scope="col" role="columnheader" class="due">Date needed</th><th scope="col" role="columnheader">Status</th>
      <th scope="col" role="columnheader" class="data-action">Action</th></tr></thead>
    <tbody role="rowgroup">${result.rows.map(r => `<tr class="request-row" role="row">
      <td class="record-number${r.number ? '' : ' record-number-pending'}" role="cell">${escape(prfNumber(r))}</td>
      <td class="request-identity" role="cell"><strong>${escape(r.form.position)}</strong>
        <small>${escape(inbox ? r.requester_name : [r.form.area, r.department_name].filter(Boolean).join(' · '))}${r.form.headcount ? ` · ${escape(r.form.headcount)} personnel` : ''}
          ${inbox && r.branch_name ? `<span class="inbox-mobile-branch" aria-hidden="true">${escape([r.branch_name, r.department_name].filter(Boolean).join(' · '))}</span>` : ''}</small></td>
      ${inbox ? `<td class="inbox-branch" role="cell">${escape(r.branch_name || '—')}${r.department_name ? `<br><small>${escape(r.department_name)}</small>` : ''}</td>` : ''}
      <td class="request-submitted" role="cell"><span class="due-label" aria-hidden="true">Requested</span> ${escape(approvalTime(r.submitted_at, true))}</td>
      <td class="due${r.form.needed_text ? ' due-text' : ''}" role="cell"><span class="due-label" aria-hidden="true">Needed</span> ${escape(neededDateRange(r.form))}</td>
      <td class="request-status" role="cell">${badge(r.status)}</td>
      <td class="data-action" role="cell">${button('record', action, 'secondary row-button', 'next',
        `data-id="${escape(r.id)}" aria-label="${action} ${r.number ? `${escape(r.number)}, ` : ''}${escape(r.form.position)}"`)}</td>
    </tr>`).join('')}</tbody></table>`;
}

async function refreshList({ silent = false, loading = 'Refreshing requests…' } = {}) {
  listController?.abort();
  const controller = listController = new AbortController();
  const revision = ++listRevision;
  const container = document.getElementById('request-list');
  container?.setAttribute('aria-busy', 'true');
  const status = document.getElementById('list-refresh-state');
  if (!silent && status && !container?.querySelector('.loading-panel')) {
    status.innerHTML = `${spinner}<span>${escape(loading)}</span>`;
  }
  try {
    const next = await dashboard({ mode: screen, id: person.id, branchIds: person.branchIds, status: filter, inboxStatus, search, page, rowsPerPage, sort: requestSort, signal: controller.signal });
    if (controller.signal.aborted || revision !== listRevision || !requestScreens.includes(screen)) return;
    if (!next.rows.length && page > 0 && next.total > 0) {
      if (silent) return;
      page = Math.min(page - 1, Math.floor((next.total - 1) / rowsPerPage));
      return refreshList();
    }
    if (!next.total) page = 0;
    const changed = JSON.stringify(result) !== JSON.stringify(next);
    if (silent && (document.activeElement?.closest('.request-toolbar, .list-tools, #request-list, .pagination') || document.querySelector('dialog[open]'))) return;
    result = next;
    const stamp = document.getElementById('list-refresh-state');
    if (stamp) stamp.textContent = 'Updated ' + new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' }).format(new Date());
    if (screen === 'inbox' && person.approver && !search && !inboxStatus && !person.agency) {
      approvalCount = next.total;
      approvalCountKnown = next.total != null;
      renderApprovalCount();
    }
    if (!silent || changed) renderList();
  } catch (err) {
    if (controller.signal.aborted || revision !== listRevision || !requestScreens.includes(screen)) return;
    if (silent) {
      const stamp = document.getElementById('list-refresh-state');
      if (stamp) stamp.textContent = 'Refresh failed · retry';
      return;
    }
    const target = document.querySelector('#request-list');
    if (status) status.textContent = '';
    if (target) target.innerHTML = `<div class="empty">Unable to load requests. ${button('retry-list', 'Try again', 'secondary', 'retry')}</div>`;
    const footer = app.querySelector('.pagination');
    if (footer) footer.hidden = true;
    popupNotice(err.message, true);
  } finally {
    if (!controller.signal.aborted && revision === listRevision) container?.removeAttribute('aria-busy');
  }
}

async function refreshMyRequestSummary() {
  summaryController?.abort();
  const controller = summaryController = new AbortController();
  const revision = routeRevision;
  try {
    const counts = await myRequestSummary(controller.signal);
    if (controller.signal.aborted || revision !== routeRevision || screen !== 'requests') return;
    counts.forEach((count, index) => {
      const value = document.getElementById(`count-${index}`);
      if (value) value.textContent = count ?? '–';
    });
  } catch { /* The list is available independently of its summary. */ }
}

function directoryPagination(kind, current, length, total, label) {
  if (!length) return '';
  const offset = current * directoryPageSize;
  const step = (direction, disabled) => button('directory-page', '', 'secondary page-step',
    direction < 0 ? 'previous' : 'next',
    `data-id="${kind}" data-direction="${direction}" aria-label="${direction < 0 ? 'Previous page' : 'Next page'}" ${disabled ? 'disabled' : ''}`);
  return `<nav class="pagination" aria-label="${label}">
    <span role="status">${offset + 1}–${offset + length} of ${total}</span>
    <div class="page-navigation">${step(-1, current === 0)}${step(1, offset + length >= total)}</div>
  </nav>`;
}

async function goList(mode = 'requests', restore = false, initial, overrideState) {
  if (person.superAdmin) return openAdmin();
  mode = allowedRequestList(mode);
  const revision = ++routeRevision;
  ++listRevision;
  clearTimeout(searchTimer);
  rememberList();
  screen = mode;
  const previous = overrideState ?? (restore && requestListReturn?.mode === mode ? requestListReturn : (!initial ? listMemory.get(mode) : null));
  requestListReturn = null;
  page = previous?.page ?? 0;
  filter = previous?.filter ?? (person.agency ? 'all' : '');
  inboxStatus = previous?.inboxStatus ?? '';
  search = previous?.search ?? '';
  requestSort = previous?.sort ?? 'newest';
  detail = null;
  listView();
  if (!previous) {
    window.scrollTo(0, 0);
    app.querySelector('h1')?.focus({ preventScroll: true });
  }
  if (mode === 'requests') void refreshMyRequestSummary();
  if (initial) {
    result = initial;
    renderList();
    document.getElementById('request-list')?.removeAttribute('aria-busy');
  } else await refreshList();
  if (previous && revision === routeRevision) {
    window.scrollTo(0, previous.scroll ?? 0);
    const trigger = previous.id ? [...app.querySelectorAll('button[data-action=record]')].find(node => node.dataset.id === previous.id) : app.querySelector('h1');
    trigger?.focus({ preventScroll: true });
  }
}

async function openApproverWorkspace() {
  const revision = ++routeRevision;
  listController?.abort();
  renderFrame(loadingPanel('Checking for requests awaiting your decision…', 2));
  const controller = listController = new AbortController();
  let queue;
  try {
    queue = await dashboard({ mode: 'inbox', id: person.id, status: '', search: '', page: 0, rowsPerPage, signal: controller.signal });
  } catch { /* The inbox can retry through its regular loading state. */ }
  if (controller.signal.aborted || revision !== routeRevision) return;
  if (queue) { approvalCount = queue.total; approvalCountKnown = queue.total != null; }
  void refreshApprovalCount(true, queue?.total);
  return queue?.total === 0 ? goList('transactions') : goList('inbox', false, queue);
}

async function openDrafts(message = '') {
  if (!showMyRequests()) return goList('inbox');
  const revision = ++routeRevision;
  clearTimeout(searchTimer);
  screen = 'drafts';
  const header = `<div class="heading register-heading request-heading"><h1 tabindex="-1">Drafts</h1>
    ${backButton('requests', 'Back to requests')}</div>`;
  renderFrame(`${header}${loadingPanel('Loading private drafts…', 2)}`);
  window.scrollTo(0, 0);
  try {
    const rows = await listDrafts();
    if (revision !== routeRevision) return;
    renderFrame(`${header}<section class="panel request-panel" aria-label="Private request drafts">
      <h2>${icon('lock')}Private drafts</h2>
      <div class="draft-register"><p class="muted small">Only you can see your drafts. They expire 30 days after the last save.</p>
      ${rows.length ? `<ul class="draft-list">${rows.map(row => `<li><div><strong>${escape(row.position || 'Untitled request')}</strong>
        <p class="muted small">Saved ${escape(dateTime(row.updated_at))} · Expires ${escape(dateTime(row.expires_at))}</p></div>
        <div class="actions">${canStartRequest() ? button('resume-draft', 'Resume', 'secondary', 'edit', `data-id="${escape(row.id)}"`) : ''}
        ${button('delete-draft', 'Delete', 'secondary', 'close', `data-id="${escape(row.id)}" data-version="${row.version}"`)}</div>
      </li>`).join('')}</ul>` : '<p class="empty">You have no saved drafts.</p>'}</div></section>`);
    popupNotice(message);
    app.querySelector('h1')?.focus({ preventScroll: true });
  } catch (error) {
    if (revision !== routeRevision) return;
    renderFrame(`${header}<p class="empty">Unable to load drafts. ${button('drafts', 'Try again', 'secondary', 'retry')}</p>`);
    popupNotice(error.message, true);
  }
}

const field = (name, label, html, opts = '') =>
  `<label class="field ${opts}" id="field-${name}">${label}${html}</label>`;


let managedAccounts = [];
let adminDirectory;
let adminListPosition = 0;
let adminSearch = '';
let clientUserPage = 0;
let adminRole = '';
let adminLauncher = '';
let adminDirty = false;
let prfRecordReview;
const agencyRequester = role => ['coordinator', 'agency_team_leader', 'agency_supervisor'].includes(role);
const roleLabels = { coordinator: 'Agency Coordinator', agency_team_leader: 'Agency Team Leader', agency_supervisor: 'Agency Supervisor',
  employee: 'Recruitment Officer', supervisor: 'Recruitment Supervisor', hrd: 'HRD Approver', other: 'Other staff' };
const rolePurposes = {
  coordinator: 'Requester. Creates PRFs for the agency.',
  agency_team_leader: 'Requester. Creates PRFs on behalf of an agency team.',
  agency_supervisor: 'Requester. Creates PRFs for agency operations.',
  employee: 'Client Officer/Agent. Creates PRFs and performs first-level approval.',
  supervisor: 'Client Supervisor. Performs second-level approval. Can request when enabled.',
  hrd: 'Performs final approval. Can request when enabled.',
  other: 'Creates PRFs and follows the assigned approval route.',
};
const userRole = account => account.superAdmin ? 'System Admin' : roleLabels[account.role] ?? 'Unassigned';
const accountAccessBadge = account => account.superAdmin ? '<span class="muted">—</span>'
  : `<span class="badge ${account.active === true ? 'approved' : account.active === false ? 'disapproved' : ''}">${account.active === true ? 'Active' : account.active === false ? 'Inactive' : 'Profile pending'}</span>`;

function renderUserRows(matches, total) {
  const fullDirectory = canManageScpaUsers();
  const count = document.getElementById('user-count');
  count.textContent = `${total} ${total === 1 ? 'account' : 'accounts'}`;
  document.getElementById('user-pagination').innerHTML = directoryPagination(
    'client', clientUserPage, matches.length, total, 'Client users pagination');
  document.getElementById('user-results').innerHTML = matches.length ? matches.map(account => {
    const label = account.name || (account.superAdmin ? 'Super administrator' : account.email);
    const action = fullDirectory && account.manageable !== false ? 'Manage' : 'Edit branches';
    return `<tr class="user-row" role="row">
      <td class="user-account" role="cell"><span class="user-identity"><span class="avatar user-avatar" aria-hidden="true">${escape(initials(label))}</span>
        <span><strong>${escape(label)}</strong><small>${label === account.email ? '' : escape(account.email)}</small></span></span></td>
      ${fullDirectory ? `<td class="user-role" role="cell">${escape(userRole(account))}</td>` : ''}
      <td class="user-branch" role="cell"><span class="user-location">${icon('pin')}<span>${escape(account.branch || 'No branch')}</span></span></td>
      ${fullDirectory ? `<td class="user-status" role="cell">${accountAccessBadge(account)}</td>` : ''}
      <td class="data-action" role="cell">${account.superAdmin ? '' : button('manage-user', action, 'secondary row-button', 'edit',
        `data-id="${escape(account.id)}" aria-label="${action}${person.superAdmin ? '' : ' for'} ${escape(label)}"`)}</td></tr>`;
  }).join('') : `<tr class="empty-row" role="row"><td class="empty" role="cell" colspan="${fullDirectory ? 5 : 3}">${adminSearch || adminRole
    ? 'No accounts match these filters.' : 'No accounts are available.'}</td></tr>`;
}

function assignmentChecklist(name, label, options, assigned, wide = '', sheet = false) {
  const glyph = { branches: 'building', branch_ids: 'building', department_scopes: 'building',
    supervisor_ids: 'users', department_supervisor_ids: 'users', hrd_ids: 'check', officer_ids: 'users' }[name];
  const count = `<span data-assignment-count>${options.filter(option => assigned.includes(option.id)).length} selected</span>`;
  const choices = `<fieldset aria-label="${escape(label)}" class="assignment-checklist" ${sheet ? 'hidden' : ''}>
      ${options.length ? options.map(option => `<label class="branch-check"${option.group ? ` data-group="${escape(option.group)}"` : ''}>
        <input type="checkbox" name="${name}" value="${escape(option.id)}" ${assigned.includes(option.id) ? 'checked' : ''}>
        <span>${escape(option.name)}${option.active === false ? ' (inactive)' : ''}</span>
      </label>`).join('') : '<p class="muted small">No options available.</p>'}
    </fieldset>`;
  if (sheet) return `<div class="account-assignment-picker ${wide}">
    <button class="account-assignment-trigger" type="button" data-action="account-picker" aria-haspopup="dialog">
      <span class="account-assignment-icon">${icon(glyph)}</span><strong>${escape(label)}</strong>${count}${icon('next')}
    </button>${choices}</div>`;
  return `<details name="profile-assignments" class="assignment-picker ${wide}">
    <summary>${icon(glyph)}<strong>${escape(label)}</strong>${count}</summary>${choices}</details>`;
}

function branchCheckboxes(branches, assigned, sheet = false) {
  return assignmentChecklist('branch_ids', 'Assigned branches',
    branches.filter(branch => branch.active !== false || assigned.includes(branch.id)), assigned, 'wide', sheet);
}

function renderEmployeeBranches(account, branches) {
  return `<div class="heading register-heading account-editor-heading"><div><h1 tabindex="-1">Edit branches</h1><p>${escape(account.name)}</p></div>${backButton('admin', 'Back to users')}</div>
    <section class="panel request-panel branch-editor" aria-labelledby="account-branches-heading">
      <h2 id="account-branches-heading">${icon('building')}Branch assignments</h2>
      <form class="account-form" id="employee-branches-form" data-id="${escape(account.id)}">
        ${branchCheckboxes(branches, account.branch_ids)}
        <div class="actions">${submitButton('Save branches', 'check')}</div>
      </form>
    </section>`;
}

function renderAccountForm(account, approvers, branches, branchField, creatingAgencyRequester = false) {
  const creating = !account;
  const current = account ?? { role: creatingAgencyRequester ? 'coordinator' : '' };
  const agency = creatingAgencyRequester || agencyRequester(current.role);
  const identityLocked = !creating && agency && !person.superAdmin;
  const roles = Object.entries(roleLabels).filter(([id]) =>
    agency ? agencyRequester(id) : !agencyRequester(id) && (person.superAdmin || id === 'employee'));
  const assigned = current.branch_ids ?? (current[branchField] ? [current[branchField]] : []);
  const departmentKey = (branch, department) => JSON.stringify([branch, department]);
  const assignedDepartments = (current.departments ?? []).map(scope => departmentKey(scope.branch_id, scope.department_id));
  const departmentChoices = branches.flatMap(branch => (adminDirectory?.departments ?? []).map(dept => ({
    id: departmentKey(branch.id, dept.id), name: dept.name, group: branch.name, active: branch.active && dept.active,
  }))).filter(dept => dept.active !== false || assignedDepartments.includes(dept.id));
  const selected = (key, value) => current[key] === value ? 'selected' : '';
  const officerIds = current.officer_ids ?? [];
  const officers = managedAccounts.filter(p => p.id !== current.id && p.role === 'employee' && (p.active || officerIds.includes(p.id)));
  const approver = (label, role) => {
    const name = `${role}_ids`;
    const previous = current[name] ?? (current[`${role}_id`] ? [current[`${role}_id`]] : []);
    const options = approvers.filter(p => p.account_role === role && p.id !== current.id)
      .sort((a, b) => a.name.localeCompare(b.name));
    for (const id of previous) {
      if (!options.some(option => option.id === id)) options.push({ id, name: 'Previously assigned approver (unavailable)' });
    }
    return assignmentChecklist(name, label, options, previous, '', true);
  };
  const password = label => field('account-password', label,
    '<input type="password" name="password" autocomplete="new-password" minlength="12" maxlength="72" required><small>Use at least 12 characters. Share the password privately.</small>', 'wide');
  return `<div class="heading register-heading account-editor-heading"><div><h1 tabindex="-1">${creating ? (agency ? 'Add agency requester' : 'New user') : 'Manage account'}</h1>
      ${creating ? '' : `<div class="request-editor-context">${accountAccessBadge(account)}<p>${escape(account.email)}</p></div>`}</div>${backButton('admin', 'Back to users')}</div>
    <div class="admin-panels${creating ? ' account-create-layout' : ''}">
      <section class="panel request-panel account-editor" aria-labelledby="account-profile-heading"><h2 id="account-profile-heading">${icon('users')}${creating ? 'Account details' : 'PRF profile'}</h2>
      <form id="admin-form" class="account-form">
        <input type="hidden" name="action" value="${creating ? 'create' : 'save'}">
        ${creating ? '' : `<input type="hidden" name="account_id" value="${escape(account.id)}">`}
        <div class="field-grid">
          ${field('account-name', 'Full name', `<input name="name" value="${escape(current.name)}" maxlength="100" ${identityLocked ? 'readonly' : 'required'}>`)}
          ${creating ? field('account-email', 'Email', '<input type="email" name="email" maxlength="254" autocomplete="off" required>') : ''}
          <input type="hidden" name="branch_id" value="${escape(current.branch_id)}">
          ${field('account-role', 'Role', identityLocked
            ? `<input value="${escape(roleLabels[current.role])}" readonly><input type="hidden" name="role" value="${escape(current.role)}">`
            : `<select name="role" required><option value="">Choose a role</option>${roles
              .map(([id, label]) => `<option value="${id}" ${selected('role', id)}>${label}</option>`).join('')}</select>`)
          + '<small class="muted" data-role-purpose>' + escape(rolePurposes[current.role] ?? '') + '</small>'}
          ${creating ? '' : field('account-active', 'PRF access', `<select name="active"><option value="true"${current.active !== false ? ' selected' : ''}>Active</option><option value="false"${current.active === false ? ' selected' : ''}>Inactive</option></select>`)}
          ${creating ? password('Initial password') : ''}
        </div>
        <fieldset class="account-assignments"><legend>Assignments</legend><div class="account-assignment-fields">
          ${branchCheckboxes(branches, assigned, true)}
          ${person.superAdmin ? `<div class="wide" data-department-picker ${current.role === 'hrd' ? 'hidden' : ''}>
            ${assignmentChecklist('department_scopes', 'Assigned departments by branch', departmentChoices, assignedDepartments, '', true)}
          </div>
          <p class="muted small wide" data-hrd-departments ${current.role === 'hrd' ? '' : 'hidden'}>
            HRD approval covers all departments in the assigned branches, including new departments.
          </p>` : ''}
          ${person.superAdmin ? `<label class="branch-check approval-override-control wide" data-officer-skip ${current.role === 'employee' ? '' : 'hidden'}>
            <input type="checkbox" name="can_skip_supervisor_approval" ${current.can_skip_supervisor_approval ? 'checked' : ''}>
            <span><strong>Allow skipping Recruitment Supervisor review</strong><small>Can approve an assigned PRF and send it directly to HRD. A reason is required.</small></span>
          </label>` : ''}
          ${person.superAdmin ? `<label class="branch-check approval-override-control wide" data-approver-permission ${['supervisor', 'hrd'].includes(current.role) ? '' : 'hidden'}>
            <input type="checkbox" name="can_override_approval" ${current.can_override_approval ? 'checked' : ''}>
            <span><strong>Allow approval override</strong><small>Can skip the other approval step on assigned PRFs. A reason is required.</small></span>
          </label>
          <label class="branch-check approval-override-control wide" data-approver-permission ${['supervisor','hrd'].includes(current.role) ? '' : 'hidden'}>
            <input type="checkbox" name="can_manage_scpa_users" ${current.can_manage_scpa_users ? 'checked' : ''}>
            <span><strong>Allow client user management</strong><small>Can create Officer/Agent accounts and manage existing Officer/Agent and agency requester accounts within assigned branches.</small></span>
          </label>` : ''}
          <div data-officer-code ${current.role === 'employee' ? '' : 'hidden'}>
            ${field('officer-code', 'Officer/Agent code', `<input name="officer_code" value="${escape(current.officer_code ?? '')}" maxlength="16" pattern="[A-Za-z0-9]+"
              placeholder="Generated from initials" aria-describedby="officer-code-help"><small id="officer-code-help">Use letters and numbers. Leave blank to keep or generate the code.</small>`)}
          </div>
          <div class="field-grid account-rosters" data-approval-rosters ${agencyRequester(current.role) && !person.superAdmin ? 'hidden' : ''}>
            ${approver('Assigned Recruitment Supervisors', 'supervisor')}
            ${approver('Assigned HRD approvers', 'hrd')}
            <p class="muted small wide">One eligible approver per stage can act. If a roster is empty, new PRFs use the approvers assigned to the branch and department.</p>
          </div>
          <div class="account-assignment-fields" data-coordinator-profile ${agencyRequester(current.role) ? '' : 'hidden'}>
            ${assignmentChecklist('officer_ids', 'On-behalf-of Recruitment Officers', officers, officerIds, 'wide', true)}
            <p class="muted small wide" data-no-officers hidden>No active Officer/Agent accounts share the selected branches.</p>
            ${field('officer-approval', 'Officer/Agent approval', `<select name="require_officer_approval">
              <option value="true">Require approval</option>
              <option value="false" ${current.require_officer_approval === false ? 'selected' : ''}>Auto-approve this step</option>
            </select><small>Applies to existing branch-only PRFs. New department PRFs start at Recruitment Officer review.</small>`, 'wide')}
          </div>
        </div></fieldset><div class="actions">${creating ? submitButton('Create account', 'plus') : submitButton('Save changes', 'check')}</div>
      </form></section>
      ${!person.superAdmin || creating || account.superAdmin ? '' : `<section class="panel request-panel account-security" aria-labelledby="account-security-heading"><h2 id="account-security-heading">${icon('lock')}Account security</h2><div><form id="admin-form-reset" class="account-form"><h3>Password reset</h3><input type="hidden" name="action" value="reset"><input type="hidden" name="account_id" value="${escape(account.id)}">${password('New password')}<div class="actions">${submitButton('Reset password', 'lock', 'secondary')}</div></form>
        <div class="admin-delete"><h3>Delete account</h3><p class="muted small">Permanently remove this account and its sign-in.</p>
          ${button('delete-user', 'Delete account', 'danger', 'close', `data-id="${escape(account.id)}" aria-haspopup="dialog"`)}</div>
        </div>
      </section>`}
    </div>`;
}

function updateCoordinatorProfile(form) {
  const isCoordinator = agencyRequester(form.elements.role.value);
  form.querySelector('[data-role-purpose]').textContent = rolePurposes[form.elements.role.value] ?? '';
  const departmentPicker = form.querySelector('[data-department-picker]');
  if (departmentPicker) {
    const allDepartments = form.elements.role.value === 'hrd';
    departmentPicker.hidden = allDepartments;
    form.querySelector('[data-hrd-departments]').hidden = !allDepartments;
  }
  const officerSkip = form.querySelector('[data-officer-skip]');
  if (officerSkip) officerSkip.hidden = form.elements.role.value !== 'employee';
  const branchIds = new Set(new FormData(form).getAll('branch_ids'));
  const departmentInputs = [...form.querySelectorAll('input[name="department_scopes"]')];
  if (departmentInputs.length) {
    for (const input of departmentInputs) {
      input.closest('label').hidden = input.disabled = !branchIds.has(JSON.parse(input.value)[0]);
      if (input.disabled) input.checked = false;
    }
    const picker = departmentInputs[0].closest('.account-assignment-picker');
    updateAssignmentCount(picker.querySelector('fieldset'));
    picker.querySelector('button').disabled = departmentInputs.every(input => input.disabled);
  }
  form.querySelector('[data-officer-code]').hidden = form.elements.role.value !== 'employee';
  form.elements.officer_code.disabled = form.elements.role.value !== 'employee';
  const panel = form.querySelector('[data-coordinator-profile]');
  panel.hidden = !isCoordinator;
  form.querySelector('[data-approval-rosters]').hidden = isCoordinator && !person.superAdmin;
  if (!isCoordinator) return;
  for (const branch of adminDirectory?.branches ?? []) if (branch.active === false) branchIds.delete(branch.id);
  const eligible = new Set(managedAccounts.filter(account => account.active && account.role === 'employee' &&
    account.branch_ids?.some(id => branchIds.has(id))).map(account => account.id));
  for (const input of panel.querySelectorAll('input[name="officer_ids"]')) {
    input.closest('label').hidden = !input.checked && !eligible.has(input.value);
  }
  const hint = panel.querySelector('[data-no-officers]');
  hint.hidden = eligible.size > 0;
  hint.textContent = branchIds.size ? 'No active Officer/Agent accounts share the selected branches.' : 'Select a branch to see its Officer/Agent accounts.';
}

async function openAccountPicker(trigger) {
  const source = trigger.parentElement.querySelector('.assignment-checklist');
  const chosen = source.cloneNode(true);
  const inputs = [...source.querySelectorAll('input')];
  [...chosen.querySelectorAll('input')].forEach((input, i) => input.toggleAttribute('checked', inputs[i].checked));
  chosen.querySelectorAll('[hidden]').forEach(row => row.remove());
  const groups = new Map();
  for (const row of chosen.querySelectorAll('[data-group]')) {
    const name = row.dataset.group;
    if (!groups.has(name)) {
      const group = document.createElement('fieldset');
      group.className = 'account-picker-branch';
      const heading = document.createElement('legend');
      heading.textContent = name;
      group.append(heading);
      groups.set(name, group);
    }
    groups.get(name).append(row);
  }
  chosen.append(...groups.values());
  const title = source.getAttribute('aria-label');
  const empty = trigger.closest('[data-coordinator-profile]')?.querySelector('[data-no-officers]').textContent;
  const content = chosen.querySelector('input') ? chosen.innerHTML : `<p class="muted small">${escape(empty || 'No options available.')}</p>`;
  const result = await optionDialog(title, `<fieldset class="account-picker-options" aria-label="${escape(title)}">${content}</fieldset>
    ${optionDialogFooter('apply', 'Done', 'check')}`, trigger,
    { sheet: true, alert: false, save: form => [...new FormData(form).values()] });
  if (!result) return;
  const selected = new Set(result.value);
  if (inputs.some(input => input.checked !== selected.has(input.value))) {
    inputs.forEach(input => { input.checked = selected.has(input.value); });
    updateAssignmentCount(source);
    if (trigger.form.id === 'request-form') requestDirty = true;
    else {
      updateCoordinatorProfile(trigger.form);
      adminDirty = true;
    }
  }
}

const canManageScpaUsers = () => person?.superAdmin || person?.canManageScpaUsers;
const canAccessEmployees = () => !config.demo && Boolean(person?.canAccessEmployees ?? person?.agency);
const canManageAgencyUsers = () => person?.superAdmin || (person?.agency && person.role === 'agency_admin');

function usersTabs(current) {
  if (!canManageScpaUsers()) return '';
  return `<div class="option-kinds" role="tablist" aria-label="User directories">${[
    ['scpa', 'Client users', 'users'], ['agency', 'Agency users', 'building'],
  ].map(([key, label, glyph]) => button('users-tab', label, 'option-tab', glyph, `data-id="${key}" id="users-tab-${key}" role="tab"
      aria-controls="users-panel" aria-selected="${current === key}" tabindex="${current === key ? 0 : -1}"`)).join('')}</div>`;
}

const usersPanelAttrs = current => canManageScpaUsers() ? `id="users-panel" role="tabpanel" aria-labelledby="users-tab-${current}"` : '';

async function refreshClientUsers() {
  const rows = document.getElementById('user-results');
  if (!rows) return;
  userPageController?.abort();
  const controller = userPageController = new AbortController();
  const revision = routeRevision;
  rows.setAttribute('aria-busy', 'true');
  const count = document.getElementById('user-count');
  if (count && !rows.querySelector('.loading-panel')) count.textContent = 'Updating user results…';
  try {
    const { accounts, total } = await userPage('client', adminSearch, adminRole, clientUserPage * directoryPageSize,
      directoryPageSize, controller.signal);
    if (controller.signal.aborted || revision !== routeRevision || !rows.isConnected) return;
    if (!accounts.length && clientUserPage > 0) {
      clientUserPage = Math.max(0, Math.ceil(total / directoryPageSize) - 1);
      return refreshClientUsers();
    }
    renderUserRows(accounts, total);
  } catch (err) {
    if (!controller.signal.aborted && revision === routeRevision && rows.isConnected) {
      document.getElementById('user-count').textContent = '';
      document.getElementById('user-pagination').replaceChildren();
      rows.innerHTML = `<tr><td colspan="5" class="empty">Could not load accounts. ${button('retry-user-page','Try again','secondary','retry')}</td></tr>`;
      popupNotice(err.message, true);
    }
  } finally {
    if (!controller.signal.aborted && rows.isConnected) rows.removeAttribute('aria-busy');
  }
}

async function openClientUsers(message, focusTab) {
  const revision = ++routeRevision;
  clearTimeout(searchTimer);
  screen = 'admin';
  const requestOptionsAction = button('request-options', 'Request options', 'secondary', 'list');
  renderFrame(`<div class="heading register-heading users-heading"><h1 tabindex="-1">Users</h1>
    <div class="actions">${person.superAdmin ? `<details class="user-tools"><summary class="button secondary">${icon('more')}Tools</summary>
      <div class="user-tools-list">${button('new-branch', 'Add branch', 'secondary', 'plus')}
        ${requestOptionsAction}${button('workforce-permissions', 'Employee access', 'secondary', 'lock', 'aria-haspopup="dialog"')}
        ${button('approver-request-settings', 'Request permissions', 'secondary', 'lock', 'aria-haspopup="dialog"')}
        ${button('date-needed-settings', 'Date needed format', 'secondary', 'clock', 'aria-haspopup="dialog"')}
        ${button('print-settings', 'Print templates', 'secondary', 'print', 'aria-haspopup="dialog"')}
        ${button('manage-prf-records', 'Manage PRF records', 'secondary', 'archive')}</div></details>
` : requestOptionsAction}${canManageScpaUsers() ? button('new-user', 'New user', 'primary', 'plus') : ''}</div></div>
    ${usersTabs('scpa')}<div ${usersPanelAttrs('scpa')}><section class="panel users-panel" aria-label="User accounts">
      <header class="panel-header user-toolbar${person.superAdmin ? ' user-toolbar-admin' : ''}">
        <label class="search user-search">${icon('search')}
          <input id="user-search" type="search" value="${escape(adminSearch)}" aria-label="Search users" placeholder="${person.superAdmin ? 'Name, email, or branch' : 'Name or branch'}"></label>
        ${person.superAdmin ? `<select id="user-role-filter" aria-label="Filter by role">
          <option value="">All roles</option>${Object.entries({ super_admin: 'System Admin', ...roleLabels }).filter(([role]) => !agencyRequester(role)).concat([['unassigned', 'Unassigned']]).map(([id, label]) =>
            `<option value="${id}"${adminRole === id ? ' selected' : ''}>${escape(label)}</option>`).join('')}
        </select>` : ''}
        <p id="user-count" class="user-count" role="status" tabindex="-1"></p></header>
      <table class="data-table user-table ${canManageScpaUsers() ? '' : 'scoped-user-table'}" role="table" aria-label="Accounts">
        <thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">Account</th>${canManageScpaUsers() ? '<th scope="col" role="columnheader">Role</th>' : ''}
          <th scope="col" role="columnheader">Branches</th>${canManageScpaUsers() ? '<th scope="col" role="columnheader">PRF access</th>' : ''}
          <th scope="col" role="columnheader" class="data-action">Action</th></tr></thead>
        <tbody id="user-results" role="rowgroup"><tr><td colspan="5">${loadingPanel('Loading client users…', 2)}</td></tr></tbody>
      </table><div id="user-pagination"></div>
    </section></div>`);
  await refreshClientUsers();
  if (revision !== routeRevision) return;
  popupNotice(message);
  window.scrollTo(0, adminListPosition);
  const launcher = focusTab ? document.getElementById('users-tab-scpa')
    : [...app.querySelectorAll('button[data-action]')].find(node =>
      adminLauncher && (node.dataset.id === adminLauncher || node.dataset.action === adminLauncher));
  (launcher?.closest('.user-tools')?.querySelector('summary') ?? launcher ?? app.querySelector('h1'))?.focus({ preventScroll: true });
}

async function openAdmin(view = '', message = '', focusTab = false) {
  userPageController?.abort();
  clearTimeout(searchTimer);
  if (!view && agencyAccountOrigin) {
    agencyAccountOrigin = false;
    await openAgencyUsers({ message });
    return;
  }
  if (!view) return openClientUsers(message, focusTab);
  const revision = ++routeRevision;
  screen = 'admin';
  if (!adminDirectory) {
    renderFrame(`<div class="heading"><h1 tabindex="-1">Users</h1></div>${usersTabs('scpa')}
      <div ${usersPanelAttrs('scpa')}>${loadingPanel('Loading user account…')}</div>`);
    if (focusTab) document.getElementById('users-tab-scpa')?.focus({ preventScroll: true });
  }
  try {
    const directory = adminDirectory ?? await (canManageScpaUsers() ? adminAccounts() : employeeDirectory())
      .catch(async error => {
        if (!person?.canManageScpaUsers || person.superAdmin || revision !== routeRevision) throw error;
        const profile = await context();
        if (revision !== routeRevision || profile?.canManageScpaUsers !== false) throw error;
        person.canManageScpaUsers = false;
        return employeeDirectory();
      });
    if (revision !== routeRevision) return;
    const { accounts, approvers = [] } = directory;
    if (!Array.isArray(accounts) || !Array.isArray(approvers)) {
      throw new Error('The user directory is unavailable. Try again.');
    }
    // The previous function returns branch names only on existing staff profiles.
    const hasBranchDirectory = Array.isArray(directory.branches);
    const branches = hasBranchDirectory ? directory.branches
      : [...new Set(accounts.map(account => account.branch).filter(Boolean))].sort()
        .map(name => ({ id: name, name }));
    if (!person.superAdmin) {
      const names = new Map(branches.map(branch => [branch.id, branch.name]));
      accounts.forEach(account => { account.branch = account.branch_ids.map(id => names.get(id)).join(', '); });
    }
    adminDirectory = directory;
    managedAccounts = accounts.sort((a, b) => Number(b.superAdmin) - Number(a.superAdmin)
      || (a.name || a.email).localeCompare(b.name || b.email));
    const account = managedAccounts.find(a => a.id === view);
    if (!person.superAdmin && account && (!canManageScpaUsers() || account.manageable === false)) {
      renderFrame(renderEmployeeBranches(account, branches));
    } else if ((view === 'new' && canManageScpaUsers()) || (view === 'new-agency-requester' && person.superAdmin) || (account && !account.superAdmin)) {
      renderFrame(renderAccountForm(account, approvers, branches, hasBranchDirectory ? 'branch_id' : 'branch', view === 'new-agency-requester'));
      updateCoordinatorProfile(document.getElementById('admin-form'));
    } else {
      return openClientUsers(message, focusTab);
    }
    popupNotice(message);
    window.scrollTo(0, view ? 0 : adminListPosition);
    if (focusTab) document.getElementById('users-tab-scpa')?.focus({ preventScroll: true });
    else if (view) app.querySelector('h1')?.focus({ preventScroll: true });
    else if (adminLauncher) {
      const launcher = [...app.querySelectorAll('button[data-action]')].find(node =>
        node.dataset.id === adminLauncher || node.dataset.action === adminLauncher);
      (launcher?.closest('.user-tools')?.querySelector('summary') ?? launcher)?.focus({ preventScroll: true });
    } else app.querySelector('h1')?.focus({ preventScroll: true });
  } catch (err) {
    if (revision === routeRevision) {
      renderFrame(`<div class="heading"><h1 tabindex="-1">Users</h1></div>${usersTabs('scpa')}
        <div ${usersPanelAttrs('scpa')}>${button('admin', 'Try again', 'secondary', 'retry')}</div>`);
      popupNotice(err.message, true);
    }
  }
}

const prfPeriods = { all: 'All dates', day: 'Day', month: 'Month', year: 'Year' };
const prfPeriodInputs = {
  day: 'type="date" min="2000-01-01" max="2099-12-31"',
  month: 'type="month" min="2000-01" max="2099-12" pattern="20[0-9]{2}-[0-9]{2}" placeholder="YYYY-MM"',
  year: 'type="number" min="2000" max="2099" step="1" placeholder="YYYY"',
};

function prfPeriodField(period, value = '') {
  return prfPeriodInputs[period] ? field('record-date', prfPeriods[period],
    `<input name="period_value" ${prfPeriodInputs[period]} value="${escape(value)}" required>`) : '';
}

function prfRecordRange(period, value) {
  if (period === 'all') return {};
  const start = period === 'year' ? `${value}-01-01` : period === 'month' ? `${value}-01` : value;
  const end = new Date(`${start}T00:00:00Z`);
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(start) || !Number.isFinite(+end) || end.toISOString().slice(0, 10) !== start) {
    throw new Error('Choose a valid day, month, or year.');
  }
  if (period === 'year') end.setUTCFullYear(end.getUTCFullYear() + 1);
  else if (period === 'month') end.setUTCMonth(end.getUTCMonth() + 1);
  else end.setUTCDate(end.getUTCDate() + 1);
  return { start_on: start, end_before: end.toISOString().slice(0, 10) };
}

async function openPrfRecords(period = 'all', value = '', offset = 0, message = '') {
  const token = ++routeRevision;
  screen = 'admin';
  prfRecordReview = null;
  renderFrame(`<div class="heading register-heading prf-record-heading"><h1 tabindex="-1">Manage PRF records</h1>${backButton('admin', 'Back to users')}</div>
    <section class="panel request-panel" aria-labelledby="prf-filter-heading"><h2 id="prf-filter-heading">${icon('clock')}Submission date</h2>
    <form id="prf-record-filter" class="prf-record-filter">
      ${field('record-period', 'Filter by submission date', `<select name="period">${Object.entries(prfPeriods).map(([key, label]) =>
        `<option value="${key}"${period === key ? ' selected' : ''}>${label}</option>`).join('')}</select>`)}
      <div id="prf-period-field">${prfPeriodField(period, value)}</div>
      ${submitButton('Show records', 'search', 'secondary')}
    </form></section><section id="prf-record-results" class="panel" aria-label="PRF records" aria-busy="true">${loadingPanel('Finding PRFs for the selected dates…', 2)}</section>`);
  if (!offset) window.scrollTo(0, 0);
  app.querySelector('h1')?.focus({ preventScroll: true });
  try {
    const range = prfRecordRange(period, value);
    const { rows, total, shown_at } = await adminAccounts({ action: 'list-prf-records', ...range, offset });
    if (token !== routeRevision) return;
    if (offset && !rows.length) return openPrfRecords(period, value, Math.max(0, Math.min(offset - directoryPageSize, (Math.ceil(total / directoryPageSize) - 1) * directoryPageSize)), message);
    const scope = period === 'all' ? 'All dates' : `${prfPeriods[period]} ${value} (Manila)`;
    prfRecordReview = { period, value, offset, range, total, shown_at, scope };
    const results = document.getElementById('prf-record-results');
    results.removeAttribute('aria-busy');
    results.innerHTML = `<header class="prf-record-toolbar"><div><h2>${escape(scope)}</h2><p class="muted small">${total} ${total === 1 ? 'PRF' : 'PRFs'}</p></div>
      ${rows.length ? `<div class="actions">
        <span id="prf-selection-count" role="status">0 selected</span>
        ${button('delete-prf-selected', 'Delete selected', 'danger', 'close', 'aria-haspopup="dialog" disabled')}
        ${period !== 'all' ? button('delete-prf-period', 'Delete all matches', 'danger', 'close', 'aria-haspopup="dialog"') : ''}
      </div>` : ''}</header>
      ${rows.length ? `<table class="data-table prf-admin-table" role="table" aria-label="PRFs matching the filter"><thead role="rowgroup"><tr role="row">
        <th scope="col" role="columnheader">Select</th><th scope="col" role="columnheader">Request</th><th scope="col" role="columnheader" class="request-submitted">Date requested</th><th scope="col" role="columnheader">Status</th>
      </tr></thead><tbody role="rowgroup">${rows.map(row => `<tr role="row">
        <td class="prf-record-check" role="cell"><label><input type="checkbox" name="prf-record" value="${escape(row.id)}" aria-label="Select ${escape(row.number ?? row.position)}"></label></td>
        <td class="prf-record-label" role="cell"><strong>${escape(row.position)}</strong><small>${escape(row.number ?? 'Not yet issued')} · ${escape(row.requester_name)}</small></td>
        <td class="prf-record-date" role="cell"><span class="due-label" aria-hidden="true">Requested</span> ${escape(approvalTime(row.submitted_at, true))}</td><td class="prf-record-state" role="cell">${badge(row.status)}</td>
      </tr>`).join('')}</tbody></table>
      <nav class="pagination" aria-label="PRF records pagination"><span role="status">${offset + 1}–${offset + rows.length} of ${total}</span><div class="page-navigation">
        ${button('prf-record-previous', '', 'secondary page-step', 'previous', `aria-label="Previous page" ${offset ? '' : 'disabled'}`)}
        ${button('prf-record-next', '', 'secondary page-step', 'next', `aria-label="Next page" ${offset + rows.length >= total ? 'disabled' : ''}`)}
      </div></nav>` : '<p class="empty">No PRF records match this view.</p>'}`;
    popupNotice(message);
  } catch (error) {
    if (token !== routeRevision) return;
    const results = document.getElementById('prf-record-results');
    results.removeAttribute('aria-busy');
    results.innerHTML = '<p class="empty">PRF records unavailable.</p>';
    popupNotice(error.message, true);
  }
}

async function deletePrfRecords(target, byPeriod) {
  const review = prfRecordReview;
  if (!review || (byPeriod && review.period === 'all')) return;
  const ids = [...app.querySelectorAll('input[name="prf-record"]:checked')].map(input => input.value);
  const count = byPeriod ? review.total : ids.length;
  if (!count) return;
  const label = `${count} ${count === 1 ? 'PRF' : 'PRFs'}`;
  const confirmed = await optionDialog(`Permanently delete ${label}?`, `<div id="option-dialog-description" class="prf-delete-description">
    <div class="prf-delete-summary"><strong>${byPeriod ? 'All matches' : 'Selected records'}</strong><span>${escape(review.scope)}</span></div>
    <p>This removes ${byPeriod ? 'all matching' : 'the selected'} PRFs and their approval and correction history from the app.</p></div>
    ${optionDialogFooter('delete', `Delete ${label}`, 'trash', true)}`, target, { compact: true, confirmationIcon:'trash', save: () => adminAccounts({
      action: 'delete-prf-records', ...(byPeriod ? review.range : { request_ids: ids }),
      expected_count: count, shown_at: review.shown_at, confirmed: true,
    }) });
  if (confirmed) await openPrfRecords(review.period, review.value, 0, `${label} deleted.`);
}

function requestOptionField(kind, label, addLabel, names, selected) {
  const choices = [...new Set([...names, ...(config.demo && selected ? [selected] : [])])].sort((a, b) => a.localeCompare(b));
  const selectedName = choices.includes(selected) ? selected
    : choices.find(name => name.toLowerCase() === selected?.toLowerCase());
  const id = `request-option-${kind}`;
  return `<div class="request-option" data-option="${kind}">
    <label class="request-option-label" for="${id}">${label}</label>
    <div class="request-option-row">
      <div class="request-option-choice"><select name="${kind}" id="${id}"${kind === 'branch' ? '' : ' data-search-select'} required>
        <option value="">${kind === 'branch' ? 'Choose a branch' : kind === 'position' ? 'Choose a position' : 'Choose an area'}</option>
        ${choices.map(name => `<option value="${escape(name)}" ${name === selectedName ? 'selected' : ''}>${escape(name)}</option>`).join('')}
      </select></div>
      ${addLabel ? button('add-request-option', '<span class="request-option-add-label">Add</span>', 'secondary request-option-add', 'plus',
        `aria-label="${escape(addLabel)}" title="${escape(addLabel)}" aria-haspopup="dialog"`) : ''}
    </div>
  </div>`;
}

async function saveRequestOption(target) {
  const field = target.closest('[data-option]');
  const kind = field.dataset.option;
  const confirmed = await optionDialog(target.getAttribute('aria-label'),
    `<div class="option-rename-fields">${optionNameField(kind)}</div>
    ${optionDialogFooter('add', 'Add and select', 'check', false, false)}`, target,
    { alert: false, confirmation: form => ({
      title: `Add ${optionKinds[kind].toLowerCase()}?`,
      message: `“${form.elements.name.value.trim()}” will be added to the dropdown and selected for this request.`,
      label: 'Add and select',
    }), save: form => addRequestOption(kind, form.elements.name.value.trim()) });
  if (confirmed) {
    const savedName = confirmed.value;
    if (kind === 'branch') adminDirectory = null;
    const select = field.querySelector('select');
    const options = [...select.options];
    if (!options.some(option => option.value === savedName)) {
      const next = options.slice(1).find(option => option.value.localeCompare(savedName) > 0);
      select.add(new Option(savedName), next ?? null);
    }
    select.value = savedName;
    select.dispatchEvent(new Event('change', { bubbles: true }));
    focusSelect(select);
  }
}

function optionNameField(kind) {
  return field('new-option-name', optionKinds[kind], '<input name="name" maxlength="100" autocomplete="off" required autofocus pattern=".*\\S.*">');
}

function requestOptionFields(options, values, routingFields) {
  return [
    edit?.department_id ? `<div class="field"><strong>Branch</strong><p>${escape(edit.branch_name)}</p></div>`
      : requestOptionField('branch', 'Branch', '', options.branch, values.branch),
    routingFields,
    requestOptionField('position', 'Position title', 'Add position title', options.position, values.position),
    requestOptionField('area', 'Assigned area / store', 'Add assigned area', options.area, values.area),
  ].join('');
}

function formView(options) {
  const values = edit?.form ?? draft?.form ?? {};
  const freeTextDates = edit || draft ? Object.hasOwn(values, 'needed_text') : options.date_needed_text_enabled;
  const val = name => escape(values[name]);
  const input = (name, label, type, options, opts) =>
    field(name, label, `<input name="${name}" type="${type}" value="${val(name)}" ${options}>`, opts);
  const select = (name, label, options) => field(name, label, `<select name="${name}" required>
    <option value="">Select an option</option>${Object.entries(options).map(([key, value]) =>
      `<option value="${key}" ${values[name] === key ? 'selected' : ''}>${value}</option>`).join('')}</select>`);
  const textarea = (name, label, max, rows = 2) =>
    field(name, label, `<textarea name="${name}" maxlength="${max}" rows="${rows}">${val(name)}</textarea>`, 'wide');
  const shortText = (name, label) => /[\r\n]/.test(values[name] ?? '')
    ? textarea(name, label, 650, 1)
    : input(name, label, 'text', 'maxlength="650"', 'wide');
  const delegate = !edit && agencyRequester(person.role);
  requestEditorOptions = options;
  const scoped = !edit && Array.isArray(options.departments);
  const routes = options.departments ?? [];
  const supervisors = [...new Map(routes.flatMap(route => route.supervisors.map(s => [s.id, s]))).values()];
  const routeFields = scoped ? `${field('request-department', 'Department',
    '<select name="department_id" required></select>')}
    ${!routes.length ? '<p class="muted small wide">Ask System Admin to assign a branch and department before submitting.</p>' : ''}
    ${delegate ? `<div data-request-supervisors class="wide">
      ${assignmentChecklist('department_supervisor_ids', 'Assigned Recruitment Supervisors',
        supervisors, values.department_supervisor_ids ?? [], '', true)}
      <small>No Recruitment Supervisor is assigned to this branch and department.</small>
      <p class="muted small" data-request-hrd hidden></p>
    </div>` : ''}` : edit?.form.department_name
    ? `<div class="field"><strong>Department</strong><p>${escape(edit.form.department_name)}</p></div>` : '';
  const officerField = delegate ? `<div data-request-officers class="field wide">
    ${assignmentChecklist('officer_ids', 'Request on behalf of (optional)', (options.officers ?? []).map(officer => ({
      ...officer, name: officer.code ? `${officer.name} · ${officer.code}` : officer.name,
    })), values.officer_ids ?? [values.officer_id], '', true)}
    <small>${scoped ? 'Recruitment Officers in this department will be notified.' : 'Recruitment Officers in this branch will be notified.'}</small>
    <small id="officer-availability" hidden>No assigned Recruitment Officer is available for this selection.</small>
  </div>`
    : edit?.officer_name ? `<div class="field"><strong>Request on behalf of</strong><p>${escape(edit.officer_name)}</p></div>` : '';

  const heading = edit ? (edit.status === 'returned' ? 'Revise request' : 'Edit request') : draft ? 'Edit draft' : 'New request';
  const editingPending = edit && edit.status !== 'returned';
  const autoApprove = !edit && person.role === 'hrd';
  const submitLabel = editingPending ? 'Save changes' : autoApprove ? 'Submit and approve'
    : (edit ? 'Resubmit' : 'Submit') + (delegate || edit?.officer_id || person.role === 'supervisor' ? ' request' : ' to supervisor');
  renderFrame(`<div class="heading register-heading request-editor-heading"><div><h1 tabindex="-1">${heading}</h1>
      <div class="request-editor-context">${edit ? badge(edit.status) : ''}<p>${escape(person.name)}</p></div></div>${backButton('back', fromDrafts ? 'Back to drafts' : requestBackLabel(screenOrigin))}</div>
    <form id="request-form" class="sheet request-editor">
      ${editingPending && edit.officer_approval_required && edit.officer_at
        ? '<p class="muted small">Saving changes rechecks whether Officer/Agent review is required.</p>' : ''}
      <section class="panel request-panel" aria-labelledby="personnel-heading">
        <h2 id="personnel-heading">${icon('users')}Personnel needed</h2><div class="field-grid">
        ${requestOptionFields(scoped ? { ...options, branch: [...new Set(routes.map(route => route.branch))] } : options,
          { ...values, branch: edit?.branch_name ?? draft?.form.branch ?? person.branch }, routeFields + officerField)}
        ${input('headcount', 'Number of personnel', 'text', 'inputmode="numeric" pattern="[1-9][0-9]{0,3}" title="Enter a whole number from 1 to 9,999." required')}
        ${freeTextDates ? field('needed_text', 'Date needed',
          `<input name="needed_text" type="text" value="${val('needed_text')}" maxlength="120" required
            aria-label="Date needed" aria-describedby="needed-text-hint" pattern=".*\\S.*">
          <small id="needed-text-hint">Enter dates such as Dec 11, 12 &amp; 14, 2026.</small>`, 'wide')
          : `<fieldset class="request-dates"><legend>Date needed</legend><div class="request-date-inputs">
          ${input('needed', 'From', 'date', 'aria-label="Date needed from" required')}
          ${input('needed_to', 'To (optional)', 'date', `aria-label="Date needed to" min="${val('needed')}"`)}
        </div></fieldset>`}
      </div></section>
      <section class="panel request-panel" aria-labelledby="assignment-heading">
        <h2 id="assignment-heading">${icon('clock')}Assignment</h2><div class="assignment-fields">
        ${select('service', 'Service time frame', services)}
        ${shortText('service_other', 'Specify service time frame')}
        ${select('assignment', 'Work assignment', assignments)}
        ${shortText('assignment_description', 'Brief description')}
        <div id="field-assignment_remarks" class="wide assignment-remarks-editor">
          ${field('assignment-remarks-input', 'Detailed work assignment',
            `<textarea name="assignment_remarks" maxlength="650" rows="3" aria-describedby="assignment-remarks-help">${val('assignment_remarks')}</textarea>`)}
          <p id="assignment-remarks-help" class="muted small">Press Enter for each new item. Two or more nonblank lines appear as bullets.</p>
          <div id="assignment-remarks-preview" class="assignment-remarks-preview small" role="region" aria-labelledby="assignment-remarks-preview-label" hidden>
            <p id="assignment-remarks-preview-label">Bullet preview</p><ul class="assignment-remarks"></ul>
          </div>
        </div>
        ${input('schedule', 'Work schedule', 'text', 'maxlength="120" placeholder="e.g., Monday to Saturday, 8 AM–5 PM" required', 'wide')}
      </div></section>
      <section class="panel request-panel request-requisition" aria-labelledby="requisition-heading">
        <h2 id="requisition-heading">${icon('list')}Requisition details</h2><div class="field-grid">
        ${select('requisition', 'Requisition type', requisitions)}
        ${textarea('reason', '<span id="reason-label">Reason / details</span>', 500)}
        ${textarea('qualifications', 'Qualifications (optional)', 650)}
        ${input('salary', 'Proposed monthly / daily salary (optional)', 'text', 'maxlength="36" placeholder="e.g., ₱18,000 / month"')}
        ${input('allowance', 'Allowance (optional)', 'text', 'maxlength="40"')}
      </div></section>
      <div class="actions request-editor-actions"><span class="draft-feedback small muted" role="status"></span>${submitButton(submitLabel, editingPending ? 'check' : 'send')}
      ${edit ? '' : button('save-draft', 'Save draft', 'secondary', 'archive', 'data-mutation')}
      ${button('back', 'Cancel', 'secondary', 'close')}</div>
    </form>`);
  conditionalFields();
  const form = document.getElementById('request-form');
  updateAssignmentRemarkPreview(form.elements.assignment_remarks);
  updateRequestRouting(form, values.department_id);
  setupRequestSteps(form);
  window.scrollTo(0, 0);
  app.querySelector('h1').focus({ preventScroll: true });
}

function updateAssignmentRemarkPreview(input) {
  const preview = input.form.querySelector('#assignment-remarks-preview');
  const entries = assignmentRemarkEntries(input.value);
  preview.hidden = entries.length < 2;
  preview.querySelector('ul').replaceChildren(...(preview.hidden ? [] : entries.map(line => {
    const item = document.createElement('li');
    item.textContent = line;
    return item;
  })));
}

function filterRequestPicker(picker, eligible) {
  if (!picker) return;
  for (const option of picker.querySelectorAll('input[type="checkbox"]')) {
    option.closest('label').hidden = option.disabled = !eligible.has(option.value);
    if (option.disabled) option.checked = false;
  }
  updateAssignmentCount(picker.querySelector('fieldset'));
  picker.querySelector('button').disabled = !eligible.size;
}

function updateRequestRouting(form, department = form.elements.department_id?.value) {
  const branch = form.elements.branch?.value;
  const departmentInput = form.elements.department_id;
  const routes = (requestEditorOptions.departments ?? []).filter(route => route.branch === branch);
  if (departmentInput) {
    departmentInput.replaceChildren(new Option('Select a department', ''),
      ...routes.map(route => new Option(route.name, route.id)));
    departmentInput.value = routes.some(route => route.id === department) ? department : '';
  }
  const route = routes.find(route => route.id === departmentInput?.value);
  const supervisors = form.querySelector('[data-request-supervisors]');
  if (supervisors) {
    const eligible = new Set(route?.supervisors.map(s => s.id));
    filterRequestPicker(supervisors, eligible);
    supervisors.querySelector('small').hidden = !route || eligible.size > 0;
    const hrd = supervisors.querySelector('[data-request-hrd]');
    hrd.hidden = !route;
    hrd.textContent = route?.hrd?.length ? `Final approval · ${route.hrd.join(', ')}`
      : 'No HRD Approver is assigned to this branch and department.';
  }
  const officers = form.querySelector('[data-request-officers]');
  if (officers) {
    const eligible = new Set((requestEditorOptions.officers ?? []).filter(officer => departmentInput
      ? officer.departments?.some(scope => scope.branch === branch && scope.id === route?.id)
      : officer.branches.includes(branch)).map(officer => officer.id));
    filterRequestPicker(officers, eligible);
    form.querySelector('#officer-availability').hidden = eligible.size > 0 || !branch || (departmentInput && !route);
  }
}

function conditionalFields() {
  const form = document.getElementById('request-form');
  if (!form) return;
  const isOther = form.elements.service.value === 'other';
  document.getElementById('field-service_other').hidden = !isOther;
  form.elements.service_other.required = isOther;
  form.elements.service_other.disabled = !isOther;
  const hasAssignment = Boolean(form.elements.assignment.value);
  for (const name of ['assignment_description', 'assignment_remarks']) {
    document.getElementById(`field-${name}`).hidden = !hasAssignment;
    form.elements[name].disabled = !hasAssignment;
  }
  const reasonLabel = {
    replacement: 'Employee to be replaced and reason',
    additional: 'Reason for additional personnel',
    other: 'Specify requisition details',
  }[form.elements.requisition.value];
  document.getElementById('field-reason').hidden = !reasonLabel;
  document.getElementById('reason-label').textContent = reasonLabel ?? '';
  form.elements.reason.required = Boolean(reasonLabel);
  form.elements.reason.disabled = !reasonLabel;
}

function requestChangeComparison(changes, className = 'timeline-changes') {
  return `<dl class="${className}">${changes.map(({ label, from, to }) => `<div>
    <dt>${escape(label)}</dt><dd class="request-change-from"><b>From</b><span>${escape(from)}</span></dd>
    <dd class="request-change-to"><b>To</b><span>${escape(to)}</span></dd>
  </div>`).join('')}</dl>`;
}

const reviewActions = {
  approve: ['Approve request', 'check'],
  approve_skip_supervisor: ['Approve and send to HRD', 'send'],
  return: ['Return request', 'back'],
  disapprove: ['Disapprove request', 'close'],
  override: ['Approve with override', 'check'],
};
const timelineIcons = {
  submitted: 'send', edited: 'edit', resubmitted: 'retry', returned: 'back', disapproved: 'close',
  approved: 'check', auto_approved: 'check', approval_override: 'check', supervisor_review_skipped: 'open',
};

function detailView() {
  const { row: r, events } = detail;
  const f = r.form;
  const fieldEntry = (label, value, wide = false) => value ?
    `<div ${wide ? 'class="wide"' : ''}><dt>${label}</dt><dd>${escape(value)}</dd></div>` : '';
  const remarks = assignmentRemarkEntries(f.assignment_remarks);
  const assignmentDetails = remarks.length > 1
    ? `<div class="wide"><dt>Detailed work assignment</dt><dd><ul class="assignment-remarks">
        ${remarks.map(line => `<li>${escape(line)}</li>`).join('')}
      </ul></dd></div>`
    : fieldEntry('Detailed work assignment', remarks[0], true);
  const next = nextActor(r);
  const decision = !inReadMode() && !person.agency && canDecide(r, person.id);
  const officerSkip = decision && r.status === 'officer' && person.role === 'employee' && person.canSkipSupervisorApproval;
  const skipped = !inReadMode() && !person.agency && person.canOverrideApproval ? skippedApproval(r, person.id) : '';
  const mayEdit = !inReadMode() && !person.agency && canEditRequest(r, person.id);
  const latestEdit = events.findLast(event => event.action === 'edited' || event.action === 'resubmitted');
  const latestChanges = latestEdit ? correctionHistory(latestEdit) : [];
  const reviewChanges = latestEdit ? `<details class="review-change-summary" open>
    <summary>${icon('edit')}Latest request changes${icon('next')}</summary>
    <div><p class="muted small">${escape(latestEdit.actor_name)} · ${escape(approvalTime(latestEdit.occurred_at, true))}</p>
    ${latestChanges.length ? requestChangeComparison(latestChanges, 'timeline-changes review-changes')
      : `<p class="muted small">${latestEdit.changes ? 'No field values changed in the latest update.' : 'Before and after values were unavailable for this edit.'}</p>`}
    </div></details>` : '';
  const approvalDates = fieldEntry(r.officer_approval_required ? 'Recruitment Officer approved' : 'Recruitment Officer step auto-approved', approvalTime(r.officer_at)) +
    fieldEntry('Recruitment Supervisor approved', approvalTime(r.supervisor_at)) +
    (r.officer_skipped_supervisor ? fieldEntry('Recruitment Supervisor review', 'Skipped by Recruitment Officer') : '') +
    fieldEntry(r.hrd_submission_auto_approved ? 'Automatically approved' : 'HRD Approver approved', approvalTime(r.hrd_at));
  renderFrame(`<div class="heading request-detail-toolbar">
      ${backButton('back', requestBackLabel(screenOrigin))}</div>
    <div class="heading request-detail-heading"><div class="request-detail-summary"><p class="record-number">${escape(prfNumber(r))}</p><h1 tabindex="-1">${escape(f.position)}</h1>
      <div class="status-line">${badge(r.status)}${next ? `<span class="muted small">Next action by ${escape(next)}</span>` : ''}</div></div>
      <div class="actions request-detail-actions">
      ${decision || skipped ? button('review-section', 'Review request', 'primary', 'check') : ''}
      ${mayEdit ? button('revise', r.status === 'returned' ? 'Revise request' : 'Edit request', 'primary', 'edit') : ''}
      ${button('timeline-section', 'View timeline', 'secondary', 'clock')}
      ${person.agency ? '' : button('export', '<span class="detail-export-label">Print/Export PRF</span>', 'secondary detail-export', 'print', 'data-mutation aria-label="Print/Export PRF" title="Print/Export PRF"')}</div>
    </div>
    <div class="approval-progress panel" aria-label="Approval progress">
      <div class="approval-progress-top"><strong>Approval progress</strong>${badge(r.status)}</div>
      <p class="small">${next ? `Next action: ${escape(next)}` : escape(statuses[r.status])}</p>
      <ol>${events.filter(e => ['submitted','resubmitted','approved','auto_approved','approval_override','supervisor_review_skipped','returned','disapproved'].includes(e.action)).slice(-6).map(e => `<li>${icon(timelineIcons[e.action] ?? 'clock')}<span>${escape(eventTitle(e))}</span></li>`).join('')}</ol>
    </div>
    <div class="detail-layout">
      <section class="panel request-panel" aria-labelledby="request-details-heading"><h2 id="request-details-heading">${icon('list')}Request details</h2>
        <div class="request-detail-groups">
        <div><h3>Personnel needed</h3><dl class="details">
        ${fieldEntry('Requested by', r.requester_name)}${fieldEntry('Branch / office', r.branch_name)}
        ${fieldEntry('Department', f.department_name)}
        ${fieldEntry('Assigned area / store', f.area)}${fieldEntry('Headcount', f.headcount)}
        ${fieldEntry('Date requested', approvalTime(r.submitted_at, true))}${fieldEntry('Date needed', neededDateRange(f))}
        </dl></div><div><h3>Assignment</h3><dl class="details">
        ${fieldEntry('Service time frame', services[f.service])}
        ${fieldEntry('Other service time frame', f.service_other, true)}
        ${fieldEntry('Work assignment', assignments[f.assignment])}
        ${fieldEntry('Brief description', f.assignment_description, true)}
        ${assignmentDetails}
        ${fieldEntry('Work schedule', f.schedule, true)}
        </dl></div><div><h3>Requisition details</h3><dl class="details">
        ${fieldEntry('Requisition type', requisitions[f.requisition], true)}
        ${fieldEntry('Requisition details', f.reason, true)}${fieldEntry('Qualifications', f.qualifications, true)}
        ${fieldEntry('Proposed salary', f.salary)}${fieldEntry('Allowance', f.allowance)}
        </dl></div>${approvalDates ? `<div><h3>Approval dates</h3><dl class="details">${approvalDates}</dl></div>` : ''}
      </div></section>
      <div class="request-review-rail">
      ${decision || skipped ? `<section class="panel request-panel" aria-labelledby="request-review-heading"><h2 id="request-review-heading" tabindex="-1">${icon('check')}Review request</h2>
        <form id="decision-form" class="request-review-form">
          ${reviewChanges}
          <label class="field decision-select">Decision<select name="decision" required>
            <option value="">Choose a decision</option>
            ${decision ? '<option value="approve">Approve</option><option value="return">Return for correction</option><option value="disapprove">Disapprove</option>' : ''}
            ${officerSkip ? '<option value="approve_skip_supervisor">Approve and skip Recruitment Supervisor</option>' : ''}
            ${skipped ? '<option value="override">Approve with override</option>' : ''}
          </select></label>
          <label class="field">Comments<textarea name="note" aria-describedby="decision-help" maxlength="800" rows="2"></textarea></label>
          <small id="decision-help" class="muted" role="status" ${decision ? '' : 'hidden'}>${decision ? 'Enter a reason when returning or disapproving the request.' : ''}</small>
          <div class="actions decision-actions">
            ${decision ? button('choose-decision', 'Approve request', 'primary', 'check', 'data-id="approve" data-mutation') + button('choose-decision', 'Return for correction', 'secondary', 'back', 'data-id="return" data-mutation') + button('choose-decision', 'Disapprove', 'danger', 'close', 'data-id="disapprove" data-mutation') : ''}
            ${officerSkip ? button('choose-decision', 'Approve and send to HRD', 'secondary', 'send', 'data-id="approve_skip_supervisor" data-mutation') : ''}
            ${skipped ? button('choose-decision', 'Approve with override', 'secondary', 'check', 'data-id="override" data-mutation') : ''}
            <button type="submit" class="sr-only" tabindex="-1" data-mutation>Continue</button></div>
        </form></section>` : ''}
      <section class="panel request-panel" aria-labelledby="request-timeline-heading"><h2 id="request-timeline-heading" tabindex="-1">${icon('clock')}Request timeline</h2>
      <div>${events.length ? `
      <ol class="timeline">${events.map(e => {
        const changes = correctionHistory(e);
        return `<li class="timeline-${escape(e.action)}"><span class="timeline-icon">${icon(timelineIcons[e.action] ?? 'clock')}</span>
          <div class="timeline-entry"><strong>${escape(eventTitle(e))}</strong>
          <p class="timeline-meta"><span>${escape(e.actor_name)}</span><time datetime="${escape(e.occurred_at)}">${escape(approvalTime(e.occurred_at, true))}</time></p>
          ${e.note ? `<p class="timeline-note">${escape(e.note)}</p>` : ''}
          ${changes.length ? requestChangeComparison(changes) : ''}</div></li>`;
      }).join('')}</ol>` : '<p class="muted small">No timeline events yet.</p>'}</div></section>
      </div>
    </div>${!person.agency && canAccessEmployees() ? '<div id="request-staffing" class="workforce-stack"></div>' : ''}`);
}

let screenOrigin = 'requests';
let requestEditorOptions = {};
async function openRecord(id, origin = screenOrigin, message = '') {
  if (person.superAdmin) return openAdmin();
  origin = allowedRequestList(origin);
  const token = ++routeRevision;
  clearTimeout(searchTimer);
  screen = 'detail';
  screenOrigin = origin;
  if (!detail || detail.row.id !== id) {
    renderFrame(`${backButton('back', requestBackLabel(origin))}${loadingPanel('Opening request details…', 2)}`);
    window.scrollTo(0, 0);
  }
  try {
    const next = await record(id);
    if (token !== routeRevision) return;
    detail = next;
    if (!inReadMode() && person.role === 'employee') {
      void markAgencyRequestRead(next.row, person.id).then(changed => {
        if (changed) void refreshApprovalCount(true);
      }).catch(() => {});
    }
    workforceRequest = null;
    detailView();
    if (!config.demo) void loadRequestStaffing(id, token);
    if (message) window.scrollTo(0, 0);
    app.querySelector('h1')?.focus({ preventScroll: true });
    popupNotice(message);
  } catch (err) {
    if (token !== routeRevision) return;
    renderFrame(`${backButton('back', requestBackLabel(origin))}<h1>Request unavailable</h1>`);
    popupNotice(err.message, true);
  }
}

function requestFormValues(formData, form) {
  const values = Object.fromEntries(formData);
  if (form.querySelector('[data-request-officers]')) values.officer_ids = formData.getAll('officer_ids');
  if (form.querySelector('[data-request-supervisors]')) values.department_supervisor_ids = formData.getAll('department_supervisor_ids');
  return values;
}

async function startRequest(row = null, savedDraft = null) {
  clearTimeout(searchTimer);
  screen = 'new';
  edit = row;
  draft = savedDraft;
  requestDirty = false;
  pendingId = row?.id ?? draft?.id ?? crypto.randomUUID();
  await loadRequestOptions(backButton('back', fromDrafts ? 'Back to drafts' : requestBackLabel(screenOrigin)), 'retry-request', formView);
}

const optionActions = {
  add: { label: 'Add', icon: 'plus', message: 'The option will be available in the dropdown.' },
  rename: { label: 'Rename', icon: 'edit', message: 'The new name will appear in the dropdown. Existing requests keep their saved values.' },
  activate: { label: 'Activate', icon: 'check', message: 'The option will be available in the dropdown again.' },
  deactivate: { label: 'Deactivate', icon: 'archive', message: 'The option will be hidden from the dropdown. Existing requests keep their saved values.' },
  delete: { label: 'Delete', icon: 'trash', message: 'This permanently removes the option from the directory. Existing requests keep their saved values.' },
};

let optionDialogSequence = 0;

function optionDialog(title, content, launcher, { sheet = false, compact = false, directoryOption = false, save, confirmation, validate, alert = Boolean(save), confirmationIcon, subject, pending } = {}) {
  const dialog = document.createElement('dialog');
  dialog.className = `option-dialog${sheet ? ' option-action-sheet' : ''}${compact ? ' option-compact-dialog' : ''}${directoryOption ? ' directory-option-dialog' : ''}`;
  const dialogId = 'option-dialog-' + ++optionDialogSequence;
  dialog.setAttribute('aria-labelledby', dialogId + '-title');
  const heading = `<h2 id="${dialogId}-title">${escape(title)}</h2>`;
  dialog.innerHTML = `<form method="dialog">${confirmationIcon ? `<header class="confirmation-header">
    <span class="confirmation-icon">${icon(confirmationIcon)}</span><div>${heading}${subject ? `<p>${escape(subject)}</p>` : ''}</div></header>` : heading}${content}</form>`;
  const form = dialog.querySelector('form');
  if (confirmationIcon) {
    dialog.classList.add('transaction-confirmation');
    if (form.querySelector('.option-confirm-delete')) dialog.classList.add('confirmation-danger');
    if (confirmationIcon === 'enter' || confirmationIcon === 'exit') dialog.classList.add('session-confirmation');
  }
  if (form.querySelector('.account-picker-options')) dialog.classList.add('account-picker-dialog');
  const accountDirectory = form.querySelector('select[data-search-select="directory"]');
  if (accountDirectory) dialog.classList.add('account-directory-dialog');
  const cancel = dialog.querySelector('[data-action="dismiss-option-dialog"]');
  const editorFields = form.querySelector('.option-editor-fields');
  const formState = () => JSON.stringify([...new FormData(form)]);
  const initialState = editorFields ? formState() : null;
  let saving = false;
  let discarding = false;
  const dismiss = async () => {
    if (saving || discarding) return;
    if (initialState !== null && initialState !== formState()) {
      discarding = true;
      const discard = await confirmTransaction({
        title: 'Discard employee changes?', message: 'Your unsaved changes will be lost.',
        label: 'Discard changes', glyph: 'close', destructive: true,
      }, cancel);
      discarding = false;
      if (!discard) return;
    }
    dialog.close();
  };
  cancel.addEventListener('click', dismiss);
  if (editorFields) {
    dialog.classList.add('option-editor-dialog');
    dialog.addEventListener('cancel', event => {
      event.preventDefault();
      void dismiss();
    });
    form.addEventListener('change', event => {
      const checklist = event.target.closest('.assignment-checklist');
      if (checklist && updateAssignmentCount(checklist)) {
        form.querySelector('#employee-branch-error').hidden = true;
        checklist.removeAttribute('aria-describedby');
      }
    });
  }
  const viewport = window.visualViewport;
  const renameFields = form.querySelector('.option-rename-fields');
  const nameInput = renameFields?.querySelector('input');
  if (alert && !renameFields) dialog.setAttribute('role', 'alertdialog');
  const description = form.querySelector('#option-dialog-description');
  if (description) {
    description.id = dialogId + '-description';
    description.classList.add('option-dialog-description');
    dialog.setAttribute('aria-describedby', description.id);
  }
  if (renameFields) dialog.classList.add('option-rename-dialog');
  const fit = () => {
    const height = viewport?.height || window.innerHeight;
    dialog.style.setProperty('--option-height', `${height}px`);
    dialog.style.setProperty('--option-center', `${(viewport?.offsetTop ?? 0) + height / 2}px`);
    if (accountDirectory) dialog.classList.toggle('account-directory-short', height < 360);
    if (editorFields) {
      dialog.classList.toggle('option-editor-short', height < 360);
      const focused = document.activeElement;
      if (dialog.open && editorFields.contains(focused)) {
        const field = focused.getBoundingClientRect();
        const visible = editorFields.getBoundingClientRect();
        if (field.bottom > visible.bottom - 6) editorFields.scrollTop += field.bottom - visible.bottom + 6;
        if (field.top < visible.top + 6) editorFields.scrollTop -= visible.top - field.top + 6;
      }
    }
    if (!renameFields) return;
    dialog.classList.toggle('option-rename-short', height < 320);
    if (!dialog.open || document.activeElement !== nameInput) return;
    // Reveal the field inside the dialog without scrolling the page behind it.
    const field = nameInput.getBoundingClientRect();
    const visible = renameFields.getBoundingClientRect();
    if (field.bottom > visible.bottom - 4) renameFields.scrollTop += field.bottom - visible.bottom + 4;
    else if (field.top < visible.top + 4) renameFields.scrollTop -= visible.top - field.top + 4;
  };
  dialog.addEventListener('focusin', fit);
  let savedValue;
  if (save) {
    const submit = form.querySelector('button[type="submit"]');
    const pendingMessage = pending ?? pendingLabel(submit.textContent);
    const status = document.createElement('p');
    status.className = 'dialog-operation-status';
    status.setAttribute('role', 'status');
    (submit.closest('.option-dialog-footer') ?? submit).before(status);
    const errorMessage = document.createElement('p');
    errorMessage.className = 'dialog-operation-error';
    errorMessage.setAttribute('role', 'alert');
    status.after(errorMessage);
    const updateAvailability = () => { submit.disabled = saving || Boolean(accountDirectory && !accountDirectory.value); };
    if (accountDirectory) {
      accountDirectory.addEventListener('change', updateAvailability);
      updateAvailability();
    }
    dialog.addEventListener('cancel', event => { if (saving) event.preventDefault(); });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (submit.disabled || saving || (validate && !validate(form))) return;
      saving = true;
      let restoreProgress;
      try {
        if (confirmation) {
          const details = typeof confirmation === 'function' ? confirmation(form) : confirmation;
          if (!await confirmTransaction(details, submit)) return;
        }
        submit.disabled = cancel.disabled = true;
        if (noticePopup?.parentNode === dialog) dismissNotice();
        errorMessage.textContent = '';
        status.textContent = pendingMessage;
        restoreProgress = showButtonProgress(submit, pendingMessage);
        savedValue = await save(form);
        dialog.close('saved');
      } catch (err) {
        errorMessage.textContent = err.message;
      } finally {
        restoreProgress?.();
        status.textContent = '';
        saving = cancel.disabled = false;
        updateAvailability();
      }
    });
  }
  return new Promise(resolve => {
    dialog.addEventListener('close', () => {
      if (noticePopup?.parentNode === dialog) dismissNotice();
      viewport?.removeEventListener('resize', fit);
      viewport?.removeEventListener('scroll', fit);
      window.removeEventListener('resize', fit);
      const action = dialog.returnValue;
      const value = save ? savedValue : form.elements.name?.value;
      dialog.remove();
      launcher?.focus({ preventScroll: true });
      resolve(action ? { action, value } : null);
    }, { once: true });
    document.body.append(dialog);
    enhanceSelects(dialog);
    fit();
    viewport?.addEventListener('resize', fit);
    viewport?.addEventListener('scroll', fit);
    window.addEventListener('resize', fit);
    dialog.showModal();
  });
}

function optionDialogFooter(action, label, glyph, destructive = false, focusCancel = true) {
  return `<div class="actions option-dialog-footer">
    ${button('dismiss-option-dialog', 'Cancel', 'secondary', 'close', focusCancel ? 'autofocus' : '')}
    <button class="button ${destructive ? 'option-confirm-delete' : 'primary'}" type="submit" value="${action}">${icon(glyph)}${label}</button>
  </div>`;
}

let confirmingTransaction = false;

async function confirmTransaction({ title, message, label, glyph = 'check', destructive = false, subject, pending }, launcher, save) {
  if (confirmingTransaction) return false;
  confirmingTransaction = true;
  try {
    return Boolean(await optionDialog(title,
      `<p id="option-dialog-description">${escape(message)}</p>${optionDialogFooter('confirm', label, glyph, destructive)}`,
      launcher, { compact: true, alert: true, save, confirmationIcon: glyph, subject, pending }));
  } finally {
    confirmingTransaction = false;
  }
}

function confirmOption(action, name, launcher, save, updatedName) {
  const { label, icon: glyph, message } = optionActions[action];
  const subject = updatedName === undefined ? `“${name}”` : `“${name}” to “${updatedName}”`;
  return optionDialog(`${label} this option?`, `<p id="option-dialog-description">
    <strong>${escape(subject)}</strong> ${message}</p>${optionDialogFooter(action, label, glyph, action === 'delete')}`, launcher,
    { save, compact: true, directoryOption: true, confirmationIcon: action === 'delete' ? 'trash' : glyph });
}

async function manageOption(target, option) {
  const kind = optionKind;
  let action = target.dataset.optionAction;
  if (!action) {
    const choices = ['rename', option.active ? 'deactivate' : 'activate'];
    if (kind !== 'department') choices.push('delete');
    const selected = await optionDialog(option.name, `<div class="option-sheet-actions directory-option-actions">${choices.map(key => {
      const { label, icon: glyph } = optionActions[key];
      return `<button class="button secondary ${key === 'delete' ? 'option-delete' : ''}" type="submit" value="${key}"><span class="option-action-icon">${icon(glyph)}</span>${label}${icon('next')}</button>`;
    }).join('')}</div><div class="actions option-dialog-footer">${button('dismiss-option-dialog', 'Cancel', 'secondary', 'close', 'autofocus')}</div>`, target, { sheet: true, compact: true, directoryOption: true });
    if (!selected) return;
    action = selected.action;
  }
  let newName;
  do {
    if (action === 'rename') {
      const input = await optionDialog(`Rename ${optionKinds[kind].toLowerCase()}`, `<div class="option-rename-fields">${field('rename-option-name', 'New name',
        `<input name="name" value="${escape(newName ?? option.name)}" maxlength="100" required autofocus pattern=".*\\S.*">`)}</div>
        ${optionDialogFooter('continue', 'Continue', 'next', false, false)}`, target, { compact: true, directoryOption: true });
      if (!input) return;
      newName = input.value.trim();
    }
    const result = await confirmOption(action, option.name, target,
      () => editRequestOption(kind, option.id, action, newName ?? null), newName);
    if (result) {
      adminDirectory = null;
      const row = target.closest('.option-entry');
      const nextRow = row.nextElementSibling ?? row.previousElementSibling;
      await openRequestOptions(`Option ${action === 'rename' ? 'renamed' : `${action}d`}.`, true,
        action === 'delete' ? nextRow?.dataset.id : option.id);
      return;
    }
  } while (action === 'rename');
}

async function openRequestOptions(message = '', focusTab = false, focusEntry = '') {
  const revision = ++routeRevision;
  clearTimeout(searchTimer);
  screen = 'options';
  const label = optionKinds[optionKind];
  const back = backButton('close-options', optionOrigin?.mode === 'admin' ? 'Back to users' : requestBackLabel(optionOrigin?.mode));
  const tabIcons = { branch: 'building', position: 'briefcase', area: 'pin', department: 'building' };
  const heading = `<div class="heading register-heading option-heading"><h1 tabindex="-1">Request options</h1>${back}</div>
    <div class="option-kinds" role="tablist" aria-label="Option categories">${Object.entries(optionKinds)
      .filter(([kind]) => !adminOption(kind) || person.superAdmin).map(([kind, title]) =>
      button('option-kind', title, 'option-tab', tabIcons[kind], `data-id="${kind}" id="option-tab-${kind}" role="tab"
        aria-controls="option-panel" aria-selected="${kind === optionKind}" tabindex="${kind === optionKind ? 0 : -1}"`)).join('')}</div>`;
  const scroll = message ? window.scrollY : 0;
  const panelAttrs = `id="option-panel" role="tabpanel" aria-labelledby="option-tab-${optionKind}"`;
  renderFrame(`${heading}<div ${panelAttrs}>${loadingPanel('Loading request options…', 2)}</div>`);
  if (focusTab) app.querySelector('[role="tab"][aria-selected="true"]')?.focus({ preventScroll: true });
  try {
    const options = await optionDirectory(optionKind);
    if (revision !== routeRevision) return;
    renderFrame(`${heading}<section ${panelAttrs} class="panel option-directory">
      <form id="add-directory-option" class="option-edit-row">
        ${field('new-directory-option', `New ${label.toLowerCase()}`, '<input name="name" maxlength="100" required>')}
        <button class="button primary" type="submit" data-mutation aria-label="Add ${label.toLowerCase()}" title="Add ${label.toLowerCase()}">${icon('plus')}<span class="option-add-label">Add</span></button>
      </form>
      ${options.length ? `<ul class="option-rows">${options.map(option => {
        const id = escape(option.id);
        const name = escape(option.name);
        return `<li class="option-entry" data-id="${id}" data-name="${name}" data-active="${option.active}">
          <span class="option-entry-icon option-entry-${optionKind}">${icon(tabIcons[optionKind])}</span>
          <div class="option-entry-heading"><strong>${name}</strong><span class="badge ${option.active ? 'approved' : 'option-inactive'}">${option.active ? 'Active' : 'Inactive'}</span></div>
          ${button('edit-option', '', 'secondary option-mobile-actions', 'more', `aria-label="Actions for ${name}" title="Actions for ${name}" aria-haspopup="dialog"`)}
          <div class="actions option-desktop-actions">${button('edit-option', 'Rename', 'secondary', 'edit', 'data-option-action="rename" aria-haspopup="dialog"')}
          ${button('edit-option', option.active ? 'Deactivate' : 'Activate', 'secondary',
            option.active ? 'archive' : 'check', `data-option-action="${option.active ? 'deactivate' : 'activate'}" aria-haspopup="dialog"`)}
            ${optionKind === 'department' ? '' : button('edit-option', 'Delete', 'secondary option-delete', 'trash',
            'data-option-action="delete" aria-haspopup="dialog"')}</div>
        </li>`;
      }).join('')}</ul>` : '<p class="empty">No options yet.</p>'}
    </section>`);
    popupNotice(message);
    window.scrollTo(0, scroll);
    const entry = focusEntry && [...app.querySelectorAll('.option-entry')].find(row => row.dataset.id === focusEntry);
    const launcher = entry && [...entry.querySelectorAll('button')].find(button => button.getClientRects().length);
    (launcher || app.querySelector(focusTab ? '[role="tab"][aria-selected="true"]' : 'h1'))?.focus({ preventScroll: true });
  } catch (err) {
    if (revision !== routeRevision) return;
    renderFrame(`${heading}<div ${panelAttrs}>${button('request-options', 'Try again', 'secondary', 'retry')}</div>`);
    popupNotice(err.message, true);
  }
}

async function loadRequestOptions(back, retry, render) {
  const revision = ++routeRevision;
  renderFrame(`${back}${loadingPanel('Getting branch and request options ready…')}`);
  window.scrollTo(0, 0);
  try {
    const options = await requestOptions();
    if (revision === routeRevision) render(options);
  } catch (err) {
    if (revision !== routeRevision) return;
    renderFrame(`${back}<div class="heading"><h1>Request options unavailable</h1></div>
      ${button(retry, 'Try again', 'secondary', 'retry')}`);
    popupNotice(err.message, true);
  }
}

let workforceTools;
async function loadWorkforceControls() {
  workforceTools ??= (await import('./workforce.js')).workforceControls({
    escape, icon, button, backButton, submitButton, field, assignmentChecklist, optionDialog, optionDialogFooter,
    write: workforceWrite, saveAgencyAccount,
  });
  return workforceTools;
}

async function loadRequestStaffing(id, revision = routeRevision) {
  if (!canAccessEmployees()) return;
  const region = document.getElementById('request-staffing');
  if (!region) return;
  if (detail?.row.status === 'approved') region.innerHTML = progress('Loading assigned employees…');
  try {
    const [next, workforce] = await Promise.all([workforceView('request', id), loadWorkforceControls()]);
    if (revision !== routeRevision || !region.isConnected) return;
    workforceRequest = next;
    region.innerHTML = workforce.staffing(next, true);
  } catch (error) {
    if (revision === routeRevision && region.isConnected && detail?.row.status === 'approved') {
      region.innerHTML = `<p class="muted">Staffing details could not be loaded. ${button('workforce-retry','Try again','secondary','retry')}</p>`;
    }
  }
}

async function openWorkforce(requestId = '', message = '', { searchFocus = false, employeeId, pageFocus, direction } = {}) {
  clearTimeout(searchTimer);
  const revision = ++routeRevision;
  screen = requestId ? 'workforce-request' : 'workforce';
  if (!canAccessEmployees()) {
    if (person.agency && canManageAgencyUsers()) return openAgencyUsers();
    if (!person.agency) return goList();
    renderFrame('<div class="heading"><h1 tabindex="-1">Employees access unavailable</h1></div>'
      + '<p class="panel panel-content">Contact your PRF administrator if you need employee access.</p>');
    app.querySelector('h1')?.focus({ preventScroll: true });
    return;
  }
  if (!workforceData || requestId || !app.querySelector('#workforce-search')) {
    renderFrame(loadingPanel(requestId ? 'Loading staffing for this request…' : 'Loading employees and staffing…', 2));
  } else if (!app.querySelector('#workforce-search + .operation-progress')) {
    app.querySelector('#workforce-search').insertAdjacentHTML('afterend', progress('Updating employees and staffing…'));
  }
  try {
    const [data, workforce] = await Promise.all([
      requestId ? workforceView('request', requestId)
        : workforcePage(workforceSearch, employeePage * directoryPageSize, staffingPage * directoryPageSize, directoryPageSize),
      loadWorkforceControls(),
    ]);
    if (revision !== routeRevision) return;
    if (requestId) workforceRequest = data;
    else {
      const lastEmployeePage = Math.max(0, Math.ceil(data.employee_total / directoryPageSize) - 1);
      const lastStaffingPage = Math.max(0, Math.ceil(data.request_total / directoryPageSize) - 1);
      if (employeePage > lastEmployeePage || staffingPage > lastStaffingPage) {
        employeePage = Math.min(employeePage, lastEmployeePage);
        staffingPage = Math.min(staffingPage, lastStaffingPage);
        return openWorkforce('', message, { searchFocus, employeeId, pageFocus, direction });
      }
      workforceData = data;
      workforceRequest = null;
    }
    renderFrame(`<div class="workforce-stack">${requestId ? workforce.staffing(data) : workforce.workspace(data, workforceSearch, person.superAdmin, {
      employeeOffset: employeePage * directoryPageSize,
      employees: directoryPagination('employees', employeePage, data.employees.length, data.employee_total, 'Employee directory pagination'),
      staffing: directoryPagination('staffing', staffingPage, data.requests.length, data.request_total, 'Staffing queue pagination'),
    })}</div>`);
    const target = pageFocus
      ? app.querySelector(`[data-action="directory-page"][data-id="${pageFocus}"][data-direction="${direction}"]:not(:disabled)`)
      : searchFocus ? app.querySelector('#workforce-search-field')
      : employeeId ? [...app.querySelectorAll('[data-action="workforce-employee-actions"]')].find(button => button.dataset.id === employeeId) : null;
    (target ?? app.querySelector('h1'))?.focus({ preventScroll: true });
    popupNotice(message);
  } catch (error) {
    if (revision !== routeRevision) return;
    renderFrame(`<h1>Employees</h1><p class="empty">Could not load workforce records.</p>${button('workforce','Try again','secondary','retry')}`);
    popupNotice(error.message,true);
  }
}

let agencyAccountOrigin = false;
async function openAgencyUsers({ focusTab = false, savedId, message = '' } = {}) {
  if (!canManageAgencyUsers() && !canManageScpaUsers()) return;
  clearTimeout(searchTimer);
  const revision = ++routeRevision;
  screen = 'agency-users';
  renderFrame(`<div class="heading register-heading users-heading"><h1 tabindex="-1">Users</h1></div>${usersTabs('agency')}
    <div ${usersPanelAttrs('agency')} data-agency-users>${loadingPanel('Loading agency users…', 2)}</div>`);
  const heading = app.querySelector('h1');
  const panel = app.querySelector('[data-agency-users]');
  (focusTab ? document.getElementById('users-tab-agency') : heading)?.focus({ preventScroll: true });
  if (savedId === undefined) window.scrollTo(0, 0);
  try {
    userPageController?.abort();
    const controller = userPageController = new AbortController();
    const [directory, workforce] = await Promise.all([
      userPage('agency', agencySearch, '', agencyUserPage * directoryPageSize, directoryPageSize, controller.signal),
      loadWorkforceControls(),
    ]);
    if (controller.signal.aborted || revision !== routeRevision) return;
    if (!directory.accounts.length && agencyUserPage > 0) {
      agencyUserPage = Math.max(0, Math.ceil(directory.total / directoryPageSize) - 1);
      return openAgencyUsers({ focusTab, savedId, message });
    }
    const accounts = directory.accounts.map(account => ({ ...account, branches: account.branch_ids }));
    agencyAccountsDirectory = { branches: directory.branches, accounts: accounts.filter(account => !account.requester) };
    panel.innerHTML = `<form id="agency-user-search" class="panel panel-content agency-search-form"><label class="field">Search agency users<input type="search" name="term" maxlength="100" value="${escape(agencySearch)}"></label><button type="submit" class="button secondary">${icon('search')}Search</button></form>` + workforce.accounts({ ...agencyAccountsDirectory, accounts }, {
      addAgencyAccount: canManageAgencyUsers(), addRequester: person.superAdmin,
      pagination: directoryPagination('agency', agencyUserPage, accounts.length, directory.total, 'Agency users pagination'),
    });
    if (savedId !== undefined) [...panel.querySelectorAll('[data-action="workforce-account"]')]
      .find(item => item.dataset.id === savedId)?.focus({ preventScroll: true });
    popupNotice(message);
  } catch (error) {
    if (revision !== routeRevision) return;
    panel.innerHTML = `<p class="empty">Agency users could not be loaded.</p>${button('admin', 'Try again','secondary','retry')}`;
    popupNotice(error.message, true);
  }
}

async function handleWorkforceAction(target) {
  const { action, id } = target.dataset;
  try {
    const workforce = await loadWorkforceControls();
    if (action === 'workforce') {
      workforceSearch = '';
      employeePage = staffingPage = 0;
      await openWorkforce();
    } else if (action === 'workforce-clear-search') {
      workforceSearch = '';
      employeePage = staffingPage = 0;
      await openWorkforce('', '', { searchFocus: true });
    } else if (action === 'workforce-request') await openWorkforce(id);
    else if (action === 'workforce-retry') await loadRequestStaffing(detail.row.id);
    else if (action === 'employee-history') await workforce.history(id,target);
    else if (action === 'workforce-permissions' && person.superAdmin) {
      const saved = await workforce.edit(target, { admin: true });
      if (!saved) return;
      const previouslyAllowed = canAccessEmployees();
      const profile = await context();
      person.canAccessEmployees = profile?.canAccessEmployees ?? false;
      if (previouslyAllowed !== canAccessEmployees()) await openAdmin('', 'Employee access saved.');
      else popupNotice('Employee access saved.');
    } else if (action === 'workforce-account') {
      if (screen !== 'agency-users' || !canManageAgencyUsers() || !agencyAccountsDirectory) return;
      const saved = await workforce.edit(target,{ data:agencyAccountsDirectory, admin:person.superAdmin });
      if (saved) await openAgencyUsers({ savedId:id, message:'Agency account saved.' });
    } else {
      const saved = await workforce.edit(target,{ data: workforceData, staffing: workforceRequest, admin: person.superAdmin });
      if (!saved) return;
      if (screen === 'detail') {
        await loadRequestStaffing(detail.row.id);
        popupNotice('Staffing change saved.');
      } else if (screen === 'workforce-request') await openWorkforce(workforceRequest.request.id,'Staffing change saved.');
      else await openWorkforce('', 'Changes saved.', { employeeId: id });
    }
  } catch (error) {
    popupNotice(error.message,true);
  }
}

// Drop cached records and in-flight results before applying another account's access.
async function restartAccountView() {
  app.setAttribute('aria-busy', 'true');
  app.innerHTML = loadingPanel('Opening account workspace…');
  ++routeRevision;
  ++listRevision;
  clearTimeout(searchTimer);
  resetApprovalCount();
  listMemory.clear();
  requestListReturn = profileReturn = optionOrigin = null;
  detail = edit = draft = null;
  result = pendingId = null;
  requestEditorOptions = {};
  person = accountUser = authenticatedUserId = null;
  screen = 'loading';
  if (!printPreview.hidden) {
    printPreview.hidden = true;
    printPreview.querySelector('#print-root').replaceChildren();
    printReturn = null;
    app.hidden = false;
  }
  fromDrafts = requestDirty = adminDirty = agencyAccountOrigin = false;
  managedAccounts = [];
  adminDirectory = workforceData = workforceRequest = agencyAccountsDirectory = null;
  adminSearch = adminRole = adminLauncher = workforceSearch = agencySearch = '';
  clientUserPage = agencyUserPage = employeePage = staffingPage = 0;
  adminListPosition = 0;
  setProfilePhoto(null);
  await start();
}

async function openAccountView(trigger) {
  const menu = trigger.closest('.account-menu');
  const launcher = menu?.querySelector('summary') ?? trigger;
  if (menu) menu.open = false;
  const choices = await accountViewChoices();
  if (!choices.length) return popupNotice('No active accounts are available.');
  const selected = await optionDialog('Use another account', `
    <p id="option-dialog-description">Starts in Read mode and ends after 15 minutes.</p>
    <select name="target" aria-label="Search accounts" data-search-select="directory" required>
      <option value="">Search by name, email, or role</option>${choices.map(account => {
        const name = account.name || account.email;
        const role = viewedRoleName(account.role);
        const email = account.name ? account.email : '';
        return `<option value="${escape(account.id)}" data-title="${escape(name)}" data-role="${escape(role)}"
          data-email="${escape(email)}">${escape([name, role, email].filter(Boolean).join(' · '))}</option>`;
      }).join('')}
    </select>
    ${optionDialogFooter('open', 'Open in Read mode', 'open')}`, launcher, {
    alert: false,
    save: form => accountViewCommand(supabase, config, { action: 'start', target: form.elements.target.value }),
  });
  if (!selected) return;
  setAccountView(selected.value);
  clearTimeout(accountViewTimer);
  accountViewTimer = setTimeout(() => {
    const mode = app.querySelector('[data-action="account-view-mode"]');
    if (mode) mode.disabled = true;
    popupNotice('Account view expired. Exit account view to return to Super Admin.', true);
  }, Math.max(0, Date.parse(selected.value.expiresAt) - Date.now()));
  await restartAccountView();
}

async function switchAccountViewMode(trigger) {
  const session = currentAccountView();
  if (!session) return;
  const mode = session.mode === 'read' ? 'edit' : 'read';
  const confirmed = await confirmTransaction({
    title: mode === 'edit' ? 'Switch to Edit mode?' : 'Switch to Read mode?',
    message: mode === 'edit' ? 'Actions will update live records under this account and will be audited.'
      : 'This will discard unsaved changes and make this account view read-only.',
    label: mode === 'edit' ? 'Enable Edit mode' : 'Enable Read mode',
  }, trigger, () => accountViewCommand(supabase, config, { action: 'mode', id: session.id, mode }));
  if (!confirmed) return;
  setAccountView({ ...session, mode });
  await restartAccountView();
}

async function stopAccountView(trigger) {
  const session = currentAccountView();
  if (!session) return;
  const confirmed = await confirmTransaction({
    title: 'Exit account view?', message: 'Return to your Super Admin account. Unsaved changes will be discarded.',
    label: 'Exit account view',
  }, trigger, () => accountViewCommand(supabase, config, { action: 'stop', id: session.id }));
  if (!confirmed) return;
  clearTimeout(accountViewTimer);
  setAccountView(null);
  await restartAccountView();
}

async function start() {
  if (supabase) {
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session) {
      authenticatedUserId = null;
      renderLogin(error?.message);
      return;
    }
    authenticatedUserId = data.session.user.id;
  }
  try {
    const viewedAccount = currentAccountView()?.account;
    const [profile, signedIn] = await Promise.all([
      context(), supabase && !viewedAccount ? supabase.auth.getUser().then(({ data }) => data.user) : null,
    ]);
    const user = viewedAccount ?? signedIn;
    accountUser = user;
    const superAdmin = !viewedAccount && Boolean(user?.email_confirmed_at && user.app_metadata.prf_super_admin === true);
    person = superAdmin ? { id: user.id, name: adminDisplayName(), superAdmin, canAccessEmployees: profile?.canAccessEmployees }
      : profile && !profile.adminOnly ? { ...profile } : null;
    if (person?.agency && user?.user_metadata?.prf_display_name) person.name = user.user_metadata.prf_display_name;
    if (!person) return renderLogin('', true);
    if (user) void loadOwnPhoto(user.id).then(photo => {
      if (photo && accountUser?.id === user.id && !avatarUrl) setProfilePhoto(photo);
    }).catch(() => { /* Initials stay visible if the photo cannot be loaded. */ });
    if (person.superAdmin) return openAdmin();
    const id = new URL(location.href).searchParams.get('request');
    if (id && !currentAccountView() && /^[0-9a-f-]{36}$/i.test(id)) {
      void refreshApprovalCount();
      await openRecord(id, 'requests');
    } else if (ux.landing === 'requests' && showMyRequests()) await goList('requests');
    else if (ux.landing === 'transactions' && person.approver && !person.agency) await goList('transactions');
    else if (person.approver && !person.agency) await openApproverWorkspace();
    else await goList();
  } catch (err) {
    renderLogin(err.message, true);
  }
}

function updateAssignmentCount(checklist) {
  const count = checklist.querySelectorAll('input:checked').length;
  checklist.parentElement.querySelector('[data-assignment-count]').textContent = `${count} selected`;
  return count;
}

app.addEventListener('change', async e => {
  const target = e.target;
  if (target.form?.id === 'request-form') { requestDirty = true; scheduleDraftSave(target.form); }
  const checklist = target.closest('.assignment-checklist');
  if (checklist) {
    updateAssignmentCount(checklist);
    if (target.form?.id === 'admin-form' && ['branch_ids', 'officer_ids'].includes(target.name)) updateCoordinatorProfile(target.form);
  } else if (target.form?.id === 'prf-record-filter' && target.name === 'period') {
    document.getElementById('prf-period-field').innerHTML = prfPeriodField(target.value);
  } else if (target.name === 'prf-record') {
    const count = app.querySelectorAll('input[name="prf-record"]:checked').length;
    document.getElementById('prf-selection-count').textContent = `${count} selected`;
    app.querySelector('[data-action="delete-prf-selected"]').disabled = count === 0;
  } else if (target.id === 'demo-role') {
    listMemory.clear();
    setDemoRole(target.value);
    person = await context();
    screen = 'loading';
    resetApprovalCount();
    if (person.approver) await openApproverWorkspace();
    else await goList();
  } else if (target.id === 'request-sort' && Object.hasOwn(requestSorts, target.value)) {
    requestSort = target.value;
    page = 0;
    clearTimeout(searchTimer);
    await refreshList({ loading:'Sorting requests…' });
  } else if (target.id === 'filter' || target.id === 'inbox-status') {
    if (target.id === 'filter') filter = target.value;
    else inboxStatus = target.value;
    page = 0;
    clearTimeout(searchTimer);
    await refreshList({ loading:'Applying request filters…' });
  } else if (target.id === 'user-role-filter') {
    adminRole = target.value;
    clientUserPage = 0;
    clearTimeout(searchTimer);
    await refreshClientUsers();
  } else if (target.id === 'rows-per-page' && pageSizes.includes(Number(target.value))) {
    rowsPerPage = Number(target.value);
    saveViewPreference('prf-rows-per-page', String(rowsPerPage));
    page = 0;
    clearTimeout(searchTimer);
    await refreshList();
  } else if (target.form?.id === 'profile-photo') {
    target.form.querySelector('output').textContent = target.files[0]?.name ?? '';
  } else if (['service', 'assignment', 'requisition'].includes(target.name)) {
    conditionalFields();
  } else if (target.name === 'needed' && target.form?.id === 'request-form') {
    target.form.elements.needed_to.min = target.value;
  } else if (['branch', 'department_id'].includes(target.name) && target.form?.id === 'request-form') {
    updateRequestRouting(target.form, target.name === 'branch' ? '' : target.value);
  } else if (target.name === 'role' && target.form?.id === 'admin-form') {
    for (const permission of target.form.querySelectorAll('[data-approver-permission]')) permission.hidden = !['supervisor','hrd'].includes(target.value);
    updateCoordinatorProfile(target.form);
  } else if (target.name === 'decision') {
    const note = target.form.elements.note;
    const proceed = target.form.querySelector('[type="submit"]');
    const [label, glyph] = reviewActions[target.value] ?? ['Continue', 'next'];
    proceed.innerHTML = `${icon(glyph)}${label}`;
    target.form.dataset.decision = target.value;
    const help = document.getElementById('decision-help');
    note.required = Boolean(target.value && target.value !== 'approve');
    help.textContent = target.value === 'override'
      ? `Enter the reason for skipping ${skippedApproval(detail.row, person.id)} approval.`
      : target.value === 'approve_skip_supervisor' ? 'Enter the reason for sending this request directly to HRD.'
      : target.value === 'approve' ? 'Comments are optional for approval.'
      : canDecide(detail.row, person.id) ? 'Enter a reason when returning or disapproving the request.' : '';
    help.hidden = !help.textContent;
  }
});
let autosaveTimer;
function scheduleDraftSave(form) {
  clearTimeout(autosaveTimer);
  if (ux.autosave !== 'on' || edit || !canStartRequest() || currentAccountView()) return;
  const id = pendingId, owner = person, revision = routeRevision;
  autosaveTimer = setTimeout(async () => {
    if (ux.autosave !== 'on' || !form.isConnected || screen !== 'new' || person !== owner || revision !== routeRevision || id !== pendingId || !requestDirty || busy || document.querySelector('dialog[open]')) return;
    const feedback = form.querySelector('.draft-feedback');
    const snapshot = JSON.stringify(requestFormValues(new FormData(form), form));
    markBusy(true);
    feedback.textContent = 'Saving draft…';
    try {
      const saved = await saveDraft({ id, form: JSON.parse(snapshot), version: draft?.version });
      if (!form.isConnected || person !== owner || id !== pendingId) return;
      draft = saved;
      requestDirty = JSON.stringify(requestFormValues(new FormData(form), form)) !== snapshot;
      feedback.textContent = requestDirty ? 'Changes pending' : 'Private draft saved';
    } catch {
      feedback.textContent = 'Autosave failed. Save draft manually.';
    } finally {
      markBusy(false);
      if (form.isConnected && requestDirty && feedback.textContent === 'Changes pending') scheduleDraftSave(form);
    }
  }, 1800);
}

app.addEventListener('submit', e => {
  if (e.target.id !== 'agency-user-search') return;
  e.preventDefault();
  if (!busy && (canManageAgencyUsers() || canManageScpaUsers())) {
    agencySearch = e.target.elements.term.value.trim(); agencyUserPage=0; void openAgencyUsers();
  }
});
app.addEventListener('input', e => {
  if (e.target.form?.id === 'request-form' && !e.target.matches('.search-select input')) {
    requestDirty = true;
    scheduleDraftSave(e.target.form);
    if (e.target.name === 'assignment_remarks') updateAssignmentRemarkPreview(e.target);
  }
  if (e.target.name === 'headcount' && e.target.form?.id === 'request-form' && !e.isComposing) {
    const value = e.target.value.normalize('NFKC').trim()
      .replace(/[٠-٩۰-۹]/g, digit => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(digit) % 10))
      .replace(/^0+(?=\d)/, '');
    if (value !== e.target.value) e.target.value = value;
  }
  if (e.target.form?.id.match(/^(admin-form|employee-branches-form)/) && !e.target.matches('.search-select input')) adminDirty = true;
  if (e.target.id === 'user-search') {
    adminSearch = e.target.value;
    clientUserPage = 0;
    userPageController?.abort();
    clearTimeout(searchTimer);
    searchTimer = setTimeout(refreshClientUsers, 220);
    return;
  }
  if (e.target.id !== 'search') return;
  search = e.target.value.trim();
  listController?.abort();
  page = 0;
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => refreshList({ loading:'Searching requests…' }), 220);
});
document.addEventListener('keydown', e => {
  if (e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey
    && person && !busy && printPreview.hidden && !document.querySelector('dialog[open]')
    && !e.target.matches('input,textarea,select,[contenteditable]')) {
    const trigger = app.querySelector('[data-action="workspace-finder"]');
    if (trigger) { e.preventDefault(); trigger.click(); }
  }
});
app.addEventListener('keydown', e => {
  if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.target.matches('input,textarea,select,[contenteditable],button,summary,[role="combobox"]') && !document.querySelector('dialog[open]')) {
    const searchField = app.querySelector('#search, #user-search');
    if (searchField) { e.preventDefault(); searchField.focus(); }
  }
  if (e.key === 'Escape') {
    const tools = e.target.closest(openAnchoredMenus);
    if (tools) {
      tools.open = false;
      tools.querySelector('summary').focus();
      e.preventDefault();
      return;
    }
  }
  if (e.target.matches('[role="tab"]') && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
    const tabs = [...e.target.parentElement.querySelectorAll('[role="tab"]')];
    const index = tabs.indexOf(e.target);
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1
      : (index + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    e.preventDefault();
    tabs[next].click();
    return;
  }
  if (e.key !== 'Enter' || e.isComposing || !e.target.matches('.option-editor input')) return;
  e.preventDefault();
  e.target.closest('.option-editor').querySelector('button').click();
});
app.addEventListener('click', async e => {
  const target = e.target.closest('button[data-action]')
    ?? (window.getSelection()?.isCollapsed ? e.target.closest('.request-row')?.querySelector('[data-action="record"]') : null);
  if (!target || busy) return;
  const { action, id } = target.dataset;
  const menu = target.closest('.workspace-menu');
  const launcher = menu?.querySelector('summary') ?? (document.activeElement === floatingBackButton ? floatingBackButton : target);
  if (menu) {
    menu.open = false;
    launcher.focus({ preventScroll:true });
  }
  const review = screen === 'detail' ? document.getElementById('decision-form') : null;
  const hasReviewChanges = review && (review.elements.decision.value || review.elements.note.value);
  const hasRequestChanges = (screen === 'new' && requestDirty) || hasReviewChanges;
  if (hasRequestChanges && [...requestScreens, 'back', 'admin', 'profile', 'revise', 'workforce', 'drafts', 'split-record', 'notification-destination'].includes(action)) {
    const title = hasReviewChanges ? 'Discard review changes?' : 'Discard request changes?';
    const discard = await confirmTransaction({ title, message:'Your unsaved changes will be lost.',
      label:'Discard changes', glyph:'close', destructive:true }, launcher);
    if (!discard) return;
  }
  const leavingProfile = screen === 'profile' && [...requestScreens, 'close-profile', 'admin', 'signout', 'workforce', 'notification-destination'].includes(action);
  const profileChanged = leavingProfile && (
    document.getElementById('profile-name').elements.display_name.value !== person.name ||
    document.getElementById('profile-photo').elements.photo.files.length ||
    [...app.querySelectorAll('#profile-password input')].some(input => input.value)
  );
  if (action !== 'signout' && (profileChanged || (adminDirty && [...requestScreens, 'admin', 'profile', 'workforce'].includes(action)))) {
    const discard = await confirmTransaction({ title:'Discard account changes?', message:'Your unsaved changes will be lost.',
      label:'Discard changes', glyph:'close', destructive:true }, launcher);
    if (!discard) return;
    adminDirty = false;
  }
  if (requestScreens.includes(screen)) rememberList();
  if (action === 'workforce' || action === 'employee-history' || action.startsWith('workforce-')) {
    await handleWorkforceAction(target);
  } else if (action === 'account-picker') {
    await openAccountPicker(target);
  } else if (action === 'review-section' || action === 'timeline-section') {
    const id = action === 'review-section' ? 'request-review-heading' : 'request-timeline-heading';
    const heading = document.getElementById(id);
    heading?.closest('section').scrollIntoView({ block: 'start' });
    heading?.focus({ preventScroll: true });
  } else if (action === 'choose-decision' && review) {
    const select = review.elements.decision;
    if (![...select.options].some(option => option.value === id)) return;
    select.value = id;
    select.dispatchEvent(new Event('change', { bubbles: true }));
    review.requestSubmit();
  } else if (action === 'request-list-choice') {
    const { select:selectId, value } = target.dataset;
    const select = document.getElementById(selectId);
    if (!select || select.value === value || ![...select.options].some(option => option.value === value)) return;
    select.value = value;
    syncTapSelect(select);
    select.dispatchEvent(new Event('change', { bubbles:true }));
  } else if (action === 'notification-destination' && person.approver) {
    if (id === 'transactions' && person.role === 'employee') await goList('transactions', false, null, { mode:'transactions', filter:'tagged', scroll:0 });
    else if (id === 'inbox') await goList('inbox', false, null, { mode:'inbox', scroll:0 });
  } else if (['account-view-start', 'account-view-mode', 'account-view-stop'].includes(action)) {
    try {
      if (action === 'account-view-start' && person.superAdmin) await openAccountView(target);
      else if (action === 'account-view-mode') await switchAccountViewMode(target);
      else if (action === 'account-view-stop') await stopAccountView(target);
    } catch (error) { popupNotice(error.message, true); }
  } else if (action === 'push-settings') {
    await openPushSettings(target);
  } else if (action === 'request-insights') {
    const menu = target.closest('.account-menu');
    if (menu) menu.open = false;
    await openRequestInsights(menu?.querySelector('summary') ?? target);
  } else if (action === 'workspace-finder') {
    await openWorkspaceFinder(target);
  } else if (action === 'settings') {
    await openSettings(target);
  } else if (action === 'profile' && accountUser && !currentAccountView()) {
    if (screen === 'profile') {
      const menu = target.closest('.account-menu');
      menu.open = false;
      menu.querySelector('summary').focus();
      return;
    }
    profileReturn = { mode: screen, id: detail?.row.id, page, filter, inboxStatus, search, sort: requestSort, scroll: window.scrollY };
    openProfile();
  } else if (action === 'close-profile') {
    const previous = profileReturn;
    const revision = routeRevision + 1;
    profileReturn = null;
    if (previous?.mode === 'detail') await openRecord(previous.id);
    else if (previous?.mode === 'options') await openRequestOptions();
    else if (previous?.mode === 'workforce-request') await openWorkforce(workforceRequest?.request.id);
    else if (previous?.mode === 'agency-users') await openAgencyUsers();
    else if (previous?.mode === 'workforce') await openWorkforce();
    else if (previous?.mode === 'admin' || person.superAdmin) await openAdmin();
    else {
      requestListReturn = previous;
      await goList(requestScreens.includes(previous?.mode) ? previous.mode : 'requests', true);
    }
    if (revision === routeRevision) {
      window.scrollTo(0, previous?.scroll ?? 0);
      app.querySelector('.account-menu summary')?.focus({ preventScroll: true });
    }
  } else if (action === 'add-request-option') {
    await saveRequestOption(target);
  } else if (action === 'users-tab' && canManageScpaUsers()) {
    if (id === 'agency' && screen !== 'agency-users') { agencyUserPage = 0; await openAgencyUsers({ focusTab:true }); }
    else if (id === 'scpa' && screen !== 'admin') await openAdmin('', '', true);
  } else if (action === 'admin' && (person?.superAdmin || person?.canManageOptions || canManageAgencyUsers())) {
    if (person.agency || screen === 'agency-users') await openAgencyUsers();
    else {
      if (!person.superAdmin && person.canManageScpaUsers) adminDirectory = null;
      await openAdmin();
    }
  } else if ((action === 'request-options' && (person?.superAdmin || person?.canManageOptions))
      || (action === 'new-branch' && person?.superAdmin)) {
    if (screen !== 'options') {
      optionOrigin = { mode: screen, page, filter, inboxStatus, search, sort: requestSort, scroll: window.scrollY };
      optionKind = person.superAdmin ? 'branch' : 'position';
      if (screen === 'admin') {
        adminListPosition = window.scrollY;
        adminLauncher = action;
      }
    }
    await openRequestOptions();
  } else if (action === 'option-kind' && Object.hasOwn(optionKinds, id) && (!adminOption(id) || person.superAdmin)) {
    optionKind = id;
    await openRequestOptions('', true);
  } else if (action === 'close-options') {
    const previous = optionOrigin;
    optionOrigin = null;
    if (previous?.mode === 'admin') await openAdmin();
    else {
      requestListReturn = previous;
      await goList(requestScreens.includes(previous?.mode) ? previous.mode : 'requests', true);
    }
  } else if (action === 'edit-option') {
    const row = target.closest('.option-entry').dataset;
    await manageOption(target, { id: row.id, name: row.name, active: row.active === 'true' });
  } else if (action === 'new-agency-requester' && person.superAdmin) {
    agencyAccountOrigin = true;
    await openAdmin('new-agency-requester');
  } else if (action === 'new-user' && canManageScpaUsers()) {
    adminListPosition = window.scrollY;
    adminLauncher = 'new-user';
    adminDirectory = null;
    await openAdmin('new');
  } else if (action === 'manage-prf-records' && person?.superAdmin) {
    adminListPosition = window.scrollY;
    adminLauncher = 'manage-prf-records';
    await openPrfRecords();
  } else if (action === 'approver-request-settings' && person?.superAdmin) {
    try {
      target.disabled = true;
      const settings = await approverRequestSettings();
      if (!target.isConnected) return;
      target.disabled = false;
      const saved = await optionDialog('Request permissions',
        `<p id="option-dialog-description">Allow each approver role to create and submit their own PRFs.</p>
        ${[['supervisor', 'Allow Supervisors to submit requests'], ['hrd', 'Allow HRD to submit requests']].map(([role, label]) =>
          `<label class="branch-check setting-switch"><input type="checkbox" role="switch" name="${role}" ${settings[role + '_can_request'] ? 'checked' : ''}>${label}</label>`).join('')}
        ${optionDialogFooter('save', 'Save settings', 'check')}`, target, {
          alert: false,
          confirmation: { title: 'Save request permissions?', message: 'These permissions apply to all accounts in the selected roles.', label: 'Save settings' },
          save: form => saveApproverRequestSettings(form.elements.supervisor.checked, form.elements.hrd.checked),
        });
      if (saved) {
        popupNotice('Request permissions saved.');
      }
    } catch (error) {
      popupNotice(error.message, true);
    } finally {
      target.disabled = false;
    }
  } else if (action === 'date-needed-settings' && person?.superAdmin) {
    try {
      target.disabled = true;
      const enabled = await dateNeededSettings();
      if (!target.isConnected) return;
      target.disabled = false;
      const saved = await optionDialog('Date needed format',
        `<p id="option-dialog-description">Choose how users enter dates on new requests. Existing requests and drafts keep their format.</p>
        ${field('date-needed-format', 'Format', `<select name="date_format">
          <option value="range"${enabled ? '' : ' selected'}>From and optional To</option>
          <option value="text"${enabled ? ' selected' : ''}>Free text</option>
        </select>`)}
        ${optionDialogFooter('save', 'Save settings', 'check')}`, target, {
          alert: false,
          confirmation: { title: 'Save Date needed format?', message: 'This format will apply to new requests.', label: 'Save settings' },
          save: form => saveDateNeededSettings(form.elements.date_format.value === 'text'),
        });
      if (saved) popupNotice('Date needed format saved.');
    } catch (error) {
      popupNotice(error.message, true);
    } finally {
      target.disabled = false;
    }
  } else if (action === 'print-settings' && person?.superAdmin) {
    try {
      target.disabled = true;
      const { templates: enabled, show_status_watermark: watermark, show_logo: showLogo = false } = await printSettings();
      if (!target.isConnected) return;
      target.disabled = false;
      const saved = await optionDialog('Print templates', `<p id="option-dialog-description">Enable one layout for everyone, or enable both so users can choose in Print/Export PRF.</p>
        <fieldset class="print-template-settings" aria-label="Available layouts">${Object.entries(printTemplateLabels).map(([template, label]) =>
          `<label class="branch-check"><input type="checkbox" name="template" value="${template}" ${enabled.includes(template) ? 'checked' : ''}>${label}</label>`).join('')}</fieldset>
        <label class="branch-check setting-switch"><input type="checkbox" role="switch" name="logo" ${showLogo ? 'checked' : ''}>Show CLIENT wordmark</label>
        <label class="branch-check setting-switch"><input type="checkbox" role="switch" name="watermark" ${watermark ? 'checked' : ''}>Show status watermark</label>
        ${optionDialogFooter('save', 'Save settings', 'check')}`, target, { alert: false, confirmation: form => {
        if (!form.querySelector('input[name="template"]:checked')) throw new Error('Enable at least one print template.');
        return { title: 'Save print settings?', message: 'The selected layouts, wordmark, and watermark settings will apply to everyone.', label: 'Save settings' };
      }, save: form => savePrintSettings(new FormData(form).getAll('template'), form.elements.watermark.checked, form.elements.logo.checked) });
      if (saved) popupNotice('Print settings saved.');
    } catch (error) {
      popupNotice(error.message, true);
    } finally {
      target.disabled = false;
    }
  } else if (['prf-record-previous', 'prf-record-next'].includes(action) && person?.superAdmin && prfRecordReview) {
    const { period, value, offset } = prfRecordReview;
    await openPrfRecords(period, value, Math.max(0, offset + (action === 'prf-record-next' ? 25 : -25)));
  } else if (['delete-prf-selected', 'delete-prf-period'].includes(action) && person?.superAdmin) {
    await deletePrfRecords(target, action === 'delete-prf-period');
  } else if (action === 'delete-user' && person?.superAdmin) {
    const account = managedAccounts.find(candidate => candidate.id === id);
    if (!account || account.superAdmin) return;
    const confirmed = await optionDialog('Permanently delete this account?', `<p id="option-dialog-description">
      <strong>${escape(account.email || account.name)}</strong> will lose sign-in and branch access. This can’t be undone.</p>
      ${optionDialogFooter('delete', 'Delete account', 'trash', true)}`, target,
      { confirmationIcon:'trash', save: () => adminAccounts({ action: 'delete', account_id: id }) });
    if (confirmed) {
      adminDirectory = null;
      adminDirty = false;
      adminLauncher = '';
      await openAdmin('', 'Account deleted.');
    }
  } else if (action === 'manage-user' && (person?.superAdmin || person?.canManageOptions)) {
    agencyAccountOrigin = screen === 'agency-users';
    adminListPosition = window.scrollY;
    adminLauncher = id;
    adminDirectory = null;
    await openAdmin(id);
  } else if (requestScreens.includes(action)) {
    if (person && !person.superAdmin && (action === 'requests' || (person.agency ? action === 'inbox' : person.approver))) {
      await goList(action);
    }
  } else if (action === 'retry-user-page') {
    await refreshClientUsers();
  } else if (action === 'directory-page') {
    const direction = Number(target.dataset.direction);
    if (id === 'client') {
      clientUserPage += direction;
      await refreshClientUsers();
      const next = app.querySelector(`[data-action="directory-page"][data-id="client"][data-direction="${direction}"]:not(:disabled)`);
      (next ?? app.querySelector('#user-count'))?.focus({ preventScroll: true });
    } else if (id === 'agency') {
      agencyUserPage += direction;
      await openAgencyUsers();
    } else if (id === 'employees' || id === 'staffing') {
      if (id === 'employees') employeePage += direction;
      else staffingPage += direction;
      await openWorkforce('', '', { pageFocus: id, direction });
    }
  } else if (action === 'retry-list') {
    popupNotice();
    await refreshList();
  } else if (action === 'drafts' && showMyRequests()) {
    await openDrafts();
  } else if (action === 'resume-draft' && screen === 'drafts' && canStartRequest()) {
    const revision = routeRevision;
    try {
      const saved = await readDraft(id);
      if (revision !== routeRevision) return;
      screenOrigin = 'requests';
      fromDrafts = true;
      await startRequest(null, saved);
    } catch (error) {
      if (revision === routeRevision) popupNotice(error.message, true);
    }
  } else if (action === 'delete-draft' && screen === 'drafts') {
    const removed = await confirmTransaction({
      title: 'Delete this draft?', message: 'The saved draft will be permanently deleted.',
      label: 'Delete draft', glyph: 'close', destructive: true,
    }, target, () => deleteDraft(id, Number(target.dataset.version)));
    if (removed) await openDrafts('Draft deleted.');
  } else if (action === 'save-draft' && screen === 'new' && !edit && canStartRequest()) {
    const form = target.form;
    if (!await confirmTransaction({
      title: 'Save private draft?', message: 'Only you can see it. The draft expires 30 days after this save.',
      label: 'Save draft', glyph: 'archive',
    }, target)) return;
    markBusy(true, target, 'Saving draft…');
    try {
      draft = await saveDraft({ id: pendingId, form: requestFormValues(new FormData(form), form), version: draft?.version });
      requestDirty = false;
      popupNotice('Draft saved. Find it under My requests \u2192 Drafts.');
    } catch (error) {
      popupNotice(error.message, true);
    } finally {
      markBusy(false);
    }
  } else if (action === 'new' && canStartRequest()) {
    requestListReturn = { mode: screen, page, filter, inboxStatus, search, sort: requestSort, scroll: window.scrollY };
    screenOrigin = 'requests';
    fromDrafts = false;
    await startRequest();
  } else if (action === 'revise' && detail && canEditRequest(detail.row, person?.id)) {
    fromDrafts = false;
    await startRequest(detail.row);
  } else if (action === 'retry-request') {
    await startRequest(edit, draft);
  } else if (action === 'back') {
    if (screen === 'new' && edit) await openRecord(edit.id);
    else if (screen === 'new' && fromDrafts) await openDrafts();
    else await goList(screenOrigin, true);
  } else if (action === 'split-record' && screen === 'detail' && result?.rows.some(row => row.id === id)) {
    if (requestListReturn) requestListReturn.id = id;
    await openRecord(id, screenOrigin);
  } else if (action === 'record') {
    requestListReturn = { mode: screen, id, page, filter, inboxStatus, search, sort: requestSort, scroll: window.scrollY };
    await openRecord(id, screen);
  } else if (action === 'previous' || action === 'next') {
    const footer = target.closest('.pagination');
    footer.querySelectorAll('.page-step').forEach(step => { step.disabled = true; });
    page = Math.max(0, page + (action === 'next' ? 1 : -1));
    clearTimeout(searchTimer);
    await refreshList({ loading:'Loading request page…' });
    if (footer.isConnected && !footer.hidden && [document.body, target].includes(document.activeElement)) {
      const step = target.disabled ? footer.querySelector('.page-step:not(:disabled)') : target;
      if (step) step.focus({ preventScroll: true });
      else focusSelect(footer.querySelector('select'));
    }
  } else if (action === 'signout') {
    const signedOut = await confirmTransaction({
      title: 'Sign out?', label: 'Sign out', glyph: 'exit', subject:person?.name ?? accountUser?.email,
      message: hasRequestChanges || profileChanged || adminDirty
        ? 'You will sign out on this device and lose your unsaved changes.'
        : 'This will end your session on this device.',
    }, target, async () => {
      const view = currentAccountView();
      if (view) {
        await accountViewCommand(supabase, config, { action: 'stop', id: view.id }).catch(() => {});
        clearTimeout(accountViewTimer);
        setAccountView(null);
      }
      await disableLocalPush();
      const { error } = await supabase.auth.signOut({ scope: 'local' });
      if (error) throw error;
    });
    if (!signedOut) return;
    requestDirty = adminDirty = false;
    draft = null;
    fromDrafts = false;
    ++routeRevision;
    ++listRevision;
    clearTimeout(searchTimer);
    requestListReturn = null;
    listMemory.clear();
    resetApprovalCount();
    person = null;
    screen = 'loading';
    accountUser = null;
    authenticatedUserId = null;
    profileReturn = null;
    optionOrigin = null;
    setProfilePhoto(null);
    managedAccounts = [];
    workforceData = workforceRequest = agencyAccountsDirectory = null;
    workforceSearch = '';
    adminDirectory = null;
    adminSearch = '';
    agencySearch = '';
    clientUserPage = agencyUserPage = employeePage = staffingPage = 0;
    adminRole = '';
    adminListPosition = 0;
    adminLauncher = '';
    detail = null;
    edit = null;
    result = pendingId = null;
    requestEditorOptions = {};
    renderLogin();
  } else if (action === 'export') {
    try {
      markBusy(true, target, 'Preparing PRF…');
      const { row, events } = detail;
      const [settings, tools] = await Promise.all([printSettings(), import('./print.js')]);
      printTools = tools;
      const { templates, show_status_watermark: watermark, show_logo: showLogo = false } = settings;
      const template = templates[0];
      const prepared = await printTools.preparePrint(row, paper, events, template, watermark, showLogo);
      const preview = printReturn = { button: target, scroll: window.scrollY, row, events, paper, templates, template, prepared, watermark, showLogo,
        filename: row.number ?? `PRF-pending-${row.id.slice(0, 8)}` };
      printTemplateSelect.replaceChildren(...templates.map(key => new Option(printTemplateLabels[key], key)));
      printTemplateSelect.disabled = templates.length < 2;
      printPaperSize.value = paper;
      syncTapSelect(printPaperSize);
      app.hidden = true;
      printPreview.hidden = false;
      window.scrollTo(0, 0);
      syncScrollControls();
      printPreview.querySelector('h1').focus({ preventScroll: true });
      loadPrintImages(preview);
    } catch (err) {
      popupNotice(`Could not prepare the printout. ${err.message}`, true);
    } finally {
      markBusy(false);
    }
  }
});
printPreview.querySelector('.print-controls').innerHTML = `<div class="heading register-heading print-heading">
  <h1 tabindex="-1">Print/Export PRF</h1>${backButton('close-print', 'Back to request')}</div>
  <section class="panel print-toolbar" aria-label="Print and export controls">
    <div class="print-settings">
      <label class="field print-template-choice">Print template<select id="print-template-choice"></select></label>
      <label class="field">Paper size<select id="print-paper-size"><option>A4</option><option>Letter</option></select></label>
      <label class="field">Download as<select id="print-download-format"><option value="pdf">PDF</option><option value="png">PNG</option></select></label>
    </div>
    <div class="print-actions">
      ${button('send-to-printer', 'Print', 'primary', 'print')}
      ${button('download-print', 'Download', 'secondary', 'download', 'disabled')}
      ${button('copy-print', 'Copy image', 'secondary', 'copy', `disabled ${canCopyImage ? '' : 'hidden'}`)}
    </div>
    <p id="print-progress" class="operation-progress" role="status"></p>
    <p class="print-phone-help muted small">You can also use your browser’s Share menu and choose Print.</p>
  </section>`;
const printDownload = printPreview.querySelector('[data-action="download-print"]');
const printDownloadFormat = document.getElementById('print-download-format');
const copyImageButton = printPreview.querySelector('[data-action="copy-print"]');
const printTemplateSelect = document.getElementById('print-template-choice');
const printPaperSize = document.getElementById('print-paper-size');
const printButton = printPreview.querySelector('[data-action="send-to-printer"]');
const closePrintButton = printPreview.querySelector('[data-action="close-print"]');
const printProgress = document.getElementById('print-progress');
enhanceSelects(printPreview);

function loadPrintImages(preview) {
  const prepared = preview.prepared;
  preview.layer = null;
  printDownload.disabled = copyImageButton.disabled = true;
  printProgress.innerHTML = `${spinner}<span>Preparing export options…</span>`;
  void printTools.preparePrintImage(prepared.sections).then(layer => {
    if (printReturn !== preview || preview.prepared !== prepared) return;
    preview.layer = layer;
    printDownload.disabled = Boolean(preview.downloading);
    copyImageButton.disabled = !canCopyImage;
  }).catch(() => {
    if (printReturn === preview && preview.prepared === prepared) popupNotice('Could not prepare the download. Printing is still available.', true);
  }).finally(() => {
    if (printReturn === preview && preview.prepared === prepared && !printPaperSize.disabled) printProgress.replaceChildren();
  });
}

async function updatePrintLayout(event) {
  const preview = printReturn;
  const template = printTemplateSelect.value;
  const size = printPaperSize.value;
  if (!preview?.templates.includes(template) || (template === preview.template && size === preview.paper)) return;
  printTemplateSelect.disabled = printPaperSize.disabled = printButton.disabled = closePrintButton.disabled = true;
  printProgress.innerHTML = `${spinner}<span>Updating print layout…</span>`;
  syncScrollControls();
  printDownload.disabled = copyImageButton.disabled = true;
  popupNotice();
  try {
    preview.prepared = await printTools.preparePrint(preview.row, size, preview.events, template, preview.watermark, preview.showLogo);
    preview.template = template;
    preview.paper = paper = size;
    loadPrintImages(preview);
  } catch (error) {
    printProgress.replaceChildren();
    printTemplateSelect.value = preview.template;
    printPaperSize.value = preview.paper;
    syncTapSelect(printPaperSize);
    printDownload.disabled = !preview.layer || Boolean(preview.downloading);
    copyImageButton.disabled = !preview.layer || !canCopyImage;
    popupNotice(error.message, true);
  } finally {
    printPaperSize.disabled = printButton.disabled = closePrintButton.disabled = false;
    printTemplateSelect.disabled = preview.templates.length < 2;
    syncScrollControls();
    event.target.focus({ preventScroll: true });
  }
}
printTemplateSelect.addEventListener('change', updatePrintLayout);
printPaperSize.addEventListener('change', updatePrintLayout);
async function downloadPreparedPrf(preview, format) {
  const { prepared, layer } = preview;
  preview.downloading = printDownload.disabled = printDownloadFormat.disabled = true;
  printTemplateSelect.disabled = printPaperSize.disabled = true;
  printDownload.setAttribute('aria-busy', 'true');
  try {
    let file;
    if (format === 'pdf') {
      const { createPrintPdf } = await import('./print-pdf.js');
      file = await createPrintPdf(prepared, layer);
    } else {
      // Encode PNG within the tap to retain user activation for mobile downloads.
      const data = printTools.drawPrintImage(prepared, layer, 'Downloaded').toDataURL('image/png').split(',')[1];
      if (!data) throw new Error('Image unavailable.');
      const bytes = Uint8Array.from(atob(data), value => value.charCodeAt(0));
      file = new Blob([bytes], { type: 'image/png' });
    }
    if (printReturn !== preview || preview.prepared !== prepared) return;
    if (preview.url) URL.revokeObjectURL(preview.url);
    preview.url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = preview.url;
    link.download = `${preview.filename}.${format}`;
    document.body.append(link);
    link.click();
    link.remove();
  } catch {
    throw new Error(`Could not download the ${format.toUpperCase()}. Printing is still available.`);
  } finally {
    preview.downloading = false;
    if (printReturn === preview) {
      printDownloadFormat.disabled = false;
      printDownload.disabled = !preview.layer;
      printTemplateSelect.disabled = preview.templates.length < 2;
      printPaperSize.disabled = false;
      printDownload.removeAttribute('aria-busy');
    }
  }
}

async function copyPreparedPrf(preview) {
  try {
    const canvas = printTools.drawPrintImage(preview.prepared, preview.layer, 'Copied');
    const image = new Promise((resolve, reject) => canvas.toBlob(blob => {
      if (blob) resolve(blob);
      else reject(new Error('Image unavailable.'));
    }, 'image/png'));
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': image })]);
    if (printReturn === preview) popupNotice('PRF image copied.');
  } catch {
    throw new Error('Could not copy the image. Choose PNG under Download as to save a copy.');
  }
}

printPreview.addEventListener('click', async event => {
  const target = event.target.closest('button[data-action]');
  const action = target?.dataset.action;
  const preview = printReturn;
  if (!preview) return;
  if (action === 'send-to-printer') {
    if (!await confirmTransaction({
      title: 'Print this PRF?', message: 'Open the print dialog with the selected template and paper size.', label: 'Print', glyph: 'print',
    }, target)) return;
    printTools.stampPrint(preview.prepared);
    window.print();
  } else if (action === 'download-print' && preview.layer && !preview.downloading) {
    const format = printDownloadFormat.value;
    const type = format.toUpperCase();
    await confirmTransaction({
      title: `Download ${type}?`, message: `Save a ${type} copy of this PRF to this device.`, label: `Download ${type}`, glyph: 'download', pending:`Preparing ${type}…`,
    }, target, () => downloadPreparedPrf(preview, format));
  } else if (action === 'copy-print' && preview.layer) {
    await confirmTransaction({
      title: 'Copy PRF image?', message: 'Copy this PRF image to the clipboard so you can paste it elsewhere.', label: 'Copy image', glyph: 'copy',
    }, target, () => copyPreparedPrf(preview));
  } else if (action === 'close-print') {
    printPreview.hidden = true;
    app.hidden = false;
    document.getElementById('print-root').replaceChildren();
    printProgress.replaceChildren();
    document.getElementById('print-paper')?.remove();
    printReturn.button.focus({ preventScroll: true });
    window.scrollTo(0, printReturn.scroll);
    syncScrollControls();
    if (printReturn.url) URL.revokeObjectURL(printReturn.url);
    printDownload.disabled = true;
    printDownloadFormat.disabled = false;
    printPaperSize.disabled = false;
    printDownload.removeAttribute('aria-busy');
    copyImageButton.disabled = true;
    popupNotice();
    printReturn = null;
  }
});
window.addEventListener('beforeprint', () => {
  if (printReturn) printTools.stampPrint(printReturn.prepared);
});
app.addEventListener('submit', async event => {
  event.preventDefault();
  if (busy) return;
  const form = event.target;
  if (form.id === 'agency-user-search') return;
  if (inReadMode() || (currentAccountView() && form.id.startsWith('profile-'))) return;
  const formData = new FormData(form);
  const values = requestFormValues(formData, form);
  if (form.id === 'prf-record-filter' && person?.superAdmin) {
    await openPrfRecords(values.period, values.period_value ?? '');
    return;
  }
  if (form.id === 'add-directory-option') {
    const name = values.name.trim();
    if (!name) return popupNotice('Enter an option name.', true);
    const confirmed = await confirmOption('add', name, event.submitter, () => addRequestOption(optionKind, name));
    if (!confirmed) return;
    adminDirectory = null;
    await openRequestOptions('Option added.', true);
    return;
  }
  if (form.id === 'workforce-search') {
    workforceSearch = values.search.trim();
    employeePage = staffingPage = 0;
    await openWorkforce('', '', { searchFocus: true });
    return;
  }
  let started = false;
  const confirm = async (title, message, label, glyph = 'check', options = {}) => {
    const control = event.submitter ?? document.activeElement;
    if (!await confirmTransaction({ title, message, label, glyph, ...options }, control)) return false;
    started = true;
    markBusy(true, control, options.pending ?? pendingLabel(label));
    popupNotice();
    return true;
  };
  try {
    if (form.id === 'login-form') {
      const email = values.email.trim().toLowerCase();
      showLoginError();
      const signedIn = await confirmTransaction({ title:'Sign in?', message:'Open the portal on this device.',
        label:'Sign in', glyph:'enter', subject:email }, event.submitter ?? document.activeElement, async () => {
        const { error } = await supabase.auth.signInWithPassword({ email, password: values.password });
        if (error) throw new Error(error.code === 'invalid_credentials' ? 'Email or password is incorrect.' : error.message);
      });
      if (!signedIn) return;
      app.setAttribute('aria-busy', 'true');
      app.innerHTML = loadingPanel('Opening your workspace…');
      await start();
    } else if (form.id === 'profile-name' && accountUser) {
      const name = values.display_name.trim();
      if (!name || name.length > 100) throw new Error('Enter a display name of 1 to 100 characters.');
      if (!await confirm('Save display name?', `Your display name will be “${name}”.`, 'Save name')) return;
      person.name = await saveOwnName(name, person.superAdmin || person.agency);
      if (person.superAdmin || person.agency) accountUser.user_metadata.prf_display_name = person.name;
      form.elements.display_name.value = person.name;
      form.elements.display_name.defaultValue = person.name;
      adminDirectory = null;
      refreshProfileHeader();
      popupNotice('Display name saved.');
    } else if (form.id === 'profile-photo' && accountUser) {
      if (!await confirm('Save profile picture?', 'The selected image will replace your current profile picture.', 'Save picture')) return;
      setProfilePhoto(await saveOwnPhoto(accountUser.id, values.photo));
      form.reset();
      form.querySelector('output').textContent = '';
      popupNotice('Profile picture saved.');
    } else if (form.id === 'profile-password' && accountUser) {
      if (values.new_password !== values.confirm_password) throw new Error('The new passwords do not match.');
      if (values.new_password === values.current_password) throw new Error('Choose a password different from your current one.');
      if (values.new_password.length < 12 || new TextEncoder().encode(values.new_password).length > 72) {
        throw new Error('Use a password of at least 12 characters and no more than 72 bytes.');
      }
      if (!await confirm('Change password?', 'Use the new password the next time you sign in.', 'Change password', 'lock')) return;
      accountUser = await updateOwnPassword(accountUser.email, values.current_password, values.new_password);
      form.reset();
      popupNotice('Password changed.');
    } else if (form.id === 'employee-branches-form' && person?.canManageOptions && !person.superAdmin) {
      if (!await confirm('Save branch assignments?', 'This updates the branches this Officer/Agent can access.', 'Save assignments')) return;
      await saveEmployeeBranches(form.dataset.id, formData.getAll('branch_ids'));
      adminDirectory = null;
      adminDirty = false;
      await openAdmin('', 'Officer/Agent branches saved.');
    } else if ((form.id === 'admin-form' && canManageScpaUsers()) || (form.id === 'admin-form-reset' && person?.superAdmin)) {
      if (form.id === 'admin-form') {
        values.branch_ids = formData.getAll('branch_ids');
        if (!values.branch_ids.length) throw new Error('Choose at least one branch.');
        const coordinator = agencyRequester(values.role);
        values.supervisor_ids = formData.getAll('supervisor_ids');
        values.hrd_ids = formData.getAll('hrd_ids');
        values.officer_ids = coordinator ? formData.getAll('officer_ids') : [];
        values.require_officer_approval = form.elements.require_officer_approval.value === 'true';
        if (person.superAdmin) {
          values.departments = values.role === 'hrd' ? [] : formData.getAll('department_scopes').map(scope => {
            const [branch_id, department_id] = JSON.parse(scope);
            return { branch_id, department_id };
          });
          if (values.action === 'create' && values.role !== 'hrd'
            && values.branch_ids.some(id => !values.departments.some(scope => scope.branch_id === id))) {
            throw new Error('Assign at least one department for each branch.');
          }
          const eligible = ['supervisor','hrd'].includes(values.role);
          values.can_override_approval = eligible && form.elements.can_override_approval.checked;
          values.can_skip_supervisor_approval = values.role === 'employee' && form.elements.can_skip_supervisor_approval.checked;
          values.can_manage_scpa_users = eligible && form.elements.can_manage_scpa_users.checked;
        }
      }
      const accountConfirmation = {
        create: ['Create account?', `Create a sign-in for ${values.email} with the selected role and branches.`, 'Create account', 'plus'],
        save: ['Save account changes?', 'Apply the selected profile, roles, and access settings.', 'Save changes'],
        reset: ['Reset this password?', 'The user will need the new password the next time they sign in.', 'Reset password', 'lock'],
      }[values.action];
      if (!accountConfirmation || !await confirm(...accountConfirmation)) return;
      const account = await adminAccounts(values);
      adminDirty = false;
      if (values.action !== 'reset') adminDirectory = null;
      if (values.action === 'create') await openAdmin('', `Account created for ${account.email}.`);
      else if (values.action === 'reset') await openAdmin(values.account_id, 'Password reset.');
      else await openAdmin(values.account_id, 'PRF profile saved.');
    } else if (form.id === 'request-form') {
      if (!edit && !canStartRequest()) return;
      const editingPending = edit && edit.status !== 'returned';
      const autoApprove = !edit && person.role === 'hrd';
      const label = editingPending ? 'Save request changes' : edit ? 'Resubmit request' : autoApprove ? 'Submit and approve' : 'Submit request';
      const messageText = autoApprove ? 'This HRD request will be approved immediately and receive its PRF number.'
        : editingPending ? 'Save the updated details to this PRF.' : 'Send this PRF into its approval workflow.';
      if (!await confirm(label + '?', messageText, label, 'send', { subject:values.position })) return;
      const row = draft
        ? await submitDraft({ id: draft.id, form: values, version: draft.version })
        : await submit({ id: pendingId, form: values, version: edit?.version });
      draft = null;
      requestDirty = false;
      const recipient = { officer: 'the Recruitment Officer', hrd: 'the HRD Approver', supervisor: 'the Recruitment Supervisor' }[row.status];
      const message = row.hrd_submission_auto_approved ? `Request approved as ${row.number}.`
        : editingPending ? 'Request updated.' : `Request ${edit ? 'resubmitted' : 'submitted'} to ${recipient}.`;
      await openRecord(row.id, screenOrigin, message);
    } else if (form.id === 'decision-form') {
      const request = detail.row;
      const override = values.decision === 'override';
      const decisionConfirmation = {
        approve: ['Approve this request?', 'Record this approval and continue the PRF workflow.', 'Approve request'],
        approve_skip_supervisor: ['Send this request directly to HRD?', 'This records your approval and your reason for skipping Recruitment Supervisor review. HRD must still give final approval.', 'Approve and send to HRD', 'send'],
        return: ['Return for correction?', 'Send the PRF back to the requester with your reason.', 'Return request', 'back'],
        disapprove: ['Disapprove this request?', 'Close the PRF and record your reason in its timeline.', 'Disapprove request', 'close'],
        override: ['Approve with override?', `This finalizes the PRF and skips ${skippedApproval(request, person.id)} approval. Your reason will appear in the timeline.`, 'Approve with override'],
      }[values.decision];
      if (!decisionConfirmation) return;
      const [title, message, label, glyph] = decisionConfirmation;
      if (!await confirm(title, message, label, glyph, { subject:request.form.position, destructive:values.decision === 'disapprove' })) return;
      const row = await decide({ id: request.id, version: request.version, decision: values.decision, note: values.note });
      void refreshApprovalCount(true);
      await openRecord(row.id, screenOrigin, override ? 'Approval override recorded.' : 'Decision recorded.');
    }
  } catch (err) {
    if (form.id === 'login-form' && form.isConnected) {
      showLoginError(err.code === 'invalid_credentials' ? 'Email or password is incorrect.' : err.message);
    }
    else popupNotice(err.message, true);
  } finally {
    if (started) markBusy(false);
  }
});

document.body.insertAdjacentHTML('beforeend', button('scroll-top', '', 'scroll-top', 'up', 'aria-label="Back to top" title="Back to top" hidden'));
document.body.insertAdjacentHTML('beforeend', button('floating-back', '', 'floating-back', 'back', 'aria-label="Back" hidden'));
const scrollTopButton = document.querySelector('.scroll-top');
const floatingBackButton = document.querySelector('.floating-back');
const mobileNavigation = window.matchMedia('(max-width: 819px)');
floatingBackButton.addEventListener('click', () => {
  floatingBackButton.focus({ preventScroll: true });
  currentBackButton()?.click();
});
scrollTopButton.addEventListener('click', () => {
  const heading = (printPreview.hidden ? app : printPreview).querySelector('h1');
  if (heading) {
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }
  window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
});
document.addEventListener('visibilitychange', () => {
  void refreshApprovalCount();
  if (!document.hidden && screen === 'requests' && showMyRequests()) void refreshMyRequestSummary();
});
window.addEventListener('scroll', syncScrollControls, { passive: true });
window.addEventListener('resize', syncScrollControls);
window.addEventListener('focus', () => { void refreshApprovalCount(); });
setInterval(refreshApprovalCount, 45_000);
setInterval(() => {
  if (ux.refresh !== 'on' || document.hidden || busy || !person || !requestScreens.includes(screen)
    || !printPreview.hidden || document.querySelector('dialog[open]') || app.querySelector('#request-list[aria-busy=true]')
    || document.activeElement?.closest('.request-toolbar, .list-tools, #request-list, .pagination')) return;
  void refreshList({ silent: true });
  if (screen === 'requests') void refreshMyRequestSummary();
}, 60_000);

function hasUnsavedAppWork() {
  if ((screen === 'new' && requestDirty)
    || (adminDirty && app.querySelector('#admin-form, #employee-branches-form'))) return true;
  const editors = document.querySelectorAll(
    '#login-form, #decision-form, [id^="profile-"], #admin-form-reset, #add-directory-option, dialog[open] form',
  );
  return [...editors].some(form => [...(form.elements ?? [])].some(field => {
    if (field.disabled || !field.name || field.type === 'hidden' || field.tagName === 'BUTTON') return false;
    if (field.type === 'file') return field.files.length > 0;
    if (field.type === 'checkbox' || field.type === 'radio') return field.checked !== field.defaultChecked;
    if (field.tagName === 'SELECT') {
      const options = [...field.options];
      const defaults = options.filter(option => option.defaultSelected);
      if (field.multiple) return options.some(option => option.selected !== option.defaultSelected);
      return field.value !== (defaults.at(-1) ?? options[0])?.value;
    }
    return field.value !== field.defaultValue;
  }));
}

async function revalidatePortalSession() {
  const expected = person;
  const userId = authenticatedUserId;
  const view = currentAccountView();
  const { data, error } = await supabase.auth.getUser();
  if (person !== expected || view !== currentAccountView()) return;
  if (error && ![401, 403].includes(error.status) && error.name !== 'AuthSessionMissingError') throw error;
  const user = data.user;
  if (user?.id !== userId || (view && Date.parse(view.expiresAt) <= Date.now())) {
    clearTimeout(accountViewTimer);
    setAccountView(null);
    for (const dialog of document.querySelectorAll('dialog[open]:not(.pwa-offline-lock)')) dialog.close();
    await restartAccountView();
    return;
  }
  const profile = await context();
  if (person !== expected || view !== currentAccountView()) return;
  const admin = !view && user.email_confirmed_at && user.app_metadata.prf_super_admin === true;
  const scopes = record => JSON.stringify([
    [...(record?.branchIds ?? [])].sort(),
    ...['id', 'role', 'branch', 'approver', 'agency', 'canCreateRequest', 'canManageOptions',
      'canManageScpaUsers', 'canAccessEmployees', 'canOverrideApproval', 'canSkipSupervisorApproval'].map(key => record?.[key] ?? null),
  ]);
  const changed = Boolean(admin) !== Boolean(expected.superAdmin)
    || (admin ? profile?.canAccessEmployees !== expected.canAccessEmployees : scopes(profile) !== scopes(expected));
  if (changed) {
    for (const dialog of document.querySelectorAll('dialog[open]:not(.pwa-offline-lock)')) dialog.close();
    await restartAccountView();
  }
}

const appTools = startAppTools({
  root: app,
  openDialog: (launcher, content) => optionDialog('App settings', content, launcher, { compact: true }),
  dirty: hasUnsavedAppWork,
  busy: () => busy || app.getAttribute('aria-busy') === 'true' || !printPreview.hidden
    || Boolean(document.querySelector('dialog[open]:not(:has([data-pwa-settings]))')),
  hasSession: () => Boolean(supabase && person && authenticatedUserId),
  revalidateSession: revalidatePortalSession,
});
start();
