// Isolated handler contract test: actual TypeScript compiled, network and Deno mocked.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { transform } from 'esbuild';
const source = readFileSync(new URL('../supabase/functions/prf-push/index.ts', import.meta.url), 'utf8').replace(/^import .*;$/gm, '');
const { code } = await transform(source, {loader:'ts'});
const session = '20000000-0000-0000-0000-000000000001';
const token = 'a.' + Buffer.from(JSON.stringify({session_id:session})).toString('base64url') + '.c';
const env = {PRF_PUSH_VAPID_PUBLIC:'key',PRF_PUSH_VAPID_PRIVATE:'private',PRF_PUSH_VAPID_SUBJECT:'mailto:test@example.test',PRF_PUSH_WORKER_SECRET:'x'.repeat(32)};
let handler, valid=true, claims=[], operations=[], deliveries=[];
const db = {
  auth:{getUser:async t=>({data:{user:t===token?{id:'owner'}:null},error:null})},
  rpc:async (name,args)=>{operations.push({name,args});return {data:name==='prf_push_session_valid'?valid:name==='prf_push_claim'?claims:true}},
  from:()=>{const op={filters:[]}; operations.push(op); const query={delete(){op.action='delete';return this},update(value){op.action='update';op.value=value;return this},select(){return this},eq(k,v){op.filters.push([k,v]);return this},gt(){return this},maybeSingle:async()=>({data:null}),then(resolve){resolve({error:null})}};return query;}
};
vm.runInNewContext(code,{Deno:{env:{get:k=>env[k]},serve:h=>handler=h},createClient:()=>db,webpush:{setVapidDetails(){},async sendNotification(subscription,payload){deliveries.push({subscription,payload});if(subscription.endpoint.endsWith('/gone'))throw {statusCode:410};if(subscription.endpoint.endsWith('/retry'))throw {statusCode:503};}},Response,URL,atob,Date});
const call=(body,headers={},method='POST')=>handler(new Request('https://test.invalid',{method,headers, ...(method==='POST'?{body}: {})}));
const auth={authorization:'Bearer '+token};
assert.equal((await call('{}',{},'GET')).status,405);
assert.equal((await call('{}')).status,401);
assert.equal((await call('{}',{authorization:'Bearer forged'})).status,401);
valid=false;assert.equal((await call('{}',auth)).status,403);valid=true;
for(const body of ['{','null','[]','"text"'])assert.equal((await call(body,auth)).status,400);
assert.equal((await call('{"action":"config"}',auth)).status,200);
for(const endpoint of ['https://fcm.googleapis.com.evil.test/a','https://user@fcm.googleapis.com/a','http://fcm.googleapis.com/a'])assert.equal((await call(JSON.stringify({action:'status',endpoint}),auth)).status,400);
const endpoint='https://fcm.googleapis.com/device';
assert.equal((await call(JSON.stringify({action:'enable',endpoint,p256dh:'a'.repeat(87),auth:'b'.repeat(22),owner_id:'forged'}),auth)).status,200);
assert.equal(operations.at(-1).args.owner_id,'owner');
assert.equal((await call(JSON.stringify({action:'disable',endpoint}),auth)).status,200);
assert.deepEqual(operations.at(-1).filters,[['user_id','owner'],['session_id',session],['endpoint',endpoint]]);
assert.equal((await call('{}',{'x-prf-push-secret':'wrong'})).status,401);
claims=['ok','gone','retry','skip'].map((name,i)=>({endpoint:'https://fcm.googleapis.com/'+name,lease:String(i),p256dh:'key',auth_key:'auth',event_id:3,should_send:name!=='skip'}));
claims.push({...claims[0],endpoint:'https://evil.test/a',lease:'4'});
operations=[];const work=await call('{}',{'x-prf-push-secret':env.PRF_PUSH_WORKER_SECRET});
assert.equal(work.status,200);assert.equal(deliveries.length,3);assert.ok(deliveries.every(d=>d.payload===null));
const opFor=name=>operations.find(o=>o.filters?.some(([k,v])=>k==='endpoint'&&v.endsWith('/'+name)));
assert.equal(opFor('ok').value.last_event,3);assert.equal(opFor('gone').action,'delete');assert.equal(opFor('retry').value.last_event,undefined);assert.equal(opFor('skip').value.last_event,3);assert.equal(opFor('a').action,'delete');
assert.ok(operations.filter(o=>o.filters).every(o=>o.filters.some(([k])=>k==='lease')));
console.log('PASS worker authentication, malformed input, provider allowlist, ownership, generic delivery, retry and revocation');
