import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomUUID} from 'node:crypto';
import {create,initial,present} from './job.ts';
import {produce} from './pipeline.ts';
import {dialogue,fitShots,recap,regions} from './timeline.ts';
import {chronicle,score,type Ask} from './director.ts';
import {resolveMusicAssetPath,resolveMusicMood} from './research.ts';
import {isV4Enabled,shouldRunV4WorkerInProcess} from './queue.ts';
import type {Input,MovieMemory,Scene} from './types.ts';
const input:Input={title:'Prueba',mediaType:'movie',preferLang:'es',voiceId:'es-ES-AlvaroNeural',partCount:3,partDurationSec:55,clipCount:3,clipDurationSec:55};
const scenes:Scene[]=Array.from({length:18},(_,i)=>({id:'s'+i,startMs:i*20000,endMs:(i+1)*20000,text:'Escena número '+i}));
const memory:MovieMemory={scenes,cues:Array.from({length:180},(_,i)=>({startMs:i*2000+300,endMs:i*2000+1850,text:'Diálogo '+i+'.'}))};
const facts=scenes.map(s=>({id:s.id,fact:s.text,importance:9}));
const signal=new AbortController().signal;
const ask:Ask=async(schema,task,data)=>{
 const part=(data as {part:number}).part;
 const ids=(data as {events:typeof facts}).events;
 return schema.parse(task.includes('Audita')?{ok:true,reason:''}:task.includes('Extrae')?{events:facts.slice(0,10)}:
 task.includes('Elige')?{clips:[1,4,7,9].map(n=>({id:'s'+n,title:'Momento '+n,hook:'Cómo pasó',copy:'Aquí empieza',scores:[10,9,8,7,9,9]}))}:
 {title:'Capítulo '+part,copy:'Caso sin resolver',hook:'Qué sucedió',beats:ids.slice(0,6).map(f=>({ids:[f.id],narration:'Un cambio concreto en '+f.id+' sube el riesgo.'}))});
};
test('limits, idempotency key and target floor come from the request',()=>{
 const id=randomUUID();
 assert.equal(create.safeParse({...input,id,musicMood:'dark_thriller'}).success,true);
 for(const values of [{partDurationSec:21},{partCount:0,clipCount:0},{id:'../file'},{mediaType:'tv'},{musicMood:'invalid'}])
 assert.equal(create.safeParse({...input,id,...values}).success,false);
});
test('music mood maps TMDB genres and locates curated MP3 assets on disk',()=>{
 assert.equal(resolveMusicMood('dark_thriller',['Comedy']),'dark_thriller');
 assert.equal(resolveMusicMood('none',['Thriller']),'none');
 assert.equal(resolveMusicMood('auto',['Terror','Misterio']),'dark_thriller');
 assert.equal(resolveMusicMood('auto',['Drama','Romance']),'emotional_drama');
 assert.equal(resolveMusicMood('auto',['Acción','Ciencia ficción']),'epic_tension');
 for(const mood of ['dark_thriller','emotional_drama','epic_tension'] as const){
  const asset=resolveMusicAssetPath(mood);
  assert.ok(asset&&asset.endsWith(`${mood}.mp3`),`missing asset for ${mood}`);
 }
 assert.equal(resolveMusicAssetPath('none'),undefined);
});
test('V4 activation defaults on and respects web/worker role isolation',()=>{
 const prevEnabled=process.env.CINESTUDIO_V4_ENABLED;
 const prevRole=process.env.CINESTUDIO_ROLE;
 const prevMode=process.env.CINESTUDIO_WORKER_MODE;
 try{
  delete process.env.CINESTUDIO_V4_ENABLED;
  assert.equal(isV4Enabled(),true);
  process.env.CINESTUDIO_V4_ENABLED='0';
  assert.equal(isV4Enabled(),false);
  process.env.CINESTUDIO_V4_ENABLED='1';
  assert.equal(isV4Enabled(),true);

  process.env.CINESTUDIO_ROLE='web';
  process.env.CINESTUDIO_WORKER_MODE='external';
  assert.equal(shouldRunV4WorkerInProcess(),false);
  process.env.CINESTUDIO_ROLE='worker';
  assert.equal(shouldRunV4WorkerInProcess(),true);
  process.env.CINESTUDIO_ROLE='web';
  process.env.CINESTUDIO_WORKER_MODE='inline';
  assert.equal(shouldRunV4WorkerInProcess(),true);
 }finally{
  if(prevEnabled===undefined)delete process.env.CINESTUDIO_V4_ENABLED;else process.env.CINESTUDIO_V4_ENABLED=prevEnabled;
  if(prevRole===undefined)delete process.env.CINESTUDIO_ROLE;else process.env.CINESTUDIO_ROLE=prevRole;
  if(prevMode===undefined)delete process.env.CINESTUDIO_WORKER_MODE;else process.env.CINESTUDIO_WORKER_MODE=prevMode;
 }
});
test('timeline respects subtitle boundaries and never reuses shots',()=>{
 const segment=dialogue(memory,scenes[2],35000,5000,360000)!;
 assert.ok(segment.shots[0].durationMs>=30000);
 assert.ok(segment.cues.every(c=>c.startMs>=0&&c.endMs<=segment.shots[0].durationMs));
 const shots=fitShots(scenes.slice(0,3),17068,[]);
 assert.equal(shots.reduce((n,s)=>n+s.durationMs,0),17068);
 assert.throws(()=>fitShots([scenes[0]],20000,shots));
 assert.deepEqual(regions(facts,3).flat(),facts);
 assert.equal(score({id:'',hook:'',title:'',copy:'',scores:[10,10,10,10,10,10]}),100);
});
test('invalid scene references discarded and short voice rejected after three generations',async()=>{
 const verified=await chronicle({scenes:[scenes[0]],cues:[]},ask,(_,run)=>run());
 assert.equal(verified.length,1);
 let n=0;
 await assert.rejects(recap(input,1,facts.slice(0,5),[],{scenes,cues:[]},360000,ask,'',signal,'',async()=>{n++;return {path:'',durationMs:4000,cues:[]}}),/duración/);
 assert.equal(n,15);
});
test('three parts and three clips, partial failure, repair, BGM routing, and audit artifacts',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'studio-job-'));
 const job=initial({...input,musicMood:'auto'},'owner',randomUUID());
 let fail=true;
 const renderedMusic:Array<{isPart:boolean;hasMusic:boolean}>=[];
 const deps:Parameters<typeof produce>[6]={
 prepareSource:async()=>({path:'test',durationMs:360000,provider:'test',language:'es',fingerprint:'test'}),
 analyze:async()=>memory,
 fetchPlotContext:async()=>({overview:'Un thriller intenso',genres:['Thriller'],cast:[{actor:'Ana',character:'Elena'}]}),
 director:(_in,_sig,opts)=>{opts?.onProvider?.('gemini');return ask;},
 recap:async(_,n)=>({segments:[{cues:[],shots:[{startMs:n*60000,durationMs:58000}]}],script:{title:'Parte '+n,hook:'Parte '+n,copy:'Test copy',beats:[{ids:['s0'],narration:'Narración '+n}]}}),
 render:async({output,hook,minMs,musicPath})=>{
  renderedMusic.push({isPart:hook.startsWith('Parte '),hasMusic:Boolean(musicPath)});
  if(fail&&hook==='Parte 2')return {ok:false,errors:['too_short'],durationMs:21000};
  await Promise.all([writeFile(output,'dummy'),writeFile(output+'.png','dummy')]);
  return {ok:true,errors:[],durationMs:minMs+500,lufs:-14.1,truePeakDb:-1.2,avDriftMs:8,width:1080,height:1920};
 },review:async()=>{}
 };
 const run=()=>produce(job,{...input,musicMood:'auto'},dir,join(dir,'cache'),signal,()=>{},deps);
 try{
  await run();assert.equal(job.status,'incomplete');
  assert.equal(job.llmProvider,'gemini');
  assert.equal(job.hasScript,true);
  assert.equal(job.hasMatches,true);
  const presented=present(job);
  assert.equal(presented.items.filter(i=>i.videoUrl).length,5);
  assert.equal(presented.llmProvider,'gemini');
  assert.ok(presented.scriptUrl?.endsWith('/script'));
  assert.ok(presented.matchesUrl?.endsWith('/matches'));
  assert.equal(presented.items[0].quality?.lufs,-14.1);
  assert.equal(presented.items[0].musicMood,'dark_thriller');
  // Every recap part got BGM; no viral clip got BGM
  assert.ok(renderedMusic.filter(r=>r.isPart).every(r=>r.hasMusic));
  assert.ok(renderedMusic.filter(r=>!r.isPart).every(r=>!r.hasMusic));
  // Verify persisted script.md & matches.json
  const scriptMd=await readFile(join(dir,'script.md'),'utf8');
  assert.ok(scriptMd.includes('# Prueba'));
  assert.ok(scriptMd.includes('Narración 1'));
  const scriptJson=JSON.parse(await readFile(join(dir,'script.json'),'utf8')) as {schemaVersion:string;engine:string;parts:unknown[]};
  assert.equal(scriptJson.schemaVersion,'4.0');
  assert.equal(scriptJson.engine,'cinestudio-v4');
  assert.ok(scriptJson.parts.length>=1);
  const matches=JSON.parse(await readFile(join(dir,'matches.json'),'utf8')) as {items:unknown[]};
  assert.equal(matches.items.length,6);

  const file=job.items[0].file;
  fail=false;await run();assert.equal(job.status,'completed');
  assert.equal(job.items[0].file,file);
  job.only='part-2';fail=true;await run();
  assert.ok(present(job).items[1].previousVersion);
  assert.equal(job.items[0].file,file);
 }finally{await rm(dir,{recursive:true,force:true})}
});

test('render retries preserve the selected framing', async () => {
 for (const framing of ['smart','cinema'] as const) {
  const dir=await mkdtemp(join(tmpdir(),'studio-framing-'));
  const selected:Input={...input,partCount:1,clipCount:0,framing,musicMood:'none'};
  const job=initial(selected,'owner',randomUUID());
  const attempts:Array<Input['framing']>=[];
  const reviewed:Array<Input['framing']>=[];
  try {
   await produce(job,selected,dir,join(dir,'cache'),signal,()=>{},{
    prepareSource:async()=>({path:'test',durationMs:360000,provider:'test',language:'es',fingerprint:'test'}),
    analyze:async()=>memory,
    fetchPlotContext:async()=>({overview:'Un thriller intenso',genres:['Thriller'],cast:[]}),
    director:()=>ask,
    recap:async(_,n)=>({segments:[{cues:[],shots:[{startMs:n*60000,durationMs:58000}]}],script:{title:'Parte '+n,hook:'Parte '+n,copy:'Test copy',beats:[{ids:['s0'],narration:'Narración '+n}]}}),
    render:async({output,minMs,framing:actual})=>{
     attempts.push(actual);
     if(attempts.length===1)return {ok:false,errors:['too_short'],durationMs:21000};
     await Promise.all([writeFile(output,'dummy'),writeFile(output+'.png','dummy')]);
     return {ok:true,errors:[],durationMs:minMs+500};
    },
    review:async(_ask,_output,_report,item)=>{reviewed.push(item.framing);},
   });
   assert.equal(job.status,'completed');
   assert.deepEqual(attempts,[framing,framing]);
   assert.deepEqual(reviewed,[framing]);
   assert.equal(job.items[0].framing,framing);
  } finally {await rm(dir,{recursive:true,force:true});}
 }
});

test('duración del render aceptada en min..min+8000 y rechazada más allá', async () => {
 const minMs = input.partDurationSec * 1000;
 const cases: Array<{ durationMs: number; expectCompleted: boolean }> = [
  { durationMs: minMs + 5000, expectCompleted: true },
  { durationMs: minMs + 9000, expectCompleted: false },
 ];
 for (const c of cases) {
  const dir = await mkdtemp(join(tmpdir(), 'studio-duration-'));
  const job = initial({ ...input, partCount: 1, clipCount: 0, partDurationSec: 55 }, 'owner', randomUUID());
  try {
   await produce(job, { ...input, partCount: 1, clipCount: 0, partDurationSec: 55 }, dir, join(dir, 'cache'), signal, () => {}, {
    prepareSource: async () => ({ path: 'test', durationMs: 360000, provider: 'test', language: 'es', fingerprint: 'test' }),
    analyze: async () => memory,
    fetchPlotContext: async () => ({ overview: 'Un thriller intenso', genres: ['Thriller'], cast: [] }),
    director: () => ask,
    recap: async (_, n) => ({ segments: [{ cues: [], shots: [{ startMs: n * 60000, durationMs: 58000 }] }], script: { title: 'Parte ' + n, hook: 'Parte ' + n, copy: 'Test copy', beats: [{ ids: ['s0'], narration: 'Narración ' + n }] } }),
    render: async ({ output }) => {
     await Promise.all([writeFile(output, 'dummy'), writeFile(output + '.png', 'dummy')]);
     return { ok: true, errors: [], durationMs: c.durationMs };
    },
    review: async () => {},
   });
   assert.equal(job.status, c.expectCompleted ? 'completed' : 'incomplete');
   if (c.expectCompleted) assert.ok(job.items[0].file && !job.items[0].error);
   else assert.ok(job.items[0].error);
  } finally { await rm(dir, { recursive: true, force: true }); }
 }
});
