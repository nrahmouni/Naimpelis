import {createHash,randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {mkdir,utimes,readFile,rename,writeFile,stat,rm} from 'node:fs/promises';
import {z} from 'zod';
import {prepareSource} from './source.ts';
import {analyze} from './memory.ts';
import {director,chronicle,chooseClips,score,type Ask} from './director.ts';
import {regions,dialogue,overlaps,recap} from './timeline.ts';
import {render} from './render.ts';
import {ffmpeg} from './renderProcess.ts';
import type {Input,SourceManifest,Segment,QualityReport} from './types.ts';
import type {Job,Item} from './job.ts';

export function safeMessage(e:unknown){
 const msg=e instanceof Error?e.message:'';
 return /https?:|Bearer|token=|tl-|\/[a-z]+\/|\n/i.test(msg)||!msg?'No se pudo completar la etapa. Revisa los datos de entrada.':msg.slice(0,200);
}
async function cached<T>(path:string,run:()=>Promise<T>){
 try{return JSON.parse(await readFile(path,'utf8')) as T}catch{}
 const value=await run();
 await writeFile(path+'.tmp',JSON.stringify(value),{mode:0o600});await rename(path+'.tmp',path);
 return value;
}
async function review(ask:Ask,output:string,report:QualityReport,item:Item,signal:AbortSignal){
 const frames:string[]=[];
 for(const p of [.02,.5,.94]){
 const path=output+p+'.jpg';
 await ffmpeg(['-ss',String(p*report.durationMs/1000),'-i',output,'-vf','scale=360:640','-frames:v','1',path],signal);
 frames.push(path);
 }
 const result=await ask(z.object({ok:z.boolean(),reason:z.string().max(250)}),
 'Controla legibilidad, encuadre, ausencia de errores visuales y coherencia de las tres muestras. No exijas texto en todas. Rechaza defectos claros o afirmaciones contradictorias. Responde {"ok":true,"reason":""}.',
 {title:item.title,hook:item.hook,summary:item.summary},frames);
 if(!result.ok)throw new Error('Revisión visual: '+result.reason);
}
const dependencies={prepareSource,analyze,director,render,review,recap};
export async function produce(job:Job,input:Input,folder:string,cache:string,signal:AbortSignal,save:()=>void,deps=dependencies){
 const work=join(folder,'work');
 await mkdir(work,{recursive:true});
 const stage=(message:string,progress:number)=>{signal.throwIfAborted();job.message=message;job.progress=progress;save()};
 stage('Verificando fuente y pistas de audio',3);
 const manifest=join(work,'source.json');
 let source:SourceManifest;
 if(await stat(join(work,'source.mkv')).catch(()=>null)){
 try{source=JSON.parse(await readFile(manifest,'utf8'))}catch{source=await deps.prepareSource(input,work,signal)}
 }else source=await deps.prepareSource(input,work,signal);
 await writeFile(manifest,JSON.stringify(source));
 if(job.fingerprint&&job.fingerprint!==source.fingerprint&&job.items.some(i=>i.file)) throw new Error('La edición cambió. Crea un proyecto nuevo para conservar las sincronizaciones.');
 job.provider=source.provider;job.fingerprint=source.fingerprint;
 stage('Analizando diálogos y planos',10);
 const memory=await deps.analyze(source,input,cache,signal);
 const ask=deps.director(input,signal);
 const key=createHash('sha256').update(JSON.stringify([source.fingerprint,memory.scenes,input.spoilerFree,input.preferLang,'director-v1'])).digest('hex');
 const factsDir=join(cache,'facts',key);await mkdir(factsDir,{recursive:true});await utimes(factsDir,new Date(),new Date());
 stage('Verificando los acontecimientos con AMD',22);
 const facts=await chronicle(memory,ask,(name,run)=>cached(join(factsDir,name+'.json'),run));
 const byId=new Map(memory.scenes.map(s=>[s.id,s]));
 facts.sort((a,b)=>byId.get(a.id)!.startMs-byId.get(b.id)!.startMs);
 const parts=regions(facts,input.partCount);
 const targets=job.items.filter(i=>job.only?i.id===job.only:!i.file||i.error);
 let picks:Awaited<ReturnType<typeof chooseClips>>|undefined;
 for(const [idx,item] of targets.entries()){
 const [kind,num]=item.id.split('-');const part=kind==='part';
 const label=part?'Parte '+num:'Clip '+num;
 const options={...input,voiceId:item.voiceId||input.voiceId,framing:item.framing||input.framing,...job.override};
 const editing=!!(item.file&&Object.keys(job.override??{}).length);
 const used=job.items.filter(i=>i.id.startsWith(kind)&&i.file&&(!part||i!==item)).flatMap(i=>i.shots??[]);
 let feedback='';
 for(let attempt=0;attempt<3;attempt++){
 signal.throwIfAborted();
 stage(label+' · '+(attempt?'Ajustando montaje':'Preparando edición'),35+Math.floor(idx*62/targets.length));
 const id=randomUUID();const output=join(work,id+'.mp4');
 try{
 let segments:Segment[],next:Item;
 if(part){
 const previous=job.items.filter(i=>i.id.startsWith('part-')&&i.id<item.id).map(i=>i.summary?.slice(-420)||i.title);
 const result=await deps.recap(options,+num,parts[+num-1],previous,memory,source.durationMs,ask,work,signal,feedback,undefined,editing&&!attempt?item.story:undefined);
 segments=result.segments;
 const {title,copy,hook,beats}=result.script;
 next={id:item.id,title,copy,hook:editing?item.hook:hook,story:result.script,summary:beats.map(b=>b.narration).join(' ')};
 }else if(editing&&!attempt&&item.shots?.length===1){
 const shot=item.shots[0];
 segments=[{shots:[shot],cues:memory.cues.filter(c=>c.startMs>=shot.startMs&&c.endMs<=shot.startMs+shot.durationMs).map(c=>({...c,startMs:c.startMs-shot.startMs,endMs:c.endMs-shot.startMs}))}];
 next={...item};
 }else{
 picks??=await cached(join(factsDir,'clips.json'),()=>chooseClips(ask,facts,memory.scenes));
 let selected:Item|undefined;
 segments=[];
 for(const p of picks){
 const segment=dialogue(memory,byId.get(p.id)!,input.clipDurationSec*1000,5000,source.durationMs);
 if(!segment||used.some(s=>overlaps(s,segment.shots[0]))) continue;
 used.push(...segment.shots);segments=[segment];
 selected={id:item.id,title:p.title,hook:p.hook,copy:p.copy,score:score(p),summary:segment.cues.map(c=>c.text).join(' ')};break;
 }
 if(!selected)throw new Error('No quedan clips independientes con diálogo y puntuación suficiente.');
 next=selected;
 }
 next.hook=job.override?.hook||next.hook;
 next.voiceId=options.voiceId;next.framing=attempt?'cinema':options.framing;
 next.shots=segments.flatMap(s=>s.shots);
 stage(label+' · Renderizando y verificando MP4',job.progress+1);
 const report=await deps.render({source,segments,hook:next.hook!,minMs:(part?input.partDurationSec:input.clipDurationSec-5)*1000,output,signal,framing:attempt?'cinema':options.framing});
 const minMs=(part?input.partDurationSec:input.clipDurationSec-5)*1000;
 if(!(report.durationMs>=minMs&&report.durationMs<=minMs+(part?8100:10100)))throw new Error('El MP4 no respeta la duración seleccionada.');
 if(!report.ok)throw new Error('Control técnico: '+report.errors.join(', '));
 await deps.review(ask,output,report,next,signal);
 signal.throwIfAborted();
 await rename(output,join(folder,id+'.mp4'));
 await rename(output+'.png',join(folder,id+'.png'));
 const old=item.file;
 Object.assign(item,next,{file:id,report,error:undefined,metrics:undefined});save();
 if(old)for(const ext of ['.mp4','.png'])await rm(join(folder,old+ext),{force:true}).catch(()=>{});
 break;
 }catch(e){
 signal.throwIfAborted();feedback=safeMessage(e);
 await rm(output,{force:true}).catch(()=>{});
 if(attempt===2||/No quedan|tras dos ajustes|AMD|cuota|voz no/i.test(feedback)){
 item.error=feedback;save();break;
 }
 }
 }
 }
 job.status=job.items.every(i=>i.file&&!i.error)?'completed':'incomplete';
 job.message=job.status==='completed'?'Montaje verificado':'Hay elementos que necesitan revisión';
 job.progress=100;save();
 await rm(work,{recursive:true,force:true}).catch(()=>{});
}
