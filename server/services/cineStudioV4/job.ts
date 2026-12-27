import {z} from 'zod';
import type {Story} from './director.ts';
import type {Input,QualityReport,Shot} from './types.ts';
export const uuid=z.string().uuid();
const voiceId=z.string().regex(/^[A-Za-z0-9_-]{1,90}$/);
export const overrides=z.object({voiceId:voiceId.optional(),hook:z.string().trim().min(1).max(80).optional(),framing:z.enum(['cinema','smart']).optional()});
export const metrics=z.object({views:z.number().int().nonnegative(),likes:z.number().int().nonnegative(),shares:z.number().int().nonnegative(),completionPct:z.number().min(0).max(100)});
export const create=z.object({
 id:uuid,title:z.string().trim().min(1).max(240),origTitle:z.string().max(240).optional(),
 year:z.coerce.number().int().min(1880).max(2200).optional(),tmdbId:z.coerce.number().int().positive().optional(),
 catalogId:z.string().max(240).optional(),imdbId:z.string().regex(/^tt\d{6,10}$/).optional(),
 mediaType:z.enum(['movie','tv']),season:z.number().int().positive().optional(),episode:z.number().int().positive().optional(),
 preferLang:z.enum(['es','lat','en','vose']),voiceId,framing:z.enum(['cinema','smart']).default('cinema'),
 timedSubtitlesText:z.string().max(1050000).optional(),srtOffsetMs:z.number().min(-3600000).max(3600000).optional(),
 srtDriftRatio:z.number().min(.8).max(1.2).optional(),spoilerFree:z.boolean().optional(),
 partCount:z.number().int().min(0).max(5),partDurationSec:z.number().int().min(55).max(90),
 clipCount:z.number().int().min(0).max(5),clipDurationSec:z.number().int().min(20).max(90)
}).refine(v=>(v.clipCount+v.partCount)>0 && (v.mediaType==='movie'||!!(v.season&&v.episode)));
export interface Item{
 id:string;title:string;copy:string;hook?:string;file?:string;error?:string;report?:QualityReport;shots?:Shot[];
 story?:Story; voiceId?:string; framing?:Input['framing']; summary?:string;metrics?:z.infer<typeof metrics>;score?:number;
}
export interface Job {
 id:string;owner:string;title:string;status:'idle'|'queued'|'running'|'failed'|'incomplete'|'completed'|'cancelled';
 progress:number;message:string;items:Item[];updated:number;only?:string;override?:z.infer<typeof overrides>;fingerprint?:string;provider?:string;
}
export function initial(input:Input,owner:string,id:string):Job{
 const items:Item[]=[];
 for(const [kind,count] of [['part',input.partCount],['clip',input.clipCount]] as const)
 for(let i=1;i<=count;i++)items.push({id:kind+'-'+i,title:(kind==='part'?'Parte ':'Clip ')+i,copy:''});
 return {id,owner,title:input.title,status:'idle',progress:0,message:'Preparado',items,updated:Date.now()};
}
export function present(job:Job){
 const {id,title,status,progress,message,items,provider}=job;
 const url='/api/cinestudio/v4/projects/'+id;
 return {id,title,status,progress,message,provider,items:items.map(({id,title,copy,report,file,error,metrics,score,hook})=>{
 const asset=url+'/items/'+id;
 return {id,title,copy,error,metrics,score,hook,previousVersion:!!(error&&file&&report?.ok),...(file&&report?.ok?{durationMs:report.durationMs,videoUrl:asset+'/video?v='+file,coverUrl:asset+'/cover?v='+file}:{})};
 }),zipUrl:items.some(i=>i.file)?url+'/zip':undefined};
}
