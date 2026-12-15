import * as THREE from 'three';
import {createRiffiOctopus} from './riffiOctopus';

export type RiffiWeapon = 'rocket' | 'meteor' | 'gravity';
export type RiffiTarget = { x:number; y:number; width:number; height:number; color:string };
type Flight = { mesh:THREE.Group; start:THREE.Vector3; end:THREE.Vector3; age:number; duration:number; mode:RiffiWeapon; target:RiffiTarget; hit:()=>void };
type Debris = { mesh:THREE.Mesh; velocity:THREE.Vector3; spin:THREE.Vector3; age:number; life:number; gravity:number };
type Ring = { mesh:THREE.Mesh<THREE.RingGeometry,THREE.MeshBasicMaterial>; age:number; life:number; size:number };
const palette=[0xc9aaff,0x68dcff,0xffb76b,0xf2efff];
export function createRiffiEngine(canvas:HTMLCanvasElement) {
  const renderer=new THREE.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'low-power'});
  renderer.setClearColor(0,0);renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5));
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  const scene=new THREE.Scene();
  const camera=new THREE.OrthographicCamera(-1,1,1,-1,.1,3000);camera.position.z=1200;
  scene.add(new THREE.HemisphereLight(0xdacbff,0x363049,2.1));
  const key=new THREE.DirectionalLight(0xe9f5ff,3.2);key.position.set(-220,350,500);scene.add(key);
  const rim=new THREE.DirectionalLight(0x9a55ff,2.5);rim.position.set(260,-60,140);scene.add(rim);
  const materials:THREE.Material[]=[];const geometries:THREE.BufferGeometry[]=[];
  const mat=(color:number,metalness=.35,roughness=.32,emissive=0,emissiveIntensity=0)=>{
    const m=new THREE.MeshStandardMaterial({color,metalness,roughness,emissive,emissiveIntensity});materials.push(m);return m;
  };
  const shell=mat(0xc9c0eb,.62,.22),dark=mat(0x222033,.6,.23),violet=mat(0x8646ed,.55,.3),cyan=mat(0x8af5ff,.2,.26,0x22bddd,1.9),white=mat(0xe8ecff,.4,.27);
  const sphere=new THREE.SphereGeometry(1,24,16),box=new THREE.BoxGeometry(1,1,1),cylinder=new THREE.CylinderGeometry(1,1,1,18),cone=new THREE.ConeGeometry(1,1,18),torus=new THREE.TorusGeometry(1,.12,8,32);
  geometries.push(sphere,box,cylinder,cone,torus);
  const mesh=(g:THREE.BufferGeometry,m:THREE.Material,x:number,y:number,z:number,sx:number,sy:number,sz:number,parent:THREE.Group|THREE.Scene)=>{
    const o=new THREE.Mesh(g,m);o.position.set(x,y,z);o.scale.set(sx,sy,sz);parent.add(o);return o;
  };
  const octopus=createRiffiOctopus();const robot=octopus.root;scene.add(robot);
  const flights:Flight[]=[],debris:Debris[]=[],rings:Ring[]=[];
  const fragmentMaterials=palette.map(c=>mat(c,.35,.33,c,.16));
  const sparkMat=mat(0xffe6a2,.1,.4,0xff8a16,2);
  let width=1,height=1,frame=0,last=0,elapsed=0,pet=0,disposed=false,aimX=0,aimY=0;
  const world=(x:number,y:number,z=40)=>new THREE.Vector3(x-width/2,height/2-y,z);
  const resize=()=>{width=Math.max(1,canvas.clientWidth);height=Math.max(1,canvas.clientHeight);renderer.setSize(width,height,false);camera.left=-width/2;camera.right=width/2;camera.top=height/2;camera.bottom=-height/2;camera.updateProjectionMatrix();};
  const observer=typeof ResizeObserver==='function'?new ResizeObserver(resize):null;observer?.observe(canvas);window.addEventListener('resize',resize);resize();
  const clear=()=>{for(const f of flights)scene.remove(f.mesh);flights.length=0;for(const d of debris)scene.remove(d.mesh);debris.length=0;for(const r of rings){scene.remove(r.mesh);r.mesh.geometry.dispose();r.mesh.material.dispose();}rings.length=0;};
  const burst=(target:RiffiTarget,mode:RiffiWeapon)=>{
    const pos=world(target.x,target.y);
    const count=mode==='meteor'?46:mode==='gravity'?32:36;
    const spreadX=Math.min(140,Math.max(28,target.width/2)),spreadY=Math.min(110,Math.max(24,target.height/2));
    for(let i=0;i<count;i++){
      const fragment=i<count*.65;
      const d=new THREE.Mesh(fragment?box:sphere,fragment?fragmentMaterials[i%fragmentMaterials.length]:sparkMat);
      const size=fragment?5+Math.random()*12:2+Math.random()*3;
      d.scale.set(size*(.6+Math.random()),size,size*.65);
      d.position.copy(pos).add(new THREE.Vector3((Math.random()-.5)*spreadX,(Math.random()-.5)*spreadY,Math.random()*40));
      d.rotation.set(Math.random()*6,Math.random()*6,Math.random()*6);
      const angle=Math.random()*Math.PI*2,speed=90+Math.random()*240;
      const velocity=new THREE.Vector3(Math.cos(angle)*speed,Math.sin(angle)*speed+65,Math.random()*150-50);
      if(mode==='gravity')velocity.multiplyScalar(-.65);
      scene.add(d);debris.push({mesh:d,velocity,spin:new THREE.Vector3(Math.random()*5,Math.random()*5,Math.random()*5),age:0,life:.65+Math.random()*.75,gravity:mode==='gravity'?-55:250});
    }
    for(let i=0;i<2;i++){
      const geometry=new THREE.RingGeometry(.88,1,64),material=new THREE.MeshBasicMaterial({color:i?0xc7a6ff:0xffe1ad,transparent:true,opacity:.8,side:THREE.DoubleSide,depthWrite:false});
      const ring=new THREE.Mesh(geometry,material);ring.position.copy(pos);ring.position.z=80+i;scene.add(ring);rings.push({mesh:ring,age:-i*.12,life:.48,size:Math.max(60,spreadX*1.35)});
    }
    while(debris.length>150){const d=debris.shift()!;scene.remove(d.mesh);}
  };
  const fire=(target:RiffiTarget,mode:RiffiWeapon,hit:()=>void)=>{
    if(disposed||flights.length>=5)return false;
    const end=world(target.x,target.y),start=mode==='meteor'?world(target.x-90,-70,80):robot.position.clone().add(new THREE.Vector3(22,10,28));
    const projectile=new THREE.Group();
    if(mode==='rocket'){
      const hull=mesh(cylinder,white,0,0,0,5,24,5,projectile);hull.rotation.z=Math.PI/2;
      const nose=mesh(cone,violet,15,0,0,5,10,5,projectile);nose.rotation.z=-Math.PI/2;
      for(const side of [-1,1])mesh(box,violet,-9,side*5,0,8,5,3,projectile);
      const flame=mesh(cone,sparkMat,-20,0,0,5,20,5,projectile);flame.rotation.z=Math.PI/2;
    }else{
      mesh(sphere,mode==='gravity'?violet:sparkMat,0,0,0,12,12,12,projectile);
      const halo=mesh(torus,cyan,0,0,0,17,17,17,projectile);halo.rotation.y=.6;
    }
    projectile.position.copy(start);scene.add(projectile);flights.push({mesh:projectile,start,end,age:0,duration:Math.min(.85,.28+start.distanceTo(end)/1700),mode,target,hit});return true;
  };
  const tick=(now:number)=>{
    if(disposed)return;frame=requestAnimationFrame(tick);
    if(document.hidden){last=now;return;}
    const dt=Math.min(.04,last?(now-last)/1000:0);last=now;elapsed+=dt;
    pet=Math.max(0,pet-dt*1.8);
    const scale=width<500?33:43;robot.scale.setScalar(scale*(1+Math.sin(pet*Math.PI)*.07));
    robot.position.copy(world(65+scale*.35,height-150+Math.sin(elapsed*3)*6,70));
    octopus.animate(elapsed,'idle',pet>0,false,THREE.MathUtils.clamp((aimX-width*.5)/width,-1,1));
    for(let i=flights.length-1;i>=0;i--){
      const f=flights[i];f.age+=dt;const p=Math.min(1,f.age/f.duration);
      f.mesh.position.lerpVectors(f.start,f.end,p);f.mesh.position.y+=Math.sin(p*Math.PI)*35;
      f.mesh.rotation.z=Math.atan2(f.end.y-f.mesh.position.y,f.end.x-f.mesh.position.x);
      if(p>=1){scene.remove(f.mesh);flights.splice(i,1);burst(f.target,f.mode);f.hit();}
    }
    for(let i=debris.length-1;i>=0;i--){
      const d=debris[i];d.age+=dt;d.velocity.y-=d.gravity*dt;d.mesh.position.addScaledVector(d.velocity,dt);d.mesh.rotation.x+=d.spin.x*dt;d.mesh.rotation.y+=d.spin.y*dt;d.mesh.rotation.z+=d.spin.z*dt;d.mesh.scale.multiplyScalar(Math.max(.9,1-dt*(d.age>d.life*.6?4:.1)));
      if(d.age>=d.life){scene.remove(d.mesh);debris.splice(i,1);}
    }
    for(let i=rings.length-1;i>=0;i--){const r=rings[i];r.age+=dt;const p=Math.max(0,r.age/r.life);r.mesh.scale.setScalar(4+r.size*p);r.mesh.material.opacity=Math.max(0,(1-p)*.7);if(p>=1){scene.remove(r.mesh);r.mesh.geometry.dispose();r.mesh.material.dispose();rings.splice(i,1);}}
    renderer.render(scene,camera);
  };
  frame=requestAnimationFrame(tick);
  return {fire,clear,pet:()=>{pet=1;},aim:(x:number,y:number)=>{aimX=x;aimY=y;},dispose:()=>{disposed=true;cancelAnimationFrame(frame);observer?.disconnect();window.removeEventListener('resize',resize);clear();octopus.dispose();for(const g of geometries)g.dispose();for(const m of materials)m.dispose();renderer.dispose();}};
}
