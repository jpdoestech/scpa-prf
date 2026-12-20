// Position disclosure panels inside the visual viewport, not the trigger's
// containing block. Native details keeps keyboard and dismissal semantics.
const selector = 'details:is(.account-menu,.user-tools,.workspace-menu)';
export const openAnchoredMenus = `${selector}[open]`;
const gap = 7;

export function menuBounds(anchor, viewport, size, preferAbove = false, rtl = false) {
  const above = Math.max(0, Math.min(viewport.bottom, anchor.top - gap) - viewport.top);
  const below = Math.max(0, viewport.bottom - Math.max(viewport.top, anchor.bottom + gap));
  const up = preferAbove ? above >= size.height || above >= below : below < size.height && above > below;
  const maxHeight = up ? above : below;
  const height = Math.min(size.height, maxHeight);
  const left = Math.max(viewport.left, Math.min(rtl ? anchor.left : anchor.right - size.width, viewport.right - size.width));
  const top = up ? Math.min(viewport.bottom, anchor.top - gap) - height : Math.max(viewport.top, anchor.bottom + gap);
  return { left, top, maxHeight };
}

function fit(menu) {
  const anchor = menu.querySelector('summary');
  const panel = menu.querySelector('.account-menu-panel, .user-tools-list, .workspace-menu-panel');
  if (!anchor || !panel) return;
  const rect = anchor.getBoundingClientRect();
  const vv = window.visualViewport;
  const css = getComputedStyle(panel);
  const left = (vv?.offsetLeft ?? 0) + parseFloat(css.scrollMarginLeft);
  const top = (vv?.offsetTop ?? 0) + parseFloat(css.scrollMarginTop);
  const right = (vv?.offsetLeft ?? 0) + (vv?.width ?? document.documentElement.clientWidth) - parseFloat(css.scrollMarginRight);
  const bottom = (vv?.offsetTop ?? 0) + (vv?.height ?? window.innerHeight) - parseFloat(css.scrollMarginBottom);
  if (right <= left || bottom <= top || rect.bottom <= top || rect.top >= bottom || rect.right <= left || rect.left >= right) {
    menu.open = false;
    return;
  }
  panel.style.setProperty('--menu-max-width', `${right - left}px`);
  panel.classList.add('menu-positioned');
  // scrollHeight retains the natural content height after vertical clamping.
  const bounds = menuBounds(rect, {left, top, right, bottom}, {
    width: panel.getBoundingClientRect().width,
    height: panel.scrollHeight + panel.offsetHeight - panel.clientHeight
  }, menu.matches('.account-menu, [data-workspace-menu="notifications"]') && matchMedia('(min-width:820px)').matches, css.direction === 'rtl');
  // In an unusually small viewport neither side may have a useful region.
  // Keep the whole menu reachable, even if it must overlap its trigger.
  const usable = bounds.maxHeight >= 44 ? bounds : { left: bounds.left, top, maxHeight: bottom - top };
  panel.style.setProperty('--menu-left', `${usable.left}px`);
  panel.style.setProperty('--menu-top', `${usable.top}px`);
  panel.style.setProperty('--menu-max-height', `${usable.maxHeight}px`);
}

export function setupAnchoredMenus(root, prepare) {
  let pending = 0;
  const reposition = () => {
    if (pending || !root.querySelector(openAnchoredMenus)) return;
    pending = requestAnimationFrame(() => {
      pending = 0;
      root.querySelectorAll(openAnchoredMenus).forEach(fit);
    });
  };
  root.addEventListener('toggle', event => {
    const menu = event.target;
    if (!menu.matches(selector)) return;
    if (menu.open) {
      for (const other of root.querySelectorAll(openAnchoredMenus)) if (other !== menu) other.open = false;
      prepare?.(menu);
      fit(menu);
    }
    else menu.querySelector('.menu-positioned')?.classList.remove('menu-positioned');
  }, true);
  document.addEventListener('click', event => {
    for (const menu of root.querySelectorAll(openAnchoredMenus)) {
      if (!menu.contains(event.target)) menu.open = false;
    }
  });
  window.addEventListener('resize', reposition);
  window.addEventListener('scroll', reposition, { passive: true });
  window.visualViewport?.addEventListener('resize', reposition);
  window.visualViewport?.addEventListener('scroll', reposition);
}
