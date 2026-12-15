import React, { useState } from 'react';
import { AlertTriangle, Check, ChevronDown, Plus, Share2, Sliders, Trash2 } from 'lucide-react';
import type { CineStudioProject } from '../../../shared/cineStudioTypes';
import { buildNarrativeArcPlan, evaluateExportReadiness, filterVerifiedCandidates } from '../../../shared/cineStudioEditorialAudit';
import { RiffanSubBrandLockup } from '../ui/RiffanIcons';
export type StudioStep = 'create' | 'parts' | 'edit';
interface Props {
  projects: CineStudioProject[];
  project: CineStudioProject | null;
  step: StudioStep;
  onStep: (step: StudioStep) => void;
  onProject: (id: string) => void;
  onDelete: (id: string) => void;
  dirty: boolean;
}
const steps = [
  {id:'create',icon:Plus,title:'Crear',description:'Elegir material y estilo'},
  {id:'parts',icon:Share2,title:'Revisar',description:'Previsualizar y exportar'},
  {id:'edit',icon:Sliders,title:'Editar',description:'Ajustar audio y tomas'},
] as const;
const clock=(value:number)=>{const sec=Math.max(0,Math.floor(value));return Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0');};

export function StudioWorkspaceHeader({projects,project,step,onStep,onProject,onDelete,dirty}:Props) {
  const [confirmId,setConfirmId]=useState<string|null>(null);
  const target=projects.find(p=>p.id===confirmId);
  return <header className="rtv-studio-header rounded-2xl bg-[#101018] p-4 sm:p-5 space-y-4">
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
      <div className="min-w-0 space-y-1.5">
        <RiffanSubBrandLockup brand="cinestudio" size="md" />
        <p className="text-sm text-[#B8BCCB]">Montaje vertical · Revisión de tomas · Exportación MP4</p>
      </div>
      {projects.length>0&&<div className="flex items-end gap-2 sm:min-w-[280px]">
        <label className="min-w-0 flex-1 text-xs font-medium text-[#A4A8B8]">Proyecto activo<select value={project?.id||''} onChange={e=>{setConfirmId(null);if(e.target.value)onProject(e.target.value);}} className="block w-full min-h-11 mt-1 rounded-xl bg-[#181824] px-3 text-sm text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white/80"><option value="" disabled>Selecciona un proyecto</option>{projects.map(p=><option key={p.id} value={p.id}>{p.title} · {p.partCount} partes</option>)}</select></label>
        {project&&<button type="button" aria-label="Eliminar proyecto" className="min-w-11 min-h-11 rounded-xl bg-[#181824] hover:bg-rose-500/20 text-zinc-300 hover:text-rose-300 inline-flex items-center justify-center cursor-pointer transition-colors" onClick={()=>setConfirmId(project.id)}><Trash2 size={18}/></button>}
      </div>}
    </div>
    {target&&<div role="alert" className="rtv-studio-confirm rounded-xl bg-[#1C1218] p-3.5 flex items-start gap-3"><AlertTriangle size={20} className="text-rose-400 shrink-0 mt-0.5"/><div className="flex-1"><strong className="text-sm text-white">¿Eliminar {target.title}?</strong><p className="text-xs text-zinc-300 mt-0.5">Se eliminará este proyecto. Esta acción no se puede deshacer desde esta pantalla.</p><div className="flex flex-wrap gap-2 mt-3"><button type="button" className="min-h-10 px-4 rounded-xl bg-[#222230] hover:bg-[#2A2A3B] text-xs font-semibold text-white cursor-pointer" onClick={()=>setConfirmId(null)}>Cancelar</button><button type="button" className="min-h-10 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs text-white font-semibold cursor-pointer" onClick={()=>{onDelete(target.id);setConfirmId(null);}}>Eliminar</button></div></div></div>}
    <nav className="rtv-studio-workflow" aria-label="Flujo de edición">
      {steps.map(({id,icon:Icon,title,description},i)=><button type="button" key={id} aria-current={step===id?'step':undefined} disabled={id!=='create'&&!project} onClick={()=>onStep(id)}><span className="rtv-studio-step-icon"><Icon size={18}/></span><span className="min-w-0"><strong>{i+1}. {title}</strong><small>{description}</small></span></button>)}
    </nav>
    {project&&project.status!=='analyzing'&&project.aiEngineMeta?.fallbackUsed&&project.aiEngineMeta.fallbackReason&&<p role="status" className="rounded-xl bg-amber-500/10 p-3 text-sm text-amber-200">{project.aiEngineMeta.fallbackReason}</p>}
    {project&&dirty&&<p role="status" className="text-xs font-medium text-amber-300">Hay cambios sin renderizar. Revisa y exporta la versión actual antes de compartir.</p>}
  </header>;
}
export function StudioEditorialReview({project,dirty}:{project:CineStudioProject;dirty:boolean}) {
  const gate=evaluateExportReadiness(project,{hasUnrenderedChanges:dirty});
  const candidates=React.useMemo(()=>filterVerifiedCandidates(project.candidatePool||[]),[project.candidatePool]);
  const count=Math.min(5,Math.max(2,project.partCount,candidates.length>=4?4:candidates.length),candidates.length);
  const beats=React.useMemo(()=>{try{return count>=2?buildNarrativeArcPlan(candidates,count):[];}catch{return[];}},[candidates,count]);
  return <details className="rtv-studio-review">
    <summary><div className="flex items-center gap-3 min-w-0">{gate.readyForExport?<Check className="text-emerald-400 shrink-0" size={22}/>:<AlertTriangle className="text-amber-400 shrink-0" size={22}/>}<div><strong>Revisión editorial</strong><p className="text-xs text-[var(--text-secondary)]">{gate.readyForExport?'Comprobaciones técnicas superadas':'Hay comprobaciones pendientes'}</p></div></div><span className="ml-auto font-semibold tabular-nums">{gate.scorePct}%</span><ChevronDown size={20}/></summary>
    <div className="rtv-studio-review-body">
      <p className="text-sm text-[var(--text-secondary)]">{project.editorialEvidence?'Montaje basado en muestras reales. Verifica los cortes y el audio antes de publicar.':'Proyecto del editor clásico. Crea un proyecto nuevo para utilizar el análisis de tomas verificadas.'}</p>
      {project.analysis&&<p className="text-sm">{project.analysis.visualSamplesAnalyzed} fotogramas · {project.analysis.extractedSubtitleCuesCount} líneas de subtítulos · {project.analysis.strategyUsed==='heuristic_scene_detect'?'Análisis local':'Análisis multimodal'}</p>}
      <div className="rtv-studio-checks">{gate.checks.map(check=><article key={check.id} data-status={check.status}><strong>{check.label}</strong><span>{check.detail}</span></article>)}</div>
      {beats.length>0&&<section><h3 className="font-semibold mb-3">Arco narrativo · {candidates.length} tomas válidas</h3><div className="rtv-studio-beats">{beats.map(beat=><article key={beat.candidate.id}><strong>{beat.roleLabel}</strong><span>{clock(beat.candidate.startSec)} · {Math.round(beat.intensityScore*100)}%</span></article>)}</div></section>}
    </div>
  </details>;
}
