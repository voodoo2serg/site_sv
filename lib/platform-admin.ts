import {platformPolicy,platformMode,type PlatformDecision} from './platform-policy';
export type PlatformCommand={version:number;operation:string;service:string;actor:{issuer:string;subject:string};target:{issuer:string;subject:string;email:string;name?:string};role:PlatformDecision['role'];enabled:boolean;projects:string[]|null;assignmentRevision:number;requestId:string};
const uuid=(value:unknown)=>typeof value==='string'&&/^[a-f0-9-]{36}$/i.test(value);
export async function verifyPlatformCommand(raw:string,headers:{get:(name:string)=>string|null},service:string){
 if(platformMode()!=='enforce')throw new Error('Строгая проверка прав не подключена');
 const issuer=(process.env.ACCESS_ADMIN_ISSUER||'').replace(/\/$/,''),owner=process.env.ACCESS_SUPERADMIN_SUB||'',secret=process.env.ACCESS_ADMIN_SECRET||'';
 const stamp=headers.get('x-access-timestamp')||'',nonce=headers.get('x-access-nonce')||'',given=headers.get('x-access-signature')||'';
 if(new TextEncoder().encode(raw).length>32768||secret.length<32||!issuer||!owner||!/^\d{10}$/.test(stamp)||Math.abs(Date.now()/1000-Number(stamp))>60||!uuid(nonce)||!/^[a-f0-9]{64}$/i.test(given))throw new Error('Неверная подпись');
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);
 const valid=await crypto.subtle.verify('HMAC',key,Uint8Array.from(given.match(/../g)||[],byte=>parseInt(byte,16)),new TextEncoder().encode(['access-admin-v1',stamp,nonce,raw].join('\n')));
 if(!valid)throw new Error('Неверная подпись');
 const c=JSON.parse(raw) as PlatformCommand;
 if(!c||Object.keys(c).some(k=>!['version','operation','service','actor','target','role','enabled','projects','assignmentRevision','requestId'].includes(k))||c.version!==1||c.operation!=='apply_policy'||c.service!==service||c.actor?.issuer!==issuer||c.actor?.subject!==owner||!c.target||Object.keys(c.target).some(k=>!['issuer','subject','email','name'].includes(k))||c.target?.issuer!==issuer||!uuid(c.target?.subject)||c.target.subject===owner||typeof c.target.email!=='string'||c.target.email.length>254||!/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(c.target.email)||(c.target.name!==undefined&&(typeof c.target.name!=='string'||c.target.name.length>200))||!['superadmin','admin','system_user','external_user'].includes(c.role)||typeof c.enabled!=='boolean'||!Number.isSafeInteger(c.assignmentRevision)||c.assignmentRevision<1||!uuid(c.requestId))throw new Error('Неверное назначение');
 const policy=await platformPolicy(issuer,c.target.subject,service,undefined,true);
 if(!policy||policy.revision!==c.assignmentRevision||policy.role!==c.role||policy.desiredAllowed!==c.enabled||JSON.stringify(policy.projects)!==JSON.stringify(c.projects))throw new Error('Назначение заменено новой версией');
 return {command:c,policy};
}
