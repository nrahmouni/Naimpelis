import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Heart,Gamepad2,Volume2,VolumeX,EyeOff,X,Play,Trophy,Zap,Sword,MessageCircle} from 'lucide-react';
import type {AppLanguage,CatalogMovie,LiveScoreMatch} from '../../types';
import {pickLang} from '../../utils/i18n';
import {triggerHaptic} from '../../utils/haptics';
import {RiffiChat} from './RiffiChat';
import {RiffiDuel} from './RiffiDuel';
import {resolveSpeechLocale} from '../voice/voiceAudioHelpers';
import {RiffiAvatar3D} from './RiffiAvatar3D';
import './riffiCompanion.css';

type Props={lang:AppLanguage; movies:CatalogMovie[]; matches:LiveScoreMatch[]; world:string; onGame:()=>void; onMovie:(movie:CatalogMovie)=>void; onSports:()=>void; signedIn:boolean; onSignOut:()=>Promise<void>|void; keyboardOpen?:boolean};
type Position={x:number;y:number};
type Routine='eat'|'sleep'|'bathroom'|'date'|'dance';
type Bubble={text:string;movie?:CatalogMovie;sports?:boolean};
type Effect={id:number;kind:'fire'|'lightning'|'spit'|'vomit';from:Position;to:Position};
const PREF='riffan:riffi:companion:v1';
function readPref(){try{const p=JSON.parse(localStorage.getItem(PREF)||'{}');return {quiet:Boolean(p.quiet),hidden:Boolean(p.hidden),voice:p.voice!==false};}catch{return {quiet:false,hidden:false,voice:true};}}
function initialPosition(){return {x:Math.max(8,window.innerWidth-100),y:Math.max(72,window.innerHeight-218)};}
function clamp(p:Position){return {x:Math.max(8,Math.min(window.innerWidth-96,p.x)),y:Math.max(72,Math.min(window.innerHeight-164,p.y))};}
export function RiffiCompanion({lang,movies,matches,world,onGame,onMovie,onSports,signedIn,onSignOut,keyboardOpen=false}:Props){
  const t=(es:string,ca:string,en:string)=>pickLang(lang,{es,ca,en});
  const [prefs,setPrefs]=useState(readPref);
  const [pos,setPos]=useState(initialPosition);
  const [bubble,setBubble]=useState<Bubble|null>(null);
  const [menu,setMenu]=useState(false);
  const [chatOpen,setChatOpen]=useState(false);
  const [effect,setEffect]=useState<Effect|null>(null);
  const [happy,setHappy]=useState(false);
  const [avatarReady,setAvatarReady]=useState(false);
  const [duel,setDuel]=useState(false),[armed,setArmed]=useState(false),[dead,setDead]=useState(false),[speaking,setSpeaking]=useState(false);
  const voiceUnlocked=useRef(false),utterance=useRef<SpeechSynthesisUtterance|null>(null);
  const deadRef=useRef(false);
  const [routine,setRoutine]=useState<Routine|null>(null);
  const routineRef=useRef<Routine|null>(null);
  const routineTimer=useRef<number|undefined>(undefined);
  const recentRoutine=useRef<Routine|null>(null);
  const posRef=useRef(pos);posRef.current=pos;
  const props=useRef({lang,movies,matches,world});props.current={lang,movies,matches,world};
  const seenMatch=useRef(new Set<string>());
  const lastMovie=useRef('');
  const drag=useRef<{id:number;x:number;y:number;origin:Position;moved:boolean}|null>(null);
  const dragged=useRef(false);
  const timers=useRef<{bubble?:number;effect?:number;happy?:number;respawn?:number}>({});
  const sequence=useRef(0);
  const setPreference=(p:typeof prefs)=>{setPrefs(p);try{localStorage.setItem(PREF,JSON.stringify(p));}catch{}};
  const stopVoice=()=>{if(utterance.current&&'speechSynthesis' in window){utterance.current.onend=null;utterance.current.onerror=null;window.speechSynthesis.cancel();utterance.current=null;}setSpeaking(false);};
  const say=(text:string,force=false)=>{
    if(!prefs.voice||prefs.hidden||(!force&&prefs.quiet)||!voiceUnlocked.current||document.hidden||!('speechSynthesis' in window)||typeof SpeechSynthesisUtterance==='undefined')return;
    if(window.speechSynthesis.speaking&&!utterance.current)return;
    stopVoice();
    const u=new SpeechSynthesisUtterance(text.slice(0,250));u.lang=resolveSpeechLocale(lang);
    const voices=window.speechSynthesis.getVoices().filter(v=>v.lang.toLowerCase().startsWith(u.lang.split('-')[0].toLowerCase()));
    const score=(v:SpeechSynthesisVoice)=>/natural|neural|premium|enhanced/i.test(v.name)?10:/google|online/i.test(v.name)?6:0;
    voices.sort((a,b)=>score(b)-score(a));if(voices[0])u.voice=voices[0];
    u.rate=1.07;u.pitch=1.10;u.volume=.72;
    const finish=()=>{if(utterance.current===u){utterance.current=null;setSpeaking(false);}};
    u.onstart=()=>{if(utterance.current===u)setSpeaking(true);};u.onend=finish;u.onerror=finish;
    utterance.current=u;try{window.speechSynthesis.speak(u);}catch{finish();}
  };
  const speak=(b:Bubble)=>{setBubble(b);window.clearTimeout(timers.current.bubble);timers.current.bubble=window.setTimeout(()=>setBubble(null),12000);say(b.text+(b.movie?' '+b.movie.title:''));};
  const clearRoutine=()=>{window.clearTimeout(routineTimer.current);routineRef.current=null;setRoutine(null);setEffect(null);setBubble(null);setMenu(false);};
  const strike=()=>{
    if(!armed||deadRef.current)return;
    setArmed(false);deadRef.current=true;setDead(true);clearRoutine();
    speak({text:t('¡Ay! ¡Me has derrotado, desgraciado! Volveré…','Ai! M’has derrotat! Tornaré…','Ow! You got me! I will be back…')});
    triggerHaptic('light');window.clearTimeout(timers.current.respawn);
    timers.current.respawn=window.setTimeout(()=>{deadRef.current=false;setDead(false);speak({text:t('¡Sorpresa! Tengo más vidas que tentáculos.','Sorpresa! Tinc més vides que tentacles.','Surprise! More lives than tentacles.')});},7000);
  };
  const startDuel=()=>{setChatOpen(false);clearRoutine();stopVoice();setArmed(false);setDuel(true);};

  const doRoutine=(chosen?:Routine)=>{
    const choices:Routine[]=['eat','sleep','bathroom','date','dance'];
    const options=choices.filter(r=>r!==recentRoutine.current);
    const r=chosen||options[Math.floor(Math.random()*options.length)];
    recentRoutine.current=r;routineRef.current=r;setRoutine(r);
    const lines:Record<Routine,string>={eat:t('Hora de zampar. No me robes las palomitas.','Hora de menjar. No em robis les crispetes.','Snack time. Hands off my popcorn.'),sleep:t('Estoy fundido. Cinco minutitos más…','Estic fos. Cinc minutets més…','I am exhausted. Five more minutes…'),bathroom:t('¡Emergencia! Voy al baño. Un poco de privacidad, humano.','Emergència! Vaig al lavabo. Una mica de privacitat!','Emergency bathroom break. A little privacy, human!'),date:t('¡Ha llegado Riffina! Nos vamos a la cama. No molestes, cotilla.','Ha arribat Riffina! Anem al llit. No molestis!','Riffina is here! We are off to bed. No peeking.'),dance:t('Mira estos pasos, tronco.','Mira aquests passos, crac.','Check out these moves.')};
    speak({text:lines[r]});
    window.clearTimeout(routineTimer.current);
    routineTimer.current=window.setTimeout(()=>{routineRef.current=null;setRoutine(null);if(r==='date')speak({text:t('Chuku chuku… ¡se acabó la cita!','Xucu xucu… s’ha acabat la cita!','Mwah! Date night is over!')});else if(r==='bathroom')speak({text:t('¡Uf! Mucho mejor.','Uf! Molt millor.','Phew! Much better.')});},r==='sleep'?16000:r==='date'?11000:6500);
  };
  const move=()=>{
    if(drag.current||document.hidden||routineRef.current)return;
    const side=posRef.current.x>window.innerWidth/2?12:window.innerWidth-100;
    const y=72+Math.random()*Math.max(0,window.innerHeight-255);
    setPos(clamp({x:side,y}));
  };
  const mischief=(forced?:Effect['kind'])=>{
    if(document.hidden)return;
    const p=posRef.current;
    const kinds:Effect['kind'][]=['fire','lightning','spit','vomit'];
    const kind=forced||kinds[Math.floor(Math.random()*kinds.length)];
    const targets=Array.from(document.querySelectorAll<HTMLElement>('[data-workspace-scroll] .rtv-poster-art,[data-workspace-scroll] .rtv-channel-row,[data-workspace-scroll] .rtv-match-card,[data-workspace-scroll] article')).map(el=>el.getBoundingClientRect()).filter(r=>r.width>30&&r.height>20&&r.top>60&&r.bottom<window.innerHeight-80);
    const target=targets[Math.floor(Math.random()*targets.length)];
    const to=target?{x:target.left+target.width/2,y:target.top+target.height/2}:{x:window.innerWidth*.5,y:window.innerHeight*.38};
    setEffect({id:++sequence.current,kind,from:{x:p.x+44,y:p.y+49},to});
    window.clearTimeout(timers.current.effect);timers.current.effect=window.setTimeout(()=>setEffect(null),kind==='spit'||kind==='vomit'?2600:1250);
    if(kind==='spit')speak({text:t('¡Pffft! Limpia eso, anda.','Pfff! Neteja això!','Pfft! Clean that up.')});
    if(kind==='vomit')speak({text:t('Uf… demasiadas palomitas. ¡Perdón!','Uf… massa crispetes. Perdó!','Ugh… too much popcorn. Sorry!')});
  };
  const recommend=()=>{
    const list=props.current.movies.filter(m=>m.mediaType!=='tv'&&m.title&&m.id&&m.id!==lastMovie.current);
    const movie=list[Math.floor(Math.random()*Math.min(24,list.length))];
    if(!movie){speak({text:t('No encuentro pelis todavía. ¡Qué drama!','Encara no trobo pel·lis!','No movies yet. What a drama!')});return;}
    lastMovie.current=movie.id;
    speak({text:t('Deja de dar vueltas, máquina. Mira esta peli:','Deixa de donar voltes, crac. Mira aquesta pel·li:','Stop scrolling, genius. Watch this:'),movie});
  };
  const alertMatch=()=>{
    const match=props.current.matches.find(m=>m.isLive&&!seenMatch.current.has(m.id));
    if(!match)return false;
    seenMatch.current.add(match.id);
    speak({text:t('¡Espabila, hay partido!','Espavila, hi ha partit!','Wake up, match is live!')+' '+match.homeTeam+' – '+match.awayTeam+' · '+match.homeScore+'–'+match.awayScore,sports:true});return true;
  };
  const jokes=()=>[
    t('¿A qué esperas? No tengo toda la noche.','Triaràs una pel·li o et jubilaràs fent scroll?','Picking a movie or retiring while scrolling?'),
    t('Deja de perder el tiempo. Elige una película de una vez.','Ets un paquet triant pel·lis. Sort que em tens.','You are hopeless at picking movies. Good thing I am here.'),
    t('¡No me mires así! El botón no se ha quemado solo.','No em miris així! El botó no s’ha cremat sol.','Do not look at me! That button did not burn itself.'),
    t('Tengo más energía que tú un lunes.','Tinc més energia que tu un dilluns.','I have more energy than you on a Monday.'),
    t('¿Otra vez aquí? Te voy a cobrar alquiler.','Un altre cop aquí? Et cobraré lloguer.','Here again? I should charge you rent.')
  ];
  useEffect(()=>{
    if(prefs.hidden||prefs.quiet||duel||chatOpen||keyboardOpen)return;
    const tick=()=>{if(document.hidden||drag.current||menu||routineRef.current||deadRef.current)return;if(document.querySelector('[aria-modal="true"]'))return;
      if(props.current.world!=='futbol'&&alertMatch())return;
      const r=Math.random();if(r<.22)recommend();else if(r<.46){mischief();}else if(r<.82){move();doRoutine();}else {const j=jokes();speak({text:j[Math.floor(Math.random()*j.length)]});}
    };
    const first=window.setTimeout(tick,12000);
    const interval=window.setInterval(tick,28000);
    return ()=>{window.clearTimeout(first);window.clearInterval(interval);};
  },[prefs.hidden,prefs.quiet,menu,lang,duel,prefs.voice,chatOpen,keyboardOpen]);
  useEffect(()=>{
    if(prefs.hidden||prefs.quiet||duel||chatOpen||keyboardOpen||deadRef.current||world==='futbol'||document.hidden||menu||document.querySelector('[aria-modal="true"]'))return;
    alertMatch();
  },[matches,prefs.hidden,prefs.quiet,world,menu,duel,chatOpen,keyboardOpen]);
  useEffect(()=>{const resize=()=>setPos(p=>clamp(p));window.addEventListener('resize',resize);return ()=>window.removeEventListener('resize',resize);},[]);
  useEffect(()=>{
    const unlock=()=>{voiceUnlocked.current=true;};const visibility=()=>{if(document.hidden)stopVoice();};
    window.addEventListener('pointerdown',unlock,{once:true});window.addEventListener('keydown',unlock,{once:true});document.addEventListener('visibilitychange',visibility);
    return()=>{window.removeEventListener('pointerdown',unlock);window.removeEventListener('keydown',unlock);document.removeEventListener('visibilitychange',visibility);Object.values(timers.current).forEach(id=>window.clearTimeout(id));window.clearTimeout(routineTimer.current);if(utterance.current&&'speechSynthesis' in window){utterance.current.onend=null;utterance.current.onerror=null;window.speechSynthesis.cancel();}};
  },[]);
  useEffect(()=>{if(!prefs.voice||prefs.quiet||prefs.hidden||duel)stopVoice();},[prefs.voice,prefs.quiet,prefs.hidden,duel]);
  useEffect(()=>{if(prefs.quiet||prefs.hidden){setBubble(null);setEffect(null);setMenu(false);window.clearTimeout(routineTimer.current);routineRef.current=null;setRoutine(null);}},[prefs.quiet,prefs.hidden]);
  const pet=()=>{setHappy(true);speak({text:t('¡Ey! Así sí, humano.','Ei! Així sí, humà.','Hey! That is more like it, human.')});triggerHaptic('light');window.clearTimeout(timers.current.happy);timers.current.happy=window.setTimeout(()=>setHappy(false),1000);};
  const openGame=()=>{setMenu(false);setBubble(null);onGame();};
  const chooseMovie=(m:CatalogMovie)=>{setBubble(null);setMenu(false);onMovie(m);};
  const right=pos.x>window.innerWidth/2;
  const above=pos.y>window.innerHeight*.55;
  if(keyboardOpen&&!chatOpen&&!duel)return null;
  if(duel)return <RiffiDuel lang={lang} signedIn={signedIn} onCancel={()=>setDuel(false)} onWin={()=>{setPreference({...prefs,hidden:true});setDuel(false);}} onLose={async()=>{if(signedIn)await onSignOut();setDuel(false);}}/>;
  return createPortal(<div className={"riffi-companion-layer"+(chatOpen?" is-chatting":"")} aria-label="Riffi">
    {prefs.hidden?<button type="button" className="riffi-wake" aria-label={t('Mostrar a Riffi','Mostrar Riffi','Show Riffi')} onClick={()=>setPreference({...prefs,hidden:false})}>R</button>:<>
      <button type="button" className={'riffi-secret-sword '+(armed?'is-armed':'')} aria-label={t('Espada secreta','Espasa secreta','Secret sword')} aria-pressed={armed} onClick={()=>{setArmed(v=>!v);setMenu(false);}}><Sword size={22}/></button>
      {effect&&<svg key={effect.id} className={'riffi-prank riffi-prank-'+effect.kind} viewBox={'0 0 '+window.innerWidth+' '+window.innerHeight} aria-hidden="true">
        {effect.kind==='lightning'?<><polyline points={[effect.from.x+','+effect.from.y,((effect.from.x+effect.to.x)/2-12)+','+((effect.from.y+effect.to.y)/2+18),((effect.from.x+effect.to.x)/2+15)+','+((effect.from.y+effect.to.y)/2-13),effect.to.x+','+effect.to.y].join(' ')} className="riffi-bolt-glow"/><polyline points={[effect.from.x+','+effect.from.y,((effect.from.x+effect.to.x)/2-12)+','+((effect.from.y+effect.to.y)/2+18),((effect.from.x+effect.to.x)/2+15)+','+((effect.from.y+effect.to.y)/2-13),effect.to.x+','+effect.to.y].join(' ')} className="riffi-bolt-core"/></>:<path d={'M '+effect.from.x+' '+effect.from.y+' Q '+((effect.from.x+effect.to.x)/2)+' '+(Math.min(effect.from.y,effect.to.y)-45)+' '+effect.to.x+' '+effect.to.y} className={effect.kind==='fire'?'riffi-fire-stream':'riffi-fluid-stream'}/>}
        <g transform={'translate('+effect.to.x+' '+effect.to.y+')'}>{effect.kind==='spit'||effect.kind==='vomit'?<g className="riffi-splat"><path d="M -40 -8 Q -28 -22 -12 -15 Q -14 -40 3 -32 L 13 -15 Q 45 -33 42 -8 L 25 2 Q 49 15 24 22 L 9 14 Q 7 42 -9 34 L -15 12 Q -46 30 -38 8 Z"/>{Array.from({length:7},(_,i)=><ellipse key={i} cx={Math.cos(i*2.4)*54} cy={Math.sin(i*2.4)*38} rx={4+i%3} ry={3+i%2}/>)}</g>:<circle r="26" className="riffi-prank-ring"/>}{Array.from({length:10},(_,i)=><path key={i} d="M 0 0 L 12 -22 L 5 -33 L -4 -16 Z" transform={'rotate('+(i*36)+')'} className="riffi-prank-spark"/>)}</g>
      </svg>}
      <div className={'riffi-companion '+(happy?'is-happy':'')+(routine?' riffi-routine-'+routine:'')+(dead?' riffi-defeated':'')+(armed?' riffi-armed':'')} style={{left:pos.x,top:pos.y}} data-dragging={!!drag.current}>
        <button type="button" className="riffi-avatar" aria-label={t('Riffi, abrir opciones o arrastrar','Riffi, obrir opcions o arrossegar','Riffi, open options or drag')} aria-expanded={menu}
          onPointerDown={e=>{drag.current={id:e.pointerId,x:e.clientX,y:e.clientY,origin:posRef.current,moved:false};dragged.current=false;e.currentTarget.setPointerCapture?.(e.pointerId);}}
          onPointerMove={e=>{const d=drag.current;if(!d||d.id!==e.pointerId)return;const dx=e.clientX-d.x,dy=e.clientY-d.y;if(Math.abs(dx)+Math.abs(dy)>7){d.moved=true;dragged.current=true;setPos(clamp({x:d.origin.x+dx,y:d.origin.y+dy}));}}}
          onPointerUp={()=>{drag.current=null;}} onPointerCancel={()=>{drag.current=null;}}
          onClick={()=>{if(dragged.current){dragged.current=false;return;}if(armed){strike();return;}if(dead)return;if(chatOpen){setChatOpen(false);stopVoice();return;}setMenu(v=>!v);setBubble(null);}}>
          <span className="riffi-octopus-fallback" style={{visibility:avatarReady?'hidden':'visible'}} aria-hidden="true">
            <svg viewBox="0 0 142 130" width="100%" height="100%">
              <defs><radialGradient id="riffi-skin" cx=".35" cy=".2" r=".8"><stop stopColor="#604773"/><stop offset="1" stopColor="#17111f"/></radialGradient><linearGradient id="riffi-cloth" x2=".8" y2="1"><stop stopColor="#f3ede1"/><stop offset="1" stopColor="#b5a99b"/></linearGradient></defs>
              {Array.from({length:8},(_,i)=>{const a=(i-3.5)*.43;const x=60+Math.sin(a)*48;return <path key={i} d={'M '+(60+Math.sin(a)*22)+' 77 Q '+x+' 107 '+(x+Math.sin(a)*7)+' '+(108-i%2*8)} fill="none" stroke="#573866" strokeWidth="12" strokeLinecap="round"/>;})}
              <ellipse cx="60" cy="61" rx="38" ry="38" fill="url(#riffi-skin)"/>
              <ellipse cx="60" cy="27" rx="40" ry="19" fill="url(#riffi-cloth)"/>
              <path d="M22 30 Q59 9 98 31 M25 22 Q61 3 94 22 M24 36 Q60 22 96 37" fill="none" stroke="#c0b5a6" strokeWidth="4" strokeLinecap="round"/>
              <path d="M91 33 Q100 49 95 59" fill="none" stroke="#d7ccbc" strokeWidth="8" strokeLinecap="round"/>
              {[44,76].map((x,i)=><g key={x}><ellipse cx={x} cy="60" rx="13" ry="8" fill="#ddd8e4"/><ellipse cx={x} cy="61" rx="7" ry="9" fill="#b28aff"/><ellipse cx={x} cy="62" rx="4" ry="6" fill="#17101d"/><circle cx={x-2} cy="57" r="2" fill="#fff"/><path d={i===0?'M30 48 L56 57':'M64 57 L90 48'} stroke="#35223e" strokeWidth="10" strokeLinecap="round"/></g>)}
              <path d="M49 83 Q60 76 72 83" fill="none" stroke="#180d20" strokeWidth="4" strokeLinecap="round"/>
              <g transform="translate(95 93) rotate(-8)"><path d="M0 -10 L0 22" stroke="#b3a7bc" strokeWidth="2"/><rect width="43" height="29" fill="#bd1e2d" rx=".8"/><path d="M21.5 1 L40 14.5 L21.5 28 L3 14.5 Z" fill="#fff9ec"/><circle cx="18" cy="14.5" r="6.3" fill="#17784b"/><circle cx="20" cy="13" r="5.3" fill="#fff9ec"/><path d="M27 10 L28.3 12.4 L31 12.4 L29.7 14.5 L31 16.8 L28.3 16.8 L27 19 L25.7 16.8 L23 16.8 L24.3 14.5 L23 12.4 L25.7 12.4 Z" fill="#17784b"/></g>
            </svg></span>
          <RiffiAvatar3D mood={dead?'dead':routine||'idle'} happy={happy} talking={speaking} onReady={setAvatarReady}/>
          <span className="riffi-avatar-name">RIFFI</span>
        </button>
        {routine&&<div className={'riffi-routine-scene riffi-scene-'+routine} aria-hidden="true">{routine==='eat'?<><span className="riffi-snack">🍿</span><i className="riffi-crumb">✦</i></>:routine==='sleep'?<><span className="riffi-pillow"/><span className="riffi-zzz">Z z z</span></>:routine==='bathroom'?<div className="riffi-bathroom"><span>WC</span><i/><small>🚽</small></div>:routine==='date'?<><div className="riffi-date-set"><div className="riffi-bed"><div className="riffi-bed-headboard"/><div className="riffi-bed-pillow"/><div className="riffi-bed-pillow second"/><div className="riffi-bed-pair"><span className="riffi-bed-face"><i/><i/></span><span className="riffi-bed-face riffina-face"><i/><i/></span></div><div className="riffi-bed-duvet"/><div className="riffi-bed-curtain"/></div><span className="riffi-date-hearts">♥ ♡ ♥</span><span className="riffi-date-caption">{t('No molestar','No molesteu','Do not disturb')}</span></div></>:<span className="riffi-dance-notes">♪ ♫</span>}</div>}
        {(bubble||menu)&&<div className={'riffi-companion-panel '+(right?'is-right':'is-left')+' '+(above?'is-above':'is-below')}>
          <div className="riffi-companion-title"><strong>Riffi</strong><button type="button" aria-label={t('Cerrar mensaje','Tancar missatge','Close message')} onClick={()=>{setBubble(null);setMenu(false);}}><X size={15}/></button></div>
          {menu?<div className="riffi-companion-menu">
            <button type="button" className="riffi-chat-entry" onClick={()=>{clearRoutine();stopVoice();setChatOpen(true);}}><MessageCircle size={16}/>{t('Hablar con Riffi','Parlar amb Riffi','Chat with Riffi')}</button>
            <button type="button" onClick={()=>{setMenu(false);doRoutine();}}><Heart size={16}/>{t('¿Qué haces, Riffi?','Què fas, Riffi?','What are you up to?')}</button>
            <button type="button" onClick={openGame}><Gamepad2 size={16}/>{t('Jugar · Modo caos','Jugar · Mode caos','Play · Chaos mode')}</button>
            <button type="button" onClick={()=>{setMenu(false);recommend();}}><Play size={16}/>{t('Recomiéndame una peli','Recomana’m una pel·li','Recommend a movie')}</button>
            <button type="button" onClick={()=>{setMenu(false);if(!alertMatch())speak({text:t('Ahora no veo partidos nuevos en directo.','Ara no veig partits nous en directe.','No new live matches right now.'),sports:true});}}><Trophy size={16}/>{t('¿Hay partido?','Hi ha partit?','Any matches?')}</button>
            <button type="button" onClick={()=>{setMenu(false);mischief(Math.random()>.5?'fire':'lightning');}}><Zap size={16}/>{t('Lanza rayos o fuego','Llança llamps o foc','Fire or lightning')}</button>
            <button type="button" onClick={()=>{setMenu(false);mischief('spit');}}>{t('Escupir a la pantalla','Escopir a la pantalla','Spit on screen')}</button>
            <button type="button" onClick={()=>{setMenu(false);mischief('vomit');}}>{t('Vomitar','Vomitar','Throw up')}</button>
            <button type="button" onClick={()=>{setMenu(false);doRoutine('date');}}><Heart size={16}/>{t('Cita con Riffina','Cita amb Riffina','Date with Riffina')}</button>
            <button type="button" onClick={()=>{setMenu(false);pet();}}><Heart size={16}/>{t('Dar cariño','Donar afecte','Pet')}</button>
            <button type="button" onClick={()=>{setPreference({...prefs,quiet:!prefs.quiet});setMenu(false);}}>{prefs.quiet?<Volume2 size={16}/>:<VolumeX size={16}/>} {prefs.quiet?t('Activar travesuras','Activar entremaliadures','Enable pranks'):t('Modo tranquilo','Mode tranquil','Quiet mode')}</button>
            <button type="button" onClick={()=>{setPreference({...prefs,voice:!prefs.voice});setMenu(false);}}>{prefs.voice?<VolumeX size={16}/>:<Volume2 size={16}/>} {prefs.voice?t('Silenciar voz','Silenciar veu','Mute voice'):t('Activar voz','Activar veu','Enable voice')}</button>
            <button type="button" onClick={startDuel}><EyeOff size={16}/>{t('Ocultar mascota','Amagar mascota','Hide pet')}</button>
          </div>:bubble&&<><p>{bubble.text}</p>{bubble.movie&&<button type="button" className="riffi-companion-cta" onClick={()=>chooseMovie(bubble.movie!)}>{bubble.movie.poster&&<img src={bubble.movie.poster} alt=""/>}<span>{bubble.movie.title}<small>{t('Ver película','Veure pel·lícula','Watch movie')}</small></span><Play size={15}/></button>}{bubble.sports&&<button type="button" className="riffi-companion-cta" onClick={()=>{setBubble(null);onSports();}}><Trophy size={17}/>{t('Ir a Deportes','Anar a Esports','Go to Sports')}</button>}</>}
        </div>}
      </div>
    </>}
    <RiffiChat open={chatOpen&&!prefs.hidden} lang={lang} movies={movies} matches={matches} onClose={()=>{setChatOpen(false);stopVoice();}} onVoice={text=>say(text,true)} onMovie={movie=>{setChatOpen(false);chooseMovie(movie);}}/>
  </div>,document.body);
}
