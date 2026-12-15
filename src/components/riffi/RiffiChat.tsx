import React,{useEffect,useRef,useState} from 'react';
import {Send,X,MessageCircle,Trash2,Play,LoaderCircle} from 'lucide-react';
import type {AppLanguage,CatalogMovie,LiveScoreMatch} from '../../types';
import {pickLang} from '../../utils/i18n';
import {studioFetch} from '../../utils/studioApi';
import {useBackInterceptor} from '../../lib/backInterceptor';

type Message={role:'user'|'assistant';text:string;movie?:CatalogMovie;local?:boolean};
type Props={open:boolean;lang:AppLanguage;movies:CatalogMovie[];matches:LiveScoreMatch[];onClose:()=>void;onVoice:(text:string)=>void;onMovie:(movie:CatalogMovie)=>void};
export function RiffiChat({open,lang,movies,matches,onClose,onVoice,onMovie}:Props){
  const t=(es:string,ca:string,en:string)=>pickLang(lang,{es,ca,en});
  const [viewport,setViewport]=useState({height:0,bottom:0});
  const [messages,setMessages]=useState<Message[]>([]),[draft,setDraft]=useState(''),[pending,setPending]=useState(false);
  const request=useRef<AbortController|null>(null),busy=useRef(false),list=useRef<HTMLDivElement>(null),input=useRef<HTMLInputElement>(null);
  const callbacks=useRef({onVoice,onClose});callbacks.current={onVoice,onClose};
  useBackInterceptor(open,'riffi-chat',()=>callbacks.current.onClose(),{priority:75});
  useEffect(()=>{
    if(!open){request.current?.abort();request.current=null;busy.current=false;setPending(false);return;}
    const vv=window.visualViewport;
    const update=()=>setViewport({height:vv?.height||window.innerHeight,bottom:Math.max(0,window.innerHeight-(vv?.height||window.innerHeight)-(vv?.offsetTop||0))});
    update();vv?.addEventListener('resize',update);vv?.addEventListener('scroll',update);window.addEventListener('resize',update);
    input.current?.focus({preventScroll:true});
    const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();callbacks.current.onClose();}};
    document.addEventListener('keydown',key);return()=>{document.removeEventListener('keydown',key);vv?.removeEventListener('resize',update);vv?.removeEventListener('scroll',update);window.removeEventListener('resize',update);};
  },[open]);
  useEffect(()=>()=>request.current?.abort(),[]);
  useEffect(()=>{if(open&&list.current)list.current.scrollTop=list.current.scrollHeight;},[messages,pending,open]);
  const localReply=(question:string):Message=>{
    const q=question.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
    const result=(text:string,movie?:CatalogMovie):Message=>({role:'assistant',text,movie,local:true});
    if(/partido|futbol|match|football|futbol|partit|score/.test(q)){
      const live=matches.filter(m=>m.isLive).slice(0,4);
      return result(live.length?t('Espabila. Estos están en directo: ','Espavila. En directe: ','Wake up. Live now: ')+live.map(m=>m.homeTeam+' '+m.homeScore+'–'+m.awayScore+' '+m.awayTeam).join('; '):t('Ahora mismo no veo partidos en directo en la app.','Ara no veig partits en directe.','I cannot see any live matches in the app right now.'));
    }
    if(/peli|cine|movie|film|recom|terror|accion|comedia|horror|action|comedy/.test(q)){
      const pool=movies.filter(m=>m.mediaType!=='tv'&&m.title);
      const genre=q.includes('terror')||q.includes('horror')?/terror|horror/i:q.includes('accion')||q.includes('action')?/acci|action/i:q.includes('comedia')||q.includes('comedy')?/comed/i:null;
      const candidates=genre?pool.filter(m=>(m.genres||[]).some(g=>genre.test(g))):pool;
      const last=[...messages].reverse().find(m=>m.movie)?.movie?.id;
      const movie=candidates.find(m=>m.id!==last)||candidates[0];
      if(movie)return result(t('Mira esta y deja de dar vueltas: ','Mira aquesta i deixa de donar voltes: ','Watch this and stop scrolling: ')+movie.title+'.',movie);
      return result(t('No encuentro una película de ese estilo en el catálogo cargado.','No trobo cap pel·lícula així al catàleg carregat.','I cannot find that kind of movie in the loaded catalog.'));
    }
    if(/riffina|novia|girlfriend|parella/.test(q))return result(t('Riffina está ocupada. Y no, no te voy a contar toda mi vida privada.','La Riffina està ocupada. No et penso explicar la meva vida privada.','Riffina is busy. No, I will not tell you my entire private life.'));
    if(/^(hola|hey|hello|hi|ei|bon dia|buenas)\b/.test(q))return result(t('¿Qué quieres, humano? Habla claro.','Què vols, humà? Parla clar.','What do you want, human? Speak up.'));
    if(/quien eres|qui ets|who are you|tu nombre/.test(q))return result(t('Soy Riffi. Ocho tentáculos, cero paciencia y dueño autoproclamado de RiffanTV.','Soc Riffi. Vuit tentacles i zero paciència.','I am Riffi. Eight tentacles, zero patience.'));
    return result(t('Mi conexión con la IA no responde. Puedo hablarte de las películas cargadas, los partidos en directo o de Riffina.','La connexió amb la IA no respon. Puc parlar de pel·lícules, partits o la Riffina.','My AI connection is unavailable. I can talk about loaded movies, live matches or Riffina.'));
  };
  const send=async(value:string)=>{
    const text=value.trim().slice(0,500);if(!text||busy.current||!open)return;
    const history:Message[]=[...messages,{role:'user' as const,text}].slice(-30);
    setMessages(history);setDraft('');setPending(true);busy.current=true;
    const ctrl=new AbortController();request.current=ctrl;
    const timeout=window.setTimeout(()=>ctrl.abort(),22000);
    let response:Message;
    try{
      const data=await studioFetch<{reply?:string;engineMode?:string}>('/api/ai/chat',{method:'POST',signal:ctrl.signal,body:JSON.stringify({
        persona:'riffi',lang,model:'gemini-3.1-flash-lite',grounding:'none',
        messages:history.slice(-12).map(m=>({role:m.role,text:m.text})),
        riffiContext:JSON.stringify({movies:movies.filter(m=>m.mediaType!=='tv').slice(0,24).map(m=>({title:m.title,year:m.year,genres:m.genres})),live:matches.filter(m=>m.isLive).slice(0,6).map(m=>({home:m.homeTeam,away:m.awayTeam,score:m.homeScore+'–'+m.awayScore}))})
      })});
      const reply=String(data.reply||'').trim();
      response=data.engineMode==='gemini'&&reply?{role:'assistant',text:reply.slice(0,1800)}:localReply(text);
    }catch{response=localReply(text);}
    finally{window.clearTimeout(timeout);}
    if(request.current!==ctrl)return;
    request.current=null;busy.current=false;setPending(false);
    setMessages(old=>[...old,response].slice(-30));callbacks.current.onVoice(response.text);
  };
  if(!open)return null;
  return <section className="riffi-chat" style={{"--riffi-vh":viewport.height?viewport.height+"px":"100dvh","--riffi-keyboard":viewport.bottom+"px"} as React.CSSProperties} role="dialog" aria-label={t('Chat con Riffi','Xat amb Riffi','Chat with Riffi')}>
    <header><span className="riffi-chat-mark"><MessageCircle size={20}/></span><div><strong>RIFFI</strong><small>{t('Habla, humano.','Parla, humà.','Speak, human.')}</small></div><button type="button" disabled={pending} onClick={()=>setMessages([])} aria-label={t('Borrar conversación','Esborrar conversa','Clear conversation')}><Trash2 size={17}/></button><button type="button" onClick={onClose} aria-label={t('Cerrar chat','Tancar xat','Close chat')}><X size={21}/></button></header>
    <div ref={list} className="riffi-chat-history" role="log" aria-live="polite">
      {!messages.length&&<div className="riffi-chat-welcome"><strong>{t('¿Qué quieres?','Què vols?','What do you want?')}</strong><p>{t('Pregúntame lo que quieras. No prometo ser simpático.','Pregunta’m el que vulguis. No prometo ser simpàtic.','Ask me anything. No promises I will be nice.')}</p><div>{[t('Recomiéndame una peli','Recomana’m una pel·li','Recommend a movie'),t('¿Hay partido?','Hi ha partit?','Any matches?'),t('¿Cómo está Riffina?','Com està la Riffina?','How is Riffina?')].map(q=><button type="button" key={q} onClick={()=>void send(q)}>{q}</button>)}</div></div>}
      {messages.map((m,i)=><div key={i} className={'riffi-chat-message '+m.role}><span>{m.role==='assistant'?'Riffi':t('Tú','Tu','You')}</span><p>{m.text}</p>{m.local&&<small>{t('Modo local','Mode local','Local mode')}</small>}{m.movie&&<button type="button" className="riffi-chat-movie" onClick={()=>onMovie(m.movie!)}><Play size={15}/>{m.movie.title}</button>}</div>)}
      {pending&&<div className="riffi-chat-thinking"><LoaderCircle size={16}/>{t('Riffi está pensando…','Riffi està pensant…','Riffi is thinking…')}</div>}
    </div>
    <form onSubmit={e=>{e.preventDefault();void send(draft);}}><input ref={input} value={draft} maxLength={500} onChange={e=>setDraft(e.target.value)} aria-label={t('Mensaje','Missatge','Message')} placeholder={t('Escríbele a Riffi…','Escriu a Riffi…','Message Riffi…')}/><button type="submit" disabled={pending||!draft.trim()} aria-label={t('Enviar','Enviar','Send')}><Send size={19}/></button></form>
  </section>;
}
