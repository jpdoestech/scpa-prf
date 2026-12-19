const version = document.querySelector('meta[name="prf-build"]').content;
const connectionMessages = {
  Offline: 'You’re offline. Reconnect before saving.',
  Reconnecting: 'Reconnecting to the portal…',
};

export const appToolsButton = '<button class="button secondary" type="button" data-pwa-action="settings" aria-haspopup="dialog">App settings</button>';
export const appToolsNotice = `<div class="pwa-notice" data-pwa-notice hidden>
  <span data-pwa-connection role="status" hidden></span>
  <div class="actions" data-pwa-update hidden>
    <button class="button secondary" type="button" data-pwa-action="settings" aria-haspopup="dialog">Update available</button>
    <button class="button secondary" type="button" data-pwa-action="later">Later</button>
  </div>
</div>`;

function installHelp() {
  if (/iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) {
    return 'In Safari, tap Share, then Add to Home Screen. Enable Open as Web App if offered, then tap Add.';
  }
  return 'In your browser’s menu, choose Install app or Add to Home screen when available. You can also bookmark the portal.';
}

export function startAppTools({ root, openDialog, dirty, busy, hasSession, revalidateSession }) {
  const displayMode = matchMedia('(display-mode: standalone)');
  let installed = displayMode.matches || navigator.standalone === true;
  let installPrompt;
  let registration;
  let status = navigator.onLine ? 'Checking connection' : 'Offline';
  let nextVersion;
  let dismissedVersion;
  let checkController;
  let checkTimer;
  let applying = false;
  let settingsOpen = false;
  let warnOnExit = false;
  let disconnected = false;
  let idleTimer;
  let lastActivity = Date.now();
  let offlineLock;
  let revalidation;
  const offlineIdleTime = 15 * 60_000;

  function trackOfflineIdle() {
    clearTimeout(idleTimer);
    if (!disconnected || offlineLock || !hasSession()) return;
    const remaining = offlineIdleTime - (Date.now() - lastActivity);
    if (remaining > 0) {
      idleTimer = setTimeout(trackOfflineIdle, remaining);
      return;
    }
    offlineLock = document.createElement('dialog');
    offlineLock.className = 'option-dialog pwa-offline-lock';
    offlineLock.setAttribute('aria-labelledby', 'pwa-lock-title');
    offlineLock.innerHTML = '<h2 id="pwa-lock-title" tabindex="-1" autofocus>Portal locked</h2><p>Reconnect to verify your account and continue.</p>';
    offlineLock.addEventListener('cancel', event => event.preventDefault());
    document.body.append(offlineLock);
    offlineLock.showModal();
  }

  function connectionLost() {
    if (!disconnected) lastActivity = Date.now();
    disconnected = true;
    trackOfflineIdle();
  }

  async function restoreConnection() {
    if (!disconnected) return;
    if (hasSession()) {
      revalidation ??= revalidateSession().finally(() => { revalidation = null; });
      await revalidation;
    }
    if (!navigator.onLine) return;
    disconnected = false;
    clearTimeout(idleTimer);
    offlineLock?.close();
    offlineLock?.remove();
    offlineLock = null;
  }

  const warn = event => {
    if (!dirty() && !busy()) return;
    event.preventDefault();
    event.returnValue = true;
  };
  const canReload = () => Boolean(nextVersion && status === 'Online'
    && navigator.onLine && !dirty() && !busy());
  const setText = (element, value) => {
    if (element.textContent !== value) element.textContent = value;
  };
  const refresh = () => {
    const shouldWarn = Boolean(dirty() || busy());
    if (shouldWarn !== warnOnExit) {
      warnOnExit = shouldWarn;
      if (shouldWarn) window.addEventListener('beforeunload', warn);
      else window.removeEventListener('beforeunload', warn);
    }
    const notice = root.querySelector('[data-pwa-notice]');
    const message = connectionMessages[status];
    const offer = Boolean(nextVersion && dismissedVersion !== nextVersion);
    if (notice) {
      notice.hidden = !message && !offer;
      const connection = notice.querySelector('[data-pwa-connection]');
      setText(connection, message || '');
      connection.hidden = !message;
      notice.querySelector('[data-pwa-update]').hidden = !offer;
    }
    const settings = document.querySelector('[data-pwa-settings]');
    if (!settings) return;
    setText(settings.querySelector('[data-pwa-status]'), status);
    settings.querySelector('[data-pwa-action="install"]').hidden = installed || !installPrompt;
    setText(settings.querySelector('[data-pwa-install-help]'),
      installed ? 'Installed on this device.' : installPrompt ? '' : installHelp());
    settings.querySelector('[data-pwa-update-settings]').hidden = !nextVersion;
    settings.querySelector('[data-pwa-action="reload"]').disabled = applying || !canReload();
    setText(settings.querySelector('[data-pwa-update-help]'),
      status !== 'Online' ? 'Reconnect before updating.'
        : dirty() || busy() ? 'Finish saving or discard your changes before updating.'
          : 'Reload to open the new version.');
  };

  function offline() {
    clearTimeout(checkTimer);
    checkController?.abort();
    status = 'Offline';
    connectionLost();
    refresh();
  }

  async function checkVersion() {
    clearTimeout(checkTimer);
    if (!navigator.onLine) return offline();
    if (document.hidden) return;
    checkController?.abort();
    const check = checkController = new AbortController();
    let timedOut = false;
    const timeout = setTimeout(() => { timedOut = true; check.abort(); }, 8000);
    if (status === 'Offline') status = 'Reconnecting';
    refresh();
    try {
      // Protected previews require the hosting session cookie even for the version file.
      const response = await fetch('/version.json', {
        cache: 'no-store', credentials: 'same-origin', mode: 'same-origin', redirect: 'error', signal: check.signal,
      });
      if (!response.ok) throw new Error('Version check failed');
      const data = await response.json();
      if (typeof data.version !== 'string' || !/^[a-f0-9]{16}$/.test(data.version)) throw new Error('Invalid build version');
      if (check.signal.aborted) return;
      await restoreConnection();
      if (check.signal.aborted) return;
      status = 'Online';
      const newer = data.version === version ? undefined : data.version;
      if (newer && newer !== nextVersion) void registration?.update().catch(() => {});
      nextVersion = newer;
      return true;
    } catch {
      if (checkController === check && navigator.onLine && (!check.signal.aborted || timedOut)) {
        status = 'Reconnecting';
        connectionLost();
      }
    } finally {
      clearTimeout(timeout);
      if (checkController === check && navigator.onLine && (!check.signal.aborted || timedOut)) {
        refresh();
        checkTimer = setTimeout(checkVersion, status === 'Online' ? 300_000 : 15_000);
      }
    }
  }

  async function reloadWithUpdate() {
    if (!canReload() || applying) return;
    applying = true;
    refresh();
    try {
      if (!await checkVersion() || !canReload()) return;
      // Root navigation uses the network, including while a waiting worker activates.
      registration?.waiting?.postMessage({ type: 'activate-prf-update', version: nextVersion });
      location.reload();
    } finally {
      applying = false;
      refresh();
    }
  }

  document.addEventListener('click', async event => {
    const control = event.target.closest('button[data-pwa-action]');
    if (!control) return;
    const action = control.dataset.pwaAction;
    if (action === 'later') {
      dismissedVersion = nextVersion;
      refresh();
      return;
    }
    if (action === 'reload') return reloadWithUpdate();
    if (action === 'install' && installPrompt) {
      const prompt = installPrompt;
      installPrompt = undefined;
      try {
        await prompt.prompt();
        if ((await prompt.userChoice).outcome === 'accepted') installed = true;
      } catch { /* The instructions remain available if the browser rejects the prompt. */ }
      refresh();
      return;
    }
    if (action !== 'settings' || settingsOpen) return;
    settingsOpen = true;
    try {
      const closed = openDialog(control, `<div class="pwa-settings" data-pwa-settings>
        <p class="muted small">Build ${version}</p>
        <p role="status" data-pwa-status></p>
        <div class="pwa-settings-section" data-pwa-update-settings hidden>
          <h3>Update available</h3>
          <p class="muted small" data-pwa-update-help></p>
          <button class="button primary" type="button" data-pwa-action="reload">Reload and update</button>
        </div>
        <div class="pwa-settings-section">
          <h3>Installation</h3>
          <p class="muted small" data-pwa-install-help></p>
          <button class="button primary" type="button" data-pwa-action="install" hidden>Install app</button>
        </div>
      </div>
      <div class="actions option-dialog-footer">
        <button class="button secondary" type="button" data-action="dismiss-option-dialog" autofocus>Close</button>
      </div>`);
      refresh();
      await closed;
    } finally {
      settingsOpen = false;
      refresh();
    }
  });

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    if (!installed) installPrompt = event;
    refresh();
  });
  window.addEventListener('appinstalled', () => {
    installed = true;
    installPrompt = undefined;
    refresh();
  });
  displayMode.addEventListener?.('change', () => {
    installed = displayMode.matches || navigator.standalone === true;
    refresh();
  });
  window.addEventListener('online', checkVersion);
  window.addEventListener('offline', offline);
  document.addEventListener('visibilitychange', checkVersion);
  window.addEventListener('pageshow', event => { if (event.persisted) void checkVersion(); });
  const activity = () => {
    lastActivity = Date.now();
    if (disconnected) trackOfflineIdle();
  };
  document.addEventListener('pointerdown', activity, { passive: true });
  document.addEventListener('keydown', activity);
  document.addEventListener('input', () => queueMicrotask(refresh));
  document.addEventListener('change', () => queueMicrotask(refresh));
  new MutationObserver(refresh).observe(root, { childList: true, subtree: true });
  if (window.isSecureContext && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' })
      .then(worker => { registration = worker; }).catch(() => {});
  }
  void checkVersion();
  return { refresh };
}
