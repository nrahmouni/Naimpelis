/** Riffi's local simulation. No account data, no network calls, no background work. */
export type LifeAction='eat'|'sleep'|'bathroom'|'date'|'dance'|'walk'|'parkour'|'prank'|'recommend'|'joke'|'cat'|'family'|'party'|'argument'|'sick'|'revenge';
export type LifeEvent='pet'|'tickle'|'broom'|'water'|'trap'|'feed'|'clean'|'chat'|'duelWin'|'duelLoss';
export type LifeState={version:1;born:number;updated:number;hunger:number;energy:number;bladder:number;boredom:number;affection:number;anger:number;social:number;visits:number;care:number;chases:number;pranks:number;lastAction:LifeAction|null;lastEvent:LifeEvent|null};
const KEY='riffan:riffi:life:v1';
const clamp=(n:number)=>Math.max(0,Math.min(100,n));
export const newLife=(now=Date.now()):LifeState=>({version:1,born:now,updated:now,hunger:22,energy:85,bladder:12,boredom:25,affection:50,anger:8,social:35,visits:1,care:0,chases:0,pranks:0,lastAction:null,lastEvent:null});
export function advanceLife(s:LifeState,now:number):LifeState{
  const min=Math.max(0,Math.min(60,(now-s.updated)/60000));
  return {...s,updated:Math.max(s.updated,now),hunger:clamp(s.hunger+min*3),energy:clamp(s.energy-min*2.2),bladder:clamp(s.bladder+min*2.4),boredom:clamp(s.boredom+min*4),anger:clamp(s.anger-min*1.1),social:clamp(s.social+min*1.8)};
}
export function loadLife(now=Date.now()):LifeState{
  const initial=newLife(now);
  try{
    const p=JSON.parse(localStorage.getItem(KEY)||'null');
    if(!p||p.version!==1)return initial;
    const valid=(key:keyof LifeState,fallback:number)=>typeof p[key]==='number'&&Number.isFinite(p[key])?p[key]:fallback;
    const state={...initial,born:Math.min(now,Math.max(0,valid('born',now))),updated:Math.min(now,Math.max(0,valid('updated',now)))};
    for(const k of ['hunger','energy','bladder','boredom','affection','anger','social'] as const)state[k]=clamp(valid(k,initial[k]));
    for(const k of ['visits','care','chases','pranks'] as const)state[k]=Math.max(0,Math.floor(valid(k,initial[k])));
    state.visits++;
    return advanceLife(state,now);
  }catch{return initial;}
}
export function saveLife(state:LifeState){try{localStorage.setItem(KEY,JSON.stringify(state));}catch{}}
export function reactLife(s:LifeState,event:LifeEvent):LifeState{
  const n={...s,lastEvent:event};
  if(event==='pet'||event==='tickle'||event==='feed'){n.care++;n.affection=clamp(n.affection+10);n.anger=clamp(n.anger-14);}
  if(event==='feed'){n.hunger=clamp(n.hunger-38);n.bladder=clamp(n.bladder+8);}
  if(event==='broom'||event==='trap'||event==='water'||event==='duelWin'){n.chases++;n.anger=clamp(n.anger+25);n.affection=clamp(n.affection-8);}
  if(event==='chat'||event==='tickle'||event==='clean'||event==='duelLoss')n.boredom=clamp(n.boredom-20);
  return n;
}
export function lifeMood(s:LifeState){
  if(s.anger>67)return 'angry';
  if(s.energy<30)return 'tired';
  if(s.hunger>65)return 'hungry';
  if(s.affection>75)return 'happy';
  if(s.boredom>65)return 'bored';
  return 'serious';
}
export function decideLife(s:LifeState,random=Math.random()):LifeAction{
  const choices:[LifeAction,number][]=[
    ['eat',s.hunger>70?95:8+s.hunger*.22],['sleep',s.energy<25?100:(100-s.energy)*.25],
    ['bathroom',s.bladder>72?110:s.bladder*.18],['revenge',s.anger>60?70:2],
    ['sick',s.hunger<8&&s.lastAction==='eat'?65:1],['date',s.social*.27+3],
    ['family',s.social*.15+1],['party',s.social*.18+1],['argument',s.social*.1+s.anger*.12],
    ['cat',6],['prank',12+s.boredom*.32],['parkour',9+s.boredom*.18],['walk',12],
    ['dance',5+s.boredom*.15],['recommend',15],['joke',12]
  ];
  // Urgent biological needs always outrank entertainment.
  if(s.bladder>=85)return 'bathroom';if(s.energy<=15)return 'sleep';if(s.hunger>=85)return 'eat';
  const pool=choices.filter(([a])=>a!==s.lastAction);
  let r=Math.max(0,Math.min(.999999,random))*pool.reduce((a,[,w])=>a+w,0);
  for(const [a,w] of pool){r-=w;if(r<0)return a;}return 'walk';
}
export function finishLife(s:LifeState,action:LifeAction):LifeState{
  const n={...s,lastAction:action};
  if(action==='eat'){n.hunger=clamp(n.hunger-44);n.bladder=clamp(n.bladder+12);}
  if(action==='sleep')n.energy=clamp(n.energy+58);
  if(action==='bathroom')n.bladder=clamp(n.bladder-72);
  if(['date','family','party','argument'].includes(action))n.social=clamp(n.social-46);
  if(['walk','parkour','dance','prank','party','revenge'].includes(action))n.energy=clamp(n.energy-6);
  if(['prank','revenge'].includes(action))n.pranks++;
  if(action==='revenge')n.anger=clamp(n.anger-30);
  if(action==='sick'){n.energy=clamp(n.energy-12);n.hunger=clamp(n.hunger+16);}
  n.boredom=clamp(n.boredom-15);
  return n;
}
