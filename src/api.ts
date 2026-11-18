export type User={id:string;email?:string;user_metadata?:{full_name?:string;[key:string]:unknown}};
export type Vault={ciphertext:string;updated_at:string};
export class ApiError extends Error{code:string;constructor(message:string,code='request_failed'){super(message);this.code=code}}
async function request<T>(action:string,values:Record<string,unknown>={}):Promise<T>{
  let response:Response;
  try{response=await fetch('/api/finanzas',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...values})})}
  catch{throw new ApiError('No se pudo conectar con el servidor. Revisá tu conexión.','network_error')}
  const result=await response.json().catch(()=>null);
  if(!result||typeof result!=='object')throw new ApiError('No se encontró la función privada de Finanzas. Revisá el despliegue.','api_unavailable');
  if(!response.ok)throw new ApiError(result?.error?.message||'No se pudo completar la operación.',result?.error?.code);
  return result as T;
}
export const api={
  session:()=>request<{user:User|null}>('session'),
  login:(email:string,password:string)=>request<{user:User;session:boolean}>('login',{email,password}),
  signup:(email:string,password:string,name:string)=>request<{user:User;session:boolean}>('signup',{email,password,name}),
  forgot:(email:string)=>request<{ok:true}>('forgot',{email}),
  adopt:(access_token:string,refresh_token:string)=>request<{user:User}>('adopt',{access_token,refresh_token}),
  password:(password:string)=>request<{user:User}>('password',{password}),
  profile:(name:string)=>request<{user:User}>('profile',{name}),
  vaultGet:()=>request<{vault:Vault|null}>('vaultGet'),
  vaultPut:(ciphertext:string)=>request<{ok:true}>('vaultPut',{ciphertext}),
  logout:()=>request<{ok:true}>('logout'),
};
