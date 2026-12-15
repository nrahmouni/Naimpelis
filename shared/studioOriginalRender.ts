import type {StudioBriefLanguage,StudioBriefDuration} from './studioOriginalBrief';
import {parseOriginalImages,type OriginalImage} from './studioOriginalVisuals';

import {parseOriginalClips,type OriginalClip} from './studioOriginalClips';

export type OriginalRenderInput={title:string;narration:string;language:StudioBriefLanguage;duration:StudioBriefDuration;resolution:'preview'|'full';theme:'obsidian'|'amber'|'ocean';rightsConfirmed:true;images?:OriginalImage[];clips?:OriginalClip[];autoSelect?:boolean};
export type OriginalRenderStatus={id:string;status:'queued'|'voice'|'rendering'|'completed'|'failed'|'cancelled';progress:number;message:string;durationSec?:number;width?:number;height?:number;error?:string};

export function parseOriginalRenderInput(input:unknown):OriginalRenderInput|null{
  if(!input||typeof input!=='object')return null;
  const p=input as Record<string,unknown>;
  const title=typeof p.title==='string'?p.title.trim():'';
  const narration=typeof p.narration==='string'?p.narration.replace(/\s+/g,' ').trim():'';
  if(!title||title.length>100||narration.length<20||narration.length>1800||narration.split(/\s+/).length>230||p.rightsConfirmed!==true)return null;
  if(p.language!=='es'&&p.language!=='ca'&&p.language!=='en')return null;
  if(p.duration!==30&&p.duration!==60&&p.duration!==90)return null;
  if(p.resolution!=='preview'&&p.resolution!=='full')return null;
  if(p.theme!=='obsidian'&&p.theme!=='amber'&&p.theme!=='ocean')return null;
  if(p.autoSelect!==undefined&&typeof p.autoSelect!=='boolean')return null;
  const images=parseOriginalImages(p.images),clips=parseOriginalClips(p.clips);if(!images||!clips||images.length+clips.length>6)return null;
  return {title,narration,language:p.language,duration:p.duration,resolution:p.resolution,theme:p.theme,rightsConfirmed:true,images,clips,autoSelect:p.autoSelect===true};
}
export function originalDimensions(resolution:OriginalRenderInput['resolution']){
  return resolution==='full'?{width:1080,height:1920}:{width:540,height:960};
}
export function originalVoice(language:StudioBriefLanguage){
  return language==='ca'?'ca-ES-EnricNeural':language==='en'?'en-US-AndrewNeural':'es-ES-AlvaroNeural';
}
export const ORIGINAL_THEMES={
  obsidian:{background:'0x100d19',accent:'0xb09aff',panel:'0x21182e'},
  amber:{background:'0x17100b',accent:'0xf5c17a',panel:'0x302018'},
  ocean:{background:'0x081820',accent:'0x70ded0',panel:'0x102e39'},
} as const;
