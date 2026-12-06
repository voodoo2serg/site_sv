import {verifyPlatformCommand} from '@/lib/platform-admin';
import {editorOidcEnabled} from '@/lib/editor-oidc';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function POST(request:Request){
 try{
  const reader=request.body?.getReader();if(!reader)return Response.json({error:'invalid_body'},{status:400});
  const chunks:Uint8Array[]=[];let total=0;for(;;){const part=await reader.read();if(part.done)break;total+=part.value.byteLength;if(total>32768){await reader.cancel();return Response.json({error:'too_large'},{status:413})}chunks.push(part.value)}
  const {command,policy}=await verifyPlatformCommand(Buffer.concat(chunks).toString('utf8'),request.headers,'site_editor');
  if(!editorOidcEnabled())throw new Error('Вход редактора через единый аккаунт не настроен');
  const project=process.env.PLATFORM_BOUND_PROJECT_ID||'';
  if(command.enabled&&policy.projects!==null&&(!project||!policy.projects.includes(project)))throw new Error('Редактор не привязан к разрешённому проекту');
  return Response.json({applied:true,service:'site_editor',revision:command.assignmentRevision,platformPolicyMode:'enforce'}, {headers:{'cache-control':'private, no-store'}});
 }catch{return Response.json({error:'Не удалось подтвердить назначение редактора'},{status:409,headers:{'cache-control':'private, no-store'}})}
}
