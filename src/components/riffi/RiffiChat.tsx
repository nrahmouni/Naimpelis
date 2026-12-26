import React,{useEffect,useRef,useState} from 'react';
import {Send,X,MessageCircle,Trash2,Play,LoaderCircle,Mic,MicOff} from 'lucide-react';
import type {AppLanguage,CatalogMovie,LiveScoreMatch} from '../../types';
import {pickLang} from '../../utils/i18n';
import {studioFetch} from '../../utils/studioApi';
import {resolveSpeechLocale} from '../voice/voiceAudioHelpers';
import type {LifeState} from './riffiLife';
import {useBackInterceptor} from '../../lib/backInterceptor';

type Message={role:'user'|'assistant';text:string;movie?:CatalogMovie;local?:boolean};
type Recognition={lang:string;continuous:boolean;interimResults:boolean;onresult:((event:{results:ArrayLike<ArrayLike<{transcript:string}>>})=>void)|null;onerror:(()=>void)|null;onend:(()=>void)|null;start:()=>void;abort:()=>void};
type SpeechWindow=Window & {SpeechRecognition?:new()=>Recognition;webkitSpeechRecognition?:new()=>Recognition};
type Props={life?:LifeState;open:boolean;lang:AppLanguage;movies:CatalogMovie[];matches:LiveScoreMatch[];onClose:()=>void;onVoice:(text:string)=>void;onMovie:(movie:CatalogMovie)=>void};
export function RiffiChat({life,open,lang,movies,matches,onClose,onVoice,onMovie}:Props){
  const t=(es:string,ca:string,en:string)=>pickLang(lang,{es,ca,en});
  const [listening,setListening]=useState(false),[micError,setMicError]=useState(false);
  const recognition=useRef<Recognition|null>(null);
  const supported=typeof window!=='undefined'&&Boolean((window as SpeechWindow).SpeechRecognition||(window as SpeechWindow).webkitSpeechRecognition);
  const stopMic=()=>{const r=recognition.current;recognition.current=null;if(r){r.onend=null;r.onerror=null;r.onresult=null;try{r.abort();}catch{}}setListening(false);};
  const startMic=()=>{if(recognition.current){stopMic();return;}const Ctor=(window as SpeechWindow).SpeechRecognition||(window as SpeechWindow).webkitSpeechRecognition;if(!Ctor)return;setMicError(false);try{const r=new Ctor();recognition.current=r;r.lang=resolveSpeechLocale(lang);r.continuous=false;r.interimResults=false;r.onresult=e=>{if(recognition.current!==r)return;setDraft(Array.from(e.results).map(x=>x[0]?.transcript||'').join(' ').slice(0,500));};r.onerror=()=>{setMicError(true);stopMic();};r.onend=()=>{if(recognition.current===r){recognition.current=null;setListening(false);}};r.start();setListening(true);}catch{setMicError(true);stopMic();}};
  const [viewport,setViewport]=useState({height:0,bottom:0});
  const [messages,setMessages]=useState<Message[]>([]),[draft,setDraft]=useState(''),[pending,setPending]=useState(false);
  const request=useRef<AbortController|null>(null),busy=useRef(false),list=useRef<HTMLDivElement>(null),input=useRef<HTMLInputElement>(null);
  const callbacks=useRef({onVoice,onClose});callbacks.current={onVoice,onClose};
  useBackInterceptor(open,'riffi-chat',()=>callbacks.current.onClose(),{priority:75});
  useEffect(()=>{
    if(!open){stopMic();request.current?.abort();request.current=null;busy.current=false;setPending(false);return;}
    const vv=window.visualViewport;
    const update=()=>setViewport({height:vv?.height||window.innerHeight,bottom:Math.max(0,window.innerHeight-(vv?.height||window.innerHeight)-(vv?.offsetTop||0))});
    update();vv?.addEventListener('resize',update);vv?.addEventListener('scroll',update);window.addEventListener('resize',update);
    input.current?.focus({preventScroll:true});
    const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();callbacks.current.onClose();}};
    document.addEventListener('keydown',key);return()=>{document.removeEventListener('keydown',key);vv?.removeEventListener('resize',update);vv?.removeEventListener('scroll',update);window.removeEventListener('resize',update);};
  },[open]);
  useEffect(()=>()=>{request.current?.abort();const r=recognition.current;if(r){r.onresult=null;r.onend=null;r.onerror=null;try{r.abort();}catch{}}},[]);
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
    if(/(?:como|com|how).{0,14}(?:esta|estas|va|are you|et trobes)|^que tal|^que lo que|^klk|^todo bien/.test(q)){
      return result(life&&life.anger>60?t('Enfadado. Todavía me acuerdo de la escoba.','Enfadat. Encara recordo l’escombra.','Annoyed. I still remember the broom.'):life&&life.energy<30?t('Cansadísimo. Necesito dormir.','Estic cansat. Necessito dormir.','Exhausted. I need sleep.'):t('Bien, mi loco. Buscando algo que hacer. ¿Y tú?','Bé, crac. Buscant alguna cosa per fer. I tu?','Doing fine. Looking for trouble. How about you?'));
    }
    if(/^(?:j[aeiou]){2,}|^(?:ha){2,}|^lol\b/.test(q))return result(t('Ríete, ríete. Luego no llores cuando desaparezca tu botón.','Riu, riu. Després no ploris quan desaparegui el botó.','Laugh all you want. Do not cry when your button disappears.'));
    if(/quien eres|qui ets|who are you|tu nombre/.test(q))return result(t('Soy Riffi. Rata ninja, cero paciencia y dueño autoproclamado de RiffanTV.','Soc Riffi. Rata ninja i zero paciència.','I am Riffi. Ninja rat, zero patience.'));
    return result(t('No tengo conexión al modelo ahora mismo. Prueba de nuevo en un momento.','Ara no tinc connexió al model. Torna-ho a provar.','My AI model is unavailable right now. Try again in a moment.'));
  };
  const send=async(value:string)=>{
    const text=value.trim().slice(0,500);if(!text||busy.current||!open)return;
    const history:Message[]=[...messages,{role:'user' as const,text}].slice(-30);
    setMessages(history);setDraft('');setPending(true);busy.current=true;
    const ctrl=new AbortController();request.current=ctrl;
    const timeout=window.setTimeout(()=>ctrl.abort(),45000);
    let response:Message;
    try{
      const data=await studioFetch<{reply?:string;engineMode?:string}>('/api/ai/chat',{method:'POST',signal:ctrl.signal,body:JSON.stringify({
        persona:'riffi',lang,model:'gemini-3.1-flash-lite',grounding:'none',
        messages:history.slice(-12).map(m=>({role:m.role,text:m.text})),
        riffiContext:JSON.stringify({pet:life?{hunger:life.hunger,energy:life.energy,affection:life.affection,anger:life.anger,care:life.care,chases:life.chases,lastEvent:life.lastEvent}:undefined,movies:movies.filter(m=>m.mediaType!=='tv').slice(0,24).map(m=>({title:m.title,year:m.year,genres:m.genres})),live:matches.filter(m=>m.isLive).slice(0,6).map(m=>({home:m.homeTeam,away:m.awayTeam,score:m.homeScore+'–'+m.awayScore}))})
      })});
      const reply=String(data.reply||'').trim();
      response=(data.engineMode==='gemini'||data.engineMode==='tokenlab')&&reply&&reply!=='Sin respuesta generada.'?{role:'assistant',text:reply.slice(0,1800)}:localReply(text);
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
    {micError&&<p className="riffi-mic-error" role="status">{t('Micrófono no disponible. Puedes escribir.','Micròfon no disponible. Pots escriure.','Microphone unavailable. You can type.')}</p>}
    <form onSubmit={e=>{e.preventDefault();void send(draft);}}><input ref={input} value={draft} maxLength={500} onChange={e=>setDraft(e.target.value)} aria-label={t('Mensaje','Missatge','Message')} placeholder={t('Escríbele a Riffi…','Escriu a Riffi…','Message Riffi…')}/>{supported&&<button type="button" className={'riffi-chat-mic '+(listening?'is-listening':'')} aria-pressed={listening} disabled={pending} onClick={startMic} aria-label={t('Dictar mensaje','Dictar missatge','Dictate message')}>{listening?<MicOff size={19}/>:<Mic size={19}/>}</button>}<button type="submit" disabled={pending||!draft.trim()} aria-label={t('Enviar','Enviar','Send')}><Send size={19}/></button></form>
  </section>;
}
