export type StudioBriefLanguage='es'|'ca'|'en';
export type StudioBriefFormat='review'|'curiosity'|'recommendation'|'story';
export const STUDIO_BRIEF_DURATIONS=[30,60,90] as const;
export type StudioBriefDuration=typeof STUDIO_BRIEF_DURATIONS[number];

export function studioBriefTimeline(duration:StudioBriefDuration){
  const cuts=[0,3,Math.round(duration*.22),Math.round(duration*.67),duration-5,duration];
  const roles=['hook','context','development','payoff','close'] as const;
  return roles.map((role,i)=>({role,start:cuts[i],end:cuts[i+1]}));
}

export function buildStudioBriefTemplate(topic:string,format:StudioBriefFormat,duration:StudioBriefDuration,lang:StudioBriefLanguage):string{
  const labels={
    es:{title:'Tema',format:'Formato',words:'Palabras orientativas',beats:['Gancho','Contexto','Desarrollo','Revelación','Cierre'],cues:['[Una pregunta o afirmación concreta]','[Explica por qué importa]','[Aporta información propia o verificada]','[Entrega la respuesta o conclusión]','[Invita a comentar de forma natural]'],assets:'Recursos propios o licenciados:',caption:'Descripción:',tags:'Hashtags pertinentes:',verify:'Fuentes y datos por verificar:'},
    ca:{title:'Tema',format:'Format',words:'Paraules orientatives',beats:['Ganxo','Context','Desenvolupament','Revelació','Tancament'],cues:['[Una pregunta o afirmació concreta]','[Explica per què importa]','[Aporta informació pròpia o verificada]','[Dona la resposta o conclusió]','[Convida a comentar de manera natural]'],assets:'Recursos propis o llicenciats:',caption:'Descripció:',tags:'Etiquetes pertinents:',verify:'Fonts i dades per verificar:'},
    en:{title:'Topic',format:'Format',words:'Approximate word count',beats:['Hook','Context','Development','Payoff','Close'],cues:['[A specific question or statement]','[Explain why it matters]','[Add original or verified information]','[Deliver the answer or conclusion]','[Invite a natural response]'],assets:'Owned or licensed assets:',caption:'Caption:',tags:'Relevant hashtags:',verify:'Sources and facts to verify:'}
  }[lang];
  const formatLabels={es:{review:'Crítica',curiosity:'Curiosidades',recommendation:'Recomendación',story:'Historia original'},ca:{review:'Crítica',curiosity:'Curiositats',recommendation:'Recomanació',story:'Història original'},en:{review:'Review',curiosity:'Curiosity',recommendation:'Recommendation',story:'Original story'}};
  return [labels.title+': '+topic.trim(),labels.format+': '+formatLabels[lang][format],labels.words+': '+Math.round(duration*2.15),'',...studioBriefTimeline(duration).flatMap((b,i)=>[`${b.start}–${b.end} s · ${labels.beats[i]}`,labels.cues[i],'']),labels.assets,'',labels.verify,'',labels.caption,'',labels.tags].join('\n');
}

export type StudioBriefInput={topic:string;format:StudioBriefFormat;duration:StudioBriefDuration;language:StudioBriefLanguage};
export type StudioBriefResult={engineMode:'gemini'|'ollama'|'template';draft:string;narration:string;reason?:string;model?:string};
export function parseStudioBriefInput(raw:unknown):StudioBriefInput|null{
  if(!raw||typeof raw!=='object')return null;
  const p=raw as Record<string,unknown>,topic=typeof p.topic==='string'?p.topic.trim():'';
  if(!topic||topic.length>700||!['review','curiosity','recommendation','story'].includes(String(p.format))||!STUDIO_BRIEF_DURATIONS.includes(p.duration as StudioBriefDuration)||!['es','ca','en'].includes(String(p.language)))return null;
  return {topic,format:p.format as StudioBriefFormat,duration:p.duration as StudioBriefDuration,language:p.language as StudioBriefLanguage};
}
export function parseGeneratedStudioBrief(raw:unknown):{draft:string;narration:string}|null{
  if(typeof raw!=='string'||raw.length>16000)return null;
  const draft=raw.trim();
  const narration=draft.match(/\[LOCUCION\]([\s\S]*?)\[\/LOCUCION\]/i)?.[1]?.trim()||'';
  if(narration.length<20||narration.length>1800||narration.split(/\s+/).length>230)return null;
  return {draft,narration};
}
export function localStudioBrief(input:StudioBriefInput,reason:string):StudioBriefResult{
  return {engineMode:'template',draft:buildStudioBriefTemplate(input.topic,input.format,input.duration,input.language),narration:'',reason};
}
