import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHmac,randomUUID} from 'node:crypto';
import {verifyPlatformCommand} from '../../lib/platform-admin';
import {platformPolicy,PlatformPolicyError} from '../../lib/platform-policy';

test('signed platform commands require the exact fresh intent; ordinary reads cannot use pending grants',async()=>{
 const env={...process.env},fetchBefore=globalThis.fetch;
 const issuer='https://auth.example.invalid/realms/solo-pr',subject=randomUUID(),owner=randomUUID(),secret='fixture-admin-'+ 'x'.repeat(48),readSecret='fixture-read-'+ 'y'.repeat(48);
 const command={version:1,operation:'apply_policy',service:'wited',actor:{issuer,subject:owner},target:{issuer,subject,email:'synthetic@example.invalid'},role:'admin',enabled:true,projects:null,assignmentRevision:2,requestId:randomUUID()};
 let policy:any={allowed:false,desiredAllowed:true,role:'admin',projects:null,revision:2,expiresAt:Date.now()+30000};
 let status=200,calls=0;
 const invoke=async(value:any=command,alterSignature=false,age=0)=>{
  const raw=JSON.stringify(value),stamp=String(Math.floor(Date.now()/1000)-age),nonce=randomUUID();
  const signature=createHmac('sha256',secret).update(['access-admin-v1',stamp,nonce,raw].join('\n')).digest('hex');
  return verifyPlatformCommand(raw,new Headers({'x-access-timestamp':stamp,'x-access-nonce':nonce,'x-access-signature':alterSignature?'0'.repeat(64):signature}),'wited');
 };
 try{
  Object.assign(process.env,{PLATFORM_ACCESS_MODE:'enforce',ACCESS_ADMIN_ISSUER:issuer,ACCESS_SUPERADMIN_SUB:owner,ACCESS_ADMIN_SECRET:secret,PLATFORM_POLICY_READ_SECRET:readSecret,PLATFORM_POLICY_URL:'https://cms.example.invalid/api/internal/access-policy'});
  globalThis.fetch=async(_url,options)=>{
   calls++;assert.equal(options?.redirect,'error');assert.equal(options?.cache,'no-store');
   const headers=new Headers(options?.headers),raw=String(options?.body),stamp=headers.get('x-platform-timestamp'),nonce=headers.get('x-platform-nonce');
   assert.equal(headers.get('x-platform-signature'),createHmac('sha256',readSecret).update(['platform-policy-v1',stamp,nonce,raw].join('\n')).digest('hex'));
   assert.deepEqual(JSON.parse(raw),{issuer,subject,service:'wited'});
   return new Response(JSON.stringify(policy),{status});
  };
  assert.equal((await invoke()).command.assignmentRevision,2);
  await assert.rejects(platformPolicy(issuer,subject,'wited'),e=>e instanceof PlatformPolicyError&&e.status===403);
  const before=calls;await assert.rejects(invoke(command,true));await assert.rejects(invoke(command,false,120));assert.equal(calls,before);
  for(const changed of [{assignmentRevision:1},{enabled:false},{role:'system_user'},{projects:['foreign']},{service:'site_editor'},{target:{...command.target,subject:owner}},{target:{...command.target,name:123}},{extra:true}])await assert.rejects(invoke({...command,...changed}));
  for(const change of [{revision:3},{revision:'2'},{revision:-1},{expiresAt:Date.now()-1},{projects:42},{role:'owner'}]){
   const old=policy;policy={...old,...change};await assert.rejects(invoke());policy=old;
  }
  policy={...policy,allowed:true};assert.equal((await platformPolicy(issuer,subject,'wited'))?.allowed,true);
  status=503;await assert.rejects(platformPolicy(issuer,subject,'wited'),e=>e instanceof PlatformPolicyError&&e.status===503);
  process.env.PLATFORM_ACCESS_MODE='shadow';assert.equal(await platformPolicy(issuer,subject,'wited'),null);await assert.rejects(invoke());
  process.env.PLATFORM_ACCESS_MODE='off';assert.equal(await platformPolicy('','','wited'),null);await assert.rejects(invoke());
 }finally{globalThis.fetch=fetchBefore;for(const key of Object.keys(process.env))if(!(key in env))delete process.env[key];Object.assign(process.env,env)}
});
