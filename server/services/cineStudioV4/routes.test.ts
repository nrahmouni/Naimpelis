import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import express from 'express';
import JSZip from 'jszip';
import {once} from 'node:events';

test('API enforces ownership, default-on config, script/matches artifacts, media range access, ZIP, metrics and overrides',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'studio-api-'));
 process.env.DATA_DIR=dir;
 delete process.env.CINESTUDIO_V4_ENABLED;
 process.env.JWT_SECRET=randomUUID();
 const {registerV4}=await import('../../routes/cineStudioV4Routes.ts');
 const {signLocalJwt}=await import('../localAuthService.ts');
 const {OWNER_EXCLUSIVE_EMAILS}=await import('../../../src/shared/adminAccess.ts');
 const {read,persist,folder,stopWorker}=await import('./queue.ts');
 const app=express();app.use(express.json());registerV4(app);
 const server=app.listen(0,'127.0.0.1');await once(server,'listening');
 try{
  const address=server.address();assert.ok(address&&typeof address!=='string');
  const rootUrl='http://127.0.0.1:'+address.port+'/api/cinestudio/v4';
  const base=rootUrl+'/projects';
  const authHeader=(email=OWNER_EXCLUSIVE_EMAILS[0])=>({
   'Content-Type':'application/json',
   Authorization:'Bearer '+signLocalJwt({uid:'test',email,displayName:'test',role:'admin'}),
  });
  const call=(path:string,body?:object,email=OWNER_EXCLUSIVE_EMAILS[0])=>fetch(base+path,{
   method:body?'POST':'GET',
   body:body?JSON.stringify(body):undefined,
   headers:{...authHeader(email),...(path.endsWith('/video')?{Range:'bytes=0-1'}:{})},
  });
  // Default-on config when CINESTUDIO_V4_ENABLED is unset
  const cfg=await (await fetch(rootUrl+'/config',{headers:authHeader()})).json() as {enabled:boolean};
  assert.equal(cfg.enabled,true);
  assert.equal((await fetch(base)).status,401);
  assert.equal((await call('',undefined,'test@example.org')).status,403);
  const id=randomUUID();const url='/'+id;
  const payload={id,title:'Demo',mediaType:'movie',preferLang:'es',partCount:1,clipCount:0,clipDurationSec:40,partDurationSec:55,voiceId:'es-ES-AlvaroNeural',musicMood:'auto'};
  assert.equal((await call('',payload)).status,201);
  assert.equal((await call('',payload)).status,200);
  const id2=randomUUID();
  assert.equal((await call('',{...payload,id:id2,clipDurationSec:25})).status,201);
  assert.equal((await call(url+'/results',undefined,OWNER_EXCLUSIVE_EMAILS[1])).status,404);
  assert.ok(folder(id).startsWith(dir));
  const job=read(id)!;job.status='queued';persist(job);
  assert.equal((await (await call(url+'/cancel',{})).json()).status,'cancelled');
  const file=randomUUID();
  for(const ext of ['.mp4','.png'])await writeFile(join(folder(id),file+ext),'sample');
  await writeFile(join(folder(id),'script.md'),'# Demo\n\nScript body','utf8');
  await writeFile(join(folder(id),'matches.json'),JSON.stringify({id,items:[]}),'utf8');
  job.status='completed';
  job.hasScript=true;
  job.hasMatches=true;
  job.items[0].file=file;
  job.items[0].report={ok:true,durationMs:55000,errors:[],lufs:-14.0,truePeakDb:-1.1,avDriftMs:9,width:1080,height:1920};
  persist(job);
  assert.equal((await call(url+'/items/part-1/video')).status,206);
  const scriptRes=await call(url+'/script');
  assert.equal(scriptRes.status,200);
  assert.ok((await scriptRes.text()).includes('Script body'));
  const matchesRes=await call(url+'/matches');
  assert.equal(matchesRes.status,200);
  assert.equal((await matchesRes.json() as {id:string}).id,id);
  const zip=await JSZip.loadAsync(await (await call(url+'/zip')).arrayBuffer());
  assert.equal(await zip.file('part-1.mp4')?.async('string'),'sample');
  assert.ok((await zip.file('script.md')?.async('string'))?.includes('Script body'));
  assert.ok(await zip.file('matches.json')?.async('string'));
  assert.equal((await call(url+'/items/part-1/metrics',{views:10,likes:1,shares:1,completionPct:80})).status,200);
  assert.equal(read(id)?.items[0].metrics?.views,10);
  // Music mood override accepted on regenerate
  const regenRes=await call(url+'/items/part-1/regenerate',{musicMood:'dark_thriller'});
  assert.equal(regenRes.status,200);
  assert.equal(read(id)?.override?.musicMood,'dark_thriller');
 }finally{stopWorker();server.close();await rm(dir,{recursive:true,force:true})}
});
