import React,{useEffect,useState} from 'react';
import { Database, ChevronLeft, ChevronRight } from 'lucide-react';
import type { AppLanguage } from '../../types';
import { pickLang } from '../../utils/i18n';
import type { ClipboxSourceAuditPage, ClipboxInventoryResponse } from './clipboxTypes';

export function ClipboxSourceAuditPanel({lang,inventory}:{lang:AppLanguage;inventory:ClipboxInventoryResponse|null}) {
  const [page,setPage]=useState(1);
  const [kind,setKind]=useState('all');
  const [data,setData]=useState<ClipboxSourceAuditPage|null>(null);
  const [error,setError]=useState(false);
  const [open,setOpen]=useState(false);
  const t=(es:string,ca:string,en:string)=>pickLang(lang,{es,ca,en});
  useEffect(()=>{
    const controller=new AbortController();
    setError(false);setData(null);
    fetch('/api/clipbox/source-audit?'+new URLSearchParams({page:String(page),kind}),{signal:controller.signal})
      .then(async r=>{if(!r.ok)throw Error('inventory');const value=await r.json();if(!controller.signal.aborted)setData(value);})
      .catch(()=>{if(!controller.signal.aborted)setError(true);});
    return()=>controller.abort();
  },[open,page,kind]);
  const audit=inventory?.sourceAudit||data?.sourceAudit;
  const labels:Record<string,string>={all:t('Todas','Totes','All'),https:'HTTPS',http:'HTTP',mp4_path:'MP4',hls_reference:t('Referencia HLS','Referència HLS','HLS reference'),mp4_reference:t('Referencia MP4','Referència MP4','MP4 reference')};
  return <section className="rounded-2xl border border-white/10 bg-[var(--bg-surface)] p-4 space-y-3">
    <div className="flex items-center gap-3"><Database size={22} className="text-[var(--text-secondary)]"/><h2 className="text-lg font-semibold">{t('Inventario original ClipBox','Inventari original ClipBox','Original ClipBox inventory')}</h2></div>
    {audit&&<div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
      {[[audit.declaredUrls,t('Registros','Registres','Records')],[audit.uniqueUrlRows,t('URLs distintas','URLs diferents','Unique URLs')],[audit.hosts,'Hosts'],[audit.routePatterns,t('Patrones','Patrons','Patterns')]].map(([n,label])=><div key={String(label)} className="rounded-xl bg-[var(--bg-elevated)] p-3"><strong className="block text-xl tabular-nums">{n}</strong><span className="text-xs text-[var(--text-secondary)]">{label}</span></div>)}
    </div>}
    <p className="text-sm text-[var(--text-secondary)]">{t('Registro técnico de origen. No son enlaces de reproducción verificados. Las rutas privadas no se publican.','Registre tècnic d’origen. No són enllaços de reproducció verificats. Les rutes privades no es publiquen.','Technical source registry. Not verified playback links. Private routes are not published.')}</p>
    <p role="status" className="text-sm">{(inventory?.sourceStatus??data?.sourceStatus)==='mounted'?t('Archivo cargado en el servidor','Fitxer carregat al servidor','Source file mounted'):(inventory?.sourceStatus??data?.sourceStatus)==='invalid'?t('Archivo no válido','Fitxer no vàlid','Invalid source file'):(inventory||data)?t('Registro de auditoría disponible; archivo privado no montado','Registre d’auditoria disponible; fitxer privat no muntat','Audit registry available; private file not mounted'):error?t('No se pudo consultar el servidor','No s’ha pogut consultar el servidor','Could not reach server'):t('Consultando inventario…','Consultant inventari…','Checking inventory…')}</p>
    <button type="button" aria-expanded={open} onClick={()=>setOpen(v=>!v)} className="min-h-11 rounded-xl border border-white/15 px-4 text-sm font-medium">{open?t('Cerrar registros','Tancar registres','Close records'):t('Ver registros','Veure registres','View records')}</button>
    {open&&<div className="space-y-3">
      <select aria-label={t('Tipo de registro','Tipus de registre','Record type')} value={kind} onChange={e=>{setKind(e.target.value);setPage(1);}} className="w-full min-h-11 rounded-xl bg-[var(--bg-elevated)] px-3">{Object.entries(labels).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select>
      {error?<p role="alert">{t('No se pudo cargar el registro','No s’ha pogut carregar el registre','Unable to load registry')}</p>:!data?<p role="status">{t('Cargando…','Carregant…','Loading…')}</p>:<>
        <div className="overflow-auto"><table className="w-full text-left text-sm"><thead><tr className="text-[var(--text-secondary)]"><th className="p-2">#</th><th className="p-2">ID</th><th className="p-2">{t('Tipo','Tipus','Type')}</th><th className="p-2">{t('Estado','Estat','Status')}</th></tr></thead><tbody>{data.rows.map(row=><tr key={row.row} className="border-t border-white/10"><td className="p-2">{row.row}</td><td className="p-2 font-mono">{row.id}</td><td className="p-2">{labels[row.kind]||row.kind}</td><td className="p-2 text-[var(--text-secondary)]">{t('Sin verificar','Sense verificar','Unverified')}</td></tr>)}</tbody></table></div>
        <div className="flex items-center justify-between"><button type="button" disabled={page<=1} onClick={()=>setPage(v=>v-1)} aria-label={t('Anterior','Anterior','Previous')} className="min-h-11 min-w-11 rounded-lg border border-white/10 disabled:opacity-40"><ChevronLeft className="mx-auto"/></button><span className="text-sm">{page} / {Math.max(1,Math.ceil(data.total/data.pageSize))}</span><button type="button" disabled={page*data.pageSize>=data.total} onClick={()=>setPage(v=>v+1)} aria-label={t('Siguiente','Següent','Next')} className="min-h-11 min-w-11 rounded-lg border border-white/10 disabled:opacity-40"><ChevronRight className="mx-auto"/></button></div>
      </>}
    </div>}
  </section>;
}
