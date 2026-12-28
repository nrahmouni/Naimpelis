import {walker,marker} from '../../../runtime/walker.js'
import {createFixedHuman} from '../../../runtime/fixed-human.js'
export async function prepare({T,scene,renderer,cam,opt}){
 const entities=[],root=(id,cls=11,p=scene)=>{const g=new T.Group();g.userData.entityId=id;p.add(g);entities.push({id,cwmSemanticId:cls});return g}
 const vec=(...a)=>new T.Vector3(...a),mat=c=>new T.MeshStandardMaterial({color:c,roughness:.89,side:T.DoubleSide})
 function geom(p,g,c,x,y,z){const m=new T.Mesh(g,mat(c));m.position.set(x,y,z);p.add(m);return m}
 const box=(p,c,x,y,z,w,h,d)=>geom(p,new T.BoxGeometry(w,h,d),c,x,y,z)
 const ball=(p,c,x,y,z,w,h,d)=>{const m=geom(p,new T.SphereGeometry(1,18,12),c,x,y,z);m.scale.set(w,h,d);return m}
 const pole=(p,c,a,b,w,w2=w)=>{const A=vec(...a),B=vec(...b),m=geom(p,new T.CylinderGeometry(w2,w,A.distanceTo(B),12),c,...A.clone().lerp(B,.5).toArray());m.quaternion.setFromUnitVectors(vec(0,1,0),B.sub(A).normalize());return m}
 const mix=(a,b,t)=>a+(b-a)*t,clamp=x=>Math.min(1,Math.max(x,0)),ease=(f,a,b)=>{const t=clamp((f-a)/(b-a));return t*t*(3-2*t)}
 const path=(f,knots)=>{const j=knots.findIndex(k=>k[0]>=f);if(j<=0)return knots[j<0?knots.length-1:0].slice(1);const a=knots[j-1],b=knots[j];return a.slice(1).map((v,i)=>mix(v,b[i+1],ease(f,a[0],b[0])))}
 const human=root('explorer',8),rig=createFixedHuman({height:1,color:0xeb5718});human.add(rig)
 const rabbit=root('rabbit',11),ivory=0xfff8ea
 ball(rabbit,ivory,0,.09,0,.075,.09,.115)
 ball(rabbit,ivory,0,.166,.081,.061,.063,.065)
 ball(rabbit,ivory,0,.095,-.109,.034,.034,.035)
 for(const s of [-1,1]){
  const m=ball(rabbit,ivory,.024*s,.24,.054,.017,.073,.02);m.rotation.x=-.36;m.rotation.z=-s*.105
  ball(rabbit,0x2c3740,s*.047,.176,.117,.007,.008,.008)
  ball(rabbit,ivory,s*.041,.021,.07,.021,.022,.047);ball(rabbit,ivory,s*.053,.028,-.047,.03,.032,.059)
 }
 const place=(p,x,y,z,yaw,scale=1)=>{p.position.set(x,y,z);p.rotation.y=yaw;p.scale.setScalar(scale)}
 function camera(a,b,fov=44){cam.fov=fov;cam.aspect=opt.width/opt.height;cam.near=.003;cam.far=40;cam.position.set(...a);cam.lookAt(...b);cam.updateProjectionMatrix()}
 let seed=12345;const rnd=()=>((seed=seed*16807%2147483647)/2147483647)
 scene.add(new T.HemisphereLight(0xfffdf4,0xb4a38c,1.94));const light=new T.DirectionalLight(0xfff6e0,2.45);light.position.set(-3,7,4);scene.add(light);scene.background=new T.Color(0xd4e2df)
 const data=()=>({hero:human.position.toArray(),height:human.scale.x,heading:human.rotation.y,rabbit:rabbit.position.toArray(),eye:cam.position.toArray(),q:cam.quaternion.toArray(),fov:cam.fov})
 const X=.687,Z=-2.24
 function forest(){
  const ground=root('ground',3),trees=root('trees',5),arch=root('tunnel',6),shell=root('room',6)
  box(ground,0xba9b79,0,-.045,1,15,.09,16)
  const sh=new T.Shape()
  sh.moveTo(-2.8,0); sh.lineTo(-.33,0);sh.lineTo(-.33,.206)
  for(let i=0;i<=32;i++){let a=Math.PI-i*Math.PI/32;sh.lineTo(.33*Math.cos(a),.206+.331*Math.sin(a))}
  sh.lineTo(.33,0);sh.lineTo(2.5,0);sh.lineTo(2.5,1.7);sh.lineTo(-2.8,1.7);sh.closePath()
  const g=new T.ExtrudeGeometry(sh,{depth:.16,bevelEnabled:false})
  geom(arch,g,0x746047,X,0,-.16);geom(arch,g,0x795d47,X,0,Z-.16)
  for(let j=0;j<18;j++){
   const a=j*Math.PI/17
   pole(arch,0x75593f,[X+.375*Math.cos(a),.21+.38*Math.sin(a),Z],[X+.375*Math.cos(a),.21+.38*Math.sin(a),.002],.067)
  }
  for(const s of [-1,1])box(arch,0x795c43,X+s*.395,.1,Z/2,.13,.26,-Z)
  const dims=[[-.18,.72,.48,.45],[-.79,.57,.71,.4],[-1.56,.7,.55,.43],[1.46,.61,.48,.58],[.52,1.03,.68,.44]]
  for(const [x,y,w,r] of dims)ball(trees,0x678858,x,y,.01,w,r,w*.74)
  for(let j=0;j<14;j++){
   let x=-3.7+rnd()*6.8
   if(Math.abs(x-X)<.43)x-=.86
   pole(trees,0x715642,[x,0,-.17],[x+.44*rnd()-.22,3.9,-.4],.16+rnd()*.24,.13)
  }
  for(const s of [-1,1])for(let j=0;j<52;j++){
   const z=rnd()*2.6,x=X+s*(.51+rnd()*.8+z*.39)-.49*z,k=.07+rnd()*.22
   if(z>.55&&s===-1)continue
   ball(trees,j%2?0x7c985d:0x56785a,x,.05,z,k,k*.79,k*.87)
  }
  for(let i=0;i<54;i++){
   const x=rnd()*3.8-1.85,z=rnd()*2
   ball(ground,0xa68769,x,.002,z,.014+rnd()*.028,.004,.02)
  }
  // Only major planes and one closed volume are specified beyond the tunnel.
  box(shell,0xddc7a0,X,.63,Z-2.27,3.1,1.26,.05)
  for(const s of [-1,1])box(shell,0xdec9a3,X+s*1.5,.6,Z-1,.05,1.2,2.6)
  box(shell,0xd6c39f,X,1.14,Z-1,3,.07,2.6)
  box(shell,0x7fafaa,X+.36,.244,Z-1.75,.255,.488,.246)
  box(shell,0xb39269,X-.48,.116,Z-1.83,.62,.232,.31)
  hop=i=>{
   const u=clamp((i-4)/43),h=clamp((i-46)/35)
   place(rabbit,mix(-.64,X,u)+.08*Math.sin(u*Math.PI),.062*Math.abs(Math.sin(u*4*Math.PI))+.045*Math.abs(Math.sin(h*4*Math.PI)),1.1-1.17*u-h*2.61,mix(1.18,Math.PI,ease(i,11,48)),1.19)
   rabbit.visible=i<82
  }
  return i=>{
   hop(i)
   const a=ease(i,43,92),k=ease(i,90,116),run=clamp((i-118)/77),end=ease(i,187,212)
   const hx=mix(-2.76,.32,a)+.367*ease(i,118,140)+.02*Math.sin(run*13)-.24*end
   const hz=1.07-.4*a-.78*ease(i,118,143)-2.69*clamp((i-143)/56)-.2*end
   place(human,hx,0,hz,1.8+1.30*ease(i,73,104),1.74*(1-k)+.306*k)
   human.visible=i>=43
   const eye=path(i,[[0,0,.483,2.45],[37,.12,.47,2.22],[85,-.035,1.01,3.64],[104,-.035,1.01,3.64],[139,.54,.285,.83],[155,.68,.245,.27],[205,.687,.25,-2.31],[213,.687,.26,-2.37]])
   const focus=path(i,[[0,0,.29,0],[37,.454,.252,0],[85,.205,.801,0],[104,.205,.801,0],[139,.68,.196,-.15],[155,.685,.17,-.68],[208,.687,.24,-4.015]])
   camera(eye,focus,44+8*ease(i,118,149))
   return {i,...data(),phase:i<45?'follow rabbit':i<90?'approach':i<117?'shrink':i<184?'enter':'observe'}
  }
 }
 let hop,motor,mark,clock,small,shrinking=0
 const frame=forest(),p=human.position,entry=vec(X,0,0),exit=vec(X,0,Z-.32)
 function setup(){
   motor?.dispose()
   const scale=small?.306:1.74
   human.scale.setScalar(scale)
   motor=walker(human,scale)
   motor.bounds(-3.45,3.12,Z-.72,3.4)
   if(!small)motor.wall(0,-.18,8,.36)
   for(const sign of [-1,1])motor.wall(X+sign*2.33,Z/2,4,-Z+.08)
 }
 function start(i){
   clock=i
   small=human.scale.x<1
   human.visible=true
   mark=marker(scene,1)
   setup()
 }
 function advance(input){
   hop(++clock)
   if(input.use&&!small&&!shrinking&&p.distanceTo(entry)<1.85)shrinking=1
   if(shrinking){
     human.scale.setScalar(mix(1.74,.306,ease(shrinking,1,18)))
     if(++shrinking>18){small=true;shrinking=0;setup()}
   }
   const hit=!shrinking&&motor.move(input,small?.92:2.55)
   if(small&&p.z<Z-.19)return {next:'fridge'}
   const target=small&&Math.abs(p.x-X)<.27?exit:entry
   const near=p.distanceTo(entry)<1.85&&!small
   const height=human.scale.x
   const tunnel=ease(-p.z,-.22,.56)
   const eye=vec(p.x,height*1.04,p.z+height*1.59)
   eye.y=mix(eye.y,.246,tunnel)
   eye.z=Math.max(eye.z,p.z+.55)
   camera(eye.toArray(),[p.x,height*.43,p.z-height*.28],54)
   mark(p,target,near,height)
   const through=target===exit?'W walk through the tunnel':(p.x<X?'D move right':'A move left')+' to line up with the tunnel'
   const guide=shrinking?'Shrinking…':small?through:near?'E shrink · WASD walk':'WASD walk · Follow the gold arrow to the rabbit hole'
   return {...data(),guide,stage:shrinking?'Shrinking':small?'Tiny':'Forest',hit}
 }
 return {frame,start,advance,dispose:()=>motor?.dispose(),spec:{entities}}
}
