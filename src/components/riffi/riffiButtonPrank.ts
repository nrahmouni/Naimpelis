/** Temporary, opt-in visual prank. Never removes the source node or changes its handler. */
const SELECTOR='button[data-riffi-stealable]';
export const RIFFI_RETURN_MS=10000;
type Point={x:number;y:number};
export function stealRiffiButton(mouth:Point,onBite:()=>void,onRestore:()=>void):(()=>void)|null{
  const candidates=Array.from(document.querySelectorAll<HTMLButtonElement>(SELECTOR)).filter(button=>{
    if(button.disabled||button.matches(':focus')||button.closest('[inert],[aria-hidden="true"],[aria-modal="true"],.riffi-companion-layer')||button.hasAttribute('data-riffi-stolen'))return false;
    const rect=button.getBoundingClientRect(),style=getComputedStyle(button);
    if(rect.width<24||rect.height<24||rect.width>250||rect.top<72||rect.bottom>window.innerHeight-80||rect.left<0||rect.right>window.innerWidth||style.visibility!=='visible'||style.display==='none'||Number(style.opacity)<.7)return false;
    const hit=document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2);
    return hit===button||Boolean(hit&&button.contains(hit));
  });
  const button=candidates[Math.floor(Math.random()*candidates.length)];
  if(!button)return null;
  const r=button.getBoundingClientRect(),style=getComputedStyle(button);
  const prop=(name:string)=>style.getPropertyValue(name);
  const copy=document.createElement('div');copy.className='riffi-button-bite';copy.setAttribute('aria-hidden','true');
  Object.assign(copy.style,{left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px',color:prop('color'),background:prop('background-color'),border:prop('border'),borderRadius:prop('border-radius'),fontSize:prop('font-size'),fontWeight:prop('font-weight'),flexDirection:prop('flex-direction')==='column'?'column':'row'});
  const icon=button.querySelector('svg');
  if(icon){const cloned=icon.cloneNode(true) as SVGElement;cloned.removeAttribute('id');cloned.querySelectorAll('[id]').forEach(n=>n.removeAttribute('id'));copy.append(cloned);}
  const label=button.textContent?.trim().slice(0,40);
  if(label){const text=document.createElement('span');text.textContent=label;copy.append(text);}
  if(!label&&!icon)copy.textContent='✦';
  document.body.append(copy);
  button.setAttribute('data-riffi-stolen','true');
  let done=false,biteTimer=0,removeTimer=0,returnTimer=0;
  let animation:Animation|undefined;
  const restore=()=>{
    if(done)return;done=true;
    window.clearTimeout(biteTimer);window.clearTimeout(removeTimer);window.clearTimeout(returnTimer);
    animation?.cancel();copy.remove();button.removeAttribute('data-riffi-stolen');onRestore();
  };
  returnTimer=window.setTimeout(restore,RIFFI_RETURN_MS);
  const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const dx=mouth.x-r.left-r.width/2,dy=mouth.y-r.top-r.height/2;
  if(!reduced&&typeof copy.animate==='function'){
    try{animation=copy.animate([{transform:'translate(0,0) scale(1)',opacity:1,offset:0},{transform:'translate('+dx*.45+'px,'+(dy*.45-30)+'px) rotate(15deg) scale(.85)',opacity:1,offset:.46},{transform:'translate('+dx+'px,'+dy+'px) rotate(-8deg) scale(.38)',opacity:1,offset:.85},{transform:'translate('+dx+'px,'+dy+'px) scale(.02)',opacity:0,offset:1}],{duration:1200,easing:'cubic-bezier(.25,.65,.25,1)',fill:'forwards'});}catch{}
  }
  if(!animation){copy.style.transform='translate('+dx+'px,'+dy+'px) scale(.4)';}
  biteTimer=window.setTimeout(()=>{if(!done)onBite();},reduced?50:850);
  removeTimer=window.setTimeout(()=>copy.remove(),reduced?400:1250);
  return restore;
}
