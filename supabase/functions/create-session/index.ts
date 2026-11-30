import {createClient} from 'https://esm.sh/@supabase/supabase-js@2';
const corsHeaders={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS'};
function jsonResponse(body:unknown,status=200){return new Response(JSON.stringify(body),{status,headers:{...corsHeaders,'Content-Type':'application/json; charset=utf-8'}});}

const url=Deno.env.get('SUPABASE_URL')??'';const anon=Deno.env.get('SUPABASE_ANON_KEY')??Deno.env.get('SUPABASE_PUBLISHABLE_KEY')??'';const service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')??'';
const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const hash=async(v:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v))),b=>b.toString(16).padStart(2,'0')).join('');
Deno.serve(async req=>{if(req.method==='OPTIONS')return new Response('ok',{headers:corsHeaders});if(req.method!=='POST')return jsonResponse({error:'Method not allowed'},405);if(!url||!anon||!service)return jsonResponse({error:'Server configuration incomplete'},500);
const auth=req.headers.get('Authorization');if(!auth?.startsWith('Bearer '))return jsonResponse({error:'Sign in first'},401);
const userClient=createClient(url,anon,{global:{headers:{Authorization:auth}},auth:{persistSession:false}});const {data,error}=await userClient.auth.getUser();if(error||!data.user)return jsonResponse({error:'Invalid sign-in'},401);
let name='Untitled project';try{const b=await req.json();if(typeof b?.name==='string'&&b.name.trim())name=b.name.trim().slice(0,80)}catch{}
const admin=createClient(url,service,{auth:{persistSession:false}});
for(let i=0;i<3;i++){const code=Array.from(crypto.getRandomValues(new Uint8Array(10)),b=>alphabet[b%alphabet.length]).join('');
const {data:p,error:e}=await admin.from('pab_sessions').insert({owner_id:data.user.id,name,project_path:'projects/'+crypto.randomUUID(),status:'active'}).select('id,name,status,project_path,created_at').single();
if(e)return jsonResponse({error:'Could not create session'},500);
const {error:ce}=await admin.from('pab_session_codes').insert({session_id:p.id,code_hash:await hash(code)});if(ce){await admin.from('pab_sessions').delete().eq('id',p.id);if(ce.code==='23505')continue;return jsonResponse({error:'Could not secure session code'},500);}
const {error:me}=await admin.from('pab_session_members').insert({session_id:p.id,user_id:data.user.id,role:'owner'});if(me){await admin.from('pab_sessions').delete().eq('id',p.id);return jsonResponse({error:'Could not add owner'},500);}
return jsonResponse({...p,code,role:'owner'});}
return jsonResponse({error:'Retry session creation'},503);});
