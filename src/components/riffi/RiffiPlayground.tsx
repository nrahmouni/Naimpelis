import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bot, Heart, Rocket, Orbit, Sparkles, RotateCcw, X, Crosshair, Trophy } from 'lucide-react';
import type { AppLanguage } from '../../types';
import { pickLang } from '../../utils/i18n';
import { useBackInterceptor } from '../../lib/backInterceptor';
import { useFocusTrap } from '../../utils/useFocusTrap';
import { triggerHaptic } from '../../utils/haptics';
import { createRiffiEngine, type RiffiWeapon, type RiffiTarget } from './riffiEngine';
import './riffi.css';

const RECORD='riffan:riffi:best:v1';
function readBest(){try{return Math.max(0,Number(localStorage.getItem(RECORD))||0);}catch{return 0;}}
type Impact={id:number;x:number;y:number;width:number;height:number;mode:RiffiWeapon;label:string};
const targetSelector='[data-workspace-scroll] :is(.rtv-cinematic-card,.rtv-poster-art,.rtv-channel-row,.rtv-match-card,.nc-game-card,.rtv-track-row,article,a,button),.rtv-premium-header,.rtv-desktop-rail,.rtv-premium-bottom-nav';

export function RiffiPlayground({lang,onClose}:{lang:AppLanguage;onClose:()=>void}){
  const t=(es:string,ca:string,en:string)=>pickLang(lang,{es,ca,en});
  const dialog=useRef<HTMLDivElement>(null),canvas=useRef<HTMLCanvasElement>(null),arena=useRef<HTMLDivElement>(null);
  const engine=useRef<ReturnType<typeof createRiffiEngine>|null>(null);
  const timers=useRef(new Set<number>()),animations=useRef(new Set<Animation>());
  const generation=useRef(0),lastFire=useRef(0),serial=useRef(0);
  const [weapon,setWeapon]=useState<RiffiWeapon>('rocket');
  const [score,setScore]=useState(0),[best,setBest]=useState(readBest),[pets,setPets]=useState(0);
  const [fallback,setFallback]=useState(false),[impacts,setImpacts]=useState<Impact[]>([]),[damage,setDamage]=useState<Impact[]>([]);
  const [aim,setAim]=useState({x:0,y:0}),[keyboardAim,setKeyboardAim]=useState(false);
  const [message,setMessage]=useState(t('¡Apunta a cualquier tarjeta!','Apunta a qualsevol targeta!','Aim at any card!'));
  const close=()=>onClose();
  useBackInterceptor(true,'riffi-playground',close,{priority:80,lockScroll:true});
  useFocusTrap(true,close,dialog);
  const later=(callback:()=>void,ms:number)=>{const timer=window.setTimeout(()=>{timers.current.delete(timer);callback();},ms);timers.current.add(timer);};
  const cancelEffects=()=>{generation.current++;for(const timer of timers.current)window.clearTimeout(timer);timers.current.clear();for(const animation of animations.current)animation.cancel();animations.current.clear();engine.current?.clear();};
  useEffect(()=>{
    const node=canvas.current;
    if(!node)return;
    const reduce=typeof window.matchMedia==='function'&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if(reduce){setFallback(true);return;}
    let instance:ReturnType<typeof createRiffiEngine>|null=null;
    try{instance=createRiffiEngine(node);engine.current=instance;}catch{setFallback(true);}
    const lost=(e:Event)=>{e.preventDefault();instance?.dispose();instance=null;engine.current=null;setFallback(true);};
    node.addEventListener('webglcontextlost',lost);
    return ()=>{node.removeEventListener('webglcontextlost',lost);cancelEffects();instance?.dispose();engine.current=null;};
  },[]);
  useEffect(()=>()=>cancelEffects(),[]);
  useEffect(()=>{const update=()=>{if(document.hidden){cancelEffects();setImpacts([]);}};document.addEventListener('visibilitychange',update);return ()=>document.removeEventListener('visibilitychange',update);},[]);
  const setRecord=(value:number)=>{setBest(old=>{const next=Math.max(old,value);try{localStorage.setItem(RECORD,String(next));}catch{}return next;});};
  const scoreRef=useRef(0);
  const repair=()=>{cancelEffects();setImpacts([]);setDamage([]);setScore(0);scoreRef.current=0;setMessage(t('¡Como nuevo!','Com nou!','Good as new!'));};
  const pet=()=>{engine.current?.pet();setPets(n=>n+1);setMessage(t('¡Riffi está feliz!','Riffi està content!','Riffi is happy!'));triggerHaptic('light');};
  const fire=(x:number,y:number)=>{
    const now=performance.now();if(now-lastFire.current<260)return;lastFire.current=now;
    const underneath=document.elementsFromPoint(x,y).map(el=>el.closest<HTMLElement>(targetSelector)).find(el=>el&&!el.closest('.riffi-overlay')&&el.getBoundingClientRect().width>12);
    const rect=underneath?.getBoundingClientRect();
    const target:RiffiTarget={x,y,width:Math.min(300,rect?.width||80),height:Math.min(240,rect?.height||80),color:'#c7a6ff'};
    const ticket=generation.current,mode=weapon;
    const hit=()=>{
      if(ticket!==generation.current)return;
      const id=++serial.current;
      const bounds=underneath?.getBoundingClientRect();
      const clippedWidth=Math.min(300,bounds?.width||96),clippedHeight=Math.min(200,bounds?.height||96);
      const impact={id,x,y,width:clippedWidth,height:clippedHeight,mode,label:underneath?'+100':'+25'};
      setImpacts(old=>[...old.slice(-5),impact]);
      if(underneath)setDamage(old=>[...old.slice(-11),impact]);
      later(()=>setImpacts(old=>old.filter(impact=>impact.id!==id)),1050);
      // Only animate the rendered surface; no DOM deletion, navigation or media changes.
      if(underneath&&underneath.isConnected&&typeof underneath.animate==='function'&&!fallback&&underneath.offsetWidth<window.innerWidth*.96){
        try{
          const animation=underneath.animate([{transform:'none',opacity:1},{transform:mode==='gravity'?'perspective(400px) rotateY(18deg) scale(.93)':'perspective(400px) rotateZ(-3deg) translateY(5px) scale(.97)',opacity:.28},{transform:'none',opacity:1}],{duration:540,easing:'cubic-bezier(.2,.8,.2,1)'});
          animations.current.add(animation);animation.onfinish=()=>animations.current.delete(animation);animation.oncancel=()=>animations.current.delete(animation);
        }catch{}
      }
      scoreRef.current+=underneath?100:25;setScore(scoreRef.current);setRecord(scoreRef.current);
      triggerHaptic('light');
    };
    if(engine.current){engine.current.aim(x,y);engine.current.fire(target,mode,hit);}
    else hit();
  };
  const key=(e:React.KeyboardEvent<HTMLDivElement>)=>{
    const rect=arena.current?.getBoundingClientRect();if(!rect)return;
    if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Enter',' '].includes(e.key))return;
    e.preventDefault();e.stopPropagation();
    const point=keyboardAim?aim:{x:rect.width*.5,y:rect.height*.42};
    if(e.key==='Enter'||e.key===' '){fire(point.x,point.y);return;}
    const next={x:Math.min(rect.width-18,Math.max(18,point.x+(e.key==='ArrowRight'?45:e.key==='ArrowLeft'?-45:0))),y:Math.min(rect.height-100,Math.max(80,point.y+(e.key==='ArrowDown'?45:e.key==='ArrowUp'?-45:0)))};
    setKeyboardAim(true);setAim(next);engine.current?.aim(next.x,next.y);
  };
  const weapons=[{id:'rocket' as const,Icon:Rocket,label:t('Cohete','Coet','Rocket')},{id:'meteor' as const,Icon:Sparkles,label:t('Meteoro','Meteor','Meteor')},{id:'gravity' as const,Icon:Orbit,label:t('Gravedad','Gravetat','Gravity')}];
  return createPortal(<div ref={dialog} className="riffi-overlay" role="dialog" aria-modal="true" aria-label="Riffi" tabIndex={-1}>
    <canvas ref={canvas} className="riffi-canvas" aria-hidden="true"/>
    <div className="riffi-arena" ref={arena} tabIndex={0} role="button" aria-label={t('Apunta con las flechas y dispara con Enter','Apunta amb les fletxes i dispara amb Enter','Aim with arrow keys and fire with Enter')} onKeyDown={key} onPointerMove={e=>{engine.current?.aim(e.clientX,e.clientY);}} onClick={e=>{setKeyboardAim(false);fire(e.clientX,e.clientY);}}/>
    {fallback&&<div className="riffi-fallback" aria-hidden="true"><div className="riffi-fallback-head"><i/><i/></div><div className="riffi-fallback-body">R</div></div>}
    {keyboardAim&&<Crosshair className="riffi-crosshair" style={{left:aim.x,top:aim.y}} aria-hidden="true"/>}
    <div className="riffi-hud">
      <div className="riffi-brand"><Bot size={23}/><div><strong>RIFFI</strong><small>{t('MODO CAOS','MODE CAOS','CHAOS MODE')}</small></div></div>
      <div className="riffi-score"><Trophy size={17}/><div><strong>{score.toLocaleString()}</strong><small>{t('Récord','Rècord','Best')} {best.toLocaleString()}</small></div></div>
      <button type="button" className="riffi-close" onClick={close} aria-label={t('Cerrar Riffi','Tancar Riffi','Close Riffi')}><X size={25}/></button>
    </div>
    <div className="riffi-dialogue" role="status">{message}</div>
    {damage.map(hit=><div key={hit.id} className={'riffi-damage riffi-impact-'+hit.mode} style={{left:hit.x,top:hit.y,width:hit.width,height:hit.height}} aria-hidden="true"><span className="riffi-crack"/></div>)}
    {impacts.map(hit=><div key={hit.id} className={'riffi-impact riffi-impact-'+hit.mode} style={{left:hit.x,top:hit.y,width:hit.width,height:hit.height}} aria-hidden="true"><span className="riffi-crack"/><span className="riffi-points">{hit.label}</span>{fallback&&Array.from({length:8},(_,i)=><i key={i} style={{transform:'rotate('+(i*45)+'deg)'}}/>)}</div>)}
    <div className="riffi-controls">
      <button type="button" className="riffi-pet" onClick={pet}><Heart size={20}/><span>{t('Mimos','Mims','Pet')} {pets>0&&pets}</span></button>
      {weapons.map(({id,Icon,label})=><button type="button" key={id} aria-pressed={weapon===id} onClick={()=>{setWeapon(id);setMessage(label+' · '+t('¡Dispara!','Dispara!','Fire!'));}}><Icon size={22}/><span>{label}</span></button>)}
      <button type="button" onClick={repair}><RotateCcw size={21}/><span>{t('Reparar','Reparar','Repair')}</span></button>
    </div>
  </div>,document.body);
}
