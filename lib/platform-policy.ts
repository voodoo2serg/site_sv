export type PlatformDecision={allowed:boolean;desiredAllowed?:boolean;role:'superadmin'|'admin'|'system_user'|'external_user';projects:string[]|null;revision:number;expiresAt:number};
export class PlatformPolicyError extends Error{constructor(public readonly status:number){super(status===403?'Доступ к сервису отключён':'Не удалось проверить доступ. Повторите позже.')}}
export function platformMode(){const value=process.env.PLATFORM_ACCESS_MODE||'off';if(!['off','shadow','enforce'].includes(value))throw new PlatformPolicyError(503);return value;}
/** Read-only server request, no cached allow decision, never follows redirects. */
export async function platformPolicy(issuer:string,subject:string,service:string,project?:string,allowDenied=false):Promise<PlatformDecision|null>{
 const mode=platformMode();if(mode==='off')return null;
 try{
  const secret=process.env.PLATFORM_POLICY_READ_SECRET||'',url=new URL(process.env.PLATFORM_POLICY_URL||'');
  if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||secret.length<32||!issuer||!subject)throw new Error('configuration');
  const raw=JSON.stringify({issuer,subject,service,...project?{project}:{}}),timestamp=String(Math.floor(Date.now()/1000)),nonce=crypto.randomUUID();
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const signature=Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode('platform-policy-v1\n'+timestamp+'\n'+nonce+'\n'+raw))),b=>b.toString(16).padStart(2,'0')).join('');
  const result=await fetch(url,{method:'POST',headers:{'content-type':'application/json','x-platform-timestamp':timestamp,'x-platform-nonce':nonce,'x-platform-signature':signature},body:raw,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(3000)});
  if(!result.ok)throw new Error('response');
  const data=await result.text();if(data.length>16384)throw new Error('size');
  const value=JSON.parse(data) as PlatformDecision;
  if(!value||typeof value.allowed!=='boolean'||!Number.isSafeInteger(value.revision)||value.revision<0||!['superadmin','admin','system_user','external_user'].includes(value.role)||typeof value.expiresAt!=='number'||!(value.expiresAt>Date.now()&&value.expiresAt<=Date.now()+31000)||(value.projects!==null&&(!Array.isArray(value.projects)||value.projects.some(p=>typeof p!=='string'))))throw new Error('contract');
  if(mode==='shadow')return null;
  if(!value.allowed&&!allowDenied)throw new PlatformPolicyError(403);
  return value;
 }catch(e){if(mode==='shadow')return null;throw e instanceof PlatformPolicyError?e:new PlatformPolicyError(503)}
}
