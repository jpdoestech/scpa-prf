// Presentation preferences contain no request or account data.
const read = (key, fallback, allowed) => {
  try { const value = localStorage.getItem('prf-' + key); return allowed.includes(value) ? value : fallback; }
  catch { return fallback; }
};
export const ux = {
  theme: read('theme', 'light', ['light', 'dark', 'system']),
  editor: read('editor', 'auto', ['auto', 'guided', 'full']),
  autosave: read('autosave', 'off', ['on', 'off']),
  register: read('register', 'auto', ['auto', 'cards']),
  landing: read('landing', 'auto', ['auto', 'requests', 'transactions']),
  dates: read('dates', 'all', ['all', 'needed']),
  refresh: read('refresh', 'on', ['on', 'off']),
  branchColumn: read('branchColumn', 'show', ['show','hide']),
  neededColumn: read('neededColumn', 'show', ['show','hide']),
  quick: read('quick', 'find', ['find','insights','off']),
  insights: read('insights', 'status', ['status','overview']),
};
const scheme = matchMedia('(prefers-color-scheme: dark)');
export function applyAppearance() {
  const dark = ux.theme === 'dark' || (ux.theme === 'system' && scheme.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#141e1a' : '#f5f7f6');
}
export function setPreference(key, value) {
  ux[key] = value;
  try { localStorage.setItem('prf-' + key, value); } catch {}
  applyAppearance();
}
scheme.addEventListener('change', applyAppearance);
applyAppearance();

export const preferenceSelect = (key, label, choices) => `<label class="field">${label}<select name="${key}">${Object.entries(choices).map(([value, text]) => `<option value="${value}" ${ux[key] === value ? 'selected' : ''}>${text}</option>`).join('')}</select></label>`;

const sectionNames = ['Personnel', 'Assignment', 'Requisition', 'Review'];
export function setupRequestSteps(form) {
  const sections = [...form.querySelectorAll(':scope > .request-panel')];
  const footer = form.querySelector('.request-editor-actions');
  const submit = footer.querySelector('[type=submit]');
  const toolbar = document.createElement('div');
  toolbar.className = 'request-step-toolbar';
  toolbar.innerHTML = '<div class="request-step-header"><div class="request-step-title"><strong>Request form</strong><span class="step-count" role="status"></span></div><button type="button" class="button secondary step-toggle"></button></div><ol class="request-steps" aria-label="Form progress"></ol>';
  const progress = toolbar.querySelector('ol');
  const count = toolbar.querySelector('.step-count');
  const toggle = toolbar.querySelector('button');
  const review = document.createElement('section');
  review.className = 'panel request-panel step-review';
  review.innerHTML = '<h2 tabindex="-1">Review request</h2><div class="step-review-content"></div>';
  form.prepend(toolbar);
  footer.before(review);
  const previous = document.createElement('button');
  previous.type = 'button'; previous.className = 'button secondary step-previous'; previous.textContent = 'Back';
  const next = document.createElement('button');
  next.type = 'button'; next.className = 'button primary step-next'; next.textContent = 'Continue';
  footer.prepend(previous, next);
  let guided = ux.editor === 'guided' || (ux.editor === 'auto' && matchMedia('(max-width: 819px)').matches);
  let step = 0;
  function summary() {
    const content = review.querySelector('.step-review-content');
    content.replaceChildren();
    sections.forEach((section, index) => {
      const heading = document.createElement('h3');
      heading.textContent = sectionNames[index];
      const list = document.createElement('dl'); list.className = 'details';
      for (const field of section.querySelectorAll('input[name],select[name],textarea[name]')) {
        if (field.disabled || field.type === 'hidden' || (['radio','checkbox'].includes(field.type) && !field.checked)) continue;
        const labelNode = field.closest('label') || field.closest('.request-option')?.querySelector('.request-option-label');
        const clone = labelNode?.cloneNode(true);
        clone?.querySelectorAll('input,select,textarea,button,small,.tap-select,.search-select').forEach(node => node.remove());
        const label = field.getAttribute('aria-label') || clone?.textContent.trim() || '';
        if (!label || !field.value) continue;
        const entry = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd');
        dt.textContent = label;
        dd.textContent = field.tagName === 'SELECT' ? field.selectedOptions[0]?.textContent.trim() : field.type === 'checkbox' ? 'Selected' : field.value;
        entry.append(dt, dd); list.append(entry);
      }
      content.append(heading, list);
    });
    const note = document.createElement('p');
    note.className = 'muted small'; note.textContent = 'The existing configured approval routing will be applied when you submit.';
    content.append(note);
  }
  function display(focus = false) {
    form.dataset.guided = String(guided);
    sections.forEach((section, i) => { section.hidden = guided && step !== i; });
    review.hidden = !guided || step !== 3;
    progress.hidden = !guided;
    count.hidden = !guided;
    count.textContent = guided ? `Step ${step + 1} of ${sectionNames.length}` : '';
    previous.hidden = !guided || step === 0;
    next.hidden = !guided || step === 3;
    submit.hidden = guided && step !== 3;
    toggle.textContent = guided ? 'Full form' : 'Guided form';
    progress.replaceChildren(...sectionNames.map((name, i) => {
      const li = document.createElement('li');
      li.textContent = name;
      if (i === step) li.setAttribute('aria-current', 'step');
      if (i < step) li.className = 'complete';
      return li;
    }));
    if (guided && step === 3) summary();
    if (focus) {
      const heading = (step === 3 ? review : sections[step]).querySelector('h2');
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }
  function firstInvalid(section) {
    return [...section.querySelectorAll('input,select,textarea')].find(field => field.willValidate && !field.validity.valid);
  }
  next.addEventListener('click', () => {
    const invalid = firstInvalid(sections[step]);
    if (invalid) { invalid.reportValidity(); return; }
    step++; display(true);
  });
  previous.addEventListener('click', () => { step--; display(true); });
  toggle.addEventListener('click', () => { guided = !guided; step = 0; display(); });
  // Unhide the first invalid section before native validation tries to focus it.
  let revealing = false;
  form.addEventListener('invalid', event => {
    if (!guided || revealing) return;
    const index = sections.findIndex(section => section.contains(event.target));
    if (index >= 0) {
      revealing = true;
      if (index !== step) { step = index; display(); }
      queueMicrotask(() => { revealing = false; });
    }
  }, true);
  form.addEventListener('keydown', event => {
    if (guided && step < 3 && event.key === 'Enter' && event.target.matches('input:not([type=checkbox]):not([type=radio])') && !event.target.closest('.search-select')) {
      event.preventDefault(); next.click();
    }
  });
  display();
}

// Fixed actions are released when the visual keyboard viewport is substantially
// shorter than the layout viewport; zoom remains available.
function fitKeyboard() {
  const viewport = window.visualViewport;
  document.documentElement.classList.toggle('keyboard-open', Boolean(viewport && viewport.scale === 1 && innerHeight - viewport.height > 120));
}
window.visualViewport?.addEventListener('resize', fitKeyboard);
window.visualViewport?.addEventListener('scroll', fitKeyboard);
window.addEventListener('resize', fitKeyboard);
fitKeyboard();
