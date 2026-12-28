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
 function indoor(){
  const p=opt.fit||{},r=p.fridge||[1.047,0,-3.867,.255,.488,.246]
  const [x,y,z,w,h,d]=r,hinge=[w/2,0,.002],floor=.035
  const wood=0xbe966c,walnut=0x775643,sage=0x7aaca0,metal=0xd0d7cc
  const shell=root('home',6),details=root('discovered',11),body=root('cabinet',11),door=root('swing',11),shelf=root('chiller',11)
  for(const g of [shell,details,body,shelf])g.position.set(x,y,z)
  const wall=p.rear||-.398
  const pivot=p.roomPivot
  shell.position.fromArray(pivot);details.position.fromArray(pivot)
  shell.rotation.y=details.rotation.y=p.roomYaw
  const tableC=0xa6704c,glow=0xffdb85,cane=0xb58a56
  box(shell,0xb89266,0,-.03,-1,4,.06,4)
  box(shell,0x8c654b,0,.47,-2.114,3,.96,.05)
  box(shell,0x9f7455,0,.83,-1.11,2,.05,2.35)
  for (const s of [-1,1])box(shell,0x905f46,s*.749,.371,-1.15,.03,.85,2.7)
  function furnishings(){
   const g=details
   const post=(x,z,y0,y1,r,c=walnut)=>pole(g,c,[x,y0,z],[x,y1,z],r)
   for(let j=0;j<3;j++){
    const zb=-1.2-.425*j
    for(let k=0;k<18;k++){
     const qp=l=>[.747*Math.cos(Math.PI*l/18),.107+.571*Math.sin(Math.PI*l/18),zb]
     pole(g,walnut,qp(k),qp(k+1),.036)
    }
   }
   for(let s of [-1,0,1])pole(g,wood,[s*.38,.675,-2.08],[s*.38,.675,-.8],.028)
   pole(g,wood,[-.117,.396,-2.084],[-.117,.396,-2.061],.147)
   pole(g,0xd6e9dc,[-.117,.396,-2.06],[-.117,.396,-2.045],.125)
   for (let j of [-1,1])box(g,walnut,-.117,.396,-2.04,j===1?.24:.008,j===1?.008:.24,.009)
   for (const [tx,tz,r] of [[-.11,-.74,.257],[-.346,-1.365,.33],[.20,-1.2,.225]]){
    post(tx,tz,.0,.002,r,cane);post(tx,tz,.002,.003,r*.893,0x965035);post(tx,tz,.003,.004,r*.745,0xd1ad72)
   }
   box(g,0x915e40,-.245,.106,-1.94,.691,.21,.226)
   box(g,wood,-.245,.216,-1.936,.716,.012,.261)
   for(let j=0;j<4;j++){box(g,tableC,-.5+.17*j,.092,-1.825,.157,.163,.014);ball(g,0x72402e,-.474+.17*j,.148,-1.812,.009,.009,.009)}
   post(-.345,-1.366,.205,.22,.201,tableC)
   for(let j of [-1,1])for(let s of [-1,1])post(-.345+.103*j,-1.366+s*.103,0,.211,.014)
   for(const s of [-1,1]){
    let tx=-.345+s*.206
    for(let j of [-1,1])for(let k of [-1,1])post(tx+.051*j,-1.356+.06*k,0,j===s?.24:.131,.008)
    box(g,0xaa8c56,tx,.124,-1.356,.118,.019,.145)
    box(g,wood,tx+.052*s,.218,-1.356,.014,.061,.147)
   }
   for(let j=0;j<2;j++){
    let tx=-.38+.108*j;post(tx,-1.639,.528,.64,.003)
    ball(g,glow,tx,.501,-1.639,.04,.048,.04)
   }
   const tx=.518,tz=-1.29
   box(g,tableC,tx,.173,tz,.197,.02,.202)
   for(let a of [-1,1])for(let b of [-1,1])post(tx+.082*a,tz+.08*b,0,.17,.009)
   post(tx,tz,.18,.30,.009)
   pole(g,glow,[tx,.278,tz],[tx,.354,tz],.05,.031)
   for(const [tx,tz,k] of [[.145,-1.83,.065],[.484,-1.552,.078],[.39,-.74,.081]]){
    pole(g,cane,[tx,0,tz],[tx,k,tz],k*.7,k)
    for(let i=0;i<9;i++){
     let a=2*Math.PI*i/9,xx=tx+k*.62*Math.cos(a),zz=tz+k*.62*Math.sin(a)
     pole(g,0xee8934,[tx,k*.29,tz],[xx,k*1.31,zz],.003,.014)
     ball(g,0x729157,xx,k*1.5,zz,.012,.025,.011)
    }
   }
  }
  furnishings()
  const ch=opt.reveal
  // Local parts are attached to the observed front plane.
  function cold(){
   const t=.011
   for(const s of [-1,1])box(body,sage,s*(w-t)/2,h/2,-d/2,t,h,d)
   box(body,sage,0,h-t/2,-d/2,w,t,d)
   box(body,0xc7dedd,0,h/2,-d+t/2,w-t,h-t,t)
   box(body,0x789c96,0,(floor-.001)/2,-d/2,w,floor-.001,d)
   box(body,0xf5f5ea,0,floor-.003,-d/2,w-.008,.006,d-.001)
   door.position.set(x+hinge[0],y,z+hinge[2])
   const split=.695*h
   box(body,sage,0,h*.85,.012,w,.30*h,.026)
   box(body,0xbddbd2,0,h*.85,.025,w-.014,.30*h-.015,.003)
   box(body,metal,-w*.33,h*.766,.036,.061,.01,.021)
   for(let j of [-1,1])pole(body,0xac7845,[j*.049,h,-.076],[j*.049,h+.044,-.076],.031,.036)
   box(door,sage,-w/2,split/2,.01,w,split-.004,.020)
   box(door,0xbddbd2,-w/2,split/2,.020,w-.014,split-.016,.002)
   box(door,0xe4e9dd,-w/2,split/2,-.003,w-.026,split-.023,.007)
   for(let i of [-1,1])box(door,metal,-w+.026,h*.598+.006*i,.03,.01,.009,.02)
   pole(door,0xd6c5a4,[-w+.026,h*.598,.04],[-w+.077,h*.598,.04],.007)
   for(let i=0;i<2;i++)box(door,metal,-.001,.038+i*h*.54,.009,.009,.038,.012)
  }
  cold()
  const src=p.at||[.46,0,-3.2],tiny=p.tiny||.052
  const vv=(a,b,t)=>a.map((v,i)=>mix(v,b[i],t))
  const world=a=>a.map((v,j)=>v+r[j])
  const initial=p.cam||[.687,.26,-2.37],aim=p.aim||[.687,.24,-4.015],fov=p.fov||52
  const a0=p.yaw||3.10,head=p.height||.306
  const A0=p.approach||[-.212,.242]
  function frame(i){
   const j=Math.min(104,i*1.235)
   const approach=ease(j,1,47),walk=ease(j,39,54)
   const a=1.78*ease(j,54,88)
   const handle=[w*.5-(w-.026)*Math.cos(a)+.04*Math.sin(a),h*.598,.002+(w-.026)*Math.sin(a)+.04*Math.cos(a)]
   door.rotation.y=a
   const step=ease(j,50,84),after=ease(j,84,104)
   const pathTo=world([A0[0],0,A0[1]]),hold=world([-w*.5+.008,0,.135])
   let at=vv(vv(src,pathTo,approach),hold,walk)
   if(j>=53)at=world([handle[0]-.018-.106*step,0,handle[2]+.093-.027*step])
   if(j>=84)at=vv(at,world([-.076,0,.177]),after)
   place(human,...at,a0-.262*ease(j,1,15)-.74*ease(j,28,51)-.91*step+.84*after,head)
   rabbit.visible=false
   const from=vv(initial,world([.467,.29,.635]),ease(j,0,53))
   const follow=vv(from,world([.102,.215,.557]),ease(j,51,104))
   const subject=vv(aim,world([-.037,.192,.046]),ease(j,0,52))
   const around=vv(subject,world([-.022,.172,.025]),ease(j,51,104))
   camera(follow,around,mix(fov,50,ease(j,0,51)))
   return {i,...data(),hinge:a,handle:world(handle),phase:j<53?'approach':j<88?'open':'inspect',interiorObjects:0}
  }
  let motor,mark,panel,opening,sliding=false
  const foot=human.position,front=vec(x,y,z+.14)
  function start(){
    motor=walker(human,head)
    mark=marker(scene,head)
    motor.wall(x,z-d/2,w,d)
    // Use the actual rotated room walls and furniture, excluding the floor and rugs.
    for(const group of [shell,details])for(const m of group.children){
      const box=new T.Box3().setFromObject(m)
      if(box.min.y<head&&box.max.y>.02)motor.mesh(m)
    }
    motor.bounds(-.92,1.22,-.64,1.56)
    panel=motor.box(0,0,0,w,.695*h,.025)
    opening=door.rotation.y>.1
    sliding=opening&&door.rotation.y<1.78
  }
  function advance(input){
    const near=foot.distanceTo(front)<.32
    if(near&&!sliding){
      if(input.use&&opening)return {next:'shelf'}
      if(input.use||input.leave&&opening){opening=!opening;sliding=true}
    }
    if(sliding){
      const a=clamp(door.rotation.y/1.78+(opening?1:-1)/24)
      door.rotation.y=1.78*a
      sliding=a>0&&a<1
      // Step clear of the swept panel while pulling the handle.
      if(foot.x>x-w*.79&&foot.x<x+w*.8&&foot.z<z+w+.058)foot.z=Math.min(z+w+.058,foot.z+.024)
    }
    const at=door.localToWorld(vec(-w/2,h*.3475,.01))
    motor.place(panel,at.x,at.y,at.z,door.rotation.y)
    const hit=motor.move(sliding?{x:0,z:0}:input,.39)
    const focus=foot.clone().lerp(front,.25)
    camera([foot.x+.065,.302,foot.z+.458],[focus.x,.14,focus.z-.10],53)
    mark(foot,front,near)
    const guide=!near?'WASD approach the green fridge':sliding?'Moving the door…':opening?'E climb onto the shelf · X close door':'E open fridge · WASD walk'
    return {...data(),stage:opening?'Fridge open':'Kitchen',guide,hit,hinge:door.rotation.y}
  }
  return {frame,start,advance,dispose:()=>motor?.dispose(),spec:{entities}}
 }
 return indoor()
}
