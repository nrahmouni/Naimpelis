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
  const survey=opt.measurement, board=survey.levels
  const items=survey.stock, edible=items.find(v=>v.id===survey.selected)
  const start=opt.origin, entry=opt.route||{}
  rabbit.visible=false
  door.rotation.y=start.hinge

  const even=(a,b,q)=>a.clone().lerp(b,q)
  const interpolate=(a,b,t)=>a.map((x,j)=>mix(x,b[j],t))
  for (const [id,Y] of Object.entries(board)) {
   if(id==='base')continue
   const g=root('support/'+id,11,shelf)
   box(g,0xc5d6d1,0,Y-.00165,-d*.49,w-.022,.0033,d-.021)
   box(g,0xa3b9ae,0,Y-.0026,-.004,w-.021,.0052,.0045)
  }
  // Projected door bins belong to the hinged assembly in the generated image.
  for (const [kind,y0] of survey.door) {
    const tray=root('bin/'+kind,11,door); tray.position.set(-w*.48,y0,-.025)
    box(tray,0xc8d4cf,0,0,0,.157,.003,.043)
    box(tray,0x9eafac,0,.009,-.021,.157,.018,.002)
    for(const s of [-1,1])box(tray,0xadc2bd,s*.078,.009,0,.002,.018,.043)
    if(kind==='eggs'||kind==='produce'){
      for(let j=0;j<5;j++)ball(tray,kind==='eggs'?0xf3cea2:[0x4b8336,0xe5782a,0xb1c368][j%3],-.06+.03*j,.016,0,.014,.016,.014)
    }else{
      const count=kind==='milk'?2:3
      for(let j=0;j<count;j++){
       const u=-.048+j*.048,h=kind==='bottles'?.09:kind==='milk'?.05:.032
       const col=kind==='bottles'?[0x537129,0x87812f,0x99362d][j]:kind==='milk'?0xffedcc:[0x8e4a2f,0x9e8929,0x63713e][j]
       pole(tray,col,[u,.002,0],[u,h*.78,0],.014,.013)
       pole(tray,col,[u,h*.78,0],[u,h*.94,0],.013,.008)
       pole(tray,0xe6b46a,[u,h*.94,0],[u,h,0],.009)
      }
    }
  }
  let mesh
  function stock(o){
    const g=root('inventory/'+o.id,11,shelf)
    const [a,b,c]=o.radii,[X,Y,Z]=o.center,C=o.color
    g.position.set(X,Y,Z)
    const cyl=(x,y,r,rt=r,k=C)=>{
      const obj=pole(g,k,[0,x,0],[0,y,0],r,rt);obj.scale.z=c/a;return obj
    }
    if(o===edible){
     mesh=geom(g,new T.SphereGeometry(1,138,96),C,0,0,0)
     mesh.scale.set(a,b,c)
    }else if(o.shape==='carrots'){
      for(let j=-1;j<=1;j++){
        const k=j*c*.54;
        pole(g,C,[-a*.94,-.73*b,k],[a*.66,b*.4+.004*j,k],.002,.007)
      }
    }else if(o.shape==='jar'){
      cyl(-b,b*.74,a);cyl(.74*b,b,a,a,0xe8dbab)
    }else if(o.shape==='bottle'){
      cyl(-b,b*.35,a);cyl(b*.35,b*.6,a,.55*a);cyl(.6*b,b*.84,.55*a)
      cyl(.84*b,b,.63*a,.63*a,0xe1d5a9)
    }else if(o.shape==='drawer'){
      box(g,C,0,0,-.003,2*a,2*b,2*c-.007)
      box(g,0x768880,0,-.002,c,a*1.9,b*1.53,.002)
      for(let j=-2;j<=2;j++)ball(g,[0xdf8b38,0xe0a440,0x9bac58,0xb9a14e,0xde733e][j+2],j*a*.36,-.004,c+.001,a*.165,b*.42,.002)
    }else if(o.shape==='box'){
      box(g,C,0,0,0,2*a,2*b,2*c)
      if(o.shape==='drawer')box(g,0xeff3ec,0,b*.86,c,a*1.99,.18*b,.002)
    }else if(o.shape==='bowl'){
      cyl(-b,.13*b,.68*a,a);ball(g,0x78a650,0,.24*b,0,.85*a,.76*b,.82*c)
    }else if(o.shape==='group'){
      for(let j=0;j<3;j++)ball(g,C,(j-1)*.62*a,0,0,.38*a,b*(1-.08*Math.abs(j-1)),c)
    }else if(o.shape==='greens'){
      for(let j=0;j<5;j++){
       let m=ball(g,C,(j-2)*a*.30,-.04*b,(j%2)*.2*c,a*.34,b*.94,.74*c)
       m.rotation.z=.18*(2-j)
      }
    }else ball(g,C,0,0,0,a,b,c)
  }
  items.forEach(stock)
  scene.updateMatrixWorld(true)
  // Use the observed object's support, size and free side throughout the take.
  const base=board[edible.support]
  const next=Math.min(...Object.values(board).filter(y=>y>base+.00001),survey.ceiling)
  const [cx,cy,cz]=edible.center, [A,B,C]=edible.radii
  const s=survey.side, size=Math.min(entry.scale*2*B,(next-base-.005)*.74)
  if(!(size>0&&Math.abs(cy-B-base)<1e-7))throw Error('unbound support')
  const pose=(f,yaw,tilt=0,h=size)=>{
   human.rotation.set(tilt,yaw,0,'YXZ');human.position.copy(f);human.scale.setScalar(h);human.updateMatrixWorld(true)
   return human.localToWorld(vec(0,.91,.069))
  }
  const hits=[0,1].map(j=>{
    const tilt=[.365,.474][j],yaw=s*entry.yaw[j],phi=entry.phi[j]
    const axis=vec(Math.sin(yaw),0,Math.cos(yaw))
    const mouth=pose(vec(0,base,0),yaw,tilt)
    const norm=(mouth.y-cy)/B,ring=Math.sqrt(1-norm*norm)
    if(!Number.isFinite(ring))throw Error('unreachable surface')
    const point=vec(cx-s*ring*A*Math.sin(phi),mouth.y,cz+ring*C*Math.cos(phi))
    const foot=point.clone().sub(mouth).addScaledVector(axis,size*.0065)
    foot.y=base
    return {foot,axis,point,tilt,yaw}
  })
  const orig=vec(...start.hero),land=vec(...entry.landing)
  const ready=hits[0].foot.clone().addScaledVector(hits[0].axis,-entry.step*size)
  const footAim=s>0?Math.PI:Math.PI*1.02
  const ang=t=>t<0?t+2*Math.PI:t
  const headStart=ang(hits[0].yaw)
  const zScale=entry.frame||1
  const focal=vec(cx-s*A*.45,base+size*.60,cz+C*.26)
  const mid=even(ready,focal,.51);mid.y=base+size*.555
  const viewCenter=mid.clone().add(vec(-s*size*entry.viewX,size*entry.viewY,zScale*size*1.72))
  const profile=even(hits[0].point,hits[1].point,.55)
  profile.x-=s*.096*size;profile.y=base+size*.697
  const profileEye=profile.clone().add(vec(-s*size*entry.profileX,size*.074,size*entry.profileZ))
  const axis = vec(0,0,-1).applyQuaternion(new T.Quaternion(...start.q))
  const initialEye=vec(...start.eye),initialAim=initialEye.clone().addScaledVector(axis,.546)
  const vattr=mesh.geometry.attributes.position,raw=vattr.array.slice()
  let previous=0
  function bite(n) {
   const v=vec(),radius=.10*size
   for(let k=0;k<vattr.count;k++){
     v.fromArray(raw,k*3).applyMatrix4(mesh.matrixWorld)
     for(const p of hits.slice(0,n)){
       const delta=v.clone().sub(p.point),ax=delta.dot(p.axis)
       if(delta.lengthSq()<radius*radius){
        v.addScaledVector(p.axis,Math.sqrt(Math.max(0,radius*radius-delta.lengthSq()+ax*ax))-ax)
       }
     }
     mesh.worldToLocal(v);vattr.setXYZ(k,v.x,v.y,v.z)
   }
   vattr.needsUpdate=true;mesh.geometry.computeVertexNormals()
  }
  function frame(i){
    const b=i-90
    let center,eye,fov,phase,mouth,N=0,tilt=0
    if(b<0){
      const shrink=ease(i,6,33),run=ease(i,29,45),u=clamp((i-44)/23),walk=ease(i,67,87)
      const sizeNow=mix(start.height,size,shrink)
      const vault=Math.min(.58*size,(next-base-size-.006)*.72)
      const k=(Math.sqrt(base+vault)+Math.sqrt(vault))**2
      const advance=ease(u,Math.max(0,base/k-.24),1)
      const pre=vec(land.x,0,entry.launch)
      const at=even(orig,pre,run)
      if(u>0){
       at.lerp(land,advance);at.y=base*u+k*u*(1-u)
      }
      at.lerp(ready,walk)
      const yaw=mix(mix(start.heading,footAim,run),headStart,ease(i,63,88))
      tilt=.085*Math.sin(Math.PI*run)+.10*Math.sin(Math.PI*u)
      mouth=pose(at,yaw,tilt,sizeNow)
      const sideEye=vec(land.x*.65+.021,Math.max(.095,base*.47+.052),.307)
      const sideFocus=vec(land.x*.69,Math.max(.044,base*.35+.011),.071)
      const entryEye=vec(land.x,base+size*1.06,Math.max(.115,4*size))
      const entryFocus=vec(land.x+(cx-land.x)*.29,base+.38*size,-.014)
      const focus=ease(i,42,64),macro=ease(i,62,89)
      eye=even(initialEye,sideEye,ease(i,13,45)).lerp(entryEye,focus).lerp(viewCenter,macro)
      center=even(initialAim,sideFocus,ease(i,11,46)).lerp(entryFocus,focus).lerp(mid,macro)
      center.y-=.032*(ease(i,8,26)-ease(i,32,48))
      fov=mix(start.fov,55,ease(i,25,54))-3*macro
      phase=i<6?'bind':i<34?'shrink':i<44?'approach':i<67?'leap':'land'
    }else{
      const move=ease(b,1,20),nextBite=ease(b,41,53),end=ease(b,71,88)
      const a=ease(b,19,32)-ease(b,34,42),j=ease(b,51,63)-ease(b,65,73)
      const at=even(ready,hits[0].foot,move).lerp(hits[1].foot,nextBite)
      at.addScaledVector(hits[1].axis,-size*.104*end)
      tilt=.044*move+(hits[0].tilt-.044)*a+(hits[1].tilt-.044)*j-.12*end
      mouth=pose(at,mix(ang(hits[0].yaw),ang(hits[1].yaw),nextBite)-s*1.49*end,tilt)
      N=b<33?0:b<64?1:2
      if(N!==previous){bite(N);previous=N}
      const zoom=ease(b,0,46)
      eye=even(viewCenter,profileEye,zoom);center=even(mid,profile,zoom)
      fov=mix(52,45,zoom)
      phase=b<19?'face':b<35?'bite':b<51?'chew':b<66?'bite':'enjoy'
    }
    camera(eye.toArray(),center.toArray(),fov)
    const point=hits[b<47?0:1].point
    return {i,...data(),phase,hinge:door.rotation.y,tilt,items:items.length,food:mesh.getWorldPosition(vec()).toArray(),support:base,ceiling:next,mouth:mouth.toArray(),contact:point.toArray(),error:mouth.distanceTo(point),bites:N}
  }

  let motor,mark,landing=0,bites=0,chew=0,from,lastYaw
  const foot=human.position
  function startLive(i,fromChapter){
    // Once requested, finish a jump already in progress on the recorded arc.
    landing=i<67?i+1:0
    if(i===0&&!fromChapter)landing=-1
    bites=previous
    if(!landing)stand()
  }
  function stand(){
    mark=marker(scene,size)
    foot.y=base
    human.scale.setScalar(size)
    human.rotation.x=0
    motor=walker(human,size,.12*size)
    motor.bounds(-w/2+.011,w/2-.011,-d+.013,0)
    for(const item of items){
      if(item.support!==edible.support)continue
      const [x,,z]=item.center,[rx,,rz]=item.radii
      if(item===edible)motor.mesh(mesh)
      else motor.wall(x,z,rx*2,rz*2)
    }
  }
  function advance(input){
    if(landing===-1){
      if(input.use)landing=1
      return {...data(),bites,stage:'Shelf',guide:'E shrink and jump onto the shelf'}
    }
    if(landing){
      const motion=frame(landing++)
      if(landing>67){landing=0;stand()}
      return {...motion,bites,stage:motion.phase,guide:'Climbing onto the shelf…'}
    }
    const near=foot.distanceTo(ready)<size*1.18
    if(!chew&&near&&input.use&&bites<2){
      chew=1
      from=foot.clone()
      lastYaw=human.rotation.y
    }
    let hit=false
    if(chew){
      const target=hits[bites]
      const lean=ease(chew,1,12)-ease(chew,14,22)
      const turn=Math.atan2(Math.sin(target.yaw-lastYaw),Math.cos(target.yaw-lastYaw))
      pose(even(from,target.foot,lean),lastYaw+turn*lean,target.tilt*lean)
      if(chew===12)bite(bites+1)
      if(++chew>22){chew=0;bites++}
    }else hit=motor.move(input,size*1.35)
    const center=foot.clone().lerp(focal,.32)
    camera([center.x-.015,base+size*1.72,center.z+size*2.65],[center.x,base+size*.54,center.z],50)
    mark(foot,bites===2||chew?null:ready,near)
    const guide=bites===2?'Mango tasted · WASD explore':chew?'Taking a bite…':near?'E bite mango · WASD walk':'WASD approach the mango · Follow the gold arrow'
    return {...data(),guide,stage:'Bites '+bites+' / 2',bites,hit}
  }
  return {frame,start:startLive,advance,dispose:()=>motor?.dispose(),spec:{entities}}
 }
 return indoor()
}
