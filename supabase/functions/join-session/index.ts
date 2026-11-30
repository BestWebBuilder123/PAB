import {createClient} from 'https://esm.sh/@supabase/supabase-js@2';
const corsHeaders={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS'};
function jsonResponse(body:unknown,status=200){return new Response(JSON.stringify(body),{status,headers:{...corsHeaders,'Content-Type':'application/json; charset=utf-8'}});}

const url=Deno.env.get('SUPABASE_URL')??'';const anon=Deno.env.get('SUPABASE_ANON_KEY')??Deno.env.get('SUPABASE_PUBLISHABLE_KEY')??'';const service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')??'';
const hash=async(v:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v))),b=>b.toString(16).padStart(2,'0')).join('');
Deno.serve(async req=>{if(req.method==='OPTIONS')return new Response('ok',{headers:corsHeaders});if(req.method!=='POST')return jsonResponse({error:'Method not allowed'},405);if(!url||!anon||!service)return jsonResponse({error:'Server configuration incomplete'},500);
const auth=req.headers.get('Authorization');if(!auth?.startsWith('Bearer '))return jsonResponse({error:'Sign in first'},401);
const userClient=createClient(url,anon,{global:{headers:{Authorization:auth}},auth:{persistSession:false}});const {data,error}=await userClient.auth.getUser();if(error||!data.user)return jsonResponse({error:'Invalid sign-in'},401);
let code='';try{const b=await req.json();code=typeof b?.code==='string'?b.code.replace(/[^a-z0-9]/gi,'').toUpperCase():''}catch{return jsonResponse({error:'Enter a session code'},400)}
if(code.length<8||code.length>12)return jsonResponse({error:'Invalid session code'},400);
const admin=createClient(url,service,{auth:{persistSession:false}});const {data:c}=await admin.from('pab_session_codes').select('session_id').eq('code_hash',await hash(code)).maybeSingle();if(!c)return jsonResponse({error:'Session code not found'},404);
const {data:p}=await admin.from('pab_sessions').select('id,name,status,project_path,created_at').eq('id',c.session_id).eq('status','active').maybeSingle();if(!p)return jsonResponse({error:'Session unavailable'},404);
const {data:m}=await admin.from('pab_session_members').select('role').eq('session_id',p.id).eq('user_id',data.user.id).maybeSingle();const role=m?.role??'editor';
if(!m){const {error:me}=await admin.from('pab_session_members').insert({session_id:p.id,user_id:data.user.id,role:'editor'});if(me)return jsonResponse({error:'Could not join session'},500)}
return jsonResponse({...p,role});});
