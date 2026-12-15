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
import {advanceLife,loadLife,saveLife,reactLife,decideLife,finishLife,lifeMood,type LifeEvent,type LifeAction} from './riffiLife';
import {RiffiLifeScene,RiffiLifeStatus,type SceneKind,type LifeScene} from './RiffiLifeScene';
import './riffiCompanion.css';
import './riffiLife.css';
import {stealRiffiButton} from './riffiButtonPrank';

type Props={lang:AppLanguage; movies:CatalogMovie[]; matches:LiveScoreMatch[]; world:string; onGame:()=>void; onMovie:(movie:CatalogMovie)=>void; onSports:()=>void; signedIn:boolean; onSignOut:()=>Promise<void>|void; keyboardOpen?:boolean};
type Position={x:number;y:number};
type Mess=Position&{id:number;angle:number;kind?:'puddle'};
type HandTool='broom'|'sword'|'shovel';
function CleanupIcon({shovel=false}:{shovel?:boolean}){return <svg viewBox="0 0 32 32" width="24" height="24" aria-hidden="true">{shovel?<><path d="M25 4 14 18" stroke="#c8a479" strokeWidth="3" strokeLinecap="round"/><path d="m23 2 5 4-2 3-5-4Z" fill="#a4afbf" stroke="#e1e6ef" strokeWidth=".8"/><path d="m10 15 9 7-5 7Q9 32 3 25Z" fill="#9daab9" stroke="#d7dee8" strokeWidth="1.3"/><path d="m6 24 7 5" stroke="#626e81" strokeWidth="1.2"/></>:<><path d="M25 3 12 20" stroke="#c8a479" strokeWidth="3" strokeLinecap="round"/><path d="m9 17 8 6-7 7-8-6Z" fill="#d5b87b" stroke="#77522d" strokeWidth="1.5"/><path d="m6 22 7 5m-4-7 7 5" stroke="#8e6637" strokeWidth="1.2"/></>}</svg>;}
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
  const [life,setLife]=useState(loadLife),[scene,setScene]=useState<LifeScene|null>(null),[tool,setTool]=useState<'water'|'trap'|null>(null);
  const lifeRef=useRef(life),sceneRef=useRef(false),toolRef=useRef<'water'|'trap'|null>(null),scoreMemory=useRef(new Map<string,string>()),touchAt=useRef(0);
  const commitLife=(next:typeof life)=>{lifeRef.current=next;setLife(next);saveLife(next);};
  const record=(event:LifeEvent)=>commitLife(reactLife(advanceLife(lifeRef.current,Date.now()),event));
  const finish=(action:LifeAction)=>commitLife(finishLife(advanceLife(lifeRef.current,Date.now()),action));
  const [pos,setPos]=useState(initialPosition);
  const [bubble,setBubble]=useState<Bubble|null>(null);
  const [menu,setMenu]=useState(false);
  const [chatOpen,setChatOpen]=useState(false);
  const [effect,setEffect]=useState<Effect|null>(null);
  const [happy,setHappy]=useState(false);
  const [avatarReady,setAvatarReady]=useState(false);
  const [walking,setWalking]=useState(false),[jumping,setJumping]=useState(false),[bait,setBait]=useState<Position|null>(null),[direction,setDirection]=useState(1),[walkDuration,setWalkDuration]=useState(1800);
  const [broom,setBroom]=useState(false),[away,setAway]=useState(false),[fleeing,setFleeing]=useState(false),[mess,setMess]=useState<Mess[]>([]),[sweep,setSweep]=useState<(Position&{shovel?:boolean})|null>(null);
  const [shovel,setShovel]=useState(false),shovelRef=useRef(false);
  const stolen=useRef<(()=>void)|null>(null),[chewing,setChewing]=useState(false);
  const dodgeCount=useRef(0);
  const walkingRef=useRef(false),awayRef=useRef(false),broomRef=useRef(false),mascot=useRef<HTMLDivElement>(null);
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
  const timers=useRef<{bubble?:number;effect?:number;happy?:number;respawn?:number;walk?:number;broom?:number;sweep?:number;flee?:number;scene?:number;bait?:number;chew?:number}>({});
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
    u.rate=1.04;u.pitch=.88;u.volume=.72;
    const finish=()=>{if(utterance.current===u){utterance.current=null;setSpeaking(false);}};
    u.onstart=()=>{if(utterance.current===u)setSpeaking(true);};u.onend=finish;u.onerror=finish;
    utterance.current=u;try{window.speechSynthesis.speak(u);}catch{finish();}
  };
  const speak=(b:Bubble)=>{setBubble(b);window.clearTimeout(timers.current.bubble);timers.current.bubble=window.setTimeout(()=>setBubble(null),12000);say(b.text+(b.movie?' '+b.movie.title:''));};
  const haltWalk=()=>{window.clearTimeout(timers.current.walk);if(walkingRef.current){const rect=mascot.current?.getBoundingClientRect();walkingRef.current=false;setWalking(false);setJumping(false);if(rect)setPos(clamp({x:rect.left,y:rect.top}));}};
  const restoreButton=()=>{stolen.current?.();stolen.current=null;window.clearTimeout(timers.current.chew);setChewing(false);};
  const clearRoutine=()=>{restoreButton();haltWalk();window.clearTimeout(timers.current.scene);sceneRef.current=false;setScene(null);window.clearTimeout(timers.current.bait);setBait(null);toolRef.current=null;setTool(null);window.clearTimeout(routineTimer.current);routineRef.current=null;setRoutine(null);setEffect(null);setBubble(null);setMenu(false);};
  const strike=()=>{
    if(!armed||deadRef.current)return;
    setArmed(false);deadRef.current=true;setDead(true);clearRoutine();
    speak({text:t('¡Ay! ¡Me has derrotado, desgraciado! Volveré…','Ai! M’has derrotat! Tornaré…','Ow! You got me! I will be back…')});
    triggerHaptic('light');window.clearTimeout(timers.current.respawn);
    timers.current.respawn=window.setTimeout(()=>{deadRef.current=false;setDead(false);speak({text:t('¡Sorpresa! No te libras de mí tan fácil.','Sorpresa! No et deslliures de mi tan fàcilment.','Surprise! You cannot get rid of me that easily.')});},7000);
  };
  const startDuel=()=>{setChatOpen(false);clearRoutine();stopVoice();setArmed(false);broomRef.current=false;setBroom(false);shovelRef.current=false;setShovel(false);setDuel(true);};
  const selectHandTool=(next:HandTool|null)=>{clearRoutine();broomRef.current=next==='broom';setBroom(next==='broom');shovelRef.current=next==='shovel';setShovel(next==='shovel');setArmed(next==='sword');};
  const dropMess=(p:Position,kind?:'puddle')=>{setMess(old=>[...old.slice(-11),{id:++sequence.current,x:Math.max(14,Math.min(window.innerWidth-14,p.x+38)),y:Math.max(78,Math.min(window.innerHeight-88,p.y+87)),angle:Math.random()*30-15,kind}]);};
  const sweepAt=(p:Position,withShovel=false)=>{setSweep({...p,shovel:withShovel});window.clearTimeout(timers.current.sweep);timers.current.sweep=window.setTimeout(()=>setSweep(null),480);triggerHaptic('light');};
  const chaseAway=()=>{if(awayRef.current||!broomRef.current)return;
    if(dodgeCount.current++%2===0){const p=mascot.current?.getBoundingClientRect();sweepAt({x:(p?.left??posRef.current.x)+44,y:(p?.top??posRef.current.y)+48});haltWalk();move(false,true,undefined,true);speak({text:t('¡Fallaste! Soy demasiado rápido.','Has fallat! Soc massa ràpid.','Missed! Too fast for you.')});return;}
    record('broom');const rect=mascot.current?.getBoundingClientRect();sweepAt({x:(rect?.left??posRef.current.x)+44,y:(rect?.top??posRef.current.y)+48});clearRoutine();stopVoice();broomRef.current=false;setBroom(false);awayRef.current=true;setFleeing(true);window.clearTimeout(timers.current.flee);timers.current.flee=window.setTimeout(()=>{setFleeing(false);setAway(true);setAvatarReady(false);},420);say(t('¡Eh, la escoba no! Ya volveré.','Ei, l’escombra no! Tornaré.','Not the broom! I will be back.'));window.clearTimeout(timers.current.broom);timers.current.broom=window.setTimeout(()=>{if(!awayRef.current)return;awayRef.current=false;setAway(false);setPos(initialPosition());speak({text:t('¿Me echabas de menos? He vuelto.','Em trobaves a faltar? He tornat.','Miss me? I am back.')});},25000+Math.random()*20000);};

  const doRoutine=(chosen?:Routine)=>{
    const choices:Routine[]=['eat','sleep','bathroom','date','dance'];
    const options=choices.filter(r=>r!==recentRoutine.current);
    const r=chosen||options[Math.floor(Math.random()*options.length)];
    recentRoutine.current=r;routineRef.current=r;setRoutine(r);
    const lines:Record<Routine,string>={eat:t('Hora de zampar. No me robes las palomitas.','Hora de menjar. No em robis les crispetes.','Snack time. Hands off my popcorn.'),sleep:t('Estoy fundido. Cinco minutitos más…','Estic fos. Cinc minutets més…','I am exhausted. Five more minutes…'),bathroom:t('¡Emergencia! Voy al baño. Un poco de privacidad, humano.','Emergència! Vaig al lavabo. Una mica de privacitat!','Emergency bathroom break. A little privacy, human!'),date:t('¡Ha llegado Riffina! Nos vamos a la cama. No molestes, cotilla.','Ha arribat Riffina! Anem al llit. No molestis!','Riffina is here! We are off to bed. No peeking.'),dance:t('Mira estos pasos, tronco.','Mira aquests passos, crac.','Check out these moves.')};
    speak({text:lines[r]});
    window.clearTimeout(routineTimer.current);
    routineTimer.current=window.setTimeout(()=>{routineRef.current=null;setRoutine(null);finish(r);if(r==='bathroom')dropMess(posRef.current,Math.random()>.5?'puddle':undefined);if(r==='date')speak({text:t('Chuku chuku… ¡se acabó la cita!','Xucu xucu… s’ha acabat la cita!','Mwah! Date night is over!')});else if(r==='bathroom')speak({text:t('¡Uf! Mucho mejor.','Uf! Molt millor.','Phew! Much better.')});},r==='sleep'?16000:r==='date'?11000:6500);
  };
  const move=(dirty=false,parkour=false,goal?:Position,force=false,onArrive?:()=>void)=>{
    if(drag.current||document.hidden||routineRef.current||walkingRef.current||awayRef.current||deadRef.current||(!force&&(broomRef.current||toolRef.current)))return;
    const origin=posRef.current;
    const surfaces=parkour?Array.from(document.querySelectorAll<HTMLElement>('[data-workspace-scroll] .rtv-poster-art,[data-workspace-scroll] article')).map(e=>e.getBoundingClientRect()).filter(r=>r.width>50&&r.top>145&&r.top<window.innerHeight-100):[];
    const ledge=surfaces[Math.floor(Math.random()*surfaces.length)];
    const destination=clamp(goal||(ledge?{x:ledge.left+ledge.width/2-44,y:ledge.top-88}:{x:8+Math.random()*Math.max(0,window.innerWidth-104),y:76+Math.random()*Math.max(0,window.innerHeight-245)}));
    const distance=Math.hypot(destination.x-origin.x,destination.y-origin.y);
    if(distance<35){onArrive?.();return;}
    const duration=parkour?Math.max(480,Math.min(1500,distance*3)):Math.max(850,Math.min(4500,distance*6));
    setJumping(parkour);

    setDirection(destination.x>=origin.x?1:-1);setWalkDuration(duration);walkingRef.current=true;setWalking(true);
    setPos(destination);
    window.clearTimeout(timers.current.walk);
    timers.current.walk=window.setTimeout(()=>{walkingRef.current=false;setWalking(false);setJumping(false);finish(parkour?'parkour':'walk');onArrive?.();if(dirty){dropMess(destination);speak({text:t('Ups. Eso lo limpias tú.','Ups. Això ho neteges tu.','Oops. You clean that up.')});}},duration);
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
  const stage=(kind:SceneKind,near=false)=>{
    if(sceneRef.current)return;
    const rects=Array.from(document.querySelectorAll<HTMLElement>('[data-workspace-scroll] article,[data-workspace-scroll] .rtv-poster-art,[data-workspace-scroll] button')).map(e=>e.getBoundingClientRect()).filter(r=>r.width>40&&r.height>24&&r.top>70&&r.bottom<window.innerHeight-80);
    const rect=rects[Math.floor(Math.random()*rects.length)],p=posRef.current;
    const width=near?Math.min(180,window.innerWidth-20):Math.min(210,rect?.width||170),height=near?100:Math.min(140,rect?.height||100);
    const x=Math.max(width/2+4,Math.min(window.innerWidth-width/2-4,near?p.x+44:rect?rect.left+rect.width/2:window.innerWidth/2));
    const y=Math.max(height/2+66,Math.min(window.innerHeight-height/2-66,near?p.y+48:rect?rect.top+rect.height/2:window.innerHeight*.4));
    sceneRef.current=true;setScene({id:++sequence.current,kind,x,y,width,height});
    window.clearTimeout(timers.current.scene);timers.current.scene=window.setTimeout(()=>{sceneRef.current=false;setScene(null);},near?6500:2400);
  };
  const stealButton=()=>{
    if(stolen.current||awayRef.current||deadRef.current||document.hidden||prefs.quiet||prefs.hidden)return false;
    haltWalk();const rect=mascot.current?.getBoundingClientRect();if(!rect)return false;
    const restore=stealRiffiButton({x:rect.left+rect.width*.5,y:rect.top+rect.height*.44},()=>{setChewing(true);window.clearTimeout(timers.current.chew);timers.current.chew=window.setTimeout(()=>setChewing(false),1900);},()=>{stolen.current=null;setChewing(false);});
    if(!restore)return false;stolen.current=restore;finish('prank');speak({text:t('¡Ese botón es mío! Ñam, ñam.','Aquest botó és meu! Nyam!','That button is mine! Yum!')});return true;
  };
  const advancedPrank=()=>{
    const kinds:SceneKind[]=['graffiti','steal','slash','smoke','bomb','crack','vortex','cursor'];
    const k=kinds[Math.floor(Math.random()*kinds.length)];if(k==='steal'){if(stealButton())return;stage('graffiti');}else stage(k);finish('prank');
    const lines:Record<string,string>={graffiti:'Firma del jefe. No la borres.',steal:'Me llevo ese botón. Es mío.',slash:'Un retoquito a tu pantalla.',smoke:'¿Huele a quemado o soy yo?',bomb:'¡PUM! Tranquilo, era de mentira.',crack:'Uy. Se me ha escapado.',vortex:'Todo para mí.',cursor:'Hasta el cursor es mío.'};
    speak({text:lang==='es'?lines[k]:t('¡Otra travesura!','Una altra entremaliadura!','Another prank!')});
  };
  const placeBait=()=>{clearRoutine();shovelRef.current=false;setShovel(false);setArmed(false);broomRef.current=false;setBroom(false);const p=clamp({x:posRef.current.x>window.innerWidth/2?24:window.innerWidth-108,y:Math.max(100,window.innerHeight-220)});setBait(p);toolRef.current='trap';setTool('trap');speak({text:t('Huele a queso…','Fa olor de formatge…','Smells like cheese…')});timers.current.bait=window.setTimeout(()=>{if(toolRef.current==='trap')move(false,false,p,true,()=>{if(toolRef.current==='trap')useTool();});},1600);};
  const useTool=()=>{
    const active=toolRef.current;if(!active)return;
    clearRoutine();record(active);stage(active,true);
    if(active==='trap'){finish('eat');speak({text:t('¡Queso! Espera… ¿una trampa?','Formatge! Una trampa?','Cheese! Wait… a trap?')});}
    else speak({text:t('¡Estoy empapado! Te vas a enterar.','Estic xop!','I am soaking wet!')});
    awayRef.current=true;setFleeing(true);window.clearTimeout(timers.current.flee);timers.current.flee=window.setTimeout(()=>{setFleeing(false);setAway(true);setAvatarReady(false);},420);
    window.clearTimeout(timers.current.broom);timers.current.broom=window.setTimeout(()=>{awayRef.current=false;setAway(false);setPos(initialPosition());},18000);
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
    const tick=()=>{
      if(document.hidden||drag.current||menu||routineRef.current||deadRef.current||awayRef.current||walkingRef.current||broomRef.current||shovelRef.current||armed||toolRef.current||sceneRef.current||stolen.current||document.querySelector('[aria-modal="true"]'))return;
      const next=advanceLife(lifeRef.current,Date.now());commitLife(next);
      if(props.current.world!=='futbol'&&alertMatch())return;
      const action=decideLife(next);
      switch(action){
        case 'eat':case 'sleep':case 'bathroom':case 'date':case 'dance':doRoutine(action);break;
        case 'walk':move(next.bladder>60);break;
        case 'parkour':move(false,true);break;
        case 'prank':if(Math.random()<.45){mischief();finish('prank');}else advancedPrank();break;
        case 'sick':mischief('vomit');finish(action);break;
        case 'recommend':recommend();finish(action);break;
        case 'cat':stage('cat',true);move(false,true,undefined,true);speak({text:t('¡El gato! No le digas dónde estoy.','El gat! No li diguis on soc.','The cat! Do not tell it where I am.')});finish(action);break;
        case 'family':stage('family',true);speak({text:t('Te presento a mi familia. Ahora somos más.','Et presento la família.','Meet my family. There are more of us now.')});finish(action);break;
        case 'party':stage('party',true);doRoutine('dance');finish(action);break;
        case 'argument':stage('argument',true);speak({text:t('Riffina dice que deje de quemar tus películas. Ya veremos.','La Riffina diu que pari.','Riffina says I should stop burning your movies. We will see.')});finish(action);break;
        case 'revenge':stage('revenge',true);speak({text:t('Me acuerdo de la escoba. He traído refuerzos.','Recordo l’escombra. He portat reforços.','I remember the broom. I brought backup.')});finish(action);break;
        default:{const j=jokes();speak({text:j[Math.floor(Math.random()*j.length)]});finish('joke');}
      }
    };
    const first=window.setTimeout(tick,6500),interval=window.setInterval(tick,16000);
    return ()=>{window.clearTimeout(first);window.clearInterval(interval);};
  },[prefs.hidden,prefs.quiet,menu,lang,duel,prefs.voice,chatOpen,keyboardOpen,armed]);
  useEffect(()=>{
    if(prefs.hidden||prefs.quiet||duel||chatOpen||keyboardOpen||deadRef.current||awayRef.current||world==='futbol'||document.hidden||menu||document.querySelector('[aria-modal="true"]'))return;
    for(const m of matches.filter(m=>m.isLive)){const score=m.homeScore+'–'+m.awayScore,prev=scoreMemory.current.get(m.id);scoreMemory.current.set(m.id,score);if(prev&&prev!==score){speak({text:t('¡Cambio de marcador!','Canvi de marcador!','Score update!')+' '+m.homeTeam+' '+score+' '+m.awayTeam,sports:true});return;}}
    alertMatch();
  },[matches,prefs.hidden,prefs.quiet,world,menu,duel,chatOpen,keyboardOpen]);
  useEffect(()=>{const resize=()=>setPos(p=>clamp(p));window.addEventListener('resize',resize);return ()=>window.removeEventListener('resize',resize);},[]);
  useEffect(()=>{
    const unlock=()=>{voiceUnlocked.current=true;};const visibility=()=>{if(document.hidden){restoreButton();stopVoice();haltWalk();}};
    window.addEventListener('pointerdown',unlock,{once:true});window.addEventListener('keydown',unlock,{once:true});document.addEventListener('visibilitychange',visibility);
    return()=>{window.removeEventListener('pointerdown',unlock);window.removeEventListener('keydown',unlock);document.removeEventListener('visibilitychange',visibility);stolen.current?.();Object.values(timers.current).forEach(id=>window.clearTimeout(id));window.clearTimeout(routineTimer.current);if(utterance.current&&'speechSynthesis' in window){utterance.current.onend=null;utterance.current.onerror=null;window.speechSynthesis.cancel();}};
  },[]);
  useEffect(()=>{if(chatOpen||keyboardOpen||duel){restoreButton();haltWalk();}},[chatOpen,keyboardOpen,duel]);
  useEffect(()=>{restoreButton();},[world]);
  useEffect(()=>{if(!prefs.voice||prefs.quiet||prefs.hidden||duel)stopVoice();},[prefs.voice,prefs.quiet,prefs.hidden,duel]);
  useEffect(()=>{if(prefs.quiet||prefs.hidden){clearRoutine();setMess([]);broomRef.current=false;setBroom(false);shovelRef.current=false;setShovel(false);setArmed(false);setBubble(null);setEffect(null);setMenu(false);window.clearTimeout(routineTimer.current);routineRef.current=null;setRoutine(null);}},[prefs.quiet,prefs.hidden]);
  const pet=()=>{record('pet');setHappy(true);speak({text:t('¡Ey! Así sí, humano.','Ei! Així sí, humà.','Hey! That is more like it, human.')});triggerHaptic('light');window.clearTimeout(timers.current.happy);timers.current.happy=window.setTimeout(()=>setHappy(false),1000);};
  const openGame=()=>{selectHandTool(null);onGame();};
  const chooseMovie=(m:CatalogMovie)=>{setBubble(null);setMenu(false);onMovie(m);};
  const right=pos.x>window.innerWidth/2;
  const above=pos.y>window.innerHeight*.55;
  if(keyboardOpen&&!chatOpen&&!duel)return null;
  if(duel)return <RiffiDuel lang={lang} signedIn={signedIn} onCancel={()=>setDuel(false)} onWin={()=>{record('duelWin');setPreference({...prefs,hidden:true});setDuel(false);}} onLose={async()=>{record('duelLoss');if(signedIn)await onSignOut();setDuel(false);}}/>;
  return createPortal(<div className={"riffi-companion-layer"+(chatOpen?" is-chatting":"")} aria-label="Riffi">
    {prefs.hidden?<button type="button" className="riffi-wake" aria-label={t('Mostrar a Riffi','Mostrar Riffi','Show Riffi')} onClick={()=>setPreference({...prefs,hidden:false})}>R</button>:<>
      {(broom||armed||shovel||tool)&&<div className="riffi-active-tool" role="group" aria-label={t('Herramienta seleccionada','Eina seleccionada','Selected tool')}>
        {broom?<CleanupIcon/>:shovel?<CleanupIcon shovel/>:armed?<Sword size={20}/>:<span aria-hidden="true">{tool==='water'?'💧':'🧀'}</span>}
        <span>{broom?t('Escoba','Escombra','Broom'):shovel?t('Pala','Pala','Shovel'):armed?t('Espada','Espasa','Sword'):tool==='water'?t('Agua','Aigua','Water'):t('Trampa','Trampa','Trap')}</span>
        <button type="button" onClick={()=>selectHandTool(null)} aria-label={t('Guardar herramienta','Desar eina','Put tool away')}><X size={18}/></button>
      </div>}
      {away&&!broom&&!shovel&&!armed&&!tool&&mess.length>0&&<button type="button" className="riffi-cleanup-shortcut" onClick={()=>selectHandTool('shovel')} aria-label={t('Recoger suciedad con la pala','Recollir brutícia amb la pala','Pick up mess with shovel')}><CleanupIcon shovel/><span>{mess.length}</span></button>}
      {scene&&<RiffiLifeScene scene={scene}/>}
      {bait&&<span className="riffi-bait" style={{left:bait.x+44,top:bait.y+90}} aria-hidden="true">🧀</span>}
      {mess.map(m=><button type="button" key={m.id} tabIndex={broom||shovel?0:-1} className={'riffi-mess '+(broom||shovel?'is-cleanable':'')+(m.kind==='puddle'?' riffi-puddle':'')} aria-label={t('Limpiar suciedad de Riffi','Netejar brutícia de Riffi','Clean Riffi’s mess')} style={{left:m.x,top:m.y,rotate:m.angle+'deg'}} onClick={()=>{if(broomRef.current||shovelRef.current){record('clean');sweepAt(m,shovelRef.current);setMess(old=>old.filter(x=>x.id!==m.id));}}}><svg viewBox="0 0 36 30" aria-hidden="true"><ellipse cx="18" cy="26" rx="15" ry="3" fill="#0005"/><path d="M9 24Q1 23 5 17Q7 14 12 14Q6 10 12 7Q15 6 18 7Q17 2 22 2Q27 3 24 8Q31 9 28 15Q35 17 32 23Q30 27 9 24Z" fill="#704723" stroke="#362516" strokeWidth="1.3"/><path d="M8 18q10 3 20 0M14 10q5 2 10 0" fill="none" stroke="#b58751" strokeWidth="1.8" strokeLinecap="round"/></svg></button>)}
      {sweep&&<span className={'riffi-sweep'+(sweep.shovel?' riffi-shovel-scoop':'')} style={{left:sweep.x,top:sweep.y}} aria-hidden="true">{sweep.shovel?<CleanupIcon shovel/>:<svg viewBox="0 0 80 80"><path d="M69 4 25 55" stroke="#c4a277" strokeWidth="6" strokeLinecap="round"/><path d="m18 46 20 15-16 17-20-15Z" fill="#d5b87b" stroke="#77522d" strokeWidth="2"/><path d="m9 60 17 13m-11-19 17 13" stroke="#8e6637" strokeWidth="2"/></svg>}</span>}

      {effect&&<svg key={effect.id} className={'riffi-prank riffi-prank-'+effect.kind} viewBox={'0 0 '+window.innerWidth+' '+window.innerHeight} aria-hidden="true">
        {effect.kind==='lightning'?<><polyline points={[effect.from.x+','+effect.from.y,((effect.from.x+effect.to.x)/2-12)+','+((effect.from.y+effect.to.y)/2+18),((effect.from.x+effect.to.x)/2+15)+','+((effect.from.y+effect.to.y)/2-13),effect.to.x+','+effect.to.y].join(' ')} className="riffi-bolt-glow"/><polyline points={[effect.from.x+','+effect.from.y,((effect.from.x+effect.to.x)/2-12)+','+((effect.from.y+effect.to.y)/2+18),((effect.from.x+effect.to.x)/2+15)+','+((effect.from.y+effect.to.y)/2-13),effect.to.x+','+effect.to.y].join(' ')} className="riffi-bolt-core"/></>:<path d={'M '+effect.from.x+' '+effect.from.y+' Q '+((effect.from.x+effect.to.x)/2)+' '+(Math.min(effect.from.y,effect.to.y)-45)+' '+effect.to.x+' '+effect.to.y} className={effect.kind==='fire'?'riffi-fire-stream':'riffi-fluid-stream'}/>}
        <g transform={'translate('+effect.to.x+' '+effect.to.y+')'}>{effect.kind==='spit'||effect.kind==='vomit'?<g className="riffi-splat"><path d="M -40 -8 Q -28 -22 -12 -15 Q -14 -40 3 -32 L 13 -15 Q 45 -33 42 -8 L 25 2 Q 49 15 24 22 L 9 14 Q 7 42 -9 34 L -15 12 Q -46 30 -38 8 Z"/>{Array.from({length:7},(_,i)=><ellipse key={i} cx={Math.cos(i*2.4)*54} cy={Math.sin(i*2.4)*38} rx={4+i%3} ry={3+i%2}/>)}</g>:<circle r="26" className="riffi-prank-ring"/>}{Array.from({length:10},(_,i)=><path key={i} d="M 0 0 L 12 -22 L 5 -33 L -4 -16 Z" transform={'rotate('+(i*36)+')'} className="riffi-prank-spark"/>)}</g>
      </svg>}
      {!away&&<div ref={mascot} className={'riffi-companion '+(happy?'is-happy':'')+(routine?' riffi-routine-'+routine:'')+(dead?' riffi-defeated':'')+(armed?' riffi-armed':'')+(walking?' riffi-walking':'')+(broom?' riffi-broom-target':'')+(fleeing?' riffi-fleeing':'')+(tool?' riffi-tool-target':'')+(jumping?' riffi-jumping':'')} style={{left:pos.x,top:pos.y,'--riffi-walk-ms':walkDuration+'ms','--riffi-facing':direction} as React.CSSProperties} data-dragging={!!drag.current}>
        <button type="button" className="riffi-avatar" aria-label={t('Riffi, abrir opciones o arrastrar','Riffi, obrir opcions o arrossegar','Riffi, open options or drag')} aria-expanded={menu}
          onPointerDown={e=>{touchAt.current=performance.now();const r=mascot.current?.getBoundingClientRect();haltWalk();drag.current={id:e.pointerId,x:e.clientX,y:e.clientY,origin:r?{x:r.left,y:r.top}:posRef.current,moved:false};dragged.current=false;e.currentTarget.setPointerCapture?.(e.pointerId);}}
          onPointerMove={e=>{const d=drag.current;if(!d||d.id!==e.pointerId)return;const dx=e.clientX-d.x,dy=e.clientY-d.y;if(Math.abs(dx)+Math.abs(dy)>7){d.moved=true;dragged.current=true;setPos(clamp({x:d.origin.x+dx,y:d.origin.y+dy}));}}}
          onPointerUp={()=>{if(drag.current&&!drag.current.moved&&performance.now()-touchAt.current>600&&!broomRef.current&&!shovelRef.current&&!toolRef.current&&!armed){record('tickle');setHappy(true);window.clearTimeout(timers.current.happy);timers.current.happy=window.setTimeout(()=>setHappy(false),1200);dragged.current=true;}drag.current=null;}} onPointerCancel={()=>{drag.current=null;}}
          onClick={()=>{if(dragged.current){dragged.current=false;return;}if(awayRef.current)return;if(toolRef.current){useTool();return;}if(broomRef.current){chaseAway();return;}if(shovelRef.current){selectHandTool(null);setMenu(true);return;}if(armed){strike();return;}if(dead)return;if(chatOpen){setChatOpen(false);stopVoice();return;}setMenu(v=>!v);setBubble(null);}}>
          <span className="riffi-rat-fallback" style={{visibility:avatarReady?'hidden':'visible'}} aria-hidden="true">
            <svg viewBox="0 0 120 130" width="100%" height="100%">
              <defs><radialGradient id="riffi-rat-fur"><stop stopColor="#837883"/><stop offset="1" stopColor="#37313f"/></radialGradient><linearGradient id="riffi-rat-wrap" x2=".8" y2="1"><stop stopColor="#f3ede1"/><stop offset="1" stopColor="#b5a99b"/></linearGradient></defs>
              <path d="M47 98 Q14 113 12 86 Q10 75 20 73" fill="none" stroke="#996978" strokeWidth="5" strokeLinecap="round"/>
              <ellipse cx="36" cy="31" rx="14" ry="17" fill="#403846"/><ellipse cx="84" cy="31" rx="14" ry="17" fill="#403846"/><ellipse cx="36" cy="31" rx="9" ry="12" fill="#986877"/><ellipse cx="84" cy="31" rx="9" ry="12" fill="#986877"/>
              <path d="M41 70 L29 102 L43 109 L49 95 L49 116 L61 116 L64 96 L70 116 L84 116 L78 72 Z" fill="#211c2c" stroke="#665775" strokeWidth="2"/>
              <path d="M78 77 L94 88 L100 82" fill="none" stroke="#332c3d" strokeWidth="11" strokeLinecap="round"/>
              <path d="M98 85 L102 66" stroke="#3b2b28" strokeWidth="6" strokeLinecap="round"/><path d="M99 68 L104 39 L112 32 L113 48 L108 69 Z" fill="#b9c3d1" stroke="#f3f5ff" strokeWidth="1.2"/>
              <ellipse cx="60" cy="49" rx="29" ry="32" fill="url(#riffi-rat-fur)"/>
              <ellipse cx="60" cy="23" rx="30" ry="14" fill="url(#riffi-rat-wrap)"/><path d="M31 25 Q61 9 89 26 M35 31 Q60 17 85 32" fill="none" stroke="#bcaf9b" strokeWidth="4" strokeLinecap="round"/><path d="M86 29 L92 45" stroke="#d8cdbb" strokeWidth="7" strokeLinecap="round"/>
              {[47,73].map((x,i)=><g key={x}><ellipse cx={x} cy="48" rx="10" ry="6" fill="#d8d0c6"/><ellipse cx={x} cy="48" rx="4" ry="5" fill="#d9a14d"/><ellipse cx={x} cy="48" rx="2" ry="4" fill="#211723"/><path d={i===0?'M37 41 L56 46':'M64 46 L83 41'} stroke="#312936" strokeWidth="6" strokeLinecap="round"/></g>)}
              <ellipse cx="60" cy="62" rx="16" ry="12" fill="#938188"/><ellipse cx="60" cy="57" rx="7" ry="4" fill="#251c29"/><path d="M53 69 L67 69" stroke="#30222d" strokeWidth="3"/><path d="M57 69 V73 M63 69 V73" stroke="#e6d9bb" strokeWidth="4"/>
              <path d="M48 61 L23 57 M48 65 L21 69 M72 61 L96 57 M72 65 L99 69" stroke="#b8abb0" strokeWidth="1" fill="none"/>
              <path d="M48 77 Q60 91 73 77" stroke="#d4ae63" strokeWidth="3" fill="none"/><rect x="57" y="84" width="6" height="8" rx="1" fill="#d4ae63"/>
              <g transform="translate(49 15) rotate(-4)"><rect width="25" height="17" fill="#bd1e2d"/><path d="M12.5 1 L23 8.5 L12.5 16 L2 8.5 Z" fill="#fff9ec"/><circle cx="10" cy="8" r="4" fill="#17784b"/><circle cx="11.5" cy="7" r="3.3" fill="#fff9ec"/><path d="M16 5 L17 7 L19 7 L18 9 L19 11 L17 11 L16 13 L15 11 L13 11 L14 9 L13 7 L15 7 Z" fill="#17784b"/></g>
            </svg></span>
          <RiffiAvatar3D mood={dead?'dead':chewing?'eat':walking||fleeing?'walk':routine||'idle'} happy={happy||lifeMood(life)==='happy'} talking={speaking} facing={direction} onReady={setAvatarReady}/>
          <span className="riffi-avatar-name">RIFFI</span>
        </button>
        {routine&&<div className={'riffi-routine-scene riffi-scene-'+routine} aria-hidden="true">{routine==='eat'?<><span className="riffi-snack">🍿</span><i className="riffi-crumb">✦</i></>:routine==='sleep'?<><span className="riffi-pillow"/><span className="riffi-zzz">Z z z</span></>:routine==='bathroom'?<div className="riffi-bathroom"><span>WC</span><i/><small>🚽</small></div>:routine==='date'?<><div className="riffi-date-set"><div className="riffi-bed"><div className="riffi-bed-headboard"/><div className="riffi-bed-pillow"/><div className="riffi-bed-pillow second"/><div className="riffi-bed-pair"><span className="riffi-bed-face"><i/><i/></span><span className="riffi-bed-face riffina-face"><i/><i/></span></div><div className="riffi-bed-duvet"/><div className="riffi-bed-curtain"/></div><span className="riffi-date-hearts">♥ ♡ ♥</span><span className="riffi-date-caption">{t('No molestar','No molesteu','Do not disturb')}</span></div></>:<span className="riffi-dance-notes">♪ ♫</span>}</div>}
        {(bubble||menu)&&<div className={'riffi-companion-panel '+(right?'is-right':'is-left')+' '+(above?'is-above':'is-below')}>
          <div className="riffi-companion-title"><strong>Riffi</strong><button type="button" aria-label={t('Cerrar mensaje','Tancar missatge','Close message')} onClick={()=>{setBubble(null);setMenu(false);}}><X size={15}/></button></div>
          {menu?<div className="riffi-companion-menu">
            <div className="riffi-tool-picker" role="group" aria-label={t('Herramientas','Eines','Tools')}>
              <button type="button" onClick={()=>selectHandTool('shovel')}><CleanupIcon shovel/><span>{t('Pala','Pala','Shovel')}</span><small>{t('Recoger','Recollir','Pick up')}</small></button>
              <button type="button" onClick={()=>selectHandTool('broom')}><CleanupIcon/><span>{t('Escoba','Escombra','Broom')}</span><small>{t('Barrer','Escombrar','Sweep')}</small></button>
              <button type="button" onClick={()=>selectHandTool('sword')}><Sword size={24}/><span>{t('Espada','Espasa','Sword')}</span><small>{t('Combatir','Combatre','Fight')}</small></button>
            </div>
            <RiffiLifeStatus life={life} lang={lang}/>
            <button type="button" onClick={()=>{setMenu(false);if(!stealButton())speak({text:t('No veo ningún botón apetitoso aquí.','No veig cap botó apetitós.','No tasty buttons here.')});}}> {t('Cómete un botón','Menja un botó','Eat a button')}</button>
            <button type="button" onClick={()=>{clearRoutine();record('feed');doRoutine('eat');}}>🧀 {t('Dar comida','Donar menjar','Feed')}</button>
            <button type="button" onClick={()=>{clearRoutine();shovelRef.current=false;setShovel(false);toolRef.current='water';setTool('water');setArmed(false);broomRef.current=false;setBroom(false);speak({text:t('¿Agua? No te atrevas.','Aigua? No t’atreveixis.','Water? Do not dare.')});}}>💧 {t('Pistola de agua','Pistola d’aigua','Water gun')}</button>
            <button type="button" onClick={placeBait}>🧀 {t('Trampa de queso','Trampa de formatge','Cheese trap')}</button>
            <button type="button" onClick={()=>{setMenu(false);advancedPrank();}}>✦ {t('Travesura sorpresa','Entremaliadura sorpresa','Surprise prank')}</button>
            <button type="button" className="riffi-chat-entry" onClick={()=>{clearRoutine();stopVoice();record('chat');setChatOpen(true);}}><MessageCircle size={16}/>{t('Hablar con Riffi','Parlar amb Riffi','Chat with Riffi')}</button>
            <button type="button" onClick={()=>{setMenu(false);doRoutine();}}><Heart size={16}/>{t('¿Qué haces, Riffi?','Què fas, Riffi?','What are you up to?')}</button>
            <button type="button" onClick={()=>{setMenu(false);move(true);}}>{t('Pasear y hacer travesuras','Passejar i fer entremaliadures','Roam and cause trouble')}</button>
            <button type="button" onClick={()=>{setMenu(false);dropMess(posRef.current);speak({text:t('Te dejo un regalito.','Et deixo un regalet.','A little gift for you.')});}}>{t('Dejar un regalito','Deixar un regalet','Leave a little gift')}</button>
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
      </div>}
    </>}
    <RiffiChat life={life} open={chatOpen&&!prefs.hidden} lang={lang} movies={movies} matches={matches} onClose={()=>{setChatOpen(false);stopVoice();}} onVoice={text=>say(text,true)} onMovie={movie=>{setChatOpen(false);chooseMovie(movie);}}/>
  </div>,document.body);
}
