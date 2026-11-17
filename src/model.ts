export type Currency = 'UYU' | 'USD' | 'EUR';
export type Kind = 'expense' | 'income' | 'saving' | 'transfer';
export type Tx = { id:string; date:string; name:string; amount:number; currency:Currency; category:string; kind:Kind; source?:string; fingerprint?:string; installments?:number; installmentIndex?:number; note?:string };
export type Goal = { id:string; name:string; target:number; current:number; currency:Currency; deadline:string; emoji:string };
export type Wish = { id:string; name:string; amount:number; currency:Currency };
export type Recurring = { id:string; name:string; amount:number; currency:Currency; day:number; category:string; active:boolean };
export type Split = { id:string; name:string; person:string; amount:number; currency:Currency; settled:boolean };
export type Reminder = { id:string; name:string; amount:number; currency:Currency; start:string; end:string; paid:boolean };
export type Data = { transactions:Tx[]; goals:Goal[]; wishes:Wish[]; recurring:Recurring[]; splits:Split[]; reminders:Reminder[]; rules:Record<string,string>; budget:number; budgetMode:'fixed'|'income'; currency:Currency; pin?:string; updatedAt:number };
export const emptyData=():Data=>({transactions:[],goals:[],wishes:[],recurring:[],splits:[],reminders:[],rules:{},budget:50000,budgetMode:'fixed',currency:'UYU',updatedAt:Date.now()});
export const categories=['Comida','Supermercado','Transporte','Hogar','Salud','Compras','Entretenimiento','Viajes','Servicios','Educación','Otros'];
export const colors:Record<string,string>={Comida:'#f2ae69',Supermercado:'#a3d990',Transporte:'#90b8f1',Hogar:'#c9a9f8',Salud:'#f29ca3',Compras:'#f4cc72',Entretenimiento:'#9dd4d8',Viajes:'#b7bbff',Servicios:'#cbd0d3',Educación:'#a1d8ba',Otros:'#b1b9b6'};
export const uid=()=>crypto.randomUUID();
export const today=()=>new Date().toLocaleDateString('en-CA');
export const monthKey=(date:string)=>date.slice(0,7);
export const money=(n:number,c:Currency='UYU')=>new Intl.NumberFormat('es-UY',{style:'currency',currency:c,maximumFractionDigits:c==='UYU'?0:2}).format(n);
export function normalizeMerchant(s:string){return s.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\b(POS|COMPRA|DEBITO|TARJETA|VISA|MASTERCARD|PAGO|WEB)\b/g,'').replace(/[^A-Z0-9 ]/g,' ').replace(/\s+/g,' ').trim();}
export function inferCategory(name:string,rules:Record<string,string>){const n=normalizeMerchant(name);for(const [merchant,cat] of Object.entries(rules))if(n.includes(merchant))return cat; const map:[RegExp,string][]=[[/UBER|CABIFY|TAXI|OMNIBUS|CUTCSA|ANCAP|SHELL|PETROBRAS/,'Transporte'],[/TATA|DISCO|DEVOTO|TIENDA INGLESA|FROG|SUPERMERCADO|GEANT/,'Supermercado'],[/PEDIDOSYA|RAPPI|MCDONALD|BURGER|CAFE|RESTAUR|PIZZA|STARBUCKS/,'Comida'],[/NETFLIX|SPOTIFY|CINE|DISNEY|HBO|STEAM/,'Entretenimiento'],[/FARMACIA|CLINICA|MEDICO|HOSPITAL/,'Salud'],[/UTE|OSE|ANTEL|MOVISTAR|CLARO|INTERNET/,'Servicios'],[/ZARA|H&M|MERCADO LIBRE|AMAZON|SHEIN/,'Compras']];return map.find(([re])=>re.test(n))?.[1]||'Otros';}
export function fingerprint(t:Pick<Tx,'date'|'name'|'amount'|'currency'>){return [t.date,normalizeMerchant(t.name),Math.abs(t.amount).toFixed(2),t.currency].join('|');}
export function parseAmount(raw:string):number{let s=raw.replace(/[^\d,.-]/g,'');if(!s)return NaN; const comma=s.lastIndexOf(','),dot=s.lastIndexOf('.');if(comma>dot)s=s.replace(/\./g,'').replace(',','.');else if(dot>comma&&comma>=0)s=s.replace(/,/g,'');else if(comma>=0)s=s.replace(',','.');return Number(s);}
export function parseDate(raw:string):string|null{const s=raw.trim();if(/^\d{5}$/.test(s)){const d=new Date((Number(s)-25569)*86400000);return Number.isNaN(d.getTime())?null:d.toISOString().slice(0,10)}const iso=s.match(/(\d{4})-(\d{2})-(\d{2})/);if(iso)return iso[0];const m=s.match(/(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/);if(m){let y=Number(m[3]);if(y<100)y+=2000;const d=Number(m[1]),mo=Number(m[2]);if(mo>=1&&mo<=12&&d>=1&&d<=31)return `${y}-${String(mo).padStart(2,'0')}-${String(d).padStart(2,'0')}`;}return null;}
export function detectCurrency(s:string,fallback:Currency):Currency{return /USD|U\$S|US\$|DOLAR/i.test(s)?'USD':/EUR|€/i.test(s)?'EUR':/UYU|\$U|PESO/i.test(s)?'UYU':fallback;}
export function mergeTransactions(existing:Tx[],incoming:Tx[]){const seen=new Set(existing.map(x=>x.fingerprint||fingerprint(x)));const added:Tx[]=[];for(const t of incoming){const f=t.fingerprint||fingerprint(t);if(!seen.has(f)){seen.add(f);added.push({...t,fingerprint:f});}}return {added,duplicates:incoming.length-added.length};}
