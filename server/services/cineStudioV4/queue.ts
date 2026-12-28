import {createHash,randomUUID} from 'node:crypto';
import {existsSync,mkdirSync,readFileSync,readdirSync,renameSync,writeFileSync,rmSync} from 'node:fs';
import {readdir,rm,stat} from 'node:fs/promises';
import {join} from 'node:path';
import {getCineStudioQueueDir,cineStudioHeavyJobSemaphore} from '../cineStudioJobQueueService.ts';
import {redisAcquireLock,redisExtendLock,redisReleaseLock} from '../../db/redisClient.ts';
import {getPostgresPool} from '../../db/postgresClient.ts';
import {initial,present,uuid,type Job} from './job.ts';
import type {Input} from './types.ts';
import {produce,safeMessage} from './pipeline.ts';

export const ownerKey=(name:string)=>createHash('sha256').update(name).digest('hex');
export const root=()=>join(getCineStudioQueueDir(),'v4');
export const folder=(id:string)=>join(root(),uuid.parse(id));
function atomic(file:string,value:unknown){
 const temp=file+'.'+randomUUID();
 writeFileSync(temp,JSON.stringify(value),{mode:0o600});renameSync(temp,file);
}
export function read(id:string):Job|undefined{
 try{return JSON.parse(readFileSync(join(folder(id),'state.json'),'utf8'))}catch{return}
}
export function list(){
 if(!existsSync(root()))return [];
 return readdirSync(root()).filter(id=>uuid.safeParse(id).success).map(read).filter((j):j is Job=>!!j).sort((a,b)=>b.updated-a.updated);
}
export function persist(job:Job){
 job.updated=Date.now();atomic(join(folder(job.id),'state.json'),job);
}
export function createJob(input:Input,owner:string,id:string){
 const dir=folder(id);
 mkdirSync(dir,{recursive:true,mode:0o700});
 const job=initial(input,owner,id);
 atomic(join(dir,'input.json'),input);persist(job);return job;
}
async function archiveMetadata(job:Job){
 const db=getPostgresPool();if(!db)return;
 await db.query('CREATE TABLE IF NOT EXISTS cinestudio_v4_results (id uuid PRIMARY KEY, owner_hash text NOT NULL, updated_ms bigint NOT NULL, result jsonb NOT NULL)');
 await db.query('INSERT INTO cinestudio_v4_results VALUES ($1,$2,$3,$4) ON CONFLICT(id) DO UPDATE SET updated_ms=excluded.updated_ms,result=excluded.result WHERE cinestudio_v4_results.updated_ms<=excluded.updated_ms',[job.id,job.owner,job.updated,present(job)]);
}
export function archive(job:Job){
 void archiveMetadata(structuredClone(job)).catch(()=>{if(process.env.NODE_ENV!=='production')console.warn('CineStudio V4: metadatos conservados solo en disco')});
}
let active:{id:string; ctrl:AbortController}|undefined;
let busy=false;
let timer:NodeJS.Timeout|undefined;
export function cancel(job:Job){
 if(job.status==='queued'||job.status==='running'){
 atomic(join(folder(job.id),'cancel'),true);
 if(active?.id===job.id)active.ctrl.abort();
 if(job.status==='queued'){job.status='cancelled';job.message='Cancelado';persist(job)}
 }
}
export function isV4Enabled(): boolean {
  return process.env.CINESTUDIO_V4_ENABLED !== '0';
}

export function shouldRunV4WorkerInProcess(): boolean {
  const role = String(process.env.CINESTUDIO_ROLE || 'web').trim().toLowerCase();
  const mode = String(process.env.CINESTUDIO_WORKER_MODE || 'inline').trim().toLowerCase();
  return role === 'worker' || mode !== 'external';
}

export function enqueue(job: Job) {
  if (job.status === 'running' || job.status === 'queued') return;
  rmSync(join(folder(job.id), 'cancel'), { force: true });
  job.status = 'queued';
  job.progress = 0;
  job.message = 'En cola';
  persist(job);
  if (shouldRunV4WorkerInProcess()) {
    setImmediate(tick);
  }
}
let lastSweep=0;
async function sweep(jobs:Job[]){
 if(Date.now()-lastSweep<3600000)return;
 lastSweep=Date.now();
 for(const j of jobs){
 if(!['running','queued'].includes(j.status)&&Date.now()-j.updated>86400000)
 await rm(join(folder(j.id),'work'),{recursive:true,force:true});
 }
 const cache=join(root(),'cache');
 for(const owner of await readdir(cache).catch(()=>[])){
 if(!/^[a-f0-9]{64}$/.test(owner))continue;
 for(const type of ['analysis','facts']){
 const path=join(cache,owner,type);
 for(const key of await readdir(path).catch(()=>[])){
 if(!/^[a-f0-9]{64}$/.test(key))continue;
 const dir=join(path,key);
 if(Date.now()-(await stat(dir)).mtimeMs>30*86400000)await rm(dir,{recursive:true,force:true});
 }
 }
 }
}
async function work(){
 const jobs=list();
 const job=jobs.reverse().find(j=>j.status==='queued'||(j.status==='running'&&Date.now()-j.updated>90000));
 if(!job&&Date.now()-lastSweep<3600000)return;
 const lock=await redisAcquireLock('cinestudio:v4:worker',90000);
 if(!lock.acquired)return;
 try{
 await sweep(jobs);
 if(!job)return;
 const latest=read(job.id);
 if(!latest||latest.updated!==job.updated||latest.status!==job.status)return;
 const dir=folder(job.id);
 const ctrl=new AbortController();active={id:job.id,ctrl};
 let lost=false;
 const cancelled=()=>existsSync(join(dir,'cancel'));
 job.status='running';job.message='Esperando recursos';persist(job);
 const check=setInterval(()=>{if(cancelled())ctrl.abort()},1000);
 const heartbeat=setInterval(()=>{
 void redisExtendLock(lock,90000).then(ok=>{
 if(active?.ctrl!==ctrl)return;
 if(!ok){lost=true;ctrl.abort()}else persist(job);
 }).catch(()=>{lost=true;ctrl.abort()})
 },20000);
 let release:(()=>void)|undefined;
 try{
 if(cancelled())ctrl.abort();
 const input=JSON.parse(readFileSync(join(dir,'input.json'),'utf8')) as Input;
 release=await cineStudioHeavyJobSemaphore.acquire(ctrl.signal);
 const cache=join(root(),'cache',job.owner);
 await produce(job,input,dir,cache,ctrl.signal,()=>{ctrl.signal.throwIfAborted();persist(job)});
 }catch(e){
 if(!lost){job.status=ctrl.signal.aborted?'cancelled':'failed';job.message=ctrl.signal.aborted?'Cancelado':safeMessage(e)}
 }finally{
 clearInterval(check);clearInterval(heartbeat);active=undefined;release?.();
 if(!lost){delete job.only;delete job.override;persist(job);archive(job)}
 }
 }finally{await redisReleaseLock(lock)}
}
async function tick(){
 if(busy)return;
 busy=true;
 try{await work()}catch{console.warn('CineStudio V4: reintentando cola')}finally{busy=false}
}
export function startWorker(){
 if(timer)return;
 timer=setInterval(tick,6000);timer.unref();void tick();
}
export function stopWorker(){
 if(timer){clearInterval(timer);timer=undefined;}
 active?.ctrl.abort();
}
