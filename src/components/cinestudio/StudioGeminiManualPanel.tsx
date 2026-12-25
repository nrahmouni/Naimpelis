import React,{useState} from 'react';
import {Copy,ExternalLink} from 'lucide-react';
import type {CineStudioProject} from '../../../shared/cineStudioTypes';
import {buildGeminiManualPrompt,importGeminiManualResponse} from '../../../shared/studioGeminiManual';

export function StudioGeminiManualPanel({project,onSaved}:{project:CineStudioProject;onSaved:()=>Promise<unknown>}){
 const [raw,setRaw]=useState('');
 const [status,setStatus]=useState('');
 const [busy,setBusy]=useState(false);
 const [showPrompt,setShowPrompt]=useState(false);
 const prompt=buildGeminiManualPrompt(project);
 const copy=async()=>{try{await navigator.clipboard.writeText(prompt);setStatus('Prompt copiado. Pégalo en Gemini.');}catch{setShowPrompt(true);setStatus('Selecciona el prompt y cópialo manualmente.');}};
 const apply=async()=>{
  setBusy(true);setStatus('');
  try{
   const result=importGeminiManualResponse(project,raw);
   const res=await fetch('/api/cinestudio/projects/'+encodeURIComponent(project.id),{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({scenes:result.scenes,narrationEnabled:true,...(project.viralAudioMode==='original_only'?{viralAudioMode:'guided_narration'}:{})})});
   if(!res.ok)throw new Error('No se pudo guardar el guion. HTTP '+res.status);
   const json=await res.json();
   if(!json.project)throw new Error('El servidor no confirmó el proyecto.');
   await onSaved();setRaw('');setStatus(result.imported+' narraciones importadas. '+result.pending+' tomas siguen pendientes. Revisa las voces y el montaje.');
  }catch(e){setStatus(e instanceof Error?e.message:'No se pudo importar el guion.');}finally{setBusy(false);}
 };
 return <details className="rounded-2xl bg-[#101018] border border-white/10 p-4 space-y-3">
  <summary className="font-semibold cursor-pointer text-white">Gemini · Importar guion desde el navegador</summary>
  <p className="text-sm text-zinc-300">Usa tu navegador privado de Gemini. No se envían automáticamente datos ni credenciales. Copia el prompt, revisa el resultado y pega su JSON. Las tomas y tiempos originales se conservan.</p>
  <div className="flex flex-wrap gap-2">
   <button type="button" onClick={()=>void copy()} className="min-h-11 rounded-xl bg-violet-600 px-4 font-semibold text-white inline-flex items-center gap-2"><Copy size={16}/> Copiar prompt</button>
   <a href="https://127.0.0.1:3101" target="_blank" rel="noopener noreferrer" className="min-h-11 rounded-xl bg-white/10 px-4 text-white inline-flex items-center gap-2"><ExternalLink size={16}/> Abrir navegador privado</a>
   <button type="button" onClick={()=>setShowPrompt(!showPrompt)} className="min-h-11 rounded-xl bg-white/5 px-3 text-zinc-300">{showPrompt?'Ocultar prompt':'Ver prompt'}</button>
  </div>
  <p className="text-xs text-zinc-400">El acceso privado requiere el túnel SSH de Termius en este dispositivo.</p>
  {showPrompt&&<textarea readOnly value={prompt} className="w-full min-h-36 bg-black/40 rounded-xl p-3 text-xs text-zinc-200"/>}
  <label className="block text-sm text-zinc-300">Respuesta JSON de Gemini<textarea value={raw} onChange={e=>setRaw(e.target.value)} maxLength={64000} rows={5} placeholder="Pega aquí la respuesta completa" className="block w-full mt-2 rounded-xl bg-black/40 border border-white/10 p-3 text-sm text-white"/></label>
  <button type="button" disabled={busy||!raw.trim()} onClick={()=>void apply()} className="min-h-11 rounded-xl bg-violet-600 disabled:opacity-40 px-4 font-semibold text-white">{busy?'Guardando guion y voces…':'Validar e importar guion'}</button>
  {status&&<p role="status" className="text-sm text-zinc-200">{status}</p>}
 </details>;
}
