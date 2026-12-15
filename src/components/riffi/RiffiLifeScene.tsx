import React from 'react';
import type {LifeState} from './riffiLife';
import {lifeMood} from './riffiLife';
export type SceneKind='graffiti'|'steal'|'slash'|'smoke'|'bomb'|'crack'|'vortex'|'cat'|'family'|'party'|'argument'|'revenge'|'water'|'trap'|'cursor';
export type LifeScene={id:number;kind:SceneKind;x:number;y:number;width:number;height:number;label?:string};
export function RiffiLifeScene({scene}:{scene:LifeScene}){
  const social=['cat','family','party','argument','revenge'].includes(scene.kind);
  return <div key={scene.id} className={'riffi-life-scene riffi-life-'+scene.kind} style={{left:scene.x,top:scene.y,width:scene.width,height:scene.height}} aria-hidden="true">
    {scene.kind==='graffiti'?<svg viewBox="0 0 180 100"><g transform="rotate(-12 90 50)"><text x="90" y="58" textAnchor="middle" stroke="#15121b" strokeWidth="8" paintOrder="stroke" fill="#d0a6ff" fontSize="39" fontWeight="950" fontStyle="italic">RIFFI</text><path d="M22 70 Q90 56 160 68" stroke="#be8aff" strokeWidth="5" fill="none" strokeLinecap="round"/></g></svg>:
    scene.kind==='steal'?<span className="riffi-stolen-button">{scene.label||'▶'}</span>:
    scene.kind==='slash'||scene.kind==='crack'?<svg viewBox="0 0 180 100"><path className="riffi-life-cracks" d="M90 50 L14 5 M90 50 L67 6 M90 50 L160 3 M90 50 L178 60 M90 50 L128 97 M90 50 L16 93 M67 36 L44 39 L29 23 M126 30 L149 38 L154 18 M116 68 L111 86 L140 92 M51 76 L37 65" fill="none" stroke="#e4daf6" strokeWidth="1.8"/>{scene.kind==='slash'&&<path className="riffi-life-cut" d="M16 91 L167 8" stroke="#fff0bd" strokeWidth="5" strokeLinecap="round"/>}</svg>:
    scene.kind==='smoke'||scene.kind==='bomb'?<>{Array.from({length:12},(_,i)=><i key={i} className="riffi-life-particle" style={{'--i':i,'--dx':Math.cos(i*Math.PI/6)*70+'px','--dy':Math.sin(i*Math.PI/6)*55+'px'} as React.CSSProperties}/>)}{scene.kind==='bomb'&&<span className="riffi-life-bomb">💣</span>}</>:
    scene.kind==='vortex'?<div className="riffi-life-hole"/>:
    scene.kind==='water'?<>{Array.from({length:9},(_,i)=><i key={i} className="riffi-water-drop" style={{'--i':i,'--dx':Math.cos(i*Math.PI/4)*75+'px','--dy':Math.sin(i*Math.PI/4)*55+'px'} as React.CSSProperties}/>)}</>:
    scene.kind==='trap'?<span className="riffi-cheese">🧀</span>:
    scene.kind==='cursor'?<span className="riffi-stolen-button">↖</span>:
    social?<div className="riffi-social-cast">
      {scene.kind==='cat'?<svg className="riffi-cat" viewBox="0 0 100 90"><path d="M65 70 Q100 58 89 30" fill="none" stroke="#998779" strokeWidth="9" strokeLinecap="round"/><ellipse cx="57" cy="65" rx="26" ry="17" fill="#887b73"/><path d="M22 42 L23 7 L42 23 L60 8 L64 44Z" fill="#998b81"/><ellipse cx="43" cy="42" rx="23" ry="19" fill="#a49789"/><path d="M31 39 L39 39 M47 39 L55 39" stroke="#353426" strokeWidth="4"/><path d="M40 48 L46 48 L43 52Z" fill="#d58b98"/></svg>:
      <>{Array.from({length:scene.kind==='family'||scene.kind==='party'||scene.kind==='revenge'?3:1},(_,i)=><div className={'riffi-social-rat '+(scene.kind==='argument'?'riffi-social-riffina':'')} key={i} style={{'--i':i} as React.CSSProperties}><span className="riffi-social-ears"/><span className="riffi-social-head"><i/><i/></span><span className="riffi-social-body"/><span className="riffi-social-tail"/></div>)}{scene.kind==='party'&&<span className="riffi-social-notes">♫ ♪</span>}{scene.kind==='argument'&&<span className="riffi-social-notes">⚡</span>}</>}
    </div>:null}
  </div>;
}
export function RiffiLifeStatus({life,lang}:{life:LifeState;lang:string}){
  const labels=lang==='en'?['Hunger','Energy','Friendship','Anger']:lang==='ca'?['Gana','Energia','Amistat','Enuig']:['Hambre','Energía','Amistad','Enfado'];
  const mood=lifeMood(life);const moods:Record<string,string[]>={angry:['Enfadado','Enfadat','Angry'],tired:['Cansado','Cansat','Tired'],hungry:['Hambriento','Famolenc','Hungry'],happy:['Contento','Content','Happy'],bored:['Aburrido','Avorrit','Bored'],serious:['Serio','Seriós','Serious']};
  const days=Math.max(0,Math.floor((Date.now()-life.born)/86400000));
  return <div className="riffi-life-status"><strong>{moods[mood][lang==='en'?2:lang==='ca'?1:0]} · {days}d</strong>{[life.hunger,life.energy,life.affection,life.anger].map((n,i)=><div key={i}><span>{labels[i]}</span><meter min={0} max={100} value={n} aria-label={labels[i]}/></div>)}<small>{lang==='en'?'Visits / Care / Chases':lang==='ca'?'Visites / Cures / Persecucions':'Visitas / Cuidados / Persecuciones'}: {life.visits} / {life.care} / {life.chases}</small></div>;
}
