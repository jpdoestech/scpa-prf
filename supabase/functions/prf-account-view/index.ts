import { createClient } from 'npm:@supabase/supabase-js@2.89.0';
import { accountViewRoute, uuid } from './routes.ts';

const url = Deno.env.get('SUPABASE_URL')!;
const secret = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
const auth = { persistSession: false, autoRefreshToken: false };
const service = createClient(url, secret, { auth });
const forwardedHeaders = ['accept', 'content-type', 'prefer', 'range', 'range-unit'];
const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': [
    'authorization', 'apikey', 'content-type', 'x-client-info', 'x-prf-view', 'x-prf-method', 'x-prf-path',
    ...forwardedHeaders.map(name => 'x-prf-upstream-' + name),
  ].join(', '),
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Expose-Headers': 'content-range, range-unit',
  'Cache-Control': 'no-store',
};
const reply = (body: object, status = 200) => Response.json(body, { headers, status });
const error = (message: string, status: number) => reply({ message }, status);
const encoder = new TextEncoder();
const encryptionKey = crypto.subtle.digest('SHA-256', encoder.encode('prf-account-view:' + secret))
  .then(bytes => crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']));
const encode = (value: Uint8Array) => btoa(String.fromCharCode(...value));
const decode = (value: string) => Uint8Array.from(atob(value), char => char.charCodeAt(0));

async function encrypt(token: string, sessionId: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: encoder.encode(sessionId) },
    await encryptionKey, encoder.encode(token));
  return encode(iv) + '.' + encode(new Uint8Array(data));
}

async function decrypt(token: string, sessionId: string) {
  const [iv, data] = token.split('.');
  const bytes = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: decode(iv), additionalData: encoder.encode(sessionId) },
    await encryptionKey, decode(data));
  return new TextDecoder().decode(bytes);
}

function verifiedSessionId(token: string) {
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replaceAll('-', '+').replaceAll('_', '/')));
    return typeof payload.session_id === 'string' && uuid.test(payload.session_id) ? payload.session_id : null;
  } catch { return null; }
}

function isBanned(account: { id: string }) {
  const until = (account as { banned_until?: string }).banned_until;
  return Boolean(until && Date.parse(until) > Date.now());
}

async function targetIsActive(id: string) {
  const [staff, agency] = await Promise.all([
    service.from('staff').select('id').eq('id', id).eq('active', true).maybeSingle(),
    service.from('prf_agency_users').select('id').eq('id', id).eq('active', true).maybeSingle(),
  ]);
  return !staff.error && !agency.error && Boolean(staff.data || agency.data);
}

Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (request.method !== 'POST') return error('Unsupported method.', 405);

  const token = request.headers.get('Authorization')?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return error('Sign in first.', 401);
  const { data: { user }, error: authError } = await service.auth.getUser(token);
  if (authError || !user) return error('Sign in again.', 401);
  const actorSession = verifiedSessionId(token);
  if (!actorSession || !user.email_confirmed_at || user.app_metadata.prf_super_admin !== true) {
    return error('Super Admin access is required.', 403);
  }

  try {
    const sessionId = request.headers.get('x-prf-view');
    const command = sessionId ? null : await request.json().catch(() => null);
    if (command?.action === 'start') {
      const targetId = command.target;
      if (typeof targetId !== 'string' || !uuid.test(targetId) || targetId === user.id ||
        !await targetIsActive(targetId)) return error('Choose another active portal account.', 400);

      const target = await service.auth.admin.getUserById(targetId);
      const account = target.data.user;
      if (target.error || !account?.email || !account.email_confirmed_at || account.app_metadata.prf_super_admin === true ||
        isBanned(account)) {
        return error('This account is unavailable for account view.', 403);
      }

      const link = await service.auth.admin.generateLink({ type: 'magiclink', email: account.email });
      if (link.error || !link.data.properties?.hashed_token) return error('Could not open this account. Try again shortly.', 502);
      const targetClient = createClient(url, anon, { auth });
      const verification = await targetClient.auth.verifyOtp({ token_hash: link.data.properties.hashed_token, type: 'email' });
      const authSession = verification.data.session;
      if (verification.error || !authSession || authSession.user.id !== targetId || !authSession.expires_at) {
        return error('Could not verify the selected account.', 502);
      }

      // Retain only the short-lived access token. The refresh token never leaves this function.
      const id = crypto.randomUUID();
      const expiresAt = new Date(Math.min(Date.now() + 15 * 60_000, authSession.expires_at * 1000)).toISOString();
      const cleared = await service.from('prf_account_view_sessions').update({ target_token: null })
        .lt('expires_at', new Date().toISOString()).not('target_token', 'is', null);
      if (cleared.error) {
        await service.auth.admin.signOut(authSession.access_token, 'local');
        return error('Could not prepare the account view session.', 503);
      }
      const saved = await service.from('prf_account_view_sessions').insert({
        id, actor_id: user.id, actor_session: actorSession, target_id: targetId,
        target_token: await encrypt(authSession.access_token, id), expires_at: expiresAt,
      });
      if (saved.error) {
        await service.auth.admin.signOut(authSession.access_token, 'local');
        return error('Could not record the account view session.', 503);
      }
      return reply({
        id, mode: 'read', expiresAt,
        account: { id: targetId, email: account.email, user_metadata: { prf_display_name: account.user_metadata.prf_display_name } },
      });
    }

    const id = sessionId ?? command?.id;
    if (typeof id !== 'string' || !uuid.test(id)) return error('Account view has ended.', 410);
    const owned = () => service.from('prf_account_view_sessions')
      .select('id,target_id,mode,target_token,expires_at')
      .eq('id', id).eq('actor_id', user.id).eq('actor_session', actorSession).is('closed_at', null)
      .gt('expires_at', new Date().toISOString());
    const selected = await owned().maybeSingle();
    const active = selected.data;
    if (selected.error) return error('Could not check the account view session.', 503);
    if (!active?.target_token) return error('Account view has ended.', 410);

    if (command?.action === 'stop') {
      const closed = await service.from('prf_account_view_sessions').update({
        closed_at: new Date().toISOString(), target_token: null,
      }).eq('id', id);
      if (closed.error) return error('Could not end account view.', 503);
      const revoked = await service.auth.admin.signOut(await decrypt(active.target_token, id), 'local');
      if (revoked.error) console.error('Could not revoke closed account view session', id);
      return reply({ closed: true });
    }

    const [isActive, target] = await Promise.all([
      targetIsActive(active.target_id), service.auth.admin.getUserById(active.target_id),
    ]);
    if (!isActive) return error('The selected account is no longer active.', 410);
    const targetUser = target.data.user;
    if (target.error || !targetUser?.email_confirmed_at || targetUser.app_metadata.prf_super_admin === true ||
      isBanned(targetUser)) {
      return error('The selected account is unavailable.', 410);
    }

    if (command?.action === 'mode') {
      const mode = command.mode;
      if (!['read', 'edit'].includes(mode)) return error('Choose Read mode or Edit mode.', 400);
      const audit = await service.from('prf_account_view_events').insert({
        session_id: id, mode, operation: 'change_mode',
      });
      if (audit.error) return error('Could not record the mode change.', 503);
      const changed = await service.from('prf_account_view_sessions').update({ mode }).eq('id', id)
        .is('closed_at', null).gt('expires_at', new Date().toISOString()).select('id').maybeSingle();
      if (changed.error || !changed.data) return error('Could not change the account view mode.', 409);
      return reply({ mode });
    }

    if (!sessionId) return error('Unsupported account view operation.', 400);
    const path = request.headers.get('x-prf-path') ?? '';
    const method = request.headers.get('x-prf-method') ?? '';
    if (!path.startsWith('/') || path.startsWith('//') || path.includes('\\') || path.length > 8000) {
      return error('Invalid account view path.', 400);
    }
    const upstreamUrl = new URL(path, url);
    if (upstreamUrl.origin !== new URL(url).origin || upstreamUrl.hash) return error('Invalid account view path.', 400);
    const route = accountViewRoute(upstreamUrl.pathname, method, active.target_id);
    if (!route || (route.write && active.mode !== 'edit')) {
      return error(active.mode === 'read' ? 'Read mode does not allow this action.' : 'This action is unavailable in account view.', 403);
    }
    const body = method === 'POST' ? await request.text() : undefined;
    if (body && body.length > 256_000) return error('The request is too large.', 413);
    let auditId: number | undefined;
    if (route.write) {
      const input = body ? JSON.parse(body) : {};
      const recordId = [input.request_id, input.draft_id, input.account_id].find(value => typeof value === 'string' && uuid.test(value));
      const audit = await service.from('prf_account_view_events').insert({
        session_id: id, mode: active.mode, operation: route.operation, record_id: recordId ?? null,
      }).select('id').single();
      if (audit.error) return error('Could not record this action.', 503);
      auditId = audit.data.id;
    }

    const forwarded = new Headers({ apikey: anon, Authorization: 'Bearer ' + await decrypt(active.target_token, id) });
    for (const name of forwardedHeaders) {
      const value = request.headers.get('x-prf-upstream-' + name);
      if (value) forwarded.set(name, value);
    }
    const upstream = await fetch(upstreamUrl, { method, headers: forwarded, body, redirect: 'error', signal: request.signal });
    if (auditId !== undefined) {
      const result = await service.from('prf_account_view_events').update({ response_status: upstream.status }).eq('id', auditId);
      if (result.error) console.error('Account view audit outcome unavailable', auditId, upstream.status);
    }
    const response = new Headers(headers);
    for (const name of ['content-type', 'content-range', 'range-unit']) {
      const value = upstream.headers.get(name);
      if (value) response.set(name, value);
    }
    return new Response(upstream.body, { status: upstream.status, headers: response });
  } catch {
    return error('Could not complete the account view operation.', 502);
  }
});
