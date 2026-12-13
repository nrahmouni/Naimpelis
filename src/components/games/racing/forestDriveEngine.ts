import * as THREE from 'three';

export const WORLD_LIMIT = 220;
export const CHECKPOINTS = [[35, -60], [110, -125], [-85, -145], [-140, 30], [65, 130]] as const;
export type DriveInput = { gas: boolean; brake: boolean; left: boolean; right: boolean; drift: boolean };
export type DriveState = { x: number; z: number; yaw: number; speed: number; checkpoint: number; laps: number };
export const initialDrive = (): DriveState => ({ x: 0, z: 0, yaw: Math.PI, speed: 0, checkpoint: 0, laps: 0 });
export function terrainHeight(x: number, z: number): number {
  return Math.sin(x * .027) * Math.sin(z * .023) * 2.8 + Math.sin(z * .055 + x * .014) * 1.15;
}
export function stepDrive(s: DriveState, input: DriveInput, delta: number): DriveState {
  const dt = Math.min(.05, Math.max(0, delta));
  let speed = s.speed;
  if (input.gas && !input.brake) speed += 17 * dt;
  else if (input.brake) speed -= (speed > 0 ? 31 : 9) * dt;
  else speed *= Math.exp(-1.05 * dt);
  if (input.drift) speed *= Math.exp(-1.6 * dt);
  speed = Math.max(-9, Math.min(37, speed));
  const steer = Number(input.left) - Number(input.right);
  const yaw = s.yaw + steer * Math.min(1, Math.abs(speed) / 3) * Math.sign(speed) * (input.drift ? 2.4 : 1.45) * dt;
  const x = Math.max(-WORLD_LIMIT, Math.min(WORLD_LIMIT, s.x + Math.sin(yaw) * speed * dt));
  const z = Math.max(-WORLD_LIMIT, Math.min(WORLD_LIMIT, s.z + Math.cos(yaw) * speed * dt));
  if (Math.abs(x) === WORLD_LIMIT || Math.abs(z) === WORLD_LIMIT) speed *= .75;
  let checkpoint = s.checkpoint, laps = s.laps;
  const target = CHECKPOINTS[checkpoint];
  if (Math.hypot(x - target[0], z - target[1]) < 8) {
    checkpoint = (checkpoint + 1) % CHECKPOINTS.length;
    if (checkpoint === 0) laps++;
  }
  return {x,z,yaw,speed,checkpoint,laps};
}
export function mountForestDrive(host: HTMLElement, options: { onExit: () => void; tv?: boolean; lang?: string }) {
  const lang = options.lang || 'es';
  const tr = (es: string, ca: string, en: string) => lang === 'ca' ? ca : lang === 'en' ? en : es;
  const root = document.createElement('div');
  root.style.cssText = 'position:relative;width:100%;height:100%;overflow:hidden;background:#171b20;color:white;font:600 14px system-ui;touch-action:none';
  host.appendChild(root);
  let renderer: THREE.WebGLRenderer;
  try { renderer = new THREE.WebGLRenderer({antialias: !options.tv, powerPreference:'high-performance'}); }
  catch { root.remove(); return null; }
  renderer.setPixelRatio(options.tv ? 1 : Math.min(devicePixelRatio || 1, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
  root.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xe4b28b);
  scene.fog = new THREE.Fog(0xe4b28b, 75, 235);
  const camera = new THREE.PerspectiveCamera(62, 1, .1, 550);
  scene.add(new THREE.HemisphereLight(0xffebcc,0x76513a,2.1));
  const sun = new THREE.DirectionalLight(0xffd8a1,2.1);
  sun.position.set(-80,110,55); scene.add(sun);
  const geom = new THREE.PlaneGeometry(480,480,100,100);
  geom.rotateX(-Math.PI/2);
  const pos = geom.attributes.position;
  const colors: number[] = [];
  const c = new THREE.Color();
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i), z=pos.getZ(i);
    pos.setY(i,terrainHeight(x,z));
    const patch=Math.sin(x*.045+z*.035)+Math.cos(z*.06-x*.025);
    c.set(patch>.35?0xc68a48:patch<-.7?0x8e9149:0xbba05b);
    colors.push(c.r,c.g,c.b);
  }
  geom.setAttribute('color',new THREE.Float32BufferAttribute(colors,3)); geom.computeVertexNormals();
  scene.add(new THREE.Mesh(geom,new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,flatShading:true})));
  let seed=8731;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const trees: {x:number;z:number;radius:number}[]=[];
  const count=options.tv?160:300;
  const trunks=new THREE.InstancedMesh(new THREE.CylinderGeometry(.18,.34,2.5,6),new THREE.MeshStandardMaterial({color:0x684132}),count);
  const crowns=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,1),new THREE.MeshStandardMaterial({roughness:1,flatShading:true}),count);
  const dummy=new THREE.Object3D();
  const palette=[0xbb4125,0xe29b2c,0xa54e31,0xc86b25,0x788b3f,0x91452a];
  for(let i=0;i<count;i++){
    let x=0,z=0;
    do {x=(random()-.5)*410;z=(random()-.5)*410;} while(Math.hypot(x,z)<22 || CHECKPOINTS.some(p=>Math.hypot(x-p[0],z-p[1])<12));
    const h=terrainHeight(x,z), scale=.8+random()*1.25;
    dummy.rotation.set(0,random()*6.28,0);
    dummy.position.set(x,h+1.25*scale,z);dummy.scale.set(scale,scale,scale);dummy.updateMatrix();trunks.setMatrixAt(i,dummy.matrix);
    dummy.position.y=h+3.1*scale;dummy.scale.set(1.5*scale,2.0*scale,1.5*scale);dummy.updateMatrix();crowns.setMatrixAt(i,dummy.matrix);
    crowns.setColorAt(i,new THREE.Color(palette[Math.floor(random()*palette.length)]));trees.push({x,z,radius:1.05*scale});
  }
  scene.add(trunks,crowns);
  const car=new THREE.Group(), wheels: THREE.Mesh[]=[];
  const bodyMat=new THREE.MeshStandardMaterial({color:0xb52d27,roughness:.36,metalness:.25});
  const dark=new THREE.MeshStandardMaterial({color:0x18202b,roughness:.64});
  const glass=new THREE.MeshStandardMaterial({color:0x36556a,roughness:.23,metalness:.35});
  const box=(w:number,h:number,d:number,x:number,y:number,z:number,mat:THREE.Material)=>{
    const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);m.position.set(x,y,z);car.add(m);return m;
  };
  box(2.15,.66,3.8,0,.92,0,bodyMat);box(1.86,.8,1.85,0,1.55,-.35,glass);
  box(1.95,.16,2.0,0,2.03,-.35,dark);box(2.24,.25,.3,0,.65,1.9,dark);box(2.24,.25,.3,0,.65,-1.9,dark);
  const tireMat=new THREE.MeshStandardMaterial({color:0x151619,roughness:1});
  for(const x of [-1.12,1.12])for(const z of [-1.27,1.27]){
    const holder=new THREE.Group();holder.position.set(x,.49,z);car.add(holder);
    const wheel=new THREE.Mesh(new THREE.CylinderGeometry(.53,.53,.39,14),tireMat);wheel.rotation.z=Math.PI/2;holder.add(wheel);wheels.push(wheel);
    const hub=new THREE.Mesh(new THREE.CylinderGeometry(.24,.24,.41,10),dark);hub.rotation.z=Math.PI/2;holder.add(hub);
  }
  const lamp=new THREE.MeshStandardMaterial({color:0xffe7a1,emissive:0xffd98a,emissiveIntensity:.7});
  for(const x of [-.68,.68]) box(.43,.2,.08,x,1.02,1.93,lamp);
  scene.add(car);
  const gate=new THREE.Mesh(new THREE.TorusGeometry(5.5,.18,8,36),new THREE.MeshBasicMaterial({color:0xffd95f,transparent:true,opacity:.85}));
  gate.rotation.x=-Math.PI/2;scene.add(gate);
  const hud=document.createElement('div');hud.style.cssText='position:absolute;left:12px;top:12px;padding:10px 14px;background:rgba(15,20,24,.87);border-radius:12px;pointer-events:none;line-height:1.5';
  root.appendChild(hud);
  const tools=document.createElement('div');tools.style.cssText='position:absolute;right:10px;top:10px;display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end;max-width:60%';root.appendChild(tools);
  const button=(label:string,parent:HTMLElement,action?:()=>void)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.style.cssText='min-height:44px;min-width:44px;padding:8px 12px;border:1px solid #ffffff50;border-radius:10px;background:#15191de8;color:#fff;font:600 14px system-ui;touch-action:none;cursor:pointer';if(action)b.onclick=action;parent.appendChild(b);return b;};
  let state=initialDrive(), mode=0, destroyed=false, raf=0, last=performance.now(), hudAt=0;
  let input: DriveInput={gas:false,brake:false,left:false,right:false,drift:false};
  const reset=()=>{state=initialDrive();camera.position.set(0,7,12);};
  button(tr('Cámara','Càmera','Camera'),tools,()=>{mode=(mode+1)%3;});
  button(tr('Reiniciar','Reiniciar','Restart'),tools,reset);
  button(tr('Salir','Sortir','Exit'),tools,options.onExit);
  const map=document.createElement('canvas');map.width=112;map.height=112;map.style.cssText='position:absolute;bottom:12px;left:12px;border:2px solid #fff9;border-radius:50%;background:#293c29dd;pointer-events:none';root.appendChild(map);
  const ctx=map.getContext('2d');
  const controls=document.createElement('div');controls.style.cssText='position:absolute;bottom:12px;right:12px;display:flex;gap:6px;align-items:end';root.appendChild(controls);
  if(!options.tv){
    const steer=document.createElement('div');steer.style.cssText='display:flex;gap:6px';controls.appendChild(steer);
    const pedals=document.createElement('div');pedals.style.cssText='display:grid;grid-template-columns:repeat(2,1fr);gap:6px';controls.appendChild(pedals);
    const bind=(label:string,key:keyof DriveInput,parent:HTMLElement)=>{const b=button(label,parent);b.style.minHeight='54px';b.style.minWidth='52px';b.addEventListener('pointerdown',e=>{e.preventDefault();b.setPointerCapture(e.pointerId);input[key]=true;});const release=()=>{input[key]=false;};b.addEventListener('pointerup',release);b.addEventListener('pointercancel',release);b.addEventListener('lostpointercapture',release);};
    bind('◀','left',steer);bind('▶','right',steer);bind(tr('Gas','Gas','Gas'),'gas',pedals);bind(tr('Freno','Fre','Brake'),'brake',pedals);bind('DRIFT','drift',pedals);
  }
  const key=(e:KeyboardEvent,code:number,down:boolean)=>{const k=({37:'left',21:'left',65:'left',39:'right',22:'right',68:'right',38:'gas',19:'gas',87:'gas',40:'brake',20:'brake',83:'brake',32:'drift',13:'drift',23:'drift',66:'drift'} as Record<number,keyof DriveInput>)[code];if(k){input[k]=down;e.preventDefault();return true;}if(down&&code===67){mode=(mode+1)%3;return true;}if(down&&code===82){reset();return true;}return false;};
  const kd=(e:KeyboardEvent)=>{if(!options.tv)key(e,e.keyCode,true);};
  const ku=(e:KeyboardEvent)=>{if(!options.tv)key(e,e.keyCode,false);};
  const release=()=>{input={gas:false,brake:false,left:false,right:false,drift:false};};
  const resize=()=>{const w=Math.max(1,host.clientWidth),h=Math.max(1,host.clientHeight);renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();map.style.width=w<440?'78px':'112px';map.style.height=w<440?'78px':'112px';map.style.bottom=w<440?'135px':'12px';hud.style.maxWidth=w<440?'45%':'60%';};
  const ro=typeof ResizeObserver!=='undefined'?new ResizeObserver(resize):null;ro?.observe(host);
  window.addEventListener('resize',resize);window.addEventListener('keydown',kd);window.addEventListener('keyup',ku);window.addEventListener('blur',release);document.addEventListener('visibilitychange',release);
  reset();resize();
  const camTarget=new THREE.Vector3(), look=new THREE.Vector3();
  const loop=(now:number)=>{
    if(destroyed)return;raf=requestAnimationFrame(loop);
    const dt=Math.min(.05,(now-last)/1000);last=now;
    if(document.hidden||renderer.getContext().isContextLost())return;
    let gp:Gamepad|null=null;try{gp=navigator.getGamepads?.()[0]||null;}catch{/* Gamepad API may be unavailable on TV. */}const axis=gp?.axes[0]||0;
    const active:DriveInput={...input,gas:input.gas||!!gp?.buttons[7]?.pressed||!!gp?.buttons[0]?.pressed,brake:input.brake||!!gp?.buttons[6]?.pressed,left:input.left||axis<-.25,right:input.right||axis>.25,drift:input.drift||!!gp?.buttons[1]?.pressed};
    const next=stepDrive(state,active,dt);
    if(trees.some(t=>Math.hypot(t.x-next.x,t.z-next.z)<t.radius+1.0)){state={...state,yaw:next.yaw,speed:-next.speed*.18};}else state=next;
    const h=terrainHeight(state.x,state.z);car.position.set(state.x,h,state.z);car.rotation.y=state.yaw;
    car.rotation.x=Math.atan2(terrainHeight(state.x+Math.sin(state.yaw)*1.5,state.z+Math.cos(state.yaw)*1.5)-h,1.5)*-.7;
    for(const w of wheels)w.rotateY(state.speed*dt/.53);
    const p=CHECKPOINTS[state.checkpoint];gate.position.set(p[0],terrainHeight(p[0],p[1])+.18,p[1]);
    const dist=mode===2?18:mode===1?-1.4:8.5, y=mode===2?12:mode===1?2.45:4.7;
    camTarget.set(state.x-Math.sin(state.yaw)*dist,h+y,state.z-Math.cos(state.yaw)*dist);
    camera.position.lerp(camTarget,1-Math.exp(-7*dt));
    look.set(state.x+Math.sin(state.yaw)*5,h+1.2,state.z+Math.cos(state.yaw)*5);camera.lookAt(look);
    renderer.render(scene,camera);
    if(now-hudAt>100){hudAt=now;hud.textContent='FOREST DRIVE · '+Math.round(Math.abs(state.speed)*3.6)+' km/h · '+tr('Punto','Punt','Checkpoint')+' '+(state.checkpoint+1)+'/'+CHECKPOINTS.length+' · '+tr('Rutas','Rutes','Routes')+' '+state.laps;
      if(ctx){ctx.clearRect(0,0,112,112);const mp=(v:number)=>56+v/WORLD_LIMIT*51;ctx.fillStyle='#ffdc66';ctx.beginPath();ctx.arc(mp(p[0]),mp(p[1]),4,0,Math.PI*2);ctx.fill();ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(mp(state.x),mp(state.z),3,0,Math.PI*2);ctx.fill();}}
  };
  renderer.domElement.addEventListener('webglcontextlost', e=>{e.preventDefault();release();hud.textContent=tr('Gráficos interrumpidos. Sal y vuelve a abrir el juego.','Gràfics interromputs. Surt i torna a obrir el joc.','Graphics interrupted. Exit and reopen the game.');});
  raf=requestAnimationFrame(loop);
  const destroy=()=>{if(destroyed)return;destroyed=true;cancelAnimationFrame(raf);ro?.disconnect();window.removeEventListener('resize',resize);window.removeEventListener('keydown',kd);window.removeEventListener('keyup',ku);window.removeEventListener('blur',release);document.removeEventListener('visibilitychange',release);scene.traverse(o=>{if(o instanceof THREE.Mesh){o.geometry.dispose();const ms=Array.isArray(o.material)?o.material:[o.material];ms.forEach(m=>m.dispose());}});renderer.dispose();root.remove();};
  return {key,destroy};
}
