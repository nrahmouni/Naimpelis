import {getInMemoryAuthToken} from '../firebase';

export class StudioHttpError extends Error {
  constructor(public status:number,message:string){super(message);}
}
export class StudioAdminAuthError extends Error {
  constructor(){super('Identifícate como administrador de RiffanTV para continuar.');}
}
export function getStudioAdminHeaders(adminToken:string):Record<string,string>{
  const token=adminToken||getInMemoryAuthToken();
  if(!token)throw new StudioAdminAuthError();
  return {Authorization:'Bearer '+token};
}
export async function studioAdminResponse(url:string,adminToken:string,options:RequestInit={}):Promise<Response>{
  const headers=new Headers(options.headers);
  headers.set('Authorization',getStudioAdminHeaders(adminToken).Authorization);
  if(options.body&&!headers.has('Content-Type'))headers.set('Content-Type','application/json');
  const response=await fetch(url,{...options,headers,credentials:'same-origin',cache:'no-store'});
  if(response.status===401||response.status===403)throw new StudioAdminAuthError();
  return response;
}
export async function studioAdminFetch<T=unknown>(url:string,adminToken:string,options:RequestInit={}):Promise<T>{
  const response=await studioAdminResponse(url,adminToken,options);
  const data=await response.json().catch(()=>({})) as T&{ok?:boolean;error?:string};
  if(!response.ok||data.ok===false)throw new StudioHttpError(response.status,data.error||(response.status===502||response.status===503||response.status===504?'Servidor temporalmente no disponible (HTTP '+response.status+').':'Error HTTP '+response.status));
  return data;
}
export async function loginStudioAdmin(email:string,password:string,signal:AbortSignal):Promise<string>{
  const response=await fetch('/api/admin/auth/login',{method:'POST',credentials:'same-origin',cache:'no-store',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({email:email.trim(),password})});
  const data=await response.json().catch(()=>({})) as {ok?:boolean;token?:string;error?:string};
  if(!response.ok||!data.ok||!data.token)throw new Error(data.error||'No se pudo identificar al administrador.');
  return data.token;
}
