import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import express from 'express';
import JSZip from 'jszip';
import {once} from 'node:events';

test('API enforces ownership, idempotency, media range access, ZIP, metrics and cancelled jobs',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'studio-api-'));
 process.env.DATA_DIR=dir;
 process.env.CINESTUDIO_V4_ENABLED='1';
 process.env.JWT_SECRET=randomUUID();
 const {registerV4}=await import('../../routes/cineStudioV4Routes.ts');
 const {signLocalJwt}=await import('../localAuthService.ts');
 const {OWNER_EXCLUSIVE_EMAILS}=await import('../../../src/shared/adminAccess.ts');
 const {read,persist,folder}=await import('./queue.ts');
 const app=express();app.use(express.json());registerV4(app);
 const server=app.listen(0,'127.0.0.1');await once(server,'listening');
 try{
 const address=server.address();assert.ok(address&&typeof address!=='string');
 const base='http://127.0.0.1:'+address.port+'/api/cinestudio/v4/projects';
 const call=(path:string,body?:object,email=OWNER_EXCLUSIVE_EMAILS[0])=>fetch(base+path,{
 method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,headers:{'Content-Type':'application/json',
 Authorization:'Bearer '+signLocalJwt({uid:'test',email,displayName:'test',role:'admin'}),...(path.endsWith('/video')?{Range:'bytes=0-1'}:{})}});
 assert.equal((await fetch(base)).status,401);
 assert.equal((await call('',undefined,'test@example.org')).status,403);
 const id=randomUUID();const url='/'+id;
 const payload={id,title:'Demo',mediaType:'movie',preferLang:'es',partCount:1,clipCount:0,clipDurationSec:35,partDurationSec:55,voiceId:'es-ES-AlvaroNeural'};
 assert.equal((await call('',payload)).status,201);
 assert.equal((await call('',payload)).status,200);
 assert.equal((await call(url+'/results',undefined,OWNER_EXCLUSIVE_EMAILS[1])).status,404);
 assert.ok(folder(id).startsWith(dir));
 const job=read(id)!;job.status='queued';persist(job);
 assert.equal((await (await call(url+'/cancel',{})).json()).status,'cancelled');
 const file=randomUUID();
 for(const ext of ['.mp4','.png'])await writeFile(join(folder(id),file+ext),'sample');
 job.status='completed';job.items[0].file=file;job.items[0].report={ok:true,durationMs:55000,errors:[]};persist(job);
 assert.equal((await call(url+'/items/part-1/video')).status,206);
 const zip=await JSZip.loadAsync(await (await call(url+'/zip')).arrayBuffer());
 assert.equal(await zip.file('part-1.mp4')?.async('string'),'sample');
 assert.equal((await call(url+'/items/part-1/metrics',{views:10,likes:1,shares:1,completionPct:80})).status,200);
 assert.equal(read(id)?.items[0].metrics?.views,10);
 }finally{server.close();await rm(dir,{recursive:true,force:true})}
});
