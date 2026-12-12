import { createClient } from 'npm:@supabase/supabase-js@2.89.0';

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Cache-Control': 'no-store',
};
const reply = (body: object, status = 200) => Response.json(body, { headers, status });
const text = (value: unknown) => typeof value === 'string' ? value.trim() : '';
const agencyRequesterRoles = ['coordinator', 'agency_team_leader', 'agency_supervisor'];
const roles = ['employee', ...agencyRequesterRoles, 'supervisor', 'hrd', 'other'];
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const prfDate = (value: unknown) => typeof value === 'string' && /^(?:20\d{2}|2100)-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (!['GET', 'POST'].includes(req.method)) return reply({ error: 'Unsupported method.' }, 405);

  const token = req.headers.get('Authorization')?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return reply({ error: 'Sign in first.' }, 401);
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: { user }, error: authError } = await db.auth.getUser(token);
  if (authError || !user) return reply({ error: 'Sign in again.' }, 401);
  const superAdmin = user.email_confirmed_at && user.app_metadata.prf_super_admin === true;
  if (!user.email_confirmed_at) return reply({ error: 'Sign in with a confirmed account.' }, 403);
  if (!superAdmin) {
    const caller = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    if (req.method === 'GET') {
      const { data, error } = await caller.rpc('prf_scpa_user_directory');
      if (error) return reply({ error: 'Client account management is unavailable.' }, error.code === '42501' ? 403 : 500);
      return reply(data);
    }
    const { data } = await caller.rpc('prf_context');
    if (!data?.canManageScpaUsers) return reply({ error: 'Client account management is unavailable.' }, 403);
  }

  if (req.method === 'GET') {
    const [branchResult, departmentResult] = await Promise.all([
      db.from('branches').select('id,name,active').order('name'),
      db.from('prf_departments').select('id,name,active').order('name'),
    ]);
    const { data: branches } = branchResult;
    const { data: departments } = departmentResult;
    if (!branches || !departments) return reply({ error: 'Could not load branches and departments.' }, 500);
    const branchNames = new Map(branches.map(branch => [branch.id, branch.name]));
    const accounts = [];
    for (let page: number | null = 1; page; ) {
      const { data, error } = await db.auth.admin.listUsers({ page, perPage: 100 });
      if (error) return reply({ error: 'Could not load user accounts.' }, 500);
      if (!data.users.length) break;
      const clientAccounts = data.users.filter(account => account.app_metadata.prf_agency_account !== true);
      const ids = clientAccounts.map(account => account.id);
      if (!ids.length) {
        page = data.nextPage;
        continue;
      }
      const [profilesResult, membershipsResult, delegatesResult, scopesResult] = await Promise.all([
        db.from('staff')
          .select('id,name,account_role,agency_supervisor,agency_team_leader,officer_code,active,branch_id,supervisor_override,hrd_override,supervisor_overrides,hrd_overrides,can_override_approval,can_skip_supervisor_approval,can_manage_scpa_users,require_officer_approval').in('id', ids),
        db.from('staff_branch_memberships').select('staff_id,branch_id').in('staff_id', ids).order('branch_id'),
        db.from('prf_coordinator_officers').select('coordinator_id,officer_id').in('coordinator_id', ids),
        db.from('prf_staff_departments').select('staff_id,branch_id,department_id').in('staff_id', ids),
      ]);
      const { data: profiles, error: profileError } = profilesResult;
      const { data: memberships, error: membershipError } = membershipsResult;
      const { data: delegates, error: delegateError } = delegatesResult;
      if (profileError) return reply({ error: 'Could not load PRF staff profiles.' }, 500);
      if (membershipError) return reply({ error: 'Could not load branch assignments.' }, 500);
      if (delegateError) return reply({ error: 'Could not load Officer/Agent assignments.' }, 500);
      if (scopesResult.error) return reply({ error: 'Could not load department assignments.' }, 500);
      const scopes = new Map<string, { branch_id: string; department_id: string }[]>();
      for (const { staff_id, branch_id, department_id } of scopesResult.data) {
        const assigned = scopes.get(staff_id) ?? [];
        assigned.push({ branch_id, department_id });
        scopes.set(staff_id, assigned);
      }
      const assignedOfficers = new Map<string, string[]>();
      for (const { coordinator_id, officer_id } of delegates) {
        const officers = assignedOfficers.get(coordinator_id) ?? [];
        officers.push(officer_id);
        assignedOfficers.set(coordinator_id, officers);
      }
      const assigned = new Map<string, string[]>();
      for (const item of memberships) {
        const branches = assigned.get(item.staff_id) ?? [];
        branches.push(item.branch_id);
        assigned.set(item.staff_id, branches);
      }
      const byId = new Map(profiles.map(profile => [profile.id, profile]));
      for (const account of clientAccounts) {
        const profile = byId.get(account.id);
        accounts.push({
          id: account.id, email: account.email ?? '', name: profile?.name ?? '',
          role: profile?.agency_team_leader ? 'agency_team_leader' : profile?.agency_supervisor ? 'agency_supervisor' : profile?.account_role ?? '',
          officer_code: profile?.officer_code ?? '', active: profile?.active ?? null,
          can_override_approval: profile?.can_override_approval ?? false,
          can_skip_supervisor_approval: profile?.can_skip_supervisor_approval ?? false,
          can_manage_scpa_users: profile?.can_manage_scpa_users ?? false,
          require_officer_approval: profile?.require_officer_approval ?? true,
          officer_ids: assignedOfficers.get(account.id) ?? [],
          branch_id: profile?.branch_id ?? '',
          branch_ids: assigned.get(account.id) ?? [],
          departments: scopes.get(account.id) ?? [],
          branch: (assigned.get(account.id) ?? []).map(id => branchNames.get(id)).filter(Boolean).join(', '),
          supervisor_id: profile?.supervisor_override ?? '', hrd_id: profile?.hrd_override ?? '',
          supervisor_ids: profile?.supervisor_overrides.length ? profile.supervisor_overrides : profile?.supervisor_override ? [profile.supervisor_override] : [],
          hrd_ids: profile?.hrd_overrides.length ? profile.hrd_overrides : profile?.hrd_override ? [profile.hrd_override] : [],
          superAdmin: account.app_metadata.prf_super_admin === true,
        });
      }
      page = data.nextPage;
    }
    return reply({ accounts, branches, departments, approvers: accounts.filter(account => account.active && ['supervisor', 'hrd'].includes(account.role))
      .map(({ id, name, role }) => ({ id, name, account_role: role })) });
  }

  const values = await req.json().catch(() => null);
  if (!values || typeof values !== 'object' || Array.isArray(values)) {
    return reply({ error: 'Enter the account details.' }, 400);
  }

  const action = values.action ?? 'create';
  if (!superAdmin && action === 'create' && agencyRequesterRoles.includes(values.role)) {
    return reply({ error: 'Only Super Admin can create agency requester accounts.' }, 403);
  }
  if (!superAdmin && (!['create','save'].includes(action) || !['employee', ...agencyRequesterRoles].includes(values.role)
    || !Array.isArray(values.branch_ids) || values.departments !== undefined
    || values.can_manage_scpa_users !== undefined || values.can_skip_supervisor_approval !== undefined || values.can_override_approval === true)) {
    return reply({ error: 'This account or action is outside your management scope.' }, 403);
  }
  if (action === 'list-prf-records' || action === 'delete-prf-records') {
    const startOn = values.start_on ?? null;
    const endBefore = values.end_before ?? null;
    if ((startOn !== null || endBefore !== null) &&
      (!prfDate(startOn) || !prfDate(endBefore) || startOn >= endBefore)) {
      return reply({ error: 'Choose a valid day, month, or year.' }, 400);
    }
    if (action === 'list-prf-records') {
      const offset = values.offset ?? 0;
      if (!Number.isSafeInteger(offset) || offset < 0) return reply({ error: 'Choose a valid page.' }, 400);
      const shownAt = new Date().toISOString();
      const scoped = () => {
        let query = db.from('requests').select('id,number,requester_name,status,submitted_at,position:form->>position', { count: 'exact' })
          .lte('submitted_at', shownAt);
        if (startOn) query = query.gte('submitted_at', `${startOn}T00:00:00+08:00`).lt('submitted_at', `${endBefore}T00:00:00+08:00`);
        return query.order('submitted_at', { ascending: false }).order('id');
      };
      const { data, count, error, status } = await scoped().range(offset, offset + 24);
      if (offset > 0 && status === 416 && error?.code === 'PGRST103') {
        const reset = await scoped().limit(0);
        if (reset.error) return reply({ error: 'Could not load PRF records.' }, 500);
        return reply({ rows: [], total: reset.count, shown_at: shownAt });
      }
      if (error) return reply({ error: 'Could not load PRF records.' }, 500);
      return reply({ rows: data, total: count, shown_at: shownAt });
    }
    const selected = values.request_ids ?? null;
    if (values.confirmed !== true || !Number.isSafeInteger(values.expected_count) || values.expected_count < 1 ||
      typeof values.shown_at !== 'string' || !Number.isFinite(Date.parse(values.shown_at)) ||
      (selected !== null && (!Array.isArray(selected) || selected.length > 100 ||
        selected.some(id => typeof id !== 'string' || !uuid.test(id))))) {
      return reply({ error: 'Review and confirm the records before deleting.' }, 400);
    }
    const { data, error } = await db.rpc('prf_delete_records', {
      request_ids: selected, start_on: startOn, end_before: endBefore,
      shown_at: values.shown_at, expected_count: values.expected_count,
    });
    if (error?.code === 'P0001') return reply({ error: error.message }, 409);
    if (error) return reply({ error: 'Could not delete the PRF records.' }, 500);
    return reply({ deleted: data });
  }
  if (action === 'create-branch') {
    const branchName = text(values.branch_name);
    if (!branchName || branchName.length > 100) return reply({ error: 'Enter a branch name of 1 to 100 characters.' }, 400);
    const { data, error } = await db.rpc('prf_create_branch', { branch_name: branchName });
    if (error?.code === 'P0001' || error?.code === '23505') return reply({ error: 'That branch already exists.' }, 409);
    if (error) return reply({ error: 'Could not add this branch.' }, 500);
    return reply({ branch: data }, 201);
  }
  if (!['create', 'save', 'reset', 'delete'].includes(action)) return reply({ error: 'Unsupported action.' }, 400);
  const id = text(values.account_id);
  const password = typeof values.password === 'string' ? values.password : '';
  if (['create', 'reset'].includes(action) && (password.length < 12 || new TextEncoder().encode(password).length > 72)) {
    return reply({ error: 'Use a password of at least 12 characters and no more than 72 bytes.' }, 400);
  }
  if (action !== 'create' && !uuid.test(id)) return reply({ error: 'Choose a user account.' }, 400);

  if (action === 'delete') {
    const { data, error } = await db.auth.admin.getUserById(id);
    if (error?.status === 404) return reply({ id });
    if (error || !data.user) return reply({ error: 'Could not check the user account.' }, 500);
    if (data.user.app_metadata.prf_super_admin === true) {
      return reply({ error: 'Super-admin accounts are protected.' }, 403);
    }
    const { data: linked, error: checkError } = await db.from('requests').select('id')
      .or(`requester_id.eq.${id},officer_ids.cs.{${id}},supervisor_ids.cs.{${id}},hrd_ids.cs.{${id}}`).limit(1);
    if (checkError) return reply({ error: 'Could not check the account’s PRF history.' }, 500);
    if (linked.length) return reply({ error: 'This account is linked to PRF history. Account deletion is available once no PRFs reference it.' }, 409);
    const { data: delegated, error: delegatesError } = await db.from('prf_coordinator_officers').select('coordinator_id')
      .eq('officer_id', id).limit(1);
    if (delegatesError) return reply({ error: 'Could not check Coordinator assignments.' }, 500);
    if (delegated.length) return reply({ error: 'Remove this Officer/Agent from Coordinator assignments before deleting the account.' }, 409);

    const avatars = db.storage.from('prf-avatars');
    const path = `${data.user.id}/avatar.jpg`;
    const { data: files, error: listError } = await avatars.list(data.user.id, { search: 'avatar.jpg', limit: 10 });
    if (listError) return reply({ error: 'Could not check the profile photo.' }, 500);
    let photo: Blob | null = null;
    if (files.some(file => file.name === 'avatar.jpg')) {
      const { data: original, error: photoError } = await avatars.download(path);
      if (photoError || !original) return reply({ error: 'Could not prepare the profile photo for deletion.' }, 500);
      photo = original;
      const { error: removeError } = await avatars.remove([path]);
      if (removeError) return reply({ error: 'Could not remove the profile photo.' }, 500);
    }

    const { error: deleteError } = await db.auth.admin.deleteUser(id, false);
    if (!deleteError || deleteError.status === 404) return reply({ id });
    const { data: current, error: statusError } = await db.auth.admin.getUserById(id);
    if (statusError?.status === 404) return reply({ id });
    if (statusError || !current.user) return reply({ error: 'Could not confirm account deletion. Refresh Users and check the account.' }, 500);
    if (photo) {
      const { error: restoreError } = await avatars.upload(path, photo, { contentType: 'image/jpeg' });
      if (restoreError) return reply({ error: 'The account still exists. Its profile photo could not be restored.' }, 500);
    }
    return reply({ error: 'Supabase could not delete the account. Check for linked records or owned Storage objects.' }, 409);
  }

  if (action === 'reset') {
    const { data, error } = await db.auth.admin.getUserById(id);
    if (error || !data.user) return reply({ error: 'User account unavailable.' }, 404);
    if (data.user.app_metadata.prf_super_admin === true) {
      return reply({ error: 'Reset super-admin passwords through the Supabase administrator.' }, 403);
    }
    const { error: resetError } = await db.auth.admin.updateUserById(id, { password });
    if (resetError?.code === 'weak_password') return reply({ error: 'Choose a stronger password.' }, 400);
    if (resetError) return reply({ error: 'Could not reset this password.' }, 500);
    return reply({ email: data.user.email });
  }

  const email = text(values.email).toLowerCase();
  const name = text(values.name);
  const branchIds = Array.isArray(values.branch_ids) ? [...new Set<string>(values.branch_ids.map(text))] : null;
  if (values.branch_ids !== undefined && (!branchIds?.length || branchIds.some(id => !id || id.length > 100))) {
    return reply({ error: 'Choose at least one branch.' }, 400);
  }
  const requestedBranch = text(values.branch_id);
  const branchId = branchIds ? (branchIds.includes(requestedBranch) ? requestedBranch : branchIds[0]) : requestedBranch;
  const previousBranch = text(values.branch);
  const role = text(values.role);
  const agencyRequester = agencyRequesterRoles.includes(role);
  const active = action === 'create' || values.active === 'true';
  const supervisor_id = text(values.supervisor_id) || null;
  const hrd_id = text(values.hrd_id) || null;
  const usesRosters = values.supervisor_ids !== undefined || values.hrd_ids !== undefined;
  const validRoster = (value: unknown) => Array.isArray(value) && value.length <= 100 &&
    value.every(id => typeof id === 'string' && uuid.test(id));
  if (usesRosters && (!validRoster(values.supervisor_ids) || !validRoster(values.hrd_ids))) {
    return reply({ error: 'Choose up to 100 approvers for each stage.' }, 400);
  }
  if ((action === 'create' && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)) ||
    !name || name.length > 100 || !roles.includes(role)
    || (action === 'save' && !['true', 'false'].includes(values.active))) {
    return reply({ error: 'Enter a valid email, name, and role.' }, 400);
  }
  if (!(branchId || previousBranch) || branchId.length > 100 || previousBranch.length > 100) {
    return reply({ error: 'Choose an existing branch.' }, 400);
  }
  if (!usesRosters && (Boolean(supervisor_id) !== Boolean(hrd_id)
    || (supervisor_id && hrd_id &&
      (!uuid.test(supervisor_id) || !uuid.test(hrd_id) || supervisor_id === hrd_id || id === supervisor_id || id === hrd_id)))) {
    return reply({ error: 'Choose two distinct approvers.' }, 400);
  }
  // Older clients may still send a branch name. Both paths must resolve an existing branch.
  const { data: branch, error: branchError } = await db.from('branches').select('id,active')
    .eq(branchId ? 'id' : 'name', branchId || previousBranch).maybeSingle();
  if (branchError) return reply({ error: 'Could not check the selected branch.' }, 500);
  if (!branch) return reply({ error: 'Choose an existing branch.' }, 400);
  if (action === 'create' && !branch.active) return reply({ error: 'Choose an active branch.' }, 400);
  if (action === 'create' && branchIds) {
    const { count, error } = await db.from('branches').select('id', { count: 'exact', head: true }).in('id', branchIds).eq('active', true);
    if (error) return reply({ error: 'Could not check the selected branches.' }, 500);
    if (count !== branchIds.length) return reply({ error: 'Choose active branches.' }, 400);
  }
  if ((values.can_override_approval !== undefined && typeof values.can_override_approval !== 'boolean')
    || (values.can_skip_supervisor_approval !== undefined && typeof values.can_skip_supervisor_approval !== 'boolean')
    || (values.can_manage_scpa_users !== undefined && typeof values.can_manage_scpa_users !== 'boolean')) {
    return reply({ error: 'Choose valid account permissions.' }, 400);
  }
  if (agencyRequester && (!validRoster(values.officer_ids) ||
    typeof values.require_officer_approval !== 'boolean')) {
    return reply({ error: 'Choose whether Officer/Agent approval is required and check the assigned accounts.' }, 400);
  }
  if (agencyRequester && action === 'create' && values.officer_ids.length) {
    const officerIds = [...new Set<string>(values.officer_ids)];
    const { data: officers, error } = await db.from('staff').select('id').in('id', officerIds)
      .eq('active', true).eq('account_role', 'employee');
    const { data: memberships, error: membershipError } = await db.from('staff_branch_memberships')
      .select('staff_id').in('staff_id', officerIds).in('branch_id', branchIds ?? [branch.id]);
    if (error || membershipError) return reply({ error: 'Could not check Officer/Agent assignments.' }, 500);
    if (officers.length !== officerIds.length || new Set(memberships.map(member => member.staff_id)).size !== officerIds.length) {
      return reply({ error: 'Choose active Officer/Agent accounts with at least one shared branch.' }, 400);
    }
  }
  const profile = { name, branch_id: branch.id, ...(branchIds ? { branch_ids: branchIds } : {}), role, active, supervisor_id, hrd_id,
    ...(values.departments === undefined ? {} : { departments: values.departments }),
    ...(role === 'employee' ? { officer_code: text(values.officer_code) } : {}),
    ...(agencyRequester ? { officer_ids: values.officer_ids, require_officer_approval: values.require_officer_approval } : {}),
    ...(usesRosters ? { supervisor_ids: values.supervisor_ids, hrd_ids: values.hrd_ids } : {}),
    ...(values.can_override_approval === undefined ? {} : { can_override_approval: values.can_override_approval }),
    ...(values.can_skip_supervisor_approval === undefined ? {} : { can_skip_supervisor_approval: values.can_skip_supervisor_approval }),
    ...(values.can_manage_scpa_users === undefined ? {} : { can_manage_scpa_users: values.can_manage_scpa_users }) };
  const save = (target: string, creating: boolean) => db.rpc('prf_save_scpa_account', {
    actor_id: user.id, user_id: target, profile, creating,
  });
  const saveError = (error: {code: string; message: string}) => {
    if (error.code === '42501') return reply({ error: error.message }, 403);
    if (error.code === 'P0001') return reply({ error: error.message }, 409);
    if (error.code === '23503') return reply({ error: 'User account unavailable.' }, 404);
    return reply({ error: 'Could not save the PRF profile.' }, 500);
  };
  if (action === 'save') {
    const { error } = await save(id, false);
    return error ? saveError(error) : reply({ id });
  }

  if (supervisor_id && hrd_id) {
    const { data, error } = await db.from('staff').select('id,account_role').eq('active', true).in('id', [supervisor_id, hrd_id]);
    if (error) return reply({ error: 'Could not check PRF approvers.' }, 500);
    if (!data.some(p => p.id === supervisor_id && p.account_role === 'supervisor')
      || !data.some(p => p.id === hrd_id && p.account_role === 'hrd')) {
      return reply({ error: 'Choose active approvers for the correct stages.' }, 400);
    }
  }
  const { data, error } = await db.auth.admin.createUser({
    email, password, email_confirm: true, app_metadata: superAdmin ? { prf_staff: profile } : {},
  });
  if (error?.code === 'email_exists' || error?.code === 'user_already_exists') {
    return reply({ error: 'An account already exists for this email.' }, 409);
  }
  if (error?.code === 'weak_password') return reply({ error: 'Choose a stronger initial password.' }, 400);
  if (error || !data.user) return reply({ error: 'Could not create the account. Check the details and try again.' }, 500);
  if (!superAdmin) {
    const { error: profileError } = await save(data.user.id, true);
    if (profileError) {
      const { error: cleanupError } = await db.auth.admin.deleteUser(data.user.id);
      if (cleanupError) console.error('Scoped account provisioning cleanup failed', data.user.id);
      return saveError(profileError);
    }
  }
  return reply({ id: data.user.id, email }, 201);
});
