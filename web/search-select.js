let nextId = 0;
const controls = new WeakMap();
const tapControls = new WeakMap();
let fitOpenMenu;
window.visualViewport?.addEventListener('resize', () => fitOpenMenu?.());
window.visualViewport?.addEventListener('scroll', () => fitOpenMenu?.());

export function enhanceSelects(root) {
  for (const select of root.querySelectorAll('select:not([data-search-select])')) {
    if (!controls.has(select) && !select.multiple && select.size <= 1) enhanceTapSelect(select);
  }
  for (const select of root.querySelectorAll('select[data-search-select]')) {
    if (controls.has(select)) continue;
    const id = `select-search-${++nextId}`;
    const directory = select.dataset.searchSelect === 'directory';
    const labels = [...select.labels];
    const name = select.getAttribute('aria-label') || labels.map(label => {
      const heading = label.cloneNode(true);
      heading.querySelectorAll('select,small').forEach(node => node.remove());
      return heading.textContent.trim();
    }).join(' ');
    const control = document.createElement('div');
    control.className = directory ? 'search-select search-select-directory is-open' : 'search-select';
    control.innerHTML = `${directory ? `<svg class="select-directory-icon icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
      <circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 4 4" stroke-linecap="round"/></svg>` : ''}<input id="${id}" type="${directory ? 'search' : 'text'}" role="combobox" aria-autocomplete="list"
      aria-expanded="false" aria-controls="${id}-list" autocomplete="off" spellcheck="false">
      <span class="select-value" aria-hidden="true"></span>
      <button type="button" class="select-toggle" tabindex="-1" aria-label="Show options">
        <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
          stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
      </button>
      <button type="button" class="select-toggle select-clear" hidden>
        <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
          stroke-linecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>
      </button>
      <div class="select-menu" hidden><div id="${id}-list" role="listbox"></div>
        <p role="status" class="select-message"></p></div>`;
    const input = control.querySelector('input');
    const selectedLabel = control.querySelector('.select-value');
    const toggle = control.querySelector('.select-toggle');
    const clear = control.querySelector('.select-clear');
    const menu = control.querySelector('.select-menu');
    const list = control.querySelector('[role="listbox"]');
    const message = control.querySelector('[role="status"]');
    input.setAttribute('aria-label', name);
    list.setAttribute('aria-label', name);
    toggle.setAttribute('aria-label', `Show ${name.toLowerCase()} options`);
    clear.setAttribute('aria-label', `Clear ${name.toLowerCase()}`);
    clear.title = clear.getAttribute('aria-label');
    for (const label of labels) label.htmlFor = id;
    select.after(control);
    select.hidden = true;
    controls.set(select, input);
    if (directory) menu.hidden = false;

    let matches = [];
    let active = -1;

    function sync() {
      if (directory) {
        input.setAttribute('aria-expanded', 'true');
        input.placeholder = select.options[0].label;
        for (const [index, item] of [...list.children].entries()) {
          item.setAttribute('aria-selected', String(matches[index]?.selected ?? false));
        }
        if (select.validity.valid) input.removeAttribute('aria-invalid');
        return;
      }
      const chosen = Boolean(select.value);
      input.readOnly = chosen;
      input.value = chosen ? select.selectedOptions[0].label : '';
      input.placeholder = [...select.options].find(option => !option.value)?.label || 'Select an option';
      selectedLabel.textContent = chosen ? input.value : input.placeholder;
      selectedLabel.classList.toggle('is-placeholder', !chosen);
      toggle.hidden = chosen;
      clear.hidden = !chosen;
      if (select.validity.valid) input.removeAttribute('aria-invalid');
    }

    function highlight(index, scroll = false) {
      list.children[active]?.classList.remove('active');
      active = index;
      const item = list.children[active];
      if (item) {
        item.classList.add('active');
        input.setAttribute('aria-activedescendant', item.id);
        if (scroll && directory) {
          const bounds = menu.getBoundingClientRect();
          const row = item.getBoundingClientRect();
          if (row.top < bounds.top) menu.scrollTop += row.top - bounds.top;
          else if (row.bottom > bounds.bottom) menu.scrollTop += row.bottom - bounds.bottom;
        } else if (scroll) item.scrollIntoView({ block: 'nearest' });
      } else {
        input.removeAttribute('aria-activedescendant');
      }
    }

    function fitMenu() {
      if (!control.isConnected) {
        fitOpenMenu = undefined;
        return;
      }
      const rect = control.getBoundingClientRect();
      const viewport = window.visualViewport;
      const above = rect.top - (viewport?.offsetTop ?? 0) - 12;
      const below = (viewport ? viewport.height + viewport.offsetTop : window.innerHeight) - rect.bottom - 12;
      const up = below < 180 && above > below;
      menu.classList.toggle('select-menu-up', up);
      menu.style.maxHeight = `${Math.max(72, Math.min(up ? above : below, 272))}px`;
    }

    function render(query = '') {
      const term = query.trim().toLowerCase();
      matches = [...select.options].filter(option => option.value && !option.disabled && !option.hidden
        && option.label.toLowerCase().includes(term));
      list.replaceChildren(...matches.map((option, index) => {
        const item = document.createElement('div');
        item.id = `${id}-option-${index}`;
        item.dataset.index = index;
        item.setAttribute('role', 'option');
        item.setAttribute('aria-selected', String(option.selected));
        if (directory) {
          for (const [key, tag] of [['title', 'strong'], ['role', 'span'], ['email', 'small']]) {
            if (!option.dataset[key]) continue;
            const text = document.createElement(tag);
            text.className = `select-directory-${key}`;
            text.textContent = option.dataset[key];
            item.append(text);
          }
        } else item.textContent = option.label;
        return item;
      }));
      message.textContent = matches.length ? '' : (term ? 'No matching options.' : 'No options available.');
      active = -1;
      const selected = matches.findIndex(option => option.selected);
      highlight(directory ? selected : Math.max(0, selected));
      menu.scrollTop = 0;
      if (!term && active > 0) highlight(active, true);
    }

    function open() {
      if (input.readOnly || !menu.hidden) return;
      control.classList.add('is-open');
      menu.hidden = false;
      input.setAttribute('aria-expanded', 'true');
      fitOpenMenu = fitMenu;
      fitMenu();
      render();
    }

    function close() {
      if (directory) {
        highlight(-1);
        sync();
        return;
      }
      control.classList.remove('is-open');
      menu.hidden = true;
      if (fitOpenMenu === fitMenu) fitOpenMenu = undefined;
      input.setAttribute('aria-expanded', 'false');
      input.removeAttribute('aria-activedescendant');
      sync();
    }

    function setValue(value) {
      const changed = select.value !== value;
      select.value = value;
      close();
      if (changed) {
        select.dispatchEvent(new Event('input', { bubbles: true }));
        select.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }

    function choose(index, fromPointer = false) {
      const option = matches[index];
      if (input.readOnly || !option) return;
      setValue(option.value);
      // A tap dismisses the keyboard without highlighting a neighboring button.
      // Keyboard selection stays on the chosen field; Tab reaches Clear.
      if (fromPointer) input.blur();
      else if (input.isConnected) input.focus({ preventScroll: true });
    }

    sync();
    if (directory) render();
    input.addEventListener('focus', () => {
      if (select.required) input.setAttribute('aria-required', 'true');
      else input.removeAttribute('aria-required');
      if (!directory && !input.readOnly) input.select();
    });
    input.addEventListener('click', () => {
      if (input.readOnly || !menu.hidden) return;
      open();
      input.select();
    });
    input.addEventListener('input', () => {
      if (input.readOnly) return;
      if (directory && select.value) setValue('');
      open();
      render(input.value);
    });
    input.addEventListener('keydown', event => {
      if (event.isComposing || input.readOnly) return;
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        if (menu.hidden) {
          open();
          input.select();
        } else if (matches.length) {
          const offset = event.key === 'ArrowDown' ? 1 : -1;
          highlight(Math.max(0, Math.min(active + offset, matches.length - 1)), true);
        }
      } else if (event.key === 'Escape' && !directory && !menu.hidden) {
        event.preventDefault();
        close();
      } else if (event.key === 'Enter' && !menu.hidden) {
        event.preventDefault();
        choose(directory && active < 0 ? 0 : active);
      }
    });
    control.addEventListener('focusout', event => {
      if (!menu.hidden && !control.contains(event.relatedTarget)) close();
    });
    toggle.addEventListener('mousedown', event => event.preventDefault());
    toggle.addEventListener('click', () => {
      if (menu.hidden) {
        input.focus({ preventScroll: true });
        open();
        input.select();
      } else close();
    });
    clear.addEventListener('click', event => {
      event.preventDefault();
      setValue('');
      input.focus({ preventScroll: true });
      open();
    });
    list.addEventListener('mousedown', event => event.preventDefault());
    list.addEventListener('click', event => {
      const item = event.target.closest('[data-index]');
      if (item) {
        event.preventDefault();
        choose(Number(item.dataset.index), event.detail > 0);
      }
    });
    select.addEventListener('change', close);
    select.addEventListener('invalid', event => {
      event.preventDefault();
      input.setAttribute('aria-invalid', 'true');
      if (select.form?.querySelector(':invalid') !== select) return;
      // Native validation may focus another field after reporting this hidden select.
      setTimeout(() => {
        if (!select.isConnected || select.validity.valid) return;
        input.focus();
        open();
        message.textContent = 'Choose an option.';
      }, 0);
    });
  }
}

export function focusSelect(select) {
  (controls.get(select) ?? select)?.focus({ preventScroll: true });
}

export function syncTapSelect(select) {
  tapControls.get(select)?.();
}

let closeTapMenu;

function enhanceTapSelect(select) {
  const id = `select-tap-${++nextId}`;
  const labels = [...select.labels];
  const name = select.getAttribute('aria-label') || labels.map(label => {
    const heading = label.cloneNode(true);
    heading.querySelectorAll('select,small').forEach(node => node.remove());
    return heading.textContent.trim();
  }).join(' ');
  const control = document.createElement('div');
  control.className = 'tap-select';
  control.innerHTML = `<button id="${id}" type="button" class="tap-select-trigger" role="combobox"
    aria-expanded="false" aria-controls="${id}-list"><span></span>
    <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
      stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
    </button><div class="select-menu tap-select-menu" hidden>
      <div id="${id}-list" role="listbox"></div><p class="select-message" role="status"></p>
    </div>`;
  const trigger = control.querySelector('button');
  const value = trigger.querySelector('span');
  const menu = control.querySelector('.select-menu');
  const list = menu.querySelector('[role="listbox"]');
  const message = menu.querySelector('[role="status"]');
  const wrappedLabel = select.closest('label');
  const viewport = window.visualViewport;
  const topLayer = typeof menu.showPopover === 'function';
  if (topLayer) menu.setAttribute('popover', 'manual');
  trigger.setAttribute('aria-label', name);
  list.setAttribute('aria-label', name);
  for (const label of labels) label.htmlFor = id;
  select.after(control);
  if (wrappedLabel) wrappedLabel.before(select);
  select.hidden = true;
  controls.set(select, trigger);
  tapControls.set(select, sync);

  let options = [];
  let active = -1;
  const check = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg>';

  function sync() {
    value.textContent = select.selectedOptions[0]?.label || 'Select an option';
    trigger.disabled = select.disabled;
    if (select.required) trigger.setAttribute('aria-required', 'true');
    else trigger.removeAttribute('aria-required');
    if (select.validity.valid) trigger.removeAttribute('aria-invalid');
    if (!menu.hidden) {
      if (trigger.disabled) close();
      else render();
    }
  }

  function fit(event) {
    if (!trigger.isConnected || !trigger.getClientRects().length) {
      close();
      return;
    }
    if (event?.type === 'scroll' && event.target instanceof Node && menu.contains(event.target)) return;
    const rect = trigger.getBoundingClientRect();
    const above = rect.top - (viewport?.offsetTop ?? 0) - 10;
    const below = (viewport ? viewport.height + viewport.offsetTop : innerHeight) - rect.bottom - 10;
    const up = below < Math.min(menu.scrollHeight, 272) && above > below;
    menu.style.maxHeight = `${Math.max(44, Math.min(up ? above : below, 272))}px`;
    if (topLayer) {
      const edge = viewport?.offsetLeft ?? 0;
      const availableWidth = viewport?.width ?? document.documentElement.clientWidth;
      const width = Math.min(Math.max(rect.width, 132), availableWidth - 16);
      menu.style.width = `${width}px`;
      menu.style.left = `${Math.max(edge + 8, Math.min(rect.left, edge + availableWidth - width - 8))}px`;
      menu.style.top = `${up ? rect.top - menu.offsetHeight - 5 : rect.bottom + 5}px`;
    } else menu.classList.toggle('select-menu-up', up);
  }

  function highlight(index, scroll = false) {
    list.children[active]?.classList.remove('active');
    active = index;
    const item = list.children[index];
    if (!item) return;
    item.classList.add('active');
    trigger.setAttribute('aria-activedescendant', item.id);
    if (scroll) {
      const bounds = menu.getBoundingClientRect();
      const row = item.getBoundingClientRect();
      if (row.top < bounds.top) menu.scrollTop -= bounds.top - row.top;
      else if (row.bottom > bounds.bottom) menu.scrollTop += row.bottom - bounds.bottom;
    }
  }

  function render() {
    options = [...select.options].filter(option => !option.hidden && !option.disabled
      && !option.parentElement.disabled && (option.value || !select.required));
    trigger.removeAttribute('aria-activedescendant');
    list.replaceChildren(...options.map((option, index) => {
      const item = document.createElement('div');
      item.id = `${id}-option-${index}`;
      item.dataset.index = index;
      item.setAttribute('role', 'option');
      item.setAttribute('aria-selected', String(option.selected));
      const label = document.createElement('span');
      label.textContent = option.label;
      item.append(label);
      if (option.selected) item.insertAdjacentHTML('beforeend', check);
      return item;
    }));
    message.textContent = options.length ? '' : 'No options available.';
    active = -1;
    menu.scrollTop = 0;
    fit();
    if (!menu.hidden) highlight(Math.max(0, options.findIndex(option => option.selected)), true);
  }

  function dismissOutside(event) {
    if (!control.contains(event.target)) close();
  }

  function close() {
    if (menu.hidden) return;
    if (topLayer && menu.matches(':popover-open')) menu.hidePopover();
    menu.hidden = true;
    control.classList.remove('is-open');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.removeAttribute('aria-activedescendant');
    document.removeEventListener('pointerdown', dismissOutside, true);
    window.removeEventListener('scroll', fit, true);
    window.removeEventListener('resize', fit);
    viewport?.removeEventListener('resize', fit);
    viewport?.removeEventListener('scroll', fit);
    if (closeTapMenu === close) closeTapMenu = undefined;
  }

  function open() {
    closeTapMenu?.();
    closeTapMenu = close;
    menu.hidden = false;
    control.classList.add('is-open');
    if (topLayer) menu.showPopover();
    trigger.setAttribute('aria-expanded', 'true');
    document.addEventListener('pointerdown', dismissOutside, true);
    window.addEventListener('scroll', fit, true);
    window.addEventListener('resize', fit);
    viewport?.addEventListener('resize', fit);
    viewport?.addEventListener('scroll', fit);
    render();
  }

  function choose(index) {
    const option = options[index];
    if (!option) return;
    const changed = select.selectedIndex !== option.index;
    select.selectedIndex = option.index;
    close();
    sync();
    trigger.focus({ preventScroll: true });
    if (changed) {
      select.dispatchEvent(new Event('input', { bubbles: true }));
      select.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }

  trigger.addEventListener('click', () => {
    trigger.focus({ preventScroll: true });
    if (menu.hidden) open();
    else close();
  });
  trigger.addEventListener('keydown', event => {
    if (event.key === 'Tab') close();
    else if (event.key === 'Escape' && !menu.hidden) {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (menu.hidden) open();
      else if (options.length) highlight(Math.max(0, Math.min(active + (event.key === 'ArrowDown' ? 1 : -1), options.length - 1)), true);
    } else if ((event.key === 'Enter' || event.key === ' ') && !menu.hidden) {
      event.preventDefault();
      choose(active);
    }
  });
  list.addEventListener('mousedown', event => event.preventDefault());
  menu.addEventListener('click', event => {
    event.preventDefault();
    const item = event.target.closest('[data-index]');
    if (item) choose(Number(item.dataset.index));
  });
  select.addEventListener('change', sync);
  select.addEventListener('invalid', event => {
    event.preventDefault();
    trigger.setAttribute('aria-invalid', 'true');
    if (select.form?.querySelector(':invalid') !== select) return;
    trigger.focus();
    if (menu.hidden) open();
    message.textContent = 'Choose an option.';
  });
  new MutationObserver(sync).observe(select, { subtree: true, childList: true, attributes: true, characterData: true });
  sync();
}
