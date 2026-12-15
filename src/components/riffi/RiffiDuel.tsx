import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Sword,Shield,X,Heart,Zap,Trophy} from 'lucide-react';
import type {AppLanguage} from '../../types';
import {pickLang} from '../../utils/i18n';
import {useBackInterceptor} from '../../lib/backInterceptor';
import {useFocusTrap} from '../../utils/useFocusTrap';
import {RiffiAvatar3D} from './RiffiAvatar3D';

type Phase='intro'|'ready'|'warning'|'counter'|'won'|'lost';
type Combat={hp:number;boss:number;round:number;phase:Phase;guard:boolean};
const difficulty=(boss:number)=>boss<=30?3:boss<=65?2:1;
const start:Combat={hp:100,boss:100,round:0,phase:'intro',guard:false};
export function RiffiDuel({lang,signedIn,onWin,onLose,onCancel}:{lang:AppLanguage;signedIn:boolean;onWin:()=>void;onLose:()=>Promise<void>|void;onCancel:()=>void}){
  const t=(es:string,ca:string,en:string)=>pickLang(lang,{es,ca,en});
  const [combat,setCombat]=useState(start),[ready,setReady]=useState(false),[slash,setSlash]=useState(0),[busy,setBusy]=useState(false),[failure,setFailure]=useState(false);
  const state=useRef(combat);state.current=combat;
  const dialog=useRef<HTMLDivElement>(null),finished=useRef(false);
  const transition=(next:Combat)=>{state.current=next;setCombat(next);};
  useBackInterceptor(true,'riffi-duel',()=>{if(!finished.current)onCancel();},{priority:95,lockScroll:true});
  useFocusTrap(true,()=>{if(!finished.current)onCancel();},dialog);
  useEffect(()=>{
    if(!['ready','warning','counter'].includes(combat.phase))return;
    const advance=()=>{
      const c=state.current;
      if(c.phase==='ready'){transition({...c,phase:'warning',guard:false});return;}
      if(c.phase==='warning'){const hp=Math.max(0,c.hp-(c.guard?0:20+difficulty(c.boss)*5));transition({...c,hp,phase:hp===0?'lost':'counter'});return;}
      if(c.phase==='counter')transition({...c,round:c.round+1,phase:'ready',guard:false});
    };
    const timer=window.setTimeout(advance,combat.phase==='ready'?1000-difficulty(combat.boss)*100:combat.phase==='warning'?2050-difficulty(combat.boss)*250:2450-difficulty(combat.boss)*220);
    return()=>window.clearTimeout(timer);
  },[combat.phase,combat.round,combat.boss]);
  const guard=()=>{const c=state.current;if(c.phase==='warning'&&!c.guard)transition({...c,guard:true});};
  const attack=()=>{const c=state.current;if(c.phase!=='counter')return;setSlash(s=>s+1);const boss=Math.max(0,c.boss-(c.guard?25:20));transition({...c,boss,round:c.round+1,phase:boss===0?'won':'ready',guard:false});};
  const loss=async()=>{if(finished.current)return;finished.current=true;setBusy(true);setFailure(false);try{await onLose();}catch{finished.current=false;setBusy(false);setFailure(true);}};
  return createPortal(<div className="riffi-duel" role="dialog" aria-modal="true" aria-label="Riffi boss" ref={dialog} tabIndex={-1}>
    <div className="riffi-duel-top"><span>RIFFI / BOSS FIGHT · {t('FASE','FASE','PHASE')} {difficulty(combat.boss)}/3</span><button type="button" disabled={busy} onClick={onCancel} aria-label={t('Salir del duelo','Sortir del duel','Leave duel')}><X/></button></div>
    <div className="riffi-duel-stats"><div><span><Heart size={15}/> {t('Tu vida','La teva vida','Your HP')} {combat.hp}%</span><i><b style={{width:combat.hp+'%'}}/></i></div><div><span>RIFFI {combat.boss}%</span><i><b style={{width:combat.boss+'%'}}/></i></div></div>
    <div className={'riffi-duel-stage phase-'+combat.phase+' rage-'+difficulty(combat.boss)}>
      {!ready&&<span className="riffi-boss-fallback" aria-hidden="true">🐀</span>}
      <RiffiAvatar3D mood={combat.phase==='won'?'dead':difficulty(combat.boss)===3?'rage':'boss'} happy={false} onReady={setReady}/>
      {slash>0&&<div key={slash} className="riffi-duel-slash" aria-hidden="true"/>}
    </div>
    <div className="riffi-duel-panel">
      {combat.phase==='intro'?<><h2>{t('¿Me quieres ocultar? ¡Pues pelea!','Em vols amagar? Lluita!','Hide me? Fight me!')}</h2><p>{signedIn?t('Si ganas, Riffi desaparece. Si pierdes, se cerrará tu sesión de RiffanTV. Puedes abandonar sin penalización.','Si guanyes, Riffi desapareix. Si perds, es tancarà la sessió. Pots abandonar.','Win to hide Riffi. Lose and your RiffanTV session will end. You can leave without penalty.'):t('Si ganas, Riffi desaparece. Si pierdes, vuelves al menú.','Si guanyes, Riffi desapareix. Si perds, tornes al menú.','Win to hide Riffi. Lose to return to the menu.')}</p><button type="button" className="riffi-duel-primary" onClick={()=>transition({...start,phase:'ready'})}><Sword/>{t('Aceptar duelo','Acceptar duel','Accept duel')}</button></>:
      combat.phase==='won'?<><Trophy/><h2>{t('¡Has derrotado a Riffi!','Has derrotat Riffi!','Riffi defeated!')}</h2><button type="button" className="riffi-duel-primary" onClick={()=>{if(!finished.current){finished.current=true;onWin();}}}>{t('Ocultar a Riffi','Amagar Riffi','Hide Riffi')}</button></>:
      combat.phase==='lost'?<><h2>{t('RIFFI GANA','RIFFI GUANYA','RIFFI WINS')}</h2><p>{signedIn?t('Has perdido el duelo. Riffi se queda con la victoria.','Has perdut el duel.','You lost the duel.'):t('¡Vuelve a intentarlo!','Torna-ho a provar!','Try again!')}</p>{failure&&<p role="alert">{t('No se pudo cerrar la sesión.','No s’ha pogut tancar la sessió.','Sign-out failed.')}</p>}<button type="button" className="riffi-duel-primary" disabled={busy} onClick={()=>void loss()}>{signedIn?t('Aceptar derrota y cerrar sesión','Acceptar derrota i tancar sessió','Accept defeat and sign out'):t('Volver','Tornar','Return')}</button></>:
      <><h2 aria-live="polite">{combat.phase==='warning'?(combat.guard?t('¡Bloqueado!','Bloquejat!','Blocked!'):t('¡RIFFI ATACA!','RIFFI ATACA!','RIFFI ATTACKS!')):combat.phase==='counter'?t('¡Contraataca ahora!','Contraataca ara!','Counterattack now!'):t('Prepárate…','Prepara’t…','Get ready…')}</h2><div className="riffi-duel-actions"><button type="button" disabled={combat.phase!=='warning'||combat.guard} onClick={guard}><Shield/>{t('Bloquear','Bloquejar','Block')}</button><button type="button" disabled={combat.phase!=='counter'} onClick={attack}><Sword/>{t('Atacar','Atacar','Attack')}</button></div><small>{t('Bloquea cuando te avise y ataca durante la apertura.','Bloqueja l’atac i contraataca.','Block the warning, then counterattack.')}</small></>}
    </div>
  </div>,document.body);
}
