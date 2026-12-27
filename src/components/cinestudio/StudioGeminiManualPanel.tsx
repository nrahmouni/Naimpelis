import React,{useState} from 'react';
import {Copy,ExternalLink} from 'lucide-react';
import type {CineStudioProject} from '../../../shared/cineStudioTypes';
import {buildGeminiManualPrompt,importGeminiManualResponse} from '../../../shared/studioGeminiManual';
import {useCineStudioLang} from './cineStudioLangContext';

export function StudioGeminiManualPanel({project,onSaved}:{project:CineStudioProject;onSaved:()=>Promise<unknown>}){
 const {t}=useCineStudioLang();
 const [raw,setRaw]=useState('');
 const [status,setStatus]=useState('');
 const [busy,setBusy]=useState(false);
 const [showPrompt,setShowPrompt]=useState(false);
 const prompt=buildGeminiManualPrompt(project);
 const copy=async()=>{try{await navigator.clipboard.writeText(prompt);setStatus(t('Prompt copiado. Pégalo en Gemini.','Prompt copied. Paste it into Gemini.'));}catch{setShowPrompt(true);setStatus(t('Selecciona el prompt y cópialo manualmente.','Select the prompt and copy it manually.'));}};
 const apply=async()=>{
  setBusy(true);setStatus('');
  try{
   const result=importGeminiManualResponse(project,raw);
   const res=await fetch('/api/cinestudio/projects/'+encodeURIComponent(project.id),{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({scenes:result.scenes,narrationEnabled:true,...(project.viralAudioMode==='original_only'?{viralAudioMode:'guided_narration'}:{})})});
   if(!res.ok)throw new Error(t('No se pudo guardar el guion. HTTP ','Could not save the script. HTTP ')+res.status);
   const json=await res.json();
   if(!json.project)throw new Error(t('El servidor no confirmó el proyecto.','The server did not confirm the project.'));
   await onSaved();setRaw('');setStatus(t(result.imported+' narraciones importadas. '+result.pending+' tomas siguen pendientes. Revisa las voces y el montaje.',result.imported+' narrations imported. '+result.pending+' shots are still pending. Review voices and edit.'));
  }catch(e){setStatus(e instanceof Error?e.message:t('No se pudo importar el guion.','Could not import the script.'));}finally{setBusy(false);}
 };
 return <details className="rounded-2xl bg-[#101018] border border-white/10 p-4 space-y-3">
  <summary className="font-semibold cursor-pointer text-white">{t('Gemini · Importar guion desde el navegador','Gemini · Import script from browser')}</summary>
  <p className="text-sm text-zinc-300">{t('Usa tu navegador privado de Gemini. No se envían automáticamente datos ni credenciales. Copia el prompt, revisa el resultado y pega su JSON. Las tomas y tiempos originales se conservan.','Use your private Gemini browser. No data or credentials are sent automatically. Copy the prompt, review the result, and paste its JSON. Original shots and timings are preserved.')}</p>
  <div className="flex flex-wrap gap-2">
   <button type="button" onClick={()=>void copy()} className="min-h-11 rounded-xl bg-violet-600 px-4 font-semibold text-white inline-flex items-center gap-2"><Copy size={16}/> {t('Copiar prompt','Copy prompt')}</button>
   <a href="https://127.0.0.1:3101" target="_blank" rel="noopener noreferrer" className="min-h-11 rounded-xl bg-white/10 px-4 text-white inline-flex items-center gap-2"><ExternalLink size={16}/> {t('Abrir navegador privado','Open private browser')}</a>
   <button type="button" onClick={()=>setShowPrompt(!showPrompt)} className="min-h-11 rounded-xl bg-white/5 px-3 text-zinc-300">{showPrompt?t('Ocultar prompt','Hide prompt'):t('Ver prompt','View prompt')}</button>
  </div>
  <p className="text-xs text-zinc-400">{t('El acceso privado requiere el túnel SSH de Termius en este dispositivo.','Private access requires the Termius SSH tunnel on this device.')}</p>
  {showPrompt&&<textarea readOnly value={prompt} className="w-full min-h-36 bg-black/40 rounded-xl p-3 text-xs text-zinc-200"/>}
  <label className="block text-sm text-zinc-300">{t('Respuesta JSON de Gemini','Gemini JSON response')}<textarea value={raw} onChange={e=>setRaw(e.target.value)} maxLength={64000} rows={5} placeholder={t('Pega aquí la respuesta completa','Paste the full response here')} className="block w-full mt-2 rounded-xl bg-black/40 border border-white/10 p-3 text-sm text-white"/></label>
  <button type="button" disabled={busy||!raw.trim()} onClick={()=>void apply()} className="min-h-11 rounded-xl bg-violet-600 disabled:opacity-40 px-4 font-semibold text-white">{busy?t('Guardando guion y voces…','Saving script and voices…'):t('Validar e importar guion','Validate & import script')}</button>
  {status&&<p role="status" className="text-sm text-zinc-200">{status}</p>}
 </details>;
}
