import { createClient } from 'npm:@supabase/supabase-js@2.89.0';
import webpush from 'npm:web-push@3.6.7';

const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store',
  'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const response = (body: object, status = 200) => new Response(JSON.stringify(body), { status, headers });
const env = (name: string) => Deno.env.get(name) ?? '';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const providers = new Set(['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com']);
function validEndpoint(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 2048) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && providers.has(url.hostname) && !url.port && !url.username && !url.password && !url.hash && url.pathname.length > 1;
  } catch { return false; }
}
function equalSecret(expected: string, supplied: string) {
  if (expected.length < 32 || supplied.length !== expected.length) return false;
  let difference = 0;
  for (let i = 0; i < expected.length; i++) difference |= expected.charCodeAt(i) ^ supplied.charCodeAt(i);
  return difference === 0;
}
function sessionId(token: string) {
  try {
    const part = token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/');
    const value = JSON.parse(atob(part.padEnd(Math.ceil(part.length/4)*4,'='))).session_id;
    return typeof value === 'string' && uuid.test(value) ? value : '';
  } catch { return ''; }
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null,{headers});
  if (req.method !== 'POST') return response({error:'Method not allowed.'},405);
  const publicKey = env('PRF_PUSH_VAPID_PUBLIC'), privateKey = env('PRF_PUSH_VAPID_PRIVATE'), subject = env('PRF_PUSH_VAPID_SUBJECT');
  try {
    const db = createClient(env('SUPABASE_URL'),env('SUPABASE_SERVICE_ROLE_KEY'),{auth:{persistSession:false,autoRefreshToken:false}});
    if (equalSecret(env('PRF_PUSH_WORKER_SECRET'), req.headers.get('x-prf-push-secret') ?? '')) {
      if (!publicKey || !privateKey || !subject) return response({error:'Push not configured.'},503);
      webpush.setVapidDetails(subject,publicKey,privateKey);
      const {data,error} = await db.rpc('prf_push_claim');
      if (error) throw error;
      // Limit parallel network calls; claims remain leased after a crash.
      for (let i=0; i<data.length; i+=10) await Promise.all(data.slice(i,i+10).map(async (d: {endpoint:string,p256dh:string,auth_key:string,lease:string,event_id:number,should_send:boolean}) => {
        let delivered = !d.should_send, revoke = !validEndpoint(d.endpoint);
        if (!delivered && !revoke) {
          try {
            // No identifying payload. The service worker displays a generic prompt.
            await webpush.sendNotification({endpoint:d.endpoint,keys:{p256dh:d.p256dh,auth:d.auth_key}},null,{TTL:60,timeout:8000});
            delivered = true;
          } catch (e) { revoke = [404,410].includes(Number((e as {statusCode?:number}).statusCode)); }
        }
        const query = revoke ? db.from('prf_push_devices').delete()
          : db.from('prf_push_devices').update({lease:null,next_check:new Date(Date.now()+(delivered?60_000:300_000)).toISOString(),...(delivered?{last_event:d.event_id}:{})});
        const result = await query.eq('endpoint',d.endpoint).eq('lease',d.lease);
        if (result.error) throw result.error;
      }));
      return response({checked:data.length});
    }
    const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i,'');
    if (!token) return response({error:'Sign in again.'},401);
    const {data:{user},error} = await db.auth.getUser(token);
    const session = sessionId(token);
    if (error || !user || !session) return response({error:'Sign in again.'},401);
    // Verify current session ownership in the DB, not client-supplied IDs.
    const valid = await db.rpc('prf_push_session_valid',{owner_id:user.id,session_key:session});
    if (valid.error || !valid.data) return response({error:'Push unavailable for this account.'},403);
    if (Number(req.headers.get('content-length') ?? 0)>8192) return response({error:'Invalid request.'},400);
    const raw = await req.text();
    if (raw.length>8192) return response({error:'Invalid request.'},400);
    let body;
    try { body = JSON.parse(raw); } catch { return response({error:'Invalid request.'},400); }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return response({error:'Invalid request.'},400);
    if (body.action==='config') return response({publicKey:publicKey && privateKey && subject && env('PRF_PUSH_WORKER_SECRET').length>=32?publicKey:null});
    if (!validEndpoint(body.endpoint)) return response({error:'Unsupported push provider.'},400);
    if (body.action==='disable') {
      const result=await db.from('prf_push_devices').delete().eq('user_id',user.id).eq('session_id',session).eq('endpoint',body.endpoint);
      if (result.error) throw result.error;
      return response({enabled:false});
    }
    if (body.action==='status') {
      const result=await db.from('prf_push_devices').select('expires_at').eq('user_id',user.id).eq('session_id',session).eq('endpoint',body.endpoint).gt('expires_at',new Date().toISOString()).maybeSingle();
      if (result.error) throw result.error;
      return response({enabled:Boolean(result.data),expiresAt:result.data?.expires_at});
    }
    if (body.action!=='enable' || !publicKey || !privateKey || !subject || env('PRF_PUSH_WORKER_SECRET').length<32
      || !/^[A-Za-z0-9_-]{87}$/.test(body.p256dh) || !/^[A-Za-z0-9_-]{22}$/.test(body.auth)) return response({error:'Invalid subscription or push not configured.'},400);
    const registered=await db.rpc('prf_push_register',{owner_id:user.id,session_key:session,device_endpoint:body.endpoint,device_p256dh:body.p256dh,device_auth:body.auth});
    if (registered.error) return response({error:'Could not register this device. Disable any previous subscription or try again.'},409);
    return response({enabled:true});
  } catch { return response({error:'Push service temporarily unavailable.'},503); }
});
