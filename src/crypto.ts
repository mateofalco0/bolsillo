import type {Data} from './model';
const enc=new TextEncoder(),dec=new TextDecoder();
function bytesToBase64(bytes:Uint8Array){let binary='';for(const b of bytes)binary+=String.fromCharCode(b);return btoa(binary);}
function base64ToBytes(s:string){return Uint8Array.from(atob(s),c=>c.charCodeAt(0));}
async function key(password:string,userId:string){const base=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',salt:enc.encode('mango-v1:'+userId),iterations:310000,hash:'SHA-256'},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);}
export async function encrypt(data:Data,password:string,userId:string){const iv=crypto.getRandomValues(new Uint8Array(12));const result=await crypto.subtle.encrypt({name:'AES-GCM',iv},await key(password,userId),enc.encode(JSON.stringify(data)));return `v1.${bytesToBase64(iv)}.${bytesToBase64(new Uint8Array(result))}`;}
export async function decrypt(payload:string,password:string,userId:string):Promise<Data>{const [version,iv,body]=payload.split('.');if(version!=='v1')throw new Error('Formato de datos desconocido');const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:base64ToBytes(iv)},await key(password,userId),base64ToBytes(body));return JSON.parse(dec.decode(plain));}
