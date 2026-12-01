import { createClient } from 'npm:@supabase/supabase-js@2.89.0';

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
};
const reply = (body: object, status = 200) => Response.json(body, { headers, status });
const text = (value: unknown) => typeof value === 'string' ? value.trim() : '';

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (request.method !== 'POST') return reply({ error: 'Unsupported method.' }, 405);
  const authorization = request.headers.get('Authorization');
  if (!authorization?.match(/^Bearer \S+$/i)) return reply({ error: 'Sign in first.' }, 401);
  const url = Deno.env.get('SUPABASE_URL')!;
  const auth = { persistSession: false, autoRefreshToken: false };
  const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authorization } }, auth,
  });
  const { data: scope, error: accessError } = await caller.rpc('prf_agency_account_scope');
  if (accessError || !scope) return reply({ error: 'Agency account management is unavailable.' }, 403);
  const values = await request.json().catch(() => null);
  const name = text(values?.name);
  const email = text(values?.email).toLowerCase();
  const password = typeof values?.password === 'string' ? values.password : '';
  const role = text(values?.role);
  const branches = values?.branches;
  if (!name || name.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    || password.length < 12 || password.length > 72 || !['agency_admin', 'agency_staff'].includes(role)
    || !Array.isArray(branches) || !branches.length || branches.some(branch => typeof branch !== 'string')
    || (!scope.super_admin && (role !== 'agency_staff' || branches.some(branch => !scope.branches.includes(branch))))) {
    return reply({ error: 'Enter a name, valid email, password of 12 to 72 characters, and authorized role and branches.' }, 400);
  }
  const service = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth });
  const { data, error: createError } = await service.auth.admin.createUser({
    email, password, email_confirm: true, app_metadata: { prf_agency_account: true },
  });
  if (createError || !data.user) return reply({ error: 'Could not create the account. Check the email and try again.' }, 400);
  const { error } = await caller.rpc('prf_agency_save_account', {
    target: data.user.id, account_name: name, account_role: role, branch_ids: branches, enabled: true,
  });
  if (error) {
    const { error: cleanupError } = await service.auth.admin.deleteUser(data.user.id);
    if (cleanupError) console.error('Agency account provisioning cleanup failed', data.user.id);
    return reply({ error: 'Could not set up the agency account. Check its branch assignments.' }, 403);
  }
  return reply({ id: data.user.id }, 201);
});
