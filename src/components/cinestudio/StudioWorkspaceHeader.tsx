import React, { useState } from 'react';
import { AlertTriangle, Check, ChevronDown, Film, Plus, Share2, Sliders, Trash2 } from 'lucide-react';
import type { CineStudioProject } from '../../../shared/cineStudioTypes';
import { buildNarrativeArcPlan, evaluateExportReadiness, filterVerifiedCandidates } from '../../../shared/cineStudioEditorialAudit';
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
  return <header className="rtv-studio-header">
    <div className="rtv-studio-title">
      <div className="rtv-studio-brand"><Film size={26}/></div>
      <div className="min-w-0 flex-1"><h2 className="font-display text-2xl sm:text-4xl font-semibold">Creator Studio</h2><p className="text-sm text-[var(--text-secondary)] mt-1">Montaje vertical · Revisión de tomas · Exportación MP4</p></div>
    </div>
    {projects.length>0&&<div className="rtv-studio-project">
      <label className="min-w-0 flex-1 text-sm font-medium">Proyecto activo<select value={project?.id||''} onChange={e=>{setConfirmId(null);if(e.target.value)onProject(e.target.value);}} className="block w-full min-h-12 mt-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-[var(--text-primary)]"><option value="" disabled>Selecciona un proyecto</option>{projects.map(p=><option key={p.id} value={p.id}>{p.title} · {p.partCount} partes</option>)}</select></label>
      {project&&<button type="button" aria-label="Eliminar proyecto" className="rtv-studio-tool" onClick={()=>setConfirmId(project.id)}><Trash2 size={20}/></button>}
    </div>}
    {target&&<div role="alert" className="rtv-studio-confirm"><AlertTriangle size={22}/><div className="flex-1"><strong>¿Eliminar {target.title}?</strong><p className="text-sm">Se eliminará este proyecto. Esta acción no se puede deshacer desde esta pantalla.</p><div className="flex flex-wrap gap-2 mt-3"><button type="button" className="rtv-studio-tool px-4" onClick={()=>setConfirmId(null)}>Cancelar</button><button type="button" className="min-h-11 px-4 rounded-xl bg-rose-700 text-white font-semibold" onClick={()=>{onDelete(target.id);setConfirmId(null);}}>Eliminar</button></div></div></div>}
    <nav className="rtv-studio-workflow" aria-label="Flujo de edición">
      {steps.map(({id,icon:Icon,title,description},i)=><button type="button" key={id} aria-current={step===id?'step':undefined} disabled={id!=='create'&&!project} onClick={()=>onStep(id)}><span className="rtv-studio-step-icon"><Icon size={20}/></span><span className="min-w-0"><strong>{i+1}. {title}</strong><small>{description}</small></span></button>)}
    </nav>
    {project&&dirty&&<p role="status" className="text-sm text-amber-300">Hay cambios sin renderizar. Revisa y exporta la versión actual antes de compartir.</p>}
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
