import {build} from 'esbuild';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
const dir=await mkdtemp(join(process.cwd(),'.platform-test-'));
try{
 const outfile=join(dir,'test.mjs');
 await build({entryPoints:['scripts/fixtures/platform-admin.test.ts'],bundle:true,platform:'node',format:'esm',outfile});
 const result=spawnSync(process.execPath,['--test',outfile],{stdio:'inherit'});
 if(result.status!==0)process.exitCode=result.status||1;
}finally{await rm(dir,{recursive:true,force:true})}
