// Local integration test (no production data): PGLITE_MODULE must point to
// an installed @electric-sql/pglite ESM entry. Auth/Storage/Cron are stubs;
// every application migration, RLS policy and RPC is real.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const db = new PGlite();
const uid = n => '10000000-0000-0000-0000-' + String(n).padStart(12, '0');
const [officer, supervisor, hrd, foreign, coordinator, agencyAdmin, agencyStaff, foreignAgency, admin] = Array.from({length:9},(_,i)=>uid(i+1));
const session = n => '20000000-0000-0000-0000-' + String(n).padStart(12, '0');
const request = n => '30000000-0000-0000-0000-' + String(n).padStart(12, '0');
await db.exec(`create schema auth; create schema storage; create schema cron;
create role anon; create role authenticated; create role service_role bypassrls;
grant usage on schema auth, storage to anon, authenticated, service_role;
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,banned_until timestamptz,raw_app_meta_data jsonb default '{}');
create table auth.sessions(id uuid primary key,user_id uuid references auth.users(id),not_after timestamptz);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text);
alter table storage.objects enable row level security;
create function cron.schedule(text,text,text) returns bigint language sql as $$select 1::bigint$$;`);
const migrations = new URL('../supabase/migrations/', import.meta.url);
const files = readdirSync(migrations).filter(f=>f.endsWith('.sql')).sort();
for (const file of files) {
  const sql=readFileSync(new URL(file,migrations),'utf8').replace('create extension if not exists pg_cron with schema pg_catalog;','-- cron stub');
  await db.exec(sql);
}
console.log('PASS replay of',files.length,'application migrations');
const as = async (id,sql,args=[]) => {
  await db.exec('begin; set local role authenticated;');
  try {
    await db.query("select set_config('request.jwt.claim.sub',$1,true)",[id]);
    const result = await db.query(sql,args);
    await db.exec('commit'); return result.rows;
  } catch (error) { await db.exec('rollback'); throw error; }
};
const rpc = async (id,sql,args=[]) => (await as(id,sql,args))[0].value;
const directory = (id,kind,term='') => rpc(id,'select prf_user_page($1,$2,\'\',0,5) value',[kind,term]);
const workforce = (id,term='') => rpc(id,'select prf_workforce_page($1,0,0,5) value',[term]);
const staff = [[officer,'Test Officer','employee','stage-a'],[supervisor,'Test Supervisor','supervisor','stage-a'],[hrd,'Test HRD','hrd','stage-a'],[foreign,'Test Other Officer','employee','stage-b'],[coordinator,'Test Coordinator','coordinator','stage-a']];
for (const [i,id] of [officer,supervisor,hrd,foreign,coordinator,agencyAdmin,agencyStaff,foreignAgency,admin].entries()) {
  await db.query('insert into auth.users values ($1,$2,now(),null,$3)',[id,'test'+i+'@example.invalid',JSON.stringify(id===admin?{prf_super_admin:true}:([agencyAdmin,agencyStaff,foreignAgency].includes(id)?{prf_agency_account:true}:{}))]);
  await db.query('insert into auth.sessions values ($1,$2,null)',[session(i+1),id]);
}
await db.exec("insert into public.branches(id,name) values ('stage-a','Staging A'),('stage-b','Staging B')");
for (const [id,name,role,branch] of staff) {
  await db.query('insert into public.staff(id,name,account_role,branch_id) values ($1,$2,$3,$4)',[id,name,role,branch]);
  await db.query("insert into prf_staff_departments(staff_id,branch_id,department_id) values($1,$2,'sales')",[id,branch]);
}
await db.query("update staff set can_manage_scpa_users=true where id=$1",[supervisor]);
for (const [id,name,role,branch] of [[agencyAdmin,'Agency Admin Test','agency_admin','stage-a'],[agencyStaff,'Agency Staff Test','agency_staff','stage-a'],[foreignAgency,'Agency Staff Outside','agency_staff','stage-b']])
  await db.query('insert into prf_agency_users(id,name,role,branches) values ($1,$2,$3,array[$4::text])',[id,name,role,branch]);
await db.exec("update prf_workforce_permissions set can_open_workspace=true where subject='employee'; insert into prf_employees(id,first_name,last_name,birthday) values ('40000000-0000-0000-0000-000000000001','Synthetic','Local','1990-01-01'),('40000000-0000-0000-0000-000000000002','Synthetic','Outside','1990-01-01'); insert into prf_employee_branches values ('40000000-0000-0000-0000-000000000001','stage-a'),('40000000-0000-0000-0000-000000000002','stage-b');");
assert.deepEqual((await directory(supervisor,'client','Test')).accounts.map(a=>a.id),[officer]);
assert.equal((await directory(supervisor,'client','Other')).total,0);
assert.deepEqual((await directory(agencyAdmin,'agency','Agency Staff')).accounts.map(a=>a.id),[agencyStaff]);
assert.equal((await directory(agencyAdmin,'agency','Outside')).total,0);
assert.ok((await directory(admin,'client','Other')).accounts.some(a=>a.id===foreign));
await assert.rejects(directory(officer,'client','Test'));
await assert.rejects(directory(agencyStaff,'agency','Test'));
const staffResults=await workforce(officer,'Synthetic');
assert.equal(staffResults.employee_total,1);
assert.equal(staffResults.employees[0].last_name,'Local');
assert.ok(!Object.hasOwn(staffResults.employees[0],'birthday'));
assert.equal((await workforce(officer,'Outside')).employee_total,0);
assert.equal((await workforce(agencyAdmin,'Synthetic')).employee_total,1);
assert.equal((await workforce(agencyAdmin,'Outside')).employee_total,0);
await assert.rejects(as(officer,'select * from prf_employees'));
console.log('PASS actual role-specific user and workforce RPCs, field projection, branch scope and direct access denial');
const form={department_id:'sales',position:'Synthetic Assistant',area:'Test area',schedule:'Day shift',needed:'2027-01-01',headcount:'2',service:'six_months',assignment:'full_time',requisition:'new'};
const submit = (id,r,version=null) => rpc(id,'select to_jsonb(prf_submit($1,$2,$3)) value',[r,JSON.stringify(form),version]);
const decide = (id,r,version,decision,remark='') => rpc(id,'select to_jsonb(prf_decide($1,$2,$3,$4)) value',[r,version,decision,remark]);
await db.query('select prf_push_register($1,$2,$3,$4,$5)',[supervisor,session(2),'https://fcm.googleapis.com/test-supervisor','test','test']);
await db.query('select prf_push_register($1,$2,$3,$4,$5)',[hrd,session(3),'https://fcm.googleapis.com/test-hrd','test','test']);
await db.query('select prf_push_register($1,$2,$3,$4,$5)',[officer,session(1),'https://fcm.googleapis.com/test-officer','test','test']);
await assert.rejects(as(officer,'select * from prf_push_devices'));
await assert.rejects(as(officer,'select * from prf_push_claim()'));
await assert.rejects(db.query('select prf_push_register($1,$2,$3,$4,$5)',[officer,session(2),'https://fcm.googleapis.com/bad','test','test']));
await assert.rejects(db.query('select prf_push_register($1,$2,$3,$4,$5)',[admin,session(9),'https://fcm.googleapis.com/admin','test','test']));
const claim = async () => {
  const rows=(await db.query('select * from prf_push_claim()')).rows;
  for(const row of rows) await db.query('update prf_push_devices set last_event=$1,lease=null,next_check=now() where endpoint=$2 and lease=$3',[row.event_id,row.endpoint,row.lease]);
  return rows.filter(r=>r.should_send).map(r=>r.endpoint).sort();
};
let row=await submit(officer,request(1));
assert.equal(row.status,'supervisor');
assert.equal(row.number,null);
assert.deepEqual(await claim(),['https://fcm.googleapis.com/test-officer','https://fcm.googleapis.com/test-supervisor']);
assert.equal((await as(foreign,'select id from requests where id=$1',[row.id])).length,0);
assert.equal((await as(agencyStaff,'select id from requests where id=$1',[row.id])).length,1);
await assert.rejects(decide(officer,row.id,row.version,'approve'));
await assert.rejects(decide(hrd,row.id,row.version,'approve'));
await assert.rejects(decide(supervisor,row.id,row.version,'return'));
row=await decide(supervisor,row.id,row.version,'return','Confirm headcount');
assert.equal(row.status,'returned');
assert.deepEqual(await claim(),['https://fcm.googleapis.com/test-officer']);
row=await submit(officer,row.id,row.version);
assert.equal(row.status,'supervisor');
await claim();
row=await decide(supervisor,row.id,row.version,'approve');
assert.equal(row.status,'hrd');
assert.deepEqual(await claim(),['https://fcm.googleapis.com/test-hrd','https://fcm.googleapis.com/test-officer']);
await assert.rejects(decide(hrd,row.id,row.version-1,'approve'));
row=await decide(hrd,row.id,row.version,'approve');
assert.equal(row.status,'approved');
assert.match(row.number,/^PRF-\d{4}-\d+$/);
assert.deepEqual(await claim(),['https://fcm.googleapis.com/test-officer']);
assert.ok((await as(officer,'select id from request_events where request_id=$1',[row.id])).length>=5);
assert.equal((await as(foreign,'select id from request_events where request_id=$1',[row.id])).length,0);
const writeWorkforce = (account, action, input) =>
  rpc(account, 'select prf_workforce_write($1,$2) value', [action, JSON.stringify(input)]);
const localEmployee = '40000000-0000-0000-0000-000000000001';
const outsideEmployee = '40000000-0000-0000-0000-000000000002';
const replacement = '40000000-0000-0000-0000-000000000003';
await db.query('insert into prf_employees(id,first_name,last_name,status) values ($1,$2,$3,$4)',
  [replacement,'Test','Replacement','active']);
await db.query("insert into prf_employee_branches values ($1,'stage-a')",[replacement]);
await db.query("update prf_employees set status='active' where id=any($1::uuid[])",[[localEmployee,outsideEmployee]]);
const start = (await db.query('select current_date::text as day')).rows[0].day;
const nextDay = (await db.query('select (current_date+1)::text as day')).rows[0].day;
const deployment = {request_id:row.id,employee_id:localEmployee,starts_on:start,slot:'1'};
await assert.rejects(writeWorkforce(foreignAgency,'deploy',deployment));
await assert.rejects(writeWorkforce(officer,'deploy',deployment));
await assert.rejects(writeWorkforce(agencyStaff,'deploy',{...deployment,employee_id:outsideEmployee}));
const oldDeployment = await writeWorkforce(agencyStaff,'deploy',deployment);
await assert.rejects(writeWorkforce(agencyAdmin,'deploy',deployment));
const substitution = {
  request_id:row.id, deployment_id:oldDeployment, kind:'substitution', instructions:'Synthetic replacement',
};
await assert.rejects(writeWorkforce(officer, 'request_change', substitution));
await db.exec("update prf_workforce_permissions set actions=array_append(actions, 'request_change') where subject='employee'");
await writeWorkforce(officer, 'request_change', substitution);
const changeId = (await db.query('select id from prf_substitution_requests where deployment_id=$1',[oldDeployment])).rows[0].id;
const newDeployment = await writeWorkforce(agencyAdmin, 'deploy', {
  ...deployment, employee_id:replacement, starts_on:nextDay, change_id:changeId,
});
assert.notEqual(newDeployment,oldDeployment);
assert.deepEqual((await db.query('select ends_on::text,kind from prf_employee_deployments where id=$1',[oldDeployment])).rows[0],
  {ends_on:start,kind:'deployment'});
assert.equal((await db.query('select resolved_deployment_id from prf_substitution_requests where id=$1',[changeId])).rows[0].resolved_deployment_id,newDeployment);
console.log('PASS branch-scoped deployment, overlapping slot denial, and substitution resolution');

let denied = await submit(officer,request(3));
await assert.rejects(decide(supervisor,denied.id,denied.version,'disapprove'));
denied = await decide(supervisor,denied.id,denied.version,'disapprove','Synthetic reason');
assert.equal(denied.status,'disapproved');
assert.equal(denied.number,null);
let overridden = await submit(officer,request(4));
await assert.rejects(decide(hrd,overridden.id,overridden.version,'override','Synthetic reason'));
await db.query('update staff set can_override_approval=true where id=$1',[hrd]);
overridden = await decide(hrd,overridden.id,overridden.version,'override','Synthetic reason');
assert.equal(overridden.status,'approved');
assert.match(overridden.number,/^PRF-/);
await assert.rejects(submit(hrd,request(5)));
await as(admin,'select prf_save_approver_request_settings(false,true)');
const auto = await submit(hrd,request(5));
assert.equal(auto.status,'approved');
assert.equal(auto.hrd_submission_auto_approved,true);
assert.match(auto.number,/^PRF-/);
await claim();
console.log('PASS disapproval reasons, permission-gated override, and enabled HRD auto-approval');

// Returning a previously read department request does not clear the read marker.
// The existing pending Officer inbox still needs a fresh alert on resubmission.
await db.exec("insert into prf_request_option_names(kind,name) values ('position','Synthetic Assistant'),('area','Test area')");
const delegatedForm={...form,branch:'Staging A'};
const delegatedSubmit=version=>rpc(coordinator,'select to_jsonb(prf_submit($1,$2,$3)) value',[request(2),JSON.stringify(delegatedForm),version]);
let delegated=await delegatedSubmit(null);
assert.equal(delegated.status,'officer');
assert.deepEqual(await claim(),['https://fcm.googleapis.com/test-officer']);
await as(officer,'select prf_mark_agency_request_read($1)',[delegated.id]);
delegated=await decide(officer,delegated.id,delegated.version,'return','Revise staffing dates');
await claim();
delegated=await delegatedSubmit(delegated.version);
assert.equal(delegated.status,'officer');
assert.ok(delegated.read_officer_ids.includes(officer));
assert.deepEqual(await claim(),['https://fcm.googleapis.com/test-officer'],'Pending officer must receive a resubmission alert, even if the original request was read');
await db.query('delete from auth.sessions where id=$1',[session(1)]);
assert.equal((await db.query('select endpoint from prf_push_devices where user_id=$1',[officer])).rows.length,0);
console.log('PASS submission, return, resubmission, approval sequence, reason rules, stale version, PRF numbering, RLS, scoped push and session removal');
await db.close();
