import {createClient} from '@supabase/supabase-js';

const cookieName='finanzas_session';
const client=()=>createClient(process.env.SUPABASE_URL,process.env.SUPABASE_PUBLISHABLE_KEY,{auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false}});
const cookies=(header='')=>Object.fromEntries(header.split(';').map(part=>part.trim().split(/=(.*)/s).slice(0,2)).filter(([key])=>key));
const encode=(session)=>Buffer.from(JSON.stringify({access_token:session.access_token,refresh_token:session.refresh_token})).toString('base64url');
const decode=(value)=>{try{return JSON.parse(Buffer.from(value,'base64url').toString())}catch{return null}};
function setCookie(res,session,req){
  const secure=req.headers['x-forwarded-proto']==='https'||process.env.VERCEL==='1'||req.headers.origin?.startsWith('https://');
  const value=session?encode(session):'';
  res.setHeader('Set-Cookie',`${cookieName}=${value}; HttpOnly; SameSite=Strict; Path=/; ${secure?'Secure; ':''}${session?'Max-Age=2592000':'Max-Age=0'}`);
}
function fail(res,status,message,code='request_failed'){res.status(status).json({error:{message,code}})}
async function authenticated(req,res){
  const saved=decode(cookies(req.headers.cookie)[cookieName]);
  if(!saved?.access_token||!saved?.refresh_token)return null;
  const supabase=client();
  const {data,error}=await supabase.auth.setSession(saved);
  if(error||!data.session){setCookie(res,null,req);return null}
  if(data.session.access_token!==saved.access_token||data.session.refresh_token!==saved.refresh_token)setCookie(res,data.session,req);
  const verified=await supabase.auth.getUser();
  if(verified.error||!verified.data.user){setCookie(res,null,req);return null}
  return {supabase,user:verified.data.user};
}
export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='POST')return fail(res,405,'Método no permitido.');
  const host=req.headers['x-forwarded-host']||req.headers.host;
  const origin=req.headers.origin;
  let originHost='';
  try{originHost=new URL(origin).host}catch{}
  if(!originHost||!host||originHost!==host)return fail(res,403,'Origen no permitido.');
  if(!req.headers['content-type']?.startsWith('application/json'))return fail(res,415,'Se requiere JSON.');
  if(!process.env.SUPABASE_URL||!process.env.SUPABASE_PUBLISHABLE_KEY)return fail(res,503,'Falta configurar Supabase en el servidor.','not_configured');
  const body=req.body||{};
  const action=body.action;
  const site=origin;
  try{
    if(action==='login'||action==='signup'){
      const email=String(body.email||'').trim().toLowerCase(),password=String(body.password||'');
      if(!email||!password)return fail(res,400,'Completá correo y contraseña.');
      const supabase=client();
      const result=action==='login'?await supabase.auth.signInWithPassword({email,password}):await supabase.auth.signUp({email,password,options:{emailRedirectTo:site+'/',data:{full_name:String(body.name||'').trim().slice(0,80)}}});
      if(result.error)return fail(res,result.error.status||400,result.error.message,result.error.code);
      if(result.data.session)setCookie(res,result.data.session,req);
      return res.json({user:result.data.user,session:Boolean(result.data.session)});
    }
    if(action==='forgot'){
      const {error}=await client().auth.resetPasswordForEmail(String(body.email||'').trim().toLowerCase(),{redirectTo:site+'/?recovery=1'});
      if(error)return fail(res,error.status||400,error.message,error.code);
      return res.json({ok:true});
    }
    if(action==='adopt'){
      const access_token=String(body.access_token||''),refresh_token=String(body.refresh_token||'');
      if(!access_token||!refresh_token)return fail(res,400,'Faltan los datos del enlace.');
      const supabase=client();
      const {data,error}=await supabase.auth.setSession({access_token,refresh_token});
      if(error||!data.session)return fail(res,401,'El enlace venció o no es válido.');
      const verified=await supabase.auth.getUser();
      if(verified.error||!verified.data.user)return fail(res,401,'No se pudo verificar el enlace.');
      setCookie(res,data.session,req);
      return res.json({user:verified.data.user});
    }
    if(action==='logout'){
      const current=await authenticated(req,res);
      if(current)await current.supabase.auth.signOut().catch(()=>{});
      setCookie(res,null,req);return res.json({ok:true});
    }
    const current=await authenticated(req,res);
    if(action==='session')return res.json({user:current?.user||null});
    if(!current)return fail(res,401,'Tu sesión venció. Volvé a iniciar sesión.','session_expired');
    const {supabase,user}=current;
    if(action==='profile'||action==='password'){
      const attributes=action==='profile'?{data:{full_name:String(body.name||'').trim().slice(0,80)}}:{password:String(body.password||'')};
      const {data,error}=await supabase.auth.updateUser(attributes);
      if(error)return fail(res,error.status||400,error.message,error.code);
      return res.json({user:data.user});
    }
    if(action==='vaultGet'){
      const {data,error}=await supabase.from('vaults').select('ciphertext,updated_at').eq('user_id',user.id).maybeSingle();
      if(error)return fail(res,400,error.message,error.code);
      return res.json({vault:data});
    }
    if(action==='vaultPut'){
      const ciphertext=body.ciphertext;
      if(typeof ciphertext!=='string'||!ciphertext.startsWith('v1.')||ciphertext.length>4000000)return fail(res,400,'La caja cifrada no es válida.');
      const {error}=await supabase.from('vaults').upsert({user_id:user.id,ciphertext,updated_at:new Date().toISOString()});
      if(error)return fail(res,400,error.message,error.code);
      return res.json({ok:true});
    }
    return fail(res,400,'Acción desconocida.');
  }catch{return fail(res,500,'Error del servidor.')}
}
