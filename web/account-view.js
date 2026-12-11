let current = null;

export const currentAccountView = () => current;
export const setAccountView = view => { current = view; };

const passHeaders = ['accept', 'content-type', 'prefer', 'range', 'range-unit'];

export async function accountViewFetch(input, init) {
  if (!current) return fetch(input, init);
  const request = new Request(input, init);
  const url = new URL(request.url);
  if (url.pathname.startsWith('/auth/v1/')) {
    // The primary session handles refresh, sign-out and identity checks.
    if (['/auth/v1/user', '/auth/v1/logout', '/auth/v1/token'].includes(url.pathname) &&
      !(url.pathname === '/auth/v1/user' && request.method !== 'GET') &&
      !(url.pathname === '/auth/v1/token' && url.searchParams.get('grant_type') !== 'refresh_token')) {
      return fetch(request);
    }
    return Response.json({ message: 'Exit account view to change sign-in settings.' }, { status: 403 });
  }

  const headers = new Headers({
    'x-prf-view': current.id,
    'x-prf-path': url.pathname + url.search,
    'x-prf-method': request.method,
  });
  for (const name of ['authorization', 'apikey']) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  for (const name of passHeaders) {
    const value = request.headers.get(name);
    if (value) headers.set('x-prf-upstream-' + name, value);
  }
  return fetch(new URL('/functions/v1/prf-account-view', url), {
    method: 'POST', headers, signal: request.signal,
    body: request.body ? await request.arrayBuffer() : undefined,
  });
}

export async function accountViewCommand(supabase, config, command) {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error('Sign in again.');
  const response = await fetch(new URL('/functions/v1/prf-account-view', config.url), {
    method: 'POST',
    headers: { authorization: 'Bearer ' + data.session.access_token, apikey: config.key, 'content-type': 'application/json' },
    body: JSON.stringify(command),
  });
  if (response.status === 410 && command.action === 'stop') return { closed: true };
  const result = await response.json();
  if (!response.ok) throw new Error(result.message ?? 'Could not update account view.');
  return result;
}
