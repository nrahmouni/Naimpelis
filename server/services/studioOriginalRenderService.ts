import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readOriginalClip} from './studioOriginalClipStore.ts';
import {originalDimensions,originalVoice,ORIGINAL_THEMES,type OriginalRenderInput,type OriginalRenderStatus} from '../../shared/studioOriginalRender.ts';
import {buildAssSubtitleDocument,chunkWordsForDynamicCaptions,estimateWordTimestampsProportional,synthesizeNarrationWithTimestamps,verifyRenderedMp4Integrity} from './cineStudioEngine.ts';
import {FFPROBE_BIN,escapeFfmpegFilterPath,runFfmpegClipRender} from './clipFfmpegRenderer.ts';
import {planOriginalVisuals} from '../../shared/studioOriginalVisuals.ts';
import {scoreVisualFrames,chooseVisualWindow,SAMPLE_WIDTH,SAMPLE_HEIGHT,SAMPLE_FPS} from '../../shared/studioVisualRanking.ts';
import {FFMPEG_BIN} from '../routes/proxies/proxyUtils.ts';

// Inspect JPEG frame headers before passing uploaded bytes to a media decoder.
export function boundedOriginalJpeg(buffer:Buffer):boolean{
  if(buffer.length<16||buffer.length>180000||buffer[0]!==255||buffer[1]!==216)return false;
  let p=2;
  while(p+4<=buffer.length){
    if(buffer[p++]!==255)return false;
    while(buffer[p]===255)p++;
    const marker=buffer[p++];
    if(marker===0xda||marker===0xd9)return false;
    if(p+2>buffer.length)return false;
    const length=buffer.readUInt16BE(p);
    if(length<2||p+length>buffer.length)return false;
    if(marker===0xc0||marker===0xc2){
      if(length<8||buffer[p+2]!==8)return false;
      const h=buffer.readUInt16BE(p+3),w=buffer.readUInt16BE(p+5);
      return w>=32&&h>=32&&w<=1280&&h<=1280&&w*h<=1280*1280;
    }
    p+=length;
  }
  return false;
}

const exec=promisify(execFile);
const localMp4Args=['-protocol_whitelist','file,pipe','-f','mov','-enable_drefs','0','-max_alloc','67108864'];
async function inspectOriginalClip(file:string,signal:AbortSignal){
  const {stdout}=await exec(FFPROBE_BIN,['-v','error',...localMp4Args,'-select_streams','v:0','-show_entries','stream=codec_name,width,height:format=duration','-of','json',file],{timeout:8000,maxBuffer:64000,signal});
  const data=JSON.parse(stdout);const video=data.streams?.[0],duration=Number(data.format?.duration);
  if(!video||video.codec_name!=='h264'||!Number.isFinite(duration)||duration<1||duration>30.1||!Number.isInteger(video.width)||!Number.isInteger(video.height)||video.width<32||video.height<32||video.width>1920||video.height>1920||video.width*video.height>2073600)throw new Error('Clip no válido. Usa MP4 H.264 de 1 a 30 segundos y hasta Full HD.');
  return duration;
}
async function suggestClipStart(file:string,duration:number,seconds:number,signal:AbortSignal){
  if(duration<=seconds+0.4)return 0;
  try{
    const {stdout}=await exec(FFMPEG_BIN,['-v','error','-nostdin',...localMp4Args,'-max_pixels','2073600','-threads','1','-i',file,'-map','0:v:0','-an','-sn','-dn','-filter_threads','1','-vf','fps='+SAMPLE_FPS+',scale='+SAMPLE_WIDTH+':'+SAMPLE_HEIGHT+',format=gray','-t','30','-frames:v','90','-f','rawvideo','-pix_fmt','gray','pipe:1'],{encoding:'buffer',timeout:12000,maxBuffer:600000,signal});
    const result=chooseVisualWindow(scoreVisualFrames(stdout),duration,seconds);
    return result?.startSec??0;
  }catch(e){if(signal.aborted)throw e;return null;}
}
type Job={owner:string;public:OriginalRenderStatus;controller:AbortController;dir:string;updated:number};
const jobs=new Map<string,Job>();
const RETENTION_MS=30*60_000;
const terminal=(job:Job)=>['completed','failed','cancelled'].includes(job.public.status);
const update=(job:Job,patch:Partial<OriginalRenderStatus>)=>{Object.assign(job.public,patch);job.updated=Date.now();};
async function discard(job:Job){jobs.delete(job.public.id);await fs.rm(job.dir,{recursive:true,force:true}).catch(()=>{});}
async function prune(){
  const done=[...jobs.values()].filter(terminal).sort((a,b)=>a.updated-b.updated);
  for(const [i,job] of done.entries())if(Date.now()-job.updated>RETENTION_MS||i<done.length-2)await discard(job);
}
const cleanupTimer=setInterval(()=>void prune(),60000);cleanupTimer.unref();
let reserving=false;
export async function startOriginalRender(owner:string,input:OriginalRenderInput){
  if(reserving||[...jobs.values()].some(j=>!terminal(j)))return null;
  reserving=true;
  try{
    await prune();
    const id=randomUUID();
    const dir=await fs.mkdtemp(path.join(os.tmpdir(),'riffan-original-'));
    const job:Job={owner,dir,controller:new AbortController(),updated:Date.now(),public:{id,status:'queued',progress:0,message:'Preparando proyecto original'}};
    jobs.set(id,job);
    void execute(job,input);
    return {...job.public};
  }finally{reserving=false;}
}
export function readOriginalRender(owner:string,id:string){
  const job=jobs.get(id);return job&&job.owner===owner?{...job.public}:null;
}
export function cancelOriginalRender(owner:string,id:string){
  const job=jobs.get(id);if(!job||job.owner!==owner)return false;
  if(!terminal(job))job.controller.abort();return true;
}
export function originalRenderFile(owner:string,id:string){
  const job=jobs.get(id);return job&&job.owner===owner&&job.public.status==='completed'?path.join(job.dir,'original.mp4'):null;
}

async function execute(job:Job,input:OriginalRenderInput){
  const {signal}=job.controller;
  const deadline=setTimeout(()=>job.controller.abort(),180000);
  try{
    update(job,{status:'voice',progress:10,message:'Generando locución'});
    const files:{path:string;kind:'image'|'clip';startSec?:number;durationSec?:number}[]=[];
    for(const [i,image] of (input.images||[]).entries()){
      const buffer=Buffer.from(image.base64,'base64');
      if(!boundedOriginalJpeg(buffer))throw new Error('Imagen no válida. Usa imágenes JPEG de hasta 1280 píxeles.');
      const file=path.join(job.dir,'visual-'+i+'.jpg');await fs.writeFile(file,buffer);files.push({path:file,kind:'image'});
    }
    for(const [i,clip] of (input.clips||[]).entries()){
      if(signal.aborted)throw new Error('Cancelado');
      const buffer=readOriginalClip(job.owner,clip.id);
      if(!buffer)throw new Error('Clip caducado. Vuelve a subirlo.');
      const file=path.join(job.dir,'clip-'+i+'.mp4');await fs.writeFile(file,buffer);
      const duration=await inspectOriginalClip(file,signal).catch(()=>{throw new Error('Clip no válido. Usa MP4 H.264 de 1 a 30 segundos y hasta Full HD.');});
      if(clip.startSec>duration-1)throw new Error('Clip no válido. El punto de inicio debe dejar al menos un segundo de vídeo.');
      files.push({path:file,kind:'clip',startSec:clip.startSec,durationSec:duration});
    }
    const voice=await synthesizeNarrationWithTimestamps({text:input.narration,voiceId:originalVoice(input.language),voiceProvider:'edge',voiceRate:1.04,preferLang:input.language==='en'?'EN':'ES',outputDir:job.dir,fileStem:'voice',signal});
    if(signal.aborted)throw new Error('Cancelado');
    if(!voice.ok||!voice.audioPath||!Number.isFinite(voice.durationSec)||voice.durationSec<2||voice.durationSec>120)throw new Error('La locución no está disponible o supera 120 segundos. Acorta el texto o reintenta.');
    // Preserve the complete spoken text: requested duration is a target, never a truncation.
    const duration=Math.ceil((voice.durationSec+.25)*100)/100;
    const {width,height}=originalDimensions(input.resolution);
    const theme=ORIGINAL_THEMES[input.theme];
    const words=(voice.wordTimestamps.length?voice.wordTimestamps:estimateWordTimestampsProportional(input.narration,voice.durationSec)).filter(w=>Number.isFinite(w.startSec)&&Number.isFinite(w.endSec)&&w.startSec>=0&&w.endSec>w.startSec&&w.startSec<duration).map(w=>({...w,endSec:Math.min(duration,w.endSec)}));
    if(!words.length)throw new Error('No se pudieron preparar los subtítulos');
    const cues=chunkWordsForDynamicCaptions(words,0,4).map(c=>({...c,endSec:Math.min(duration,c.endSec)}));
    const captions=buildAssSubtitleDocument({cues,preset:'viral_karaoke',width,height});
    if(!captions)throw new Error('No se pudieron preparar los subtítulos');
    const captionPath=path.join(job.dir,'captions.ass'),titlePath=path.join(job.dir,'title.txt'),output=path.join(job.dir,'original.mp4');
    const titleWords=input.title.replace(/[\x00-\x1f\x7f]/g,' ').split(/\s+/).filter(Boolean);
    const titleLines:string[]=[];let line='';
    for(const word of titleWords){if(line&&line.length+word.length+1>23){titleLines.push(line);line='';}line+=(line?' ':'')+word.slice(0,23);}
    if(line)titleLines.push(line);
    await fs.writeFile(titlePath,titleLines.slice(0,4).join('\n'),'utf8');
    await fs.writeFile(captionPath,captions,'utf8');
    update(job,{status:'rendering',progress:40,message:'Renderizando vídeo vertical con subtítulos',durationSec:duration,width,height});
    const filters=[
      'drawbox=x=0:y=0:w=iw:h=ih*0.52:color='+theme.panel+':t=fill',
      'drawbox=x=iw*0.08:y=ih*0.10:w=iw*0.13:h=ih*0.006:color='+theme.accent+':t=fill',
      'drawtext=font=DejaVu Sans:expansion=none:textfile='+escapeFfmpegFilterPath(titlePath)+':fontcolor=white:fontsize='+Math.round(width*.065)+':line_spacing=12:x=(w-text_w)/2:y=h*0.22',
      'drawtext=font=DejaVu Sans:text=RIFFAN STUDIO:fontcolor='+theme.accent+':fontsize='+Math.round(width*.025)+':x=w*0.08:y=h*0.12',
      'drawbox=x=iw*0.08:y=ih*0.62:w=iw*0.84:h=ih*0.004:color='+theme.accent+'@0.35:t=fill',
      'ass='+escapeFfmpegFilterPath(captionPath)
    ].join(',');
    const encoding=['-t',String(duration),'-c:v','libx264','-preset','veryfast','-crf','23','-threads','2','-pix_fmt','yuv420p','-af','apad,alimiter=limit=0.95','-c:a','aac','-b:a','128k','-movflags','+faststart',output];
    if(files.length){
      const beats=planOriginalVisuals(files.length,duration,words.filter(w=>/[.!?;:]$/.test(w.text)).map(w=>w.endSec));
      if(input.autoSelect){
        update(job,{progress:40,message:'Analizando movimiento, luz y detalle de los clips'});
        for(const beat of beats){
          const file=files[beat.imageIndex];
          if(file.kind!=='clip'||!file.durationSec)continue;
          if(signal.aborted)throw new Error('Cancelado');
          const start=await suggestClipStart(file.path,file.durationSec,beat.end-beat.start,signal);
          if(start!==null)file.startSec=start;
        }
        update(job,{progress:40,message:'Renderizando los fragmentos seleccionados'});
      }
      const inputs=beats.flatMap(b=>{const file=files[b.imageIndex];return file.kind==='clip'?[...localMp4Args,'-max_pixels','2073600','-ss',String(file.startSec||0),'-i',file.path]:['-i',file.path];});
      const segments=beats.map((b,i)=>{
        const frames=Math.max(1,Math.ceil(b.end*30)-Math.ceil(b.start*30));
        const file=files[b.imageIndex];
        if(file.kind==='clip'){
          const seconds=frames/30;
          // Respect the original playback speed. Hold the final frame if the selected shot is too short.
          return '['+i+':v]scale='+width+':'+height+':force_original_aspect_ratio=decrease,pad='+width+':'+height+':(ow-iw)/2:(oh-ih)/2:color='+theme.background+',setsar=1,fps=30,trim=duration='+seconds.toFixed(5)+',setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop_duration='+seconds.toFixed(5)+',trim=end_frame='+frames+',setpts=PTS-STARTPTS,format=yuv420p[v'+i+']';
        }
        const zoom="1+0.06*on/"+Math.max(1,frames-1);
        return '['+i+':v]scale='+width+':'+height+':force_original_aspect_ratio=increase,crop='+width+':'+height+',setsar=1,zoompan=z=\''+zoom+'\':x=\'iw/2-iw/zoom/2\':y=\'ih/2-ih/zoom/2\':d='+frames+':s='+width+'x'+height+':fps=30,setsar=1,format=yuv420p[v'+i+']';
      });
      const join=beats.map((_,i)=>'[v'+i+']').join('')+'concat=n='+beats.length+':v=1:a=0[shots]';
      const overlay=[
        "drawbox=x=0:y=0:w=iw:h=ih*0.24:color=black@0.55:t=fill:enable='lt(t,3)'",
        "drawtext=font=DejaVu Sans:expansion=none:textfile="+escapeFfmpegFilterPath(titlePath)+":fontcolor=white:fontsize="+Math.round(width*.051)+":line_spacing=8:x=(w-text_w)/2:y=h*0.06:enable='lt(t,3)'",
        'ass='+escapeFfmpegFilterPath(captionPath)
      ].join(',');
      await runFfmpegClipRender(['-y','-loglevel','error','-filter_complex_threads','1',...inputs,'-i',voice.audioPath,'-filter_complex',[...segments,join,'[shots]'+overlay+'[out]'].join(';'),'-map','[out]','-map',beats.length+':a:0',...encoding],120000,{signal});
    }else{
      await runFfmpegClipRender(['-y','-loglevel','error','-filter_threads','1','-f','lavfi','-i','color=c='+theme.background+':s='+width+'x'+height+':r=30','-i',voice.audioPath,'-vf',filters,'-map','0:v:0','-map','1:a:0',...encoding],120000,{signal});
    }
    if(signal.aborted)throw new Error('Cancelado');
    update(job,{progress:95,message:'Comprobando archivo MP4'});
    const verified=await verifyRenderedMp4Integrity(output,Math.max(1,voice.durationSec-.75));
    if(signal.aborted)throw new Error('Cancelado');
    if(!verified.ok||!verified.hasFastStart)throw new Error('No se pudo verificar el MP4 generado');
    update(job,{status:'completed',progress:100,message:'Vídeo listo para revisar',durationSec:verified.durationSec});
  }catch(e){
    update(job,{status:signal.aborted?'cancelled':'failed',message:signal.aborted?'Trabajo cancelado o tiempo agotado':'No se pudo producir el vídeo',error:signal.aborted?'Cancelado o tiempo agotado':e instanceof Error&&/^(La locución|No se pudieron|No se pudo verificar|Imagen no válida|Clip no válido|Clip caducado)/.test(e.message)?e.message:'No se pudo generar el MP4. Comprueba los motores de voz y FFmpeg.'});
    await fs.rm(job.dir,{recursive:true,force:true}).catch(()=>{});
  }finally{clearTimeout(deadline);}
}
