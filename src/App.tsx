import {useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {createClient,type SupabaseClient,type User} from '@supabase/supabase-js';
import {ArrowDownLeft,ArrowRight,ArrowUpRight,Bell,Check,ChevronDown,ChevronLeft,ChevronRight,CircleHelp,Cloud,CloudOff,Download,FileUp,Globe2,LayoutDashboard,LockKeyhole,LogOut,Menu,Pencil,Plus,Search,Settings,ShieldCheck,Sparkles,Target,Trash2,Wallet,X} from 'lucide-react';
import {categories,colors,emptyData,fingerprint,mergeTransactions,money,monthKey,normalizeMerchant,today,uid,type Currency,type Data,type Goal,type Kind,type Recurring,type Reminder,type Split,type Tx,type Wish} from './model';
import {decrypt,encrypt} from './crypto';
import {parseImport} from './importer';

const url=import.meta.env.VITE_SUPABASE_URL as string|undefined,key=(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY||import.meta.env.VITE_SUPABASE_ANON_KEY) as string|undefined;
const supabase:SupabaseClient|null=url&&key?createClient(url,key):null;
type View='overview'|'global'|'transactions'|'import'|'planning'|'insights'|'assistant'|'settings';
const viewPaths:Record<View,string>={overview:'/',global:'/global',transactions:'/movimientos',import:'/importar',planning:'/planes',insights:'/estadisticas',assistant:'/asistente',settings:'/configuracion'};
const viewFromPath=(path:string):View=>(Object.keys(viewPaths) as View[]).find(view=>viewPaths[view]===(path.replace(/\/+$/,'')||'/'))||'overview';
type Modal='expense'|'income'|'saving'|'edit'|'goal'|'wish'|'recurring'|'split'|'reminder'|null;
type SaveOutcome='synced'|'local'|'sync-error'|'demo'|'superseded';
type InstallEvent=Event & {prompt:()=>Promise<void>;userChoice:Promise<{outcome:string}>};
const nav:[View,string,typeof LayoutDashboard][]=[['overview','Inicio',LayoutDashboard],['global','Global',Globe2],['transactions','Movimientos',Wallet],['import','Importar',FileUp],['planning','Planes',Target],['insights','Estadísticas',ArrowUpRight],['assistant','Preguntale a Bolsillo',Sparkles]];
const months=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','setiembre','octubre','noviembre','diciembre'];
const currentMonth=()=>today().slice(0,7);
const monthLabel=(m:string)=>{const [y,mo]=m.split('-').map(Number);return `${months[mo-1]} ${y}`};
const nextMonth=(m:string,delta:number)=>{const d=new Date(`${m}-01T12:00:00`);d.setMonth(d.getMonth()+delta);return d.toISOString().slice(0,7)};
const normalizeData=(x:Partial<Data>):Data=>{
  const currency=x.currency||'UYU';
  const budgets={...emptyData().budgets,...x.budgets};
  if(x.budgets?.[currency]===undefined)budgets[currency]=x.budget||0;
  return {...emptyData(),...x,budgets,transactions:x.transactions||[],goals:x.goals||[],wishes:x.wishes||[],recurring:x.recurring||[],splits:x.splits||[],reminders:x.reminders||[],rules:x.rules||{}};
};
const isInvestment=(transaction:Tx)=>transaction.kind==='expense'&&/^inversi[oó]n$/i.test(transaction.category);
const editedTransaction=(transaction:Tx,form:Record<string,string>,amount:number,currency:Currency):Tx=>{
  const edited:Tx={...transaction,name:form.name.trim(),amount,currency,category:form.category||'Otros',kind:(form.kind||transaction.kind) as Kind,account:(form.account||transaction.account||'spending') as 'spending'|'savings',date:form.date||transaction.date};
  return {...edited,importFingerprint:transaction.importFingerprint||transaction.fingerprint,fingerprint:transaction.fingerprint?.startsWith('ofx|')?transaction.fingerprint:fingerprint(edited)};
};
const totalsFor=(transactions:Tx[])=>{
  const totals:Record<Currency,{income:number;expenses:number;saved:number;invested:number}>={UYU:{income:0,expenses:0,saved:0,invested:0},USD:{income:0,expenses:0,saved:0,invested:0},EUR:{income:0,expenses:0,saved:0,invested:0}};
  for(const transaction of transactions){
    if(transaction.kind==='income')totals[transaction.currency].income+=transaction.amount;
    else if(isInvestment(transaction))totals[transaction.currency].invested+=transaction.amount;
    else if(transaction.kind==='expense')totals[transaction.currency].expenses+=transaction.amount;
    else if(transaction.kind==='saving')totals[transaction.currency].saved+=transaction.amount;
    else if(transaction.kind==='transfer'&&transaction.account==='savings')totals[transaction.currency].saved-=transaction.amount;
  }
  return totals;
};
const storageKey=(id:string)=>`mango-vault-${id}`;
function Button({children,onClick,variant='primary',type='button',disabled=false,className=''}:{children:ReactNode;onClick?:()=>void;variant?:'primary'|'secondary'|'ghost';type?:'button'|'submit';disabled?:boolean;className?:string}){return <button type={type} onClick={onClick} disabled={disabled} className={`btn btn-${variant} ${className}`}>{children}</button>}
function Field({label,children}:{label:string;children:ReactNode}){return <label className="field"><span>{label}</span>{children}</label>}
function Empty({icon:Icon,title,text}:{icon:typeof Wallet;title:string;text:string}){return <div className="empty"><Icon size={28}/><strong>{title}</strong><p>{text}</p></div>}
function authMessage(error:unknown){
  const code=typeof error==='object'&&error!==null&&'code' in error?String(error.code):'';
  if(code==='invalid_credentials')return 'El correo o la contraseña no coinciden. Si solo usaste la demo, primero creá una cuenta.';
  if(code==='email_not_confirmed')return 'Todavía tenés que confirmar tu correo. Revisá la bandeja de entrada y spam.';
  if(code==='email_address_not_authorized')return 'Supabase no puede enviar a ese correo hasta que configures SMTP en el proyecto.';
  if(code==='over_email_send_rate_limit')return 'Se alcanzó el límite de correos de Supabase. Intentá más tarde o configurá SMTP.';
  if(code==='user_already_exists')return 'Ese correo ya está registrado. Iniciá sesión o recuperá la contraseña.';
  return error instanceof Error?error.message:'No se pudo completar la operación.';
}

export default function App(){
  const [user,setUser]=useState<User|null>(null),[authReady,setAuthReady]=useState(false),[password,setPassword]=useState(''),[email,setEmail]=useState(''),[signupName,setSignupName]=useState(''),[profileNameDraft,setProfileNameDraft]=useState<string|null>(null),[profileError,setProfileError]=useState(''),[passwordConfirm,setPasswordConfirm]=useState(''),[oldPassword,setOldPassword]=useState(''),[authMode,setAuthMode]=useState<'login'|'signup'|'forgot'|'reset'>('login'),[authError,setAuthError]=useState(''),[authNotice,setAuthNotice]=useState(''),[authBusy,setAuthBusy]=useState(false),[vaultRecovery,setVaultRecovery]=useState(false),[resetCompleted,setResetCompleted]=useState(false),[demo,setDemo]=useState(false);
  const [data,setData]=useState<Data|null>(null),[unlockError,setUnlockError]=useState(''),[view,setView]=useState<View>(()=>viewFromPath(location.pathname)),[modal,setModal]=useState<Modal>(null),[month,setMonth]=useState(currentMonth()),[globalYear,setGlobalYear]=useState(new Date().getFullYear()),[allMonths,setAllMonths]=useState(false),[menuOpen,setMenuOpen]=useState(false),[toast,setToast]=useState(''),[sync,setSync]=useState<'local'|'syncing'|'synced'|'error'>('local');
  const [rates,setRates]=useState<Record<Currency,number>>({UYU:1,USD:0,EUR:0}),[rateDate,setRateDate]=useState(''),[preview,setPreview]=useState<Tx[]>([]),[importName,setImportName]=useState(''),[importBusy,setImportBusy]=useState(false),[importError,setImportError]=useState(''),[importKind,setImportKind]=useState<'spending'|'saving'>('spending');
  const [installPrompt,setInstallPrompt]=useState<InstallEvent|null>(null);
  const [form,setForm]=useState<Record<string,string>>({}),[editingId,setEditingId]=useState<string|null>(null),[budgetDrafts,setBudgetDrafts]=useState<Partial<Record<Currency,string>>>({}),[importCurrency,setImportCurrency]=useState<Currency>('UYU'),[analysisCurrency,setAnalysisCurrency]=useState<Currency>('UYU'),[question,setQuestion]=useState(''),[answer,setAnswer]=useState(''),[pinEntry,setPinEntry]=useState(''),[pinDraft,setPinDraft]=useState(''),[locked,setLocked]=useState(false);
  const fileRef=useRef<HTMLInputElement>(null),firstLoad=useRef(true),saveRevision=useRef(0),saveQueue=useRef<Promise<unknown>>(Promise.resolve());
  const navigate=(next:View)=>{setView(next);setMenuOpen(false);if(location.pathname!==viewPaths[next])history.pushState({},'',viewPaths[next])};
  useEffect(()=>{const onPop=()=>{setView(viewFromPath(location.pathname));setMenuOpen(false)};window.addEventListener('popstate',onPop);return()=>window.removeEventListener('popstate',onPop)},[]);
  useEffect(()=>{if(view!=='settings')setBudgetDrafts({})},[view]);
  useEffect(()=>{if(data?.currency){setImportCurrency(data.currency);setAnalysisCurrency(data.currency)}},[data?.currency]);
  useEffect(()=>{const onInstall=(event:Event)=>{event.preventDefault();setInstallPrompt(event as InstallEvent)};window.addEventListener('beforeinstallprompt',onInstall);return()=>window.removeEventListener('beforeinstallprompt',onInstall)},[]);
  useEffect(()=>{if(!supabase){setAuthReady(true);return;}supabase.auth.getSession().then(({data})=>{setUser(data.session?.user||null);if(data.session&&new URLSearchParams(location.search).get('recovery')==='1')setAuthMode('reset');setAuthReady(true)});const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{setUser(session?.user||null);if(event==='PASSWORD_RECOVERY'){setAuthMode('reset');setPassword('');setPasswordConfirm('');setAuthError('');setData(null)}if(!session?.user)setData(null)});return()=>subscription.unsubscribe()},[]);
  useEffect(()=>{const cached=localStorage.getItem('mango-rates');if(cached){try{const x=JSON.parse(cached);setRates(x.rates);setRateDate(x.date)}catch{}}fetch('https://api.frankfurter.dev/v1/latest?base=UYU&symbols=USD,EUR').then(r=>{if(!r.ok)throw Error();return r.json()}).then(x=>{const next={UYU:1,USD:x.rates.USD,EUR:x.rates.EUR};setRates(next);setRateDate(x.date);localStorage.setItem('mango-rates',JSON.stringify({rates:next,date:x.date}))}).catch(()=>{})},[]);
  useEffect(()=>{if(!data)return;const offline=()=>setSync('local');const online=()=>setData(d=>d?{...d,updatedAt:Date.now()}:d);window.addEventListener('offline',offline);window.addEventListener('online',online);return()=>{window.removeEventListener('offline',offline);window.removeEventListener('online',online)}},[data]);
  useEffect(()=>{if(!data||!user||!password||demo)return;if(firstLoad.current){firstLoad.current=false;return}const revision=saveRevision.current;const timer=setTimeout(()=>{if(revision!==saveRevision.current)return;void persistData(data).catch(()=>setSync('error'))},50);return()=>clearTimeout(timer)},[data,user,password,demo]);
  useEffect(()=>{if(!data?.pin)return;const onHidden=()=>{if(document.hidden)setLocked(true)};document.addEventListener('visibilitychange',onHidden);return()=>document.removeEventListener('visibilitychange',onHidden)},[data?.pin]);
  useEffect(()=>{if(!toast)return;const t=setTimeout(()=>setToast(''),4000);return()=>clearTimeout(t)},[toast]);
  useEffect(()=>{const params=new URLSearchParams(location.search);if(params.get('add')==='1'){setModal('expense');setForm({name:params.get('merchant')||'',amount:params.get('amount')||'',currency:(params.get('currency')||'UYU').toUpperCase(),date:today()});history.replaceState({},'',location.pathname)}},[data]);
  const update=(fn:(d:Data)=>Data)=>{saveRevision.current++;setData(prev=>prev?{...fn(prev),updatedAt:Date.now()}:prev)};
  const notify=(s:string)=>setToast(s);
  async function persistData(next:Data):Promise<SaveOutcome>{
    if(demo)return 'demo';
    if(!user||!password||!supabase)throw new Error('Necesitás iniciar sesión para guardar.');
    const revision=++saveRevision.current;
    const job=saveQueue.current.catch(()=>{}).then(async():Promise<SaveOutcome>=>{
      if(revision!==saveRevision.current)return 'superseded';
      setSync('syncing');
      const payload=await encrypt(next,password,user.id);
      if(revision!==saveRevision.current)return 'superseded';
      localStorage.setItem(storageKey(user.id),payload);
      if(!navigator.onLine){setSync('local');return 'local'}
      const {error}=await supabase.from('vaults').upsert({user_id:user.id,ciphertext:payload,updated_at:new Date().toISOString()});
      if(error){setSync('error');return 'sync-error'}
      setSync('synced');return 'synced';
    });
    saveQueue.current=job.catch(()=>{});
    return job;
  }
  async function retrySync(){
    if(!data||demo)return;
    try{
      const outcome=await persistData({...data,updatedAt:Date.now()});
      notify(outcome==='synced'?'Datos sincronizados':outcome==='local'?'Guardado en este dispositivo; falta conexión':'Todavía no se pudo sincronizar');
    }catch{setSync('error');notify('No se pudo guardar. Revisá el espacio disponible y tu conexión.')}
  }
  async function saveBudget(currency:Currency){
    const draft=budgetDrafts[currency];
    if(draft===undefined||!data)return;
    const amount=Number(draft.replace(',','.'));
    if(!draft.trim()||!Number.isFinite(amount)||amount<0){notify('Escribí un presupuesto válido');return}
    const next:Data={...data,budgets:{...data.budgets,[currency]:amount},budget:currency===data.currency?amount:data.budget,updatedAt:Date.now()};
    try{
      const outcome=await persistData(next);
      if(outcome==='superseded')throw new Error('Hubo otros cambios durante el guardado');
      firstLoad.current=true;setData(next);
      setBudgetDrafts(previous=>{const drafts={...previous};delete drafts[currency];return drafts});
      notify(outcome==='synced'?`Presupuesto ${currency} guardado y sincronizado`:outcome==='demo'?`Presupuesto ${currency} cambiado solo en la demo`:`Presupuesto ${currency} guardado en este dispositivo`);
    }catch{setSync('error');notify('No se pudo guardar el presupuesto. Reintentá.')}
  }
  async function saveProfileName(){
    if(!supabase||!user||profileNameDraft===null)return;
    setProfileError('');setAuthBusy(true);
    try{
      const {data:updated,error}=await supabase.auth.updateUser({data:{full_name:profileNameDraft.trim()}});
      if(error)throw error;
      if(updated.user)setUser(updated.user);
      setProfileNameDraft(null);notify('Nombre guardado');
    }catch(e){setProfileError(authMessage(e))}
    finally{setAuthBusy(false)}
  }
  async function authenticate(e:React.FormEvent){
    e.preventDefault();if(!supabase)return;setAuthBusy(true);setAuthError('');setAuthNotice('');
    try{
      if(authMode==='signup'&&password!==passwordConfirm)throw new Error('Las contraseñas no coinciden.');
      const cleanEmail=email.trim().toLowerCase();
      const result=authMode==='login'?await supabase.auth.signInWithPassword({email:cleanEmail,password}):await supabase.auth.signUp({email:cleanEmail,password,options:{emailRedirectTo:location.origin,data:{full_name:signupName.trim()}}});
      if(result.error)throw result.error;
      if(authMode==='signup'&&!result.data.session){setAuthNotice('Revisá tu correo y confirmá la cuenta. Después iniciá sesión. Si no llega, mirá spam o la configuración de correo de Supabase.');setAuthMode('login');setPassword('');setPasswordConfirm('');return;}
      setUser(result.data.user);
      if(result.data.user)await unlock(result.data.user,password);
    }catch(e){setAuthError(authMessage(e))}
    finally{setAuthBusy(false)}
  }
  async function requestPasswordReset(e:React.FormEvent){
    e.preventDefault();if(!supabase)return;setAuthBusy(true);setAuthError('');setAuthNotice('');
    try{
      const {error}=await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(),{redirectTo:`${location.origin}/?recovery=1`});
      if(error)throw error;
      setAuthNotice('Si existe una cuenta con ese correo, recibirás un enlace para crear otra contraseña. Revisá también spam.');
    }catch(e){setAuthError(authMessage(e))}
    finally{setAuthBusy(false)}
  }
  async function finishPasswordReset(e:React.FormEvent){
    e.preventDefault();if(!supabase)return;setAuthBusy(true);setAuthError('');
    try{
      if(password!==passwordConfirm)throw new Error('Las contraseñas no coinciden.');
      const {data:session}=await supabase.auth.getSession();
      if(!session.session?.user)throw new Error('El enlace venció. Pedí uno nuevo.');
      const {error}=await supabase.auth.updateUser({password});
      if(error)throw error;
      setResetCompleted(true);
      setUser(session.session.user);
      setAuthMode('login');setPasswordConfirm('');setAuthNotice('Contraseña actualizada.');
      history.replaceState({},'',location.pathname);
      await unlock(session.session.user,password);
    }catch(e){setAuthError(authMessage(e))}
    finally{setAuthBusy(false)}
  }
  async function unlock(u:User,pass:string){
    setUnlockError('');setVaultRecovery(false);
    let encryptedVaultFound=false;
    try{
      const local=localStorage.getItem(storageKey(u.id));
      let payload=local;
      if(navigator.onLine&&supabase){
        try{
          const {data:row,error}=await supabase.from('vaults').select('ciphertext,updated_at').eq('user_id',u.id).maybeSingle();
          if(error)throw error;
          if(row){
            const remoteDate=new Date(row.updated_at).getTime();
            if(!local)payload=row.ciphertext;
            else{
              try{const localData=await decrypt(local,pass,u.id);if(remoteDate>(localData.updatedAt||0))payload=row.ciphertext}
              catch{payload=row.ciphertext}
            }
          }
        }catch(e){if(!local)throw e;setSync('local')}
      }
      if(payload){
        encryptedVaultFound=true;
        const opened=normalizeData(await decrypt(payload,pass,u.id));
        setData(opened);
        if(payload!==local)localStorage.setItem(storageKey(u.id),payload);
      }else setData(emptyData());
      setPassword(pass);
      firstLoad.current=true;
      setSync(navigator.onLine?'synced':'local');
    }catch(e){
      setVaultRecovery(encryptedVaultFound);
      setUnlockError(encryptedVaultFound?'Esta contraseña no abre la caja cifrada. Si la restableciste, necesitás la contraseña anterior o un respaldo JSON para recuperar los datos.':'No se pudo abrir tu caja. Revisá tu conexión o la configuración de Supabase.');
    }
  }
  async function replaceVault(next:Data,pass:string){
    if(!supabase||!user)throw new Error('Iniciá sesión para restaurar tu caja.');
    const normalized=normalizeData(next);
    const payload=await encrypt(normalized,pass,user.id);
    const {error}=await supabase.from('vaults').upsert({user_id:user.id,ciphertext:payload,updated_at:new Date().toISOString()});
    if(error)throw error;
    localStorage.setItem(storageKey(user.id),payload);
    firstLoad.current=true;setData(normalized);setPassword(pass);setVaultRecovery(false);setUnlockError('');setSync('synced');
  }
  async function restoreWithOldPassword(e:React.FormEvent){
    e.preventDefault();if(!supabase||!user)return;setAuthBusy(true);setUnlockError('');
    try{
      const {data:row,error}=await supabase.from('vaults').select('ciphertext').eq('user_id',user.id).maybeSingle();
      if(error)throw error;
      const candidates=[row?.ciphertext,localStorage.getItem(storageKey(user.id))].filter((value):value is string=>Boolean(value));
      let recovered:Data|null=null;
      for(const payload of candidates){try{const opened=normalizeData(await decrypt(payload,oldPassword,user.id));if(!recovered||opened.updatedAt>recovered.updatedAt)recovered=opened}catch{}}
      if(!recovered)throw new Error('No se pudo descifrar la caja anterior.');
      await replaceVault(recovered,password);
      setOldPassword('');
    }catch{setUnlockError('No pudimos abrir la caja con esa contraseña. Revisala o usá un respaldo JSON.')}
    finally{setAuthBusy(false)}
  }
  async function restoreBackup(file:File){
    if(!user)return;setAuthBusy(true);setUnlockError('');
    try{
      const parsed=JSON.parse(await file.text()) as Partial<Data>;
      if(!parsed||!Array.isArray(parsed.transactions))throw new Error('El archivo no es un respaldo válido de Bolsillo.');
      if(!confirm('Esto reemplazará la caja cifrada anterior con los datos del respaldo. ¿Continuar?'))return;
      await replaceVault(normalizeData(parsed),password);
    }catch(e){setUnlockError(e instanceof Error?e.message:'No se pudo restaurar el respaldo.')}
    finally{setAuthBusy(false)}
  }
  async function startFreshVault(){
    if(!user||!confirm('Se reemplazará la caja anterior y sus datos dejarán de estar disponibles. ¿Crear una caja vacía?'))return;
    setAuthBusy(true);setUnlockError('');
    try{await replaceVault(emptyData(),password)}catch(e){setUnlockError(e instanceof Error?e.message:'No se pudo crear la caja nueva.')}finally{setAuthBusy(false)}
  }
  async function logout(){
    if(data&&user&&password&&!demo){
      try{const outcome=await persistData({...data,updatedAt:Date.now()});if(outcome==='superseded')throw new Error('Los datos cambiaron durante el guardado')}
      catch{setSync('error');notify('No se pudo guardar antes de salir. Reintentá.');return}
    }
    saveRevision.current++;setData(null);setPassword('');setPasswordConfirm('');setVaultRecovery(false);setResetCompleted(false);setAuthMode('login');setDemo(false);setLocked(false);if(supabase)await supabase.auth.signOut();setUser(null);
  }
  const txMonth=useMemo(()=>data?.transactions.filter(t=>monthKey(t.date)===month)||[],[data,month]);
  const visibleTransactions=allMonths?data?.transactions||[]:txMonth;
  const totalsByCurrency=useMemo(()=>totalsFor(txMonth),[txMonth]);
  const annualTransactions=useMemo(()=>data?.transactions.filter(t=>t.date.startsWith(`${globalYear}-`)&&t.date<=today())||[],[data,globalYear]);
  const annualTotals=useMemo(()=>totalsFor(annualTransactions),[annualTransactions]);
  const currentMonthTransactions=useMemo(()=>data?.transactions.filter(t=>monthKey(t.date)===currentMonth()&&t.date<=today())||[],[data]);
  const currentMonthTotals=useMemo(()=>totalsFor(currentMonthTransactions),[currentMonthTransactions]);
  const primaryCurrency=data?.currency||'UYU';
  const budgetFor=(currency:Currency)=>data?.budgetMode==='income'?totalsByCurrency[currency].income:(data?.budgets?.[currency]??(currency===data?.currency?data?.budget||0:0));
  const remainingFor=(currency:Currency)=>budgetFor(currency)-totalsByCurrency[currency].expenses;
  const currenciesToShow:Currency[]=data?.budgets?.EUR||txMonth.some(t=>t.currency==='EUR')?['UYU','USD','EUR']:['UYU','USD'];
  const globalCurrencies:Currency[]=data?.budgets?.EUR||annualTransactions.some(t=>t.currency==='EUR')||currentMonthTransactions.some(t=>t.currency==='EUR')?['UYU','USD','EUR']:['UYU','USD'];
  const [yearN,monthN]=month.split('-').map(Number),daysInMonth=new Date(yearN,monthN,0).getDate(),daysLeft=month<currentMonth()?0:month===currentMonth()?Math.max(1,daysInMonth-new Date().getDate()+1):daysInMonth;
  const categoryTotals=categories.filter(c=>c!=='Inversión').map(c=>({name:c,value:txMonth.filter(t=>t.kind==='expense'&&t.category===c&&t.currency===analysisCurrency).reduce((s,t)=>s+t.amount,0)})).filter(x=>x.value>0).sort((a,b)=>b.value-a.value);
  const dueReminders=(data?.reminders||[]).filter(r=>!r.paid&&r.start<=today()&&r.end>=today()).sort((a,b)=>a.end.localeCompare(b.end));
  const overdue=(data?.reminders||[]).filter(r=>!r.paid&&r.end<today());
  const upcoming=(data?.recurring||[]).filter(r=>r.active&&r.day>=new Date().getDate()).sort((a,b)=>a.day-b.day).slice(0,3);
  const upcomingSoon=upcoming.filter(r=>r.day-new Date().getDate()<=3);
  const creditNext=txMonth.filter(t=>t.installments&&t.installments>1&&t.currency===primaryCurrency).reduce((s,t)=>s+t.amount/(t.installments||1),0);
  function openModal(m:Modal,prefill:Record<string,string>={}){setEditingId(null);setForm({date:today(),currency:data?.currency||'UYU',category:'Comida',kind:m||'',...prefill});setModal(m)}
  function editTransaction(transaction:Tx){setEditingId(transaction.id);setForm({name:transaction.name,amount:String(transaction.amount),currency:transaction.currency,category:transaction.category,kind:transaction.kind,account:transaction.account||((transaction.kind==='saving')?'savings':'spending'),date:transaction.date});setModal('edit')}
  function saveForm(e:React.FormEvent){e.preventDefault();if(!data||!modal)return;const f=form,n=Number(f.amount)||0,c=(f.currency||data.currency) as Currency;if(modal==='edit'){if(!editingId||!f.name||n<=0)return;update(d=>({...d,transactions:d.transactions.map(t=>t.id===editingId?editedTransaction(t,f,n,c):t),rules:{...d.rules,[normalizeMerchant(f.name.trim())]:f.category||'Otros'}}));notify('Movimiento actualizado')}else if(modal==='expense'||modal==='income'||modal==='saving'){if(!f.name||n<=0)return;const kind:Kind=modal==='saving'?'saving':modal;const tx:Tx={id:uid(),date:f.date||today(),name:f.name.trim(),amount:n,currency:c,category:f.category||'Otros',kind,account:kind==='saving'?'savings':'spending',note:f.note,installments:Math.max(1,Number(f.installments)||1)};tx.fingerprint=fingerprint(tx);update(d=>({...d,transactions:[tx,...d.transactions]}));notify('Movimiento guardado')}else if(modal==='goal'){const x:Goal={id:uid(),name:f.name,target:n,current:Number(f.current)||0,currency:c,deadline:f.end||today(),emoji:f.emoji||'🎯'};update(d=>({...d,goals:[...d.goals,x]}));notify('Meta creada')}else if(modal==='wish'){const x:Wish={id:uid(),name:f.name,amount:n,currency:c};update(d=>({...d,wishes:[...d.wishes,x]}))}else if(modal==='recurring'){const x:Recurring={id:uid(),name:f.name,amount:n,currency:c,day:Math.min(31,Math.max(1,Number(f.day)||1)),category:f.category||'Otros',active:true};update(d=>({...d,recurring:[...d.recurring,x]}))}else if(modal==='split'){const x:Split={id:uid(),name:f.name,person:f.person||'',amount:n,currency:c,settled:false};update(d=>({...d,splits:[...d.splits,x]}))}else if(modal==='reminder'){const x:Reminder={id:uid(),name:f.name,amount:n,currency:c,start:f.start||today(),end:f.end||today(),paid:false};if(x.end<x.start){notify('La fecha final debe ser posterior al inicio');return}update(d=>({...d,reminders:[...d.reminders,x]}));notify('Recordatorio creado')}setModal(null)}
  async function onFile(file:File){setImportBusy(true);setImportError('');setPreview([]);setImportName(file.name);try{if(file.size>10*1024*1024)throw new Error('El archivo supera los 10 MB.');const parsed=await parseImport(file,importCurrency,data?.rules||{});if(!parsed.length)throw new Error('No encontré movimientos reconocibles. Probá con CSV, XLS, XLSX u OFX; los PDF escaneados requieren OCR.');setPreview(parsed.map(t=>({...t,account:importKind==='saving'?'savings':'spending',kind:importKind==='saving'?((t.flow==='in'||t.kind==='income')?'saving':'transfer'):t.kind})));notify(`${parsed.length} movimientos encontrados`)}catch(e){setImportError(e instanceof Error?e.message:'No pude leer el archivo')}finally{setImportBusy(false)}}
  async function commitImport(){
    if(!data||!preview.length||importBusy)return;
    const {added,duplicates}=mergeTransactions(data.transactions,preview);
    const importedMonth=monthKey([...preview].sort((a,b)=>b.date.localeCompare(a.date))[0].date);
    if(!added.length){setPreview([]);setAllMonths(false);setMonth(importedMonth);navigate('transactions');notify('Todos esos movimientos ya estaban importados');return}
    const rules={...data.rules};
    for(const t of added)rules[normalizeMerchant(t.name)]=t.category;
    const next:Data={...data,transactions:[...added,...data.transactions],rules,updatedAt:Date.now()};
    setImportBusy(true);setImportError('');
    try{
      const outcome=await persistData(next);
      if(outcome==='superseded')throw new Error('Hubo otros cambios mientras guardábamos. Revisá la vista previa e intentá otra vez.');
      firstLoad.current=true;setData(next);setPreview([]);setAllMonths(false);setMonth(importedMonth);navigate('transactions');
      if(outcome==='synced')notify(`${added.length} movimientos guardados y sincronizados · ${duplicates} duplicados omitidos`);
      else if(outcome==='demo')notify(`${added.length} movimientos en la demo. No se conservarán al salir.`);
      else if(outcome==='local')notify(`${added.length} movimientos guardados en este dispositivo. Se sincronizarán al conectarte.`);
      else notify(`${added.length} movimientos guardados en este dispositivo. Falló la sincronización.`);
    }catch(e){setImportError(e instanceof Error?e.message:'No se pudo guardar la importación. La vista previa sigue disponible.');setSync('error')}
    finally{setImportBusy(false)}
  }
  function updatePreview(id:string,patch:Partial<Tx>){setPreview(p=>p.map(t=>{if(t.id!==id)return t;const next={...t,...patch};return patch.currency&&!t.fingerprint?.startsWith('ofx|')?{...next,importFingerprint:t.importFingerprint||t.fingerprint,fingerprint:fingerprint(next)}:next}))}
  function ask(){
    if(!data||!question.trim())return;
    const q=question.toLowerCase();
    const summary=(currency:Currency)=>`${money(totalsByCurrency[currency].expenses,currency)} de gastos y ${money(totalsByCurrency[currency].saved,currency)} ahorrados`;
    let response='';
    if(/en qu[eé]|categor|d[oó]nde|gasto m[aá]s/.test(q)){
      const top=categoryTotals[0];
      response=top?`En ${analysisCurrency}, la categoría más alta de este mes es ${top.name}: ${money(top.value,analysisCurrency)}. Este mes llevás ${summary('UYU')}; en dólares, ${summary('USD')}.`:`Este mes llevás ${summary('UYU')}; en dólares, ${summary('USD')}. Cambiá la moneda del gráfico para ver sus categorías.`;
    }else if(/conviene|comprar|alcanza|puedo gastar/.test(q)){
      const found=q.match(/\d+(?:[.,]\d+)?/),cost=found?Number(found[0].replace(',','.')):0;
      const currency:Currency=/usd|d[oó]lar|us\$/.test(q)?'USD':/uyu|peso|\$u/.test(q)?'UYU':primaryCurrency;
      const left=remainingFor(currency),perDay=daysLeft?left/daysLeft:0;
      response=cost?`Te quedan ${money(left,currency)} del presupuesto ${currency} y ${money(perDay,currency)} por día. Una compra de ${money(cost,currency)} dejaría ${money(left-cost,currency)}.`:`Te quedan ${money(left,currency)} del presupuesto ${currency}. Decime el precio y la moneda para hacer la cuenta.`;
    }else if(/ahorr|guard/.test(q)){
      response=`El ahorro neto de este mes es ${money(totalsByCurrency.UYU.saved,'UYU')} en pesos y ${money(totalsByCurrency.USD.saved,'USD')} en dólares. Están separados de los gastos.`;
    }else if(/tarjeta|cuota/.test(q)){
      response=`Las compras en cuotas registradas este mes suman aproximadamente ${money(creditNext,primaryCurrency)} por cuota en ${primaryCurrency}. Es una estimación: no reemplaza el cierre real de tu tarjeta.`;
    }else{
      response=`Este mes: ${summary('UYU')}; en dólares, ${summary('USD')}. El saldo de cada presupuesto se calcula en su propia moneda.`;
    }
    setAnswer(response);
  }
  const download=()=>{if(!data)return;const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`bolsillo-respaldo-${today()}.json`;a.click();URL.revokeObjectURL(a.href)};
  const storedName=user?.user_metadata?.full_name;
  const displayName=typeof storedName==='string'&&storedName.trim()?storedName.trim():user?.email?.split('@')[0]||'';
  if(!authReady)return <div className="splash"><div className="brand-mark">b</div><p>Abriendo Bolsillo…</p></div>;
  if(!data){return <div className="auth-page">
    <div className="auth-left">
      <div className="brand"><span className="brand-mark">b</span><span>Bolsillo<span className="brand-dot">.</span></span></div>
      <div className="auth-copy"><div className="eyebrow light">TU PLATA, EN CLARO</div><h1>Más calma.<br/><em>Más control.</em></h1><p>Tu presupuesto, tus movimientos y tus planes en un solo lugar. Sin hojas de cálculo eternas.</p><div className="auth-pills"><span>✦ Simple de usar</span><span>✦ Datos cifrados</span><span>✦ Listo para tu día a día</span></div></div>
      <div className="auth-foot">Hecho para mirar tu plata con otros ojos.</div>
    </div>
    <div className="auth-right"><div className="auth-card">
      <div className="mini-spark"><Sparkles size={22}/></div>
      <h2>{authMode==='forgot'?'Recuperá el acceso':authMode==='reset'?'Nueva contraseña':user?'Abrí tu caja':!supabase?'Explorá Bolsillo':authMode==='signup'?'Creá tu cuenta':'Qué bueno verte'}</h2>
      <p className="muted">{authMode==='forgot'?'Te enviaremos un enlace a tu correo.':authMode==='reset'?'Elegí una contraseña nueva para tu cuenta.':user?'Escribí tu contraseña para descifrar tus datos.':!supabase?'Probá la app en este dispositivo.':'Tu espacio privado empieza acá.'}</p>
      {authMode==='forgot'&&supabase?<form onSubmit={requestPasswordReset}>
        <Field label="Correo de tu cuenta"><input type="email" value={email} onChange={e=>setEmail(e.target.value)} autoComplete="email" required placeholder="vos@ejemplo.com"/></Field>
        {authError&&<p className="form-error" role="alert">{authError}</p>}{authNotice&&<p className="form-success" role="status">{authNotice}</p>}
        <Button type="submit" disabled={authBusy} className="full">{authBusy?'Enviando…':'Enviar enlace'} <ArrowRight size={18}/></Button>
        <button type="button" className="text-button" onClick={()=>{setAuthMode('login');setAuthError('');setAuthNotice('')}}>Volver a iniciar sesión</button>
      </form>:authMode==='reset'&&supabase?<form onSubmit={finishPasswordReset}>
        <div className="setup-note">Si ya tenías movimientos, la contraseña anterior o un respaldo JSON serán necesarios para recuperar esa caja cifrada.</div>
        <Field label="Contraseña nueva"><input type="password" value={password} onChange={e=>setPassword(e.target.value)} autoComplete="new-password" minLength={8} required placeholder="Al menos 8 caracteres"/></Field>
        <Field label="Repetí la contraseña"><input type="password" value={passwordConfirm} onChange={e=>setPasswordConfirm(e.target.value)} autoComplete="new-password" minLength={8} required placeholder="Repetila para confirmar"/></Field>
        {authError&&<p className="form-error" role="alert">{authError}</p>}
        <Button type="submit" disabled={authBusy} className="full">{authBusy?'Guardando…':'Cambiar contraseña'} <ArrowRight size={18}/></Button>
      </form>:user?<div>
        {resetCompleted&&vaultRecovery?<div className="vault-recovery">
          <p className="setup-note">Tu cuenta ya tiene la contraseña nueva. La caja anterior sigue cifrada. Si recordás la contraseña vieja, escribila acá; volveremos a cifrar los datos con la nueva.</p>
          <form onSubmit={restoreWithOldPassword}><Field label="Contraseña anterior de la caja"><input type="password" value={oldPassword} onChange={e=>setOldPassword(e.target.value)} required/></Field><Button type="submit" disabled={authBusy} className="full">Recuperar con contraseña anterior</Button></form>
          <label className="backup-label">O restaurá un respaldo JSON<input type="file" accept=".json,application/json" disabled={authBusy} onChange={e=>{const file=e.target.files?.[0];if(file)void restoreBackup(file)}}/></label>
          <button type="button" className="text-button" disabled={authBusy} onClick={startFreshVault}>No tengo respaldo: crear caja vacía</button>
        </div>:<form onSubmit={e=>{e.preventDefault();void unlock(user,password)}}>
          <Field label="Contraseña"><input type="password" value={password} onChange={e=>setPassword(e.target.value)} autoComplete="current-password" minLength={6} required placeholder="Tu contraseña"/></Field>
          <Button type="submit" className="full">Abrir Bolsillo <ArrowRight size={18}/></Button>
        </form>}
        {unlockError&&<p className="form-error" role="alert">{unlockError}</p>}
        <button type="button" className="text-button" onClick={()=>{setEmail(user.email||'');setAuthMode('forgot');setAuthError('');setAuthNotice('')}}>¿Olvidaste tu contraseña?</button>
        <button type="button" className="text-button" onClick={logout}>Salir de esta cuenta</button>
      </div>:supabase?<div>
        <div className="auth-tabs"><button type="button" className={authMode==='login'?'active':''} onClick={()=>{setAuthMode('login');setAuthError('');setAuthNotice('')}}>Iniciar sesión</button><button type="button" className={authMode==='signup'?'active':''} onClick={()=>{setAuthMode('signup');setAuthError('');setAuthNotice('')}}>Crear cuenta</button></div>
        <form onSubmit={authenticate}>
          {authMode==='signup'&&<Field label="Nombre y apellido (opcional)"><input type="text" value={signupName} onChange={e=>setSignupName(e.target.value)} autoComplete="name" maxLength={80} placeholder="Como querés que te saludemos"/></Field>}
          <Field label="Correo electrónico"><input type="email" value={email} onChange={e=>setEmail(e.target.value)} autoComplete="email" required placeholder="vos@ejemplo.com"/></Field>
          <Field label="Contraseña"><input type="password" value={password} onChange={e=>setPassword(e.target.value)} autoComplete={authMode==='signup'?'new-password':'current-password'} minLength={authMode==='signup'?8:6} required placeholder={authMode==='signup'?'Al menos 8 caracteres':'Tu contraseña'}/></Field>
          {authMode==='signup'&&<><Field label="Repetí la contraseña"><input type="password" value={passwordConfirm} onChange={e=>setPasswordConfirm(e.target.value)} autoComplete="new-password" minLength={8} required placeholder="Repetila para confirmar"/></Field><p className="auth-help">Te enviaremos un correo para confirmar la cuenta. Guardá esta contraseña: también protege tus datos cifrados.</p></>}
          {authError&&<p className="form-error" role="alert">{authError}</p>}{authNotice&&<p className="form-success" role="status">{authNotice}</p>}
          <Button type="submit" disabled={authBusy} className="full">{authBusy?'Un momento…':authMode==='login'?'Iniciar sesión':'Crear cuenta'} <ArrowRight size={18}/></Button>
          {authMode==='login'&&<button type="button" className="text-button" onClick={()=>{setAuthMode('forgot');setAuthError('');setAuthNotice('')}}>¿Olvidaste tu contraseña?</button>}
        </form>
      </div>:null}
      {authMode!=='forgot'&&authMode!=='reset'&&<><div className="auth-divider">o</div><Button variant={supabase?"secondary":"primary"} className="full" onClick={()=>{setDemo(true);setData(emptyData());setPassword('');firstLoad.current=true}}>Explorar demo local</Button></>}
      <div className="privacy-hint"><ShieldCheck size={16}/>{supabase?" Tus datos se cifran en tu dispositivo antes de sincronizar.":" La demo es temporal; tus cambios se pierden al cerrar."}</div>
    </div></div>
  </div>}
  if(locked)return <div className="lock-screen"><div className="brand-mark">b</div><LockKeyhole size={32}/><h2>Bolsillo está bloqueado</h2><p>Ingresá tu PIN para continuar</p><form onSubmit={e=>{e.preventDefault();if(pinEntry===data.pin){setLocked(false);setPinEntry('')}else notify('PIN incorrecto')}}><input type="password" inputMode="numeric" maxLength={6} value={pinEntry} onChange={e=>setPinEntry(e.target.value)} placeholder="PIN"/><Button type="submit">Desbloquear</Button></form></div>;
  return <div className="app-shell"><aside className={`sidebar ${menuOpen?'open':''}`}><div className="brand sidebar-brand"><span className="brand-mark">b</span><span>Bolsillo<span className="brand-dot">.</span></span></div><div className="nav-label">TU ESPACIO</div><nav>{nav.map(([id,label,Icon])=><button key={id} className={`nav-item ${view===id?'active':''}`} onClick={()=>{navigate(id);setMenuOpen(false)}}><Icon size={19}/><span>{label}</span>{id==='import'&&<span className="nav-tag">NUEVO</span>}</button>)}</nav><div className="sidebar-bottom"><div className="sidebar-tip"><div className="tip-orb">✦</div><strong>Un peso a la vez.</strong><p>Mirar tus números también es cuidarte.</p></div><button className={`nav-item ${view==='settings'?'active':''}`} onClick={()=>{navigate('settings');setMenuOpen(false)}}><Settings size={19}/> Configuración</button><div className="user-chip"><div className="avatar">{demo?'D':(displayName||'M')[0].toUpperCase()}</div><div><strong>{demo?'Demo local':displayName}</strong><small>{demo?'Sin sincronización':'Cuenta privada'}</small></div><button title="Cerrar sesión" onClick={logout}><LogOut size={18}/></button></div></div></aside><div className="mobile-shade" onClick={()=>setMenuOpen(false)} style={{display:menuOpen?'block':'none'}}/><main className="main"><header className="topbar"><button className="mobile-menu" onClick={()=>setMenuOpen(true)} aria-label="Abrir menú"><Menu size={23}/></button><div className="topbar-left"><span className="breadcrumb">MI ESPACIO</span><span className="slash">/</span><strong>{nav.find(n=>n[0]===view)?.[1]||'Configuración'}</strong></div><div className="topbar-right"><span className={`sync-indicator ${sync}`}>{demo?<CloudOff size={16}/>:sync==='synced'?<Cloud size={16}/>:<CloudOff size={16}/>} {demo?'Demo local':sync==='synced'?'Sincronizado':sync==='syncing'?'Sincronizando…':sync==='error'?'Error de sincronización':'Guardado local'}</span><button className="icon-button bell" onClick={()=>{navigate('planning');document.getElementById('reminders')?.scrollIntoView({behavior:'smooth'})}} aria-label="Recordatorios"><Bell size={19}/>{dueReminders.length+overdue.length>0&&<i/>}</button><button className="top-avatar" onClick={()=>navigate('settings')}>{demo?'D':(displayName||'M')[0].toUpperCase()}</button></div></header><div className="content">{sync==='error'&&!demo&&<div className="alert-strip sync-alert"><CloudOff size={20}/><div><strong>No se pudo completar la sincronización</strong><span>Revisá antes de cerrar la app. Podés reintentar ahora.</span></div><button onClick={()=>void retrySync()}>Reintentar <ArrowRight size={16}/></button></div>}
  {view==='overview'&&<><div className="page-heading"><div><div className="eyebrow">TU PANORAMA</div><h1>Hola{displayName?`, ${displayName}`:''} <span className="wave">✳</span></h1><p>Así viene tu plata este mes.</p></div><Button onClick={()=>openModal('expense')}><Plus size={19}/> Anotar gasto</Button></div>{(dueReminders.length>0||overdue.length>0)&&<div className="alert-strip"><Bell size={20}/><div><strong>Tenés {dueReminders.length+overdue.length} pago{dueReminders.length+overdue.length!==1?'s':''} pendiente{dueReminders.length+overdue.length!==1?'s':''}</strong><span>{[...overdue,...dueReminders].slice(0,2).map(r=>`${r.name} · ${r.end}`).join(' · ')}</span></div><button onClick={()=>navigate('planning')}>Ver pagos <ArrowRight size={16}/></button></div>}{upcomingSoon.length>0&&<div className="alert-strip recurring-alert"><Bell size={20}/><div><strong>Próximos cobros</strong><span>{upcomingSoon.map(r=>`${r.name} · día ${r.day} · ${money(r.amount,r.currency)}`).join(" · ")}</span></div><button onClick={()=>navigate("planning")}>Ver gastos fijos <ArrowRight size={16}/></button></div>}<div className="month-row"><div className="month-control"><button onClick={()=>setMonth(nextMonth(month,-1))} aria-label="Mes anterior"><ChevronLeft size={18}/></button><strong>{monthLabel(month)}</strong><button onClick={()=>setMonth(nextMonth(month,1))} aria-label="Mes siguiente"><ChevronRight size={18}/></button></div><span className="rate-note">{rateDate&&rates.USD?`Referencia: 1 USD ≈ ${money(1/rates.USD,'UYU')} · ${rateDate}. No se usa para presupuestos.`:'Presupuestos separados por moneda.'}</span></div><div className="currency-budget-grid">{currenciesToShow.map(currency=>{
  const planned=budgetFor(currency),spent=totalsByCurrency[currency].expenses,left=remainingFor(currency),perDay=daysLeft?left/daysLeft:0;
  return <div className="budget-card" key={currency}>
    <div className="card-top"><span>{currency==='UYU'?'PESOS URUGUAYOS':currency==='USD'?'DÓLARES':'EUROS'} · TE QUEDA</span><div className="card-mini-icon"><Wallet size={20}/></div></div>
    <div className={`budget-number ${left<0?'negative':''}`}>{money(left,currency)}</div>
    <p>de {money(planned,currency)} de presupuesto</p>
    <div className="budget-track"><div style={{width:`${Math.min(100,Math.max(0,planned?spent/planned*100:0))}%`}}/></div>
    <div className="budget-bottom"><span>{money(spent,currency)} gastados</span><button onClick={()=>navigate('settings')}>Editar presupuesto <ArrowRight size={14}/></button></div>
    <div className="budget-daily"><strong>{money(perDay,currency)}</strong><span>por día hasta fin de mes</span></div>
  </div>
})}</div>
<div className="currency-summary-grid">{currenciesToShow.map(currency=><div className="currency-summary" key={currency}>
  <div className="eyebrow">{currency==='UYU'?'PESOS URUGUAYOS':currency==='USD'?'DÓLARES':'EUROS'} · {monthLabel(month)}</div>
  <div><span>Ingresó</span><strong>{money(totalsByCurrency[currency].income,currency)}</strong></div>
  <div><span>Gastaste</span><strong>{money(totalsByCurrency[currency].expenses,currency)}</strong></div>
  <div className="currency-saved"><span>Ahorro neto</span><strong>{money(totalsByCurrency[currency].saved,currency)}</strong></div><div className="currency-invested"><span>Invertiste</span><strong>{money(totalsByCurrency[currency].invested,currency)}</strong></div>
</div>)}</div>
<div className="section-grid"><section className="panel"><div className="panel-head"><div><div className="eyebrow">EN QUÉ SE VA</div><h2>Tus categorías</h2></div><button className="link-button" onClick={()=>navigate('insights')}>Ver estadísticas <ArrowRight size={16}/></button></div><label className="category-currency">Moneda <select value={analysisCurrency} onChange={e=>setAnalysisCurrency(e.target.value as Currency)}><option value="UYU">UYU</option><option value="USD">USD</option><option value="EUR">EUR</option></select></label>{categoryTotals.length?<div className="category-list">{categoryTotals.slice(0,5).map(x=><div className="category-row" key={x.name}><span className="category-dot" style={{background:colors[x.name]}}/><span>{x.name}</span><div className="category-bar"><i style={{width:`${Math.max(4,x.value/Math.max(1,totalsByCurrency[analysisCurrency].expenses)*100)}%`,background:colors[x.name]}}/></div><strong>{money(x.value,analysisCurrency)}</strong></div>)}</div>:<Empty icon={Wallet} title="Empezá por un gasto" text="Cuando anotes movimientos, vas a ver acá a dónde se va tu plata."/>}</section><section className="panel"><div className="panel-head"><div><div className="eyebrow">ÚLTIMOS MOVIMIENTOS</div><h2>Tu actividad</h2></div><button className="link-button" onClick={()=>navigate('transactions')}>Ver todos <ArrowRight size={16}/></button></div>{txMonth.length?<div className="activity-list">{[...txMonth].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,5).map(t=><div className="activity-row" key={t.id}><div className="activity-icon" style={{background:colors[t.category]||'#d9e3df'}}>{isInvestment(t)?'◆':t.kind==='income'?'↙':t.kind==='saving'?'✦':'↗'}</div><div><strong>{t.name}</strong><small>{t.category} · {new Date(t.date+'T12:00:00').toLocaleDateString('es-UY',{day:'numeric',month:'short'})}</small></div><b className={isInvestment(t)?'investment-amount':t.kind==='expense'?'':'positive'}>{isInvestment(t)?'◆':t.kind==='expense'?'-':'+'}{money(t.amount,t.currency)}</b></div>)}</div>:<Empty icon={Wallet} title="Todavía no hay movimientos" text="Anotá un gasto o importá un archivo de tu banco."/>}</section></div><div className="quick-row"><button onClick={()=>openModal('income')}><span className="quick-icon mint"><ArrowDownLeft size={20}/></span><span><strong>Anotar ingreso</strong><small>Sueldo, cobro u otro</small></span><ArrowRight size={18}/></button><button onClick={()=>navigate('import')}><span className="quick-icon lilac"><FileUp size={20}/></span><span><strong>Importar banco</strong><small>CSV, XLS, XLSX, OFX o PDF</small></span><ArrowRight size={18}/></button><button onClick={()=>openModal('reminder')}><span className="quick-icon yellow"><Bell size={20}/></span><span><strong>Recordar pago</strong><small>Que no se te pase</small></span><ArrowRight size={18}/></button></div></>}
  {view==='global'&&<><div className="page-heading"><div><div className="eyebrow">TU PANORAMA COMPLETO</div><h1>Global</h1><p>El año acumulado y, debajo, el mes actual. Pesos y dólares por separado.</p></div><div className="month-control"><button onClick={()=>setGlobalYear(year=>year-1)} aria-label="Año anterior"><ChevronLeft size={18}/></button><strong>{globalYear}</strong><button onClick={()=>setGlobalYear(year=>year+1)} aria-label="Año siguiente"><ChevronRight size={18}/></button></div></div>
    <div className="global-section-heading"><div><div className="eyebrow">ACUMULADO ANUAL</div><h2>{globalYear} · {annualTransactions.length} movimientos</h2></div></div>
    <div className="global-grid">{globalCurrencies.map(currency=>{const total=annualTotals[currency];return <section className="panel global-currency-card" key={`year-${currency}`}><div className="eyebrow">{currency==='UYU'?'PESOS URUGUAYOS':currency==='USD'?'DÓLARES':'EUROS'}</div><h3>Balance del año</h3><div className={`global-balance ${total.income-total.expenses<0?'bad':'good'}`}>{money(total.income-total.expenses,currency)}</div><div className="close-card"><span>Ingresos</span><strong>{money(total.income,currency)}</strong></div><div className="close-card"><span>Gastos de consumo</span><strong>{money(total.expenses,currency)}</strong></div><div className="close-card"><span>Ahorro neto</span><strong>{money(total.saved,currency)}</strong></div><div className="close-card"><span>Inversiones</span><strong>{money(total.invested,currency)}</strong></div></section>})}</div>
    <div className="global-section-heading"><div><div className="eyebrow">AHORA MISMO</div><h2>{monthLabel(currentMonth())} · {currentMonthTransactions.length} movimientos</h2></div><button className="link-button" onClick={()=>{setMonth(currentMonth());setAllMonths(false);navigate('transactions')}}>Ver movimientos <ArrowRight size={16}/></button></div>
    <div className="global-grid">{globalCurrencies.map(currency=>{const total=currentMonthTotals[currency];return <section className="panel global-currency-card" key={`month-${currency}`}><div className="eyebrow">{currency==='UYU'?'PESOS URUGUAYOS':currency==='USD'?'DÓLARES':'EUROS'}</div><h3>Balance del mes</h3><div className={`global-balance ${total.income-total.expenses<0?'bad':'good'}`}>{money(total.income-total.expenses,currency)}</div><div className="close-card"><span>Ingresos</span><strong>{money(total.income,currency)}</strong></div><div className="close-card"><span>Gastos de consumo</span><strong>{money(total.expenses,currency)}</strong></div><div className="close-card"><span>Ahorro neto</span><strong>{money(total.saved,currency)}</strong></div><div className="close-card"><span>Invertiste</span><strong>{money(total.invested,currency)}</strong></div></section>})}</div>
    <p className="global-note">Balance = ingresos menos gastos de consumo registrados. Ahorros e inversiones se muestran aparte; este número no incluye el saldo inicial ni la valuación actual de tus inversiones.</p>
  </>}
  {view==='transactions'&&<><div className="page-heading"><div><div className="eyebrow">TU HISTORIAL</div><h1>Movimientos</h1><p>Todo lo que entra, sale y guardás.</p></div><div className="heading-actions"><Button variant="secondary" onClick={()=>openModal('income')}><Plus size={18}/> Ingreso</Button><Button onClick={()=>openModal('expense')}><Plus size={18}/> Gasto</Button></div></div><div className="toolbar"><div className="month-control"><button onClick={()=>{setAllMonths(false);setMonth(nextMonth(month,-1))}}><ChevronLeft size={18}/></button><strong>{monthLabel(month)}</strong><button onClick={()=>{setAllMonths(false);setMonth(nextMonth(month,1))}}><ChevronRight size={18}/></button></div><button className={`all-months-button ${allMonths?'active':''}`} onClick={()=>setAllMonths(value=>!value)}>{allMonths?'Ver mes':'Ver todos'}</button><span>{visibleTransactions.length} movimientos</span></div><section className="panel transactions-panel">{visibleTransactions.length?[...visibleTransactions].sort((a,b)=>b.date.localeCompare(a.date)).map(t=><div className="transaction-row" key={t.id}><div className="activity-icon" style={{background:colors[t.category]||'#d9e3df'}}>{isInvestment(t)?'◆':t.kind==='income'?'↙':t.kind==='saving'?'✦':t.kind==='transfer'?'↔':'↗'}</div><div className="transaction-main"><strong>{t.name}</strong><small>{t.category} · {t.currency} · {t.date}{t.source?` · ${t.source}`:''}{t.installments&&t.installments>1?` · ${t.installments} cuotas`:''}</small></div><span className={`kind-pill ${isInvestment(t)?'investment':t.kind}`}>{isInvestment(t)?'Inversión':t.kind==='income'?'Ingreso':t.kind==='saving'?'Ahorro':t.kind==='transfer'?'Transferencia':'Gasto'}</span><b className={isInvestment(t)?'investment-amount':t.kind==='expense'?'':'positive'}>{isInvestment(t)?'◆':t.kind==='expense'?'-':'+'}{money(t.amount,t.currency)}</b><div className="transaction-actions"><button className="row-edit" title="Editar movimiento" aria-label={`Editar ${t.name}`} onClick={()=>editTransaction(t)}><Pencil size={17}/></button><button className="row-delete" title="Eliminar" onClick={()=>update(d=>({...d,transactions:d.transactions.filter(x=>x.id!==t.id)}))}><Trash2 size={17}/></button></div></div>):<Empty icon={Wallet} title="No hay movimientos para mostrar" text="Anotá uno en tres pasos o importá tu estado de cuenta."/>}</section></>}
  {view==='import'&&<><div className="page-heading"><div><div className="eyebrow">DE TU BANCO A BOLSILLO</div><h1>Importá y seguí</h1><p>Un archivo, todos tus movimientos ordenados.</p></div></div><div className="import-grid"><section className="panel import-panel"><div className="import-illustration"><div><FileUp size={34}/></div><span>↗</span></div><h2>Traé tus movimientos</h2><p>Exportá los movimientos de Itaú u otro banco. Bolsillo detecta fecha, comercio, importe y moneda. Siempre revisás antes de guardar.</p><div className="import-options"><button className={importKind==='spending'?'selected':''} onClick={()=>setImportKind('spending')}>💸 Gastos e ingresos</button><button className={importKind==='saving'?'selected':''} onClick={()=>setImportKind('saving')}>🐷 Caja de ahorro</button></div><Field label="Moneda de la cuenta del extracto"><select value={importCurrency} disabled={preview.length>0} onChange={e=>setImportCurrency(e.target.value as Currency)}><option value="UYU">Pesos uruguayos (UYU)</option><option value="USD">Dólares (USD)</option><option value="EUR">Euros (EUR)</option></select></Field><p className="import-currency-help">Se usa si el archivo no indica la moneda. En la vista previa podés corregir cada movimiento.</p><input ref={fileRef} type="file" accept=".csv,.xls,.xlsx,.ofx,.pdf,.txt" hidden onChange={e=>{const f=e.target.files?.[0];if(f)onFile(f);e.target.value=''}}/><Button onClick={()=>fileRef.current?.click()} disabled={importBusy}><FileUp size={18}/>{importBusy?'Leyendo archivo…':'Elegir archivo'}</Button><small>CSV · XLS · XLSX · OFX · PDF de texto · hasta 10 MB</small>{demo&&<div className="setup-note">Estás en la demo local: los movimientos importados se pierden al cerrar la app. Iniciá sesión para conservarlos.</div>}{importError&&<div className="form-error" role="alert">{importError}</div>}</section><section className="panel import-info"><div className="eyebrow">CÓMO FUNCIONA</div><h2>Tu banco, sin trabajo extra.</h2><div className="step"><b>01</b><div><strong>Descargá tus movimientos</strong><p>Desde la web o app de Itaú, preferí XLS, XLSX o CSV.</p></div></div><div className="step"><b>02</b><div><strong>Revisá la vista previa</strong><p>Corregí categorías y elegí qué cuenta estás importando.</p></div></div><div className="step"><b>03</b><div><strong>Listo, sin duplicados</strong><p>Bolsillo reconoce movimientos ya importados y recuerda la categoría de cada comercio.</p></div></div><div className="info-note"><ShieldCheck size={18}/> El archivo se procesa en tu navegador. Solo se guarda tu caja cifrada.</div></section></div>{preview.length>0&&<section className="panel preview-panel"><div className="panel-head"><div><div className="eyebrow">VISTA PREVIA · {importName}</div><h2>{preview.length} movimientos encontrados</h2></div><Button onClick={()=>void commitImport()} disabled={importBusy}>{importBusy?'Guardando…':`Importar ${mergeTransactions(data.transactions,preview).added.length} nuevos`} <ArrowRight size={17}/></Button></div><p className="muted">{mergeTransactions(data.transactions,preview).duplicates} ya existen y se omitirán. Revisá categorías y tipo; después tocá Importar. Al terminar, verás los movimientos en el mes correspondiente.</p><div className="preview-list">{preview.slice(0,100).map(t=><div className="preview-row" key={t.id}><span>{t.date}</span><strong>{t.name}</strong><select disabled={importBusy} value={t.kind} onChange={e=>updatePreview(t.id,{kind:e.target.value as Kind})}><option value="expense">Gasto</option><option value="income">Ingreso</option><option value="saving">Ahorro</option><option value="transfer">Transferencia</option></select><select disabled={importBusy} value={t.category} onChange={e=>updatePreview(t.id,{category:e.target.value})}>{categories.map(c=><option key={c}>{c}</option>)}</select><select disabled={importBusy} value={t.currency} aria-label={`Moneda de ${t.name}`} onChange={e=>updatePreview(t.id,{currency:e.target.value as Currency})}><option value="UYU">UYU</option><option value="USD">USD</option><option value="EUR">EUR</option></select><b>{money(t.amount,t.currency)}</b></div>)}</div>{preview.length>100&&<small>Mostrando los primeros 100; se importarán todos.</small>}</section>}<div className="apple-panel"><div className="apple-icon">◉</div><div><div className="eyebrow">APPLE PAY + ATAJOS</div><h2>Anotá al pagar con tu iPhone</h2><p>En Atajos, creá una automatización personal con el disparador <strong>Transacción</strong> y tu tarjeta. Agregá la acción <strong>Abrir URL</strong> con la dirección de Bolsillo y los datos del pago. El iPhone abrirá el gasto precargado para que lo confirmes.</p><details><summary>Ver guía paso a paso <ChevronDown size={16}/></summary><ol><li>Abrí <strong>Atajos → Automatización → + → Transacción</strong>.</li><li>Elegí la tarjeta que usás con Apple Pay y seleccioná ejecutar inmediatamente si aparece esa opción.</li><li>Agregá la acción <strong>URL</strong>. Usá <code>{location.origin}/?add=1&amp;merchant=COMERCIO&amp;amount=IMPORTE&amp;currency=UYU</code> y reemplazá COMERCIO e IMPORTE por las variables que te ofrezca Atajos para esa transacción.</li><li>Agregá <strong>Abrir URL</strong>. Al pagar, Bolsillo abrirá el formulario; elegí categoría y guardá.</li></ol><p className="muted">Las variables disponibles pueden variar según iOS, tarjeta y región. Si no aparece el importe, el formulario se abre para completarlo.</p></details></div></div></>}
  {view==='planning'&&<><div className="page-heading"><div><div className="eyebrow">LO QUE VIENE</div><h1>Tus planes</h1><p>Ahorros, antojos y pagos bajo control.</p></div><Button onClick={()=>openModal('goal')}><Plus size={18}/> Nueva meta</Button></div><div className="planning-grid"><section className="panel"><div className="panel-head"><div><div className="eyebrow">OBJETIVOS</div><h2>Metas de ahorro</h2></div><button className="round-add" onClick={()=>openModal('goal')}><Plus size={18}/></button></div>{data.goals.length?data.goals.map(g=>{const monthsLeft=Math.max(1,(new Date(g.deadline).getFullYear()-new Date().getFullYear())*12+new Date(g.deadline).getMonth()-new Date().getMonth());return <div className="goal-card" key={g.id}><div className="goal-top"><span className="goal-emoji">{g.emoji}</span><div><strong>{g.name}</strong><small>Hasta {g.deadline}</small></div><button className="row-delete" onClick={()=>update(d=>({...d,goals:d.goals.filter(x=>x.id!==g.id)}))}><Trash2 size={16}/></button></div><div className="goal-amount"><strong>{money(g.current,g.currency)}</strong><span>de {money(g.target,g.currency)}</span></div><div className="progress"><i style={{width:`${Math.min(100,g.current/Math.max(1,g.target)*100)}%`}}/></div><div className="goal-bottom"><small>Guardá {money(Math.max(0,g.target-g.current)/monthsLeft,g.currency)}/mes</small><button onClick={()=>{const raw=prompt('¿Cuánto querés sumar a esta meta?', '0');const n=Number(raw);if(n>0)update(d=>({...d,goals:d.goals.map(x=>x.id===g.id?{...x,current:x.current+n}:x)}))}}>+ Agregar ahorro</button></div></div>}):<Empty icon={Target} title="Elegí algo que te entusiasme" text="Una meta concreta hace más fácil guardar cada mes."/>}</section><section className="panel"><div className="panel-head"><div><div className="eyebrow">PARA CUANDO SE PUEDA</div><h2>Wishlist</h2></div><button className="round-add" onClick={()=>openModal('wish')}><Plus size={18}/></button></div>{data.wishes.length?data.wishes.map(w=>{const available=remainingFor(w.currency);return <div className="simple-row" key={w.id}><div className="simple-icon">✳</div><div><strong>{w.name}</strong><small className={available>=w.amount?'good':'muted'}>{available>=w.amount?'Te alcanza este mes':'Todavía falta'}</small></div><b>{money(w.amount,w.currency)}</b><button className="row-delete" onClick={()=>update(d=>({...d,wishes:d.wishes.filter(x=>x.id!==w.id)}))}><Trash2 size={16}/></button></div>}):<Empty icon={Sparkles} title="Guardá tus antojos" text="Te avisamos si entran en lo que queda de tu mes."/>}</section><section className="panel" id="reminders"><div className="panel-head"><div><div className="eyebrow">QUE NO SE TE PASE</div><h2>Recordatorios de pago</h2></div><button className="round-add" onClick={()=>openModal('reminder')}><Plus size={18}/></button></div>{data.reminders.length?data.reminders.map(r=><div className={`simple-row reminder-row ${!r.paid&&r.end<today()?'overdue':''}`} key={r.id}><div className="simple-icon">🔔</div><div><strong>{r.name}</strong><small>{r.paid?'Pagado':r.end<today()?'Vencido':r.start>today()?'Empieza '+r.start:`Pagar antes del ${r.end}`} · {r.start} → {r.end}</small></div><b>{r.amount?money(r.amount,r.currency):''}</b><button className={`check-button ${r.paid?'checked':''}`} onClick={()=>update(d=>({...d,reminders:d.reminders.map(x=>x.id===r.id?{...x,paid:!x.paid}:x)}))} title={r.paid?'Marcar pendiente':'Marcar pagado'}><Check size={16}/></button><button className="row-delete" onClick={()=>update(d=>({...d,reminders:d.reminders.filter(x=>x.id!==r.id)}))}><Trash2 size={16}/></button></div>):<Empty icon={Bell} title="No hay pagos pendientes" text="Anotá a quién pagarle, desde cuándo y hasta cuándo."/>}</section><section className="panel"><div className="panel-head"><div><div className="eyebrow">TODOS LOS MESES</div><h2>Gastos fijos</h2></div><button className="round-add" onClick={()=>openModal('recurring')}><Plus size={18}/></button></div>{data.recurring.length?data.recurring.map(r=><div className="simple-row" key={r.id}><div className="simple-icon">↻</div><div><strong>{r.name}</strong><small>Día {r.day} · {r.category}</small></div><b>{money(r.amount,r.currency)}</b><button className="row-delete" onClick={()=>update(d=>({...d,recurring:d.recurring.filter(x=>x.id!==r.id)}))}><Trash2 size={16}/></button></div>):<Empty icon={Bell} title="Nada fijo por ahora" text="Sumá alquiler, servicios o suscripciones y mirá lo que viene."/>}{upcoming.length>0&&<div className="small-note">Próximo cobro: {upcoming[0].name}, día {upcoming[0].day}. Los gastos fijos se registran al pagarlos.</div>}</section><section className="panel"><div className="panel-head"><div><div className="eyebrow">CUENTAS CLARAS</div><h2>Gastos compartidos</h2></div><button className="round-add" onClick={()=>openModal('split')}><Plus size={18}/></button></div>{data.splits.length?data.splits.map(s=><div className="simple-row" key={s.id}><div className="simple-icon">♡</div><div><strong>{s.name}</strong><small>{s.person} {s.settled?'· saldado':'te debe'}</small></div><b>{money(s.amount,s.currency)}</b><button className={`check-button ${s.settled?'checked':''}`} onClick={()=>update(d=>({...d,splits:d.splits.map(x=>x.id===s.id?{...x,settled:!x.settled}:x)}))}><Check size={16}/></button><button className="row-delete" onClick={()=>update(d=>({...d,splits:d.splits.filter(x=>x.id!==s.id)}))}><Trash2 size={16}/></button></div>):<Empty icon={Wallet} title="Todo al día" text="Anotá quién te debe y marcá cuando te pague."/>}</section><section className="panel"><div className="panel-head"><div><div className="eyebrow">PRÓXIMA TARJETA</div><h2>Compras en cuotas</h2></div></div><div className="big-stat">{money(creditNext,data.currency)}</div><p className="muted">Estimación por cuota de las compras en cuotas registradas este mes. El cierre real puede variar según el banco.</p><Button variant="secondary" onClick={()=>openModal('expense',{installments:'2'})}><Plus size={17}/> Anotar compra en cuotas</Button></section></div></>}
  {view==='insights'&&<><div className="page-heading"><div><div className="eyebrow">TUS NÚMEROS</div><h1>Estadísticas</h1><p>Pesos y dólares, cada uno por su lado.</p></div><div className="month-control"><button onClick={()=>setMonth(nextMonth(month,-1))}><ChevronLeft size={18}/></button><strong>{monthLabel(month)}</strong><button onClick={()=>setMonth(nextMonth(month,1))}><ChevronRight size={18}/></button></div></div>
    <div className="insights-currency-grid">{currenciesToShow.map(currency=><section className="panel" key={currency}><div className="eyebrow">{currency==='UYU'?'PESOS URUGUAYOS':currency==='USD'?'DÓLARES':'EUROS'}</div><h2>Cierre de {monthLabel(month)}</h2><div className="close-card"><span>Presupuesto</span><strong>{money(budgetFor(currency),currency)}</strong></div><div className="close-card"><span>Ingresos</span><strong>{money(totalsByCurrency[currency].income,currency)}</strong></div><div className="close-card"><span>Gastos</span><strong>{money(totalsByCurrency[currency].expenses,currency)}</strong></div><div className="close-card"><span>Te quedó</span><strong className={remainingFor(currency)>=0?'good':'bad'}>{money(remainingFor(currency),currency)}</strong></div><div className="close-card"><span>Ahorro neto</span><strong>{money(totalsByCurrency[currency].saved,currency)}</strong></div><div className="close-card"><span>Invertiste</span><strong>{money(totalsByCurrency[currency].invested,currency)}</strong></div></section>)}</div>
    <section className="panel insights-categories"><div className="eyebrow">DISTRIBUCIÓN</div><h2>Gastos por categoría</h2><label className="category-currency">Moneda <select value={analysisCurrency} onChange={e=>setAnalysisCurrency(e.target.value as Currency)}><option value="UYU">UYU</option><option value="USD">USD</option><option value="EUR">EUR</option></select></label>{categoryTotals.length?categoryTotals.map(x=><div className="insight-row" key={x.name}><span>{x.name}</span><strong>{money(x.value,analysisCurrency)}</strong><div className="insight-track"><i style={{width:`${x.value/Math.max(1,totalsByCurrency[analysisCurrency].expenses)*100}%`,background:colors[x.name]}}/></div></div>):<Empty icon={Wallet} title="Sin gastos en esta moneda" text="Importá o anotá gastos para ver tus categorías."/>}</section>
  </>}
  {view==='assistant'&&<><div className="page-heading"><div><div className="eyebrow">TUS DATOS, TUS RESPUESTAS</div><h1>Preguntale a Bolsillo <span className="wave">✦</span></h1><p>Respuestas claras con tus números de este mes.</p></div></div><div className="assistant-wrap"><div className="assistant-hero"><div className="assistant-orb">✦</div><h2>¿Qué querés saber de tu plata?</h2><p>Las respuestas se calculan en tu dispositivo. Probá una de estas preguntas:</p><div className="suggestions">{['¿En qué se me va la plata?','¿Me conviene comprar algo de $2000?','¿Cuánto ahorré este mes?','¿Cuánto viene en cuotas?'].map(q=><button key={q} onClick={()=>{setQuestion(q);setTimeout(()=>{const input=document.getElementById('ask-input');input?.focus()},0)}}>{q}</button>)}</div></div>{answer&&<div className="answer"><div className="assistant-orb small">✦</div><p>{answer}</p></div>}<form className="ask-box" onSubmit={e=>{e.preventDefault();ask()}}><input id="ask-input" value={question} onChange={e=>setQuestion(e.target.value)} placeholder="Escribí tu pregunta…"/><button type="submit" aria-label="Preguntar"><ArrowRight size={20}/></button></form><p className="assistant-disclaimer">Asistente local de respuestas guiadas. No es asesoramiento financiero ni usa un modelo de IA externo.</p></div></>}
  {view==='settings'&&<><div className="page-heading"><div><div className="eyebrow">A TU MANERA</div><h1>Configuración</h1><p>Ajustá Bolsillo a tu vida.</p></div></div><div className="settings-grid">
    <section className="panel"><div className="eyebrow">TU MES</div><h2>Presupuesto por moneda</h2><p className="muted">Definí un monto para pesos y otro para dólares. Cada gasto descuenta solo de su moneda.</p>
      <div className="segmented"><button className={data.budgetMode==='fixed'?'selected':''} onClick={()=>{update(d=>({...d,budgetMode:'fixed'}));notify('Modo de presupuesto guardado')}}>Monto fijo · lo escribís</button><button className={data.budgetMode==='income'?'selected':''} onClick={()=>{setBudgetDrafts({});update(d=>({...d,budgetMode:'income'}));notify('Modo de presupuesto guardado')}}>Según ingresos · automático</button></div>
      {data.budgetMode==='fixed'?<div className="budget-fields">{(['UYU','USD','EUR'] as Currency[]).map(currency=>{
        const saved=data.budgets[currency]??(currency===data.currency?data.budget:0);
        const draft=budgetDrafts[currency];
        const changed=draft!==undefined&&draft!==''&&Number(draft.replace(',','.'))!==saved;
        return <div className="budget-field-card" key={currency}>
          <Field label={`Presupuesto mensual en ${currency}`}><input type="text" inputMode="decimal" onFocus={e=>e.currentTarget.select()} value={draft===undefined?String(saved):draft} onChange={e=>{const value=e.target.value;if(/^\d*([.,]\d{0,2})?$/.test(value))setBudgetDrafts(previous=>({...previous,[currency]:value}))}} placeholder="Ej. 14000"/></Field>
          <div className="budget-save-row"><Button onClick={()=>saveBudget(currency)} disabled={!changed}>Guardar {currency}</Button>{changed&&<button type="button" className="budget-discard" onClick={()=>setBudgetDrafts(previous=>{const next={...previous};delete next[currency];return next})}>Descartar</button>}</div>
          {changed&&<p className="budget-unsaved" role="status">Cambio sin guardar. Si salís de Configuración, se descarta.</p>}
        </div>
      })}</div>:<div className="budget-mode-info"><strong>Presupuesto automático de {monthLabel(month)}</strong><p>Se calcula con los ingresos de cada moneda por separado: {money(totalsByCurrency.UYU.income,'UYU')} y {money(totalsByCurrency.USD.income,'USD')}.</p><Button variant="secondary" onClick={()=>openModal('income')}><Plus size={16}/> Anotar ingreso</Button></div>}
      <Field label="Moneda predeterminada para movimientos nuevos"><select value={data.currency} onChange={e=>{update(d=>({...d,currency:e.target.value as Currency}));notify('Moneda guardada')}}><option value="UYU">Pesos uruguayos (UYU)</option><option value="USD">Dólares (USD)</option><option value="EUR">Euros (EUR)</option></select></Field>
    </section>
    {user&&<section className="panel"><div className="eyebrow">TU PERFIL</div><h2>Cómo te saludamos</h2><p className="muted">El nombre y apellido son opcionales.</p><Field label="Nombre y apellido"><input type="text" autoComplete="name" maxLength={80} value={profileNameDraft===null?(typeof user.user_metadata?.full_name==='string'?user.user_metadata.full_name:''):profileNameDraft} onChange={e=>setProfileNameDraft(e.target.value)} placeholder="Tu nombre"/></Field><Button onClick={()=>void saveProfileName()} disabled={profileNameDraft===null||authBusy}>Guardar nombre</Button>{profileError&&<p className="form-error" role="alert">{profileError}</p>}</section>}
<section className="panel"><div className="eyebrow">TU PRIVACIDAD</div><h2>Caja privada</h2><p className="muted">Los datos se cifran con tu contraseña en este dispositivo antes de guardarse en Supabase. Podés restablecer el acceso por correo. Para recuperar una caja cifrada después, necesitás la contraseña anterior o un respaldo JSON.</p><div className="setting-line"><ShieldCheck size={21}/><div><strong>Cifrado de extremo a extremo</strong><small>Tu contraseña nunca se envía como clave de cifrado.</small></div></div><div className="setting-line"><LockKeyhole size={21}/><div><strong>Bloqueo con PIN</strong><small>Protege la pantalla abierta en este dispositivo.</small></div></div><p className="pin-help">El PIN es opcional. Bloquea la pantalla cuando salís de la app y volvés; la contraseña sigue siendo necesaria al abrir tu caja en otro dispositivo o tras cerrar sesión.</p><Field label={data.pin?"Cambiar PIN (4 a 6 dígitos)":"Crear PIN (4 a 6 dígitos)"}><input type="password" inputMode="numeric" pattern="[0-9]*" minLength={4} maxLength={6} value={pinDraft} onChange={e=>setPinDraft(e.target.value.replace(/\D/g,''))} placeholder="Escribí 4 a 6 números"/></Field><Button variant="secondary" disabled={!/^\d{4,6}$/.test(pinDraft)} onClick={()=>{update(d=>({...d,pin:pinDraft}));setPinDraft('');notify('PIN guardado')}}>{data.pin?"Guardar nuevo PIN":"Guardar PIN"}</Button>{data.pin&&<div className="settings-buttons"><Button variant="secondary" onClick={()=>setLocked(true)}>Bloquear ahora</Button><Button variant="ghost" onClick={()=>{update(d=>({...d,pin:undefined}));setPinDraft('');notify('PIN quitado')}}>Quitar PIN</Button></div>}</section><section className="panel"><div className="eyebrow">TUS DATOS</div><h2>Respaldo</h2><p className="muted">Descargá una copia JSON de tus datos. Guardala en un lugar privado: el archivo exportado no está cifrado.</p><Button variant="secondary" onClick={download}><Download size={18}/> Descargar respaldo</Button><div className="small-note">{demo?'La demo se pierde al cerrar la página. Creá una cuenta para conservar y sincronizar tus datos.':sync==='synced'?'Sincronizado con tu cuenta.':sync==='error'?'No se pudo completar el guardado o la sincronización. Reintentá antes de cerrar.':'Los cambios se guardan en este dispositivo y se sincronizarán al volver la conexión.'}</div></section><section className="panel"><div className="eyebrow">APPLE PAY</div><h2>Atajo de iPhone</h2><p className="muted">El disparador Transacción de Atajos abre Bolsillo con los datos disponibles del pago. Configurá la guía desde Importar.</p><Button variant="secondary" onClick={()=>navigate('import')}>Ver guía <ArrowRight size={16}/></Button></section><section className="panel"><div className="eyebrow">EN TU CELULAR</div><h2>Instalá Bolsillo</h2><p className="muted">Abrila como una app, incluso sin conexión después de la primera visita.</p>{installPrompt?<Button variant="secondary" onClick={()=>{installPrompt.prompt();setInstallPrompt(null)}}>Instalar app <ArrowRight size={16}/></Button>:<div className="small-note">En iPhone: Safari → Compartir → Agregar a pantalla de inicio. En Android: menú del navegador → Instalar app. Para instalar desde el celular, abrí el sitio publicado con HTTPS.</div>}</section></div></>}
  </div></main><nav className="mobile-bottom-nav" aria-label="Navegación principal"><button className={view==='overview'?'active':''} onClick={()=>navigate('overview')}><LayoutDashboard size={20}/><span>Inicio</span></button><button className={view==='global'?'active':''} onClick={()=>navigate('global')}><Globe2 size={20}/><span>Global</span></button><button className={view==='transactions'?'active':''} onClick={()=>navigate('transactions')}><Wallet size={20}/><span>Movimientos</span></button><button className="mobile-add" onClick={()=>openModal('expense')} aria-label="Anotar gasto"><Plus size={24}/></button><button className={view==='planning'?'active':''} onClick={()=>navigate('planning')}><Target size={20}/><span>Planes</span></button><button className={view==='import'?'active':''} onClick={()=>navigate('import')}><FileUp size={20}/><span>Importar</span></button></nav>{toast&&<div className="toast"><Check size={17}/>{toast}</div>}{modal&&<div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setModal(null)}}><div className="modal"><div className="modal-head"><div><div className="eyebrow">{modal==='expense'?'EN TRES TOQUES':'UN PASO MÁS'}</div><h2>{{expense:'Anotar gasto',income:'Anotar ingreso',saving:'Anotar ahorro',edit:'Editar movimiento',goal:'Nueva meta',wish:'Nuevo antojo',recurring:'Gasto fijo',split:'Gasto compartido',reminder:'Recordar pago'}[modal]}</h2></div><button className="icon-button" onClick={()=>setModal(null)}><X size={20}/></button></div><form onSubmit={saveForm}><Field label={modal==='reminder'?'¿A quién o qué tenés que pagar?':modal==='split'?'¿Qué compartieron?':modal==='goal'?'¿Para qué estás juntando?':modal==='wish'?'¿Qué te gustaría comprar?':modal==='expense'?'¿En qué gastaste?':'Nombre'}><input autoFocus required value={form.name||''} onChange={e=>setForm({...form,name:e.target.value})} placeholder={modal==='reminder'?'Ej. Pagarle a Ana':'Ej. Café de la mañana'}/></Field><div className="form-two"><Field label={modal==='goal'?'Meta':modal==='reminder'?'Importe (opcional)':'Importe'}><input type="number" min="0" step="0.01" required={modal!=='reminder'} value={form.amount||''} onChange={e=>setForm({...form,amount:e.target.value})} placeholder="0"/></Field><Field label="Moneda"><select value={form.currency||data.currency} onChange={e=>setForm({...form,currency:e.target.value})}><option value="UYU">UYU</option><option value="USD">USD</option><option value="EUR">EUR</option></select></Field></div>{modal==='edit'&&<Field label="Tipo de movimiento"><select value={form.kind||'expense'} onChange={e=>setForm({...form,kind:e.target.value})}><option value="expense">Gasto</option><option value="income">Ingreso</option><option value="saving">Ahorro</option><option value="transfer">Transferencia</option></select></Field>}{modal==='edit'&&<Field label="Tipo de cuenta"><select value={form.account||'spending'} onChange={e=>setForm({...form,account:e.target.value})}><option value="spending">Cuenta de gastos</option><option value="savings">Caja de ahorro</option></select></Field>}{['expense','income','saving','edit'].includes(modal)&&<><div className="form-two"><Field label="Fecha"><input type="date" required value={form.date||today()} onChange={e=>setForm({...form,date:e.target.value})}/></Field><Field label="Categoría"><select value={form.category||'Comida'} onChange={e=>setForm({...form,category:e.target.value})}>{categories.map(c=><option key={c}>{c}</option>)}</select></Field></div>{modal==='expense'&&<Field label="Cuotas (1 si no aplica)"><input type="number" min="1" max="72" value={form.installments||'1'} onChange={e=>setForm({...form,installments:e.target.value})}/></Field>}{(modal==='expense'||(modal==='edit'&&form.kind==='expense'))&&form.category==='Inversión'&&<p className="investment-hint">Se mostrará como inversión en Global y no se descontará del presupuesto de gastos.</p>}</>}{modal==='goal'&&<div className="form-two"><Field label="Ya tengo guardado"><input type="number" min="0" step="0.01" value={form.current||''} onChange={e=>setForm({...form,current:e.target.value})} placeholder="0"/></Field><Field label="Quiero llegar para"><input type="date" required value={form.end||''} onChange={e=>setForm({...form,end:e.target.value})}/></Field></div>}{modal==='recurring'&&<div className="form-two"><Field label="Día de cobro"><input type="number" min="1" max="31" required value={form.day||''} onChange={e=>setForm({...form,day:e.target.value})} placeholder="Ej. 10"/></Field><Field label="Categoría"><select value={form.category||'Otros'} onChange={e=>setForm({...form,category:e.target.value})}>{categories.map(c=><option key={c}>{c}</option>)}</select></Field></div>}{modal==='split'&&<Field label="¿Quién te debe?"><input required value={form.person||''} onChange={e=>setForm({...form,person:e.target.value})} placeholder="Nombre"/></Field>}{modal==='reminder'&&<div className="form-two"><Field label="Desde"><input type="date" required value={form.start||today()} onChange={e=>setForm({...form,start:e.target.value})}/></Field><Field label="Hasta / vencimiento"><input type="date" required min={form.start||today()} value={form.end||''} onChange={e=>setForm({...form,end:e.target.value})}/></Field></div>}<div className="modal-actions"><Button variant="secondary" onClick={()=>setModal(null)}>Cancelar</Button><Button type="submit">{modal==='edit'?'Guardar cambios':'Guardar'} <ArrowRight size={17}/></Button></div></form></div></div>}</div>
}
