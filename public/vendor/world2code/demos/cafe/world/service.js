import {createUniversalWorldRuntime,createSession,universalView,setShotCamera,embodiedActions} from '../../../runtime/cafe.js'
import {server,bindChairPose,roomLight} from './barista.js'
import {marker} from '../../../runtime/walker.js'
export async function prepare({T,scene,renderer,cam,opt,read,arriving}){
 const [bundle,spec,commands]=await Promise.all(['scene_bundle','world.spec','commands'].map(read))
 if(arriving)spec.entities.find(e=>e.id===spec.controls.embodied.entity).position=[-.36,0,.7]
 const runtime=createUniversalWorldRuntime(bundle,spec,{}),session=createSession(runtime),update=universalView(scene,bundle,runtime)
 const actor=spec.controls.embodied.entity
 session.takeover()
 roomLight(scene,renderer)
 const rig=bindChairPose(scene,actor),staff=server(scene)
// Presentation pass only. The simulation, contacts and camera are untouched.
 const room=[]
 for(const root of scene.children){
   const id=root.userData.entityId
   if(!id||id===actor||id==='barista')continue
   const when=/^use-bistro/.test(id)?10:/^(east|west)$/.test(id)?6:/^(window|shelving|poster|till)/.test(id)?3:0
   const items=[]
   root.traverse(o=>{
     if(!o.isMesh || !o.material?.color) return
     o.material=o.material.clone()
     items.push([o.material,o.material.color.clone()])
   })
   room.push({root,id,items,when})
 }
 const base=new T.Color(0xb2c0c6), accent=new T.Color(0xff5e29)
 function illustrate(f,ramp){
   for(const {root,id,items,when} of room){
     root.visible=f>=when
     const live=id==='use-bistro-1'?ramp(11,23)*(1-ramp(148,170)):id==='cup'?ramp(207,224)*(1-ramp(370,389)):0
     const reveal=ramp(when,when+11)
     for(const [mat,color] of items){
       mat.color.copy(base).lerp(color,reveal)
       if(live)mat.color.lerp(accent,live*(id==='cup'?.86:.94))
     }
   }
 }
 let tick=0
 const blend=(a,b,u)=>a.map((x,j)=>x+(b[j]-x)*u)
 const shots=opt.shots
 function frame(i){
   const f=i+(opt.start||0)
   const tkey=opt.timeMap
   const j0=tkey.findIndex(([frame])=>frame>=i)
   const [s0,b0]=tkey[Math.max(0,j0-1)],[s1,b1]=tkey[j0]
   const to=Math.round(b0+(b1-b0)*(i-s0)/Math.max(s1-s0,1))
   while(tick<to)session.replayStep(commands[tick++])
   const state=session.state,h=state.entities.find(o=>o.id===actor)
   update(state,false,null,null,'free',actor,{yaw:0,pitch:0,zoom:1})
   for(const [when,name] of opt.actions)if(when===f&&!staff.action(name,f/24,h.state.embodied))throw Error('Interaction rejected '+name)
   const data=staff.frame(f/24)
   const chair=state.entities.find(o=>o.id==='use-bistro-1')
   const ramp=(s,end)=>{const r=Math.max(0,Math.min(1,(f-s)/(end-s)));return r*r*(3-2*r)}
   data.chair=chair.position;data.rot=chair.quaternion
   data.grip=ramp(13,28)*(1-ramp(56,70))
   data.rig=rig(h,false,data.grip)
   data.seatBlend=h.state.embodied.seatBlend||0
   let j=shots.findIndex(s=>s[0]>=f);if(j<0)j=shots.length-1
   const c=shots[Math.max(0,j-1)],e=shots[j]
   let u=(f-c[0])/Math.max(1,e[0]-c[0]);u=Math.min(1,u);u=u*u*(3-2*u)
   const eye=blend(c[1],e[1],u),target=blend(c[2],e[2],u),fov=c[3]*(1-u)+e[3]*u
   setShotCamera(cam,{w:opt.width,h:opt.height,eye,target,fov,near:.03})
   illustrate(f,ramp)
   return {i,tick,p:h.position,yaw:h.yaw,phaseHero:h.state.embodied.phase,seat:h.state.embodied.seated,eye,target,fov,...data}
 }
 let time=0,mark
 const point=new T.Vector3()
 const get=id=>session.state.entities.find(e=>e.id===id)
 const targets=spec.controls.embodied.targets
 const tables=['east','west'].map(id=>{
   const bounds=new T.Box3()
   for(const part of bundle.assets.find(a=>a.id===id).parts)
     for(const vertex of part.vertices)bounds.expandByPoint(new T.Vector3(...vertex))
   return {id,center:bounds.getCenter(new T.Vector3())}
 })
 const dist=(x,y)=>Math.hypot(x[0]-y[0],x[2]-y[2])
 function start(i){
   time=(i+(opt.start||0))/24
   mark=marker(scene,1.15)
   illustrate(400,()=>1)
 }
 function advance(input){
   const visitor=get(actor),body=visitor.state.embodied
   const chair=targets.map(get).sort((a,b)=>dist(a.position,visitor.position)-dist(b.position,visitor.position))[0]
   const seat=body.seated||chair.id
   const nearby=dist(chair.position,visitor.position)<1.55
   const leaving=visitor.position[2]>1.02
   const busy=['approach','sitting','standing','operate'].includes(body.phase)
   if(!busy&&leaving&&input.use&&!body.seated)return {next:'entrance',frame:51}
   // While bound to a seat the visitor follows it without pushing it into the table.
   const control={hold:true,bindSeat:true,moveX:input.x,moveZ:input.z,moveHeading:Math.PI}
   if(busy||body.seated||input.use||input.drag)control.moveX=control.moveZ=0
   if(!busy&&(body.seated?(input.leave||input.use):nearby&&(input.use||input.drag))){
     control.use=true
     control.useTarget=targets.indexOf(seat)+1
     control.useAction=body.seated?embodiedActions.stand:input.drag?embodiedActions.drag:embodiedActions.sit
   }
   if(input.order&&body.phase==='seated'){
     const at=new T.Vector3(...get(body.seated).position)
     const table=tables.reduce((a,b)=>a.center.distanceTo(at)<b.center.distanceTo(at)?a:b)
     staff.request(time,body,table.id)
   }
   for(let j=0;j<5;j++){
     session.replayStep({tick:++tick,source:'player',input:control})
     delete control.use
     delete control.useTarget
     delete control.useAction
   }
   time+=1/24
   const state=session.state,h=get(actor),current=h.state.embodied,data=staff.frame(time)
   update(state,false,null,null,'free',actor,{yaw:0,pitch:0,zoom:1})
   rig(h)
   const seated=current.seated
   point.fromArray(h.position)
   const destination=new T.Vector3(...get(chair.id).position)
   mark(point,seated||leaving?null:destination,nearby)
   // Keep the camera facing into the shop, below the ceiling even during seating.
   const lean=(current.seatBlend||0)*(point.x<-.6?-1:1)
   const target=[point.x,.95,point.z-1.05]
   const eye=[T.MathUtils.clamp(point.x*.75+lean,-2.55,1.92),2.39,point.z+2.43]
   setShotCamera(cam,{w:opt.width,h:opt.height,eye,target,fov:61,near:.035})
   const coffee=data.phase==='served'?'Coffee served':data.order!==null?'On the way':null
   const motion={approach:'Approaching the chair…',sitting:'Sitting down…',standing:'Standing up…',operate:'Moving the chair…'}
   const action=leaving?'E return to street':nearby?'E sit · G pull chair':'Approach a chair'
   const guide=motion[current.phase]||(seated?(coffee||'C order coffee')+' · E stand':'WASD walk · '+action)
   return {stage:coffee||(seated?'Seated':current.phase||'Café'),guide,position:h.position,seat:seated,tick,...data}
 }
 return {frame,start,advance,dispose:()=>session.dispose(),spec:{entities:[...spec.entities,{id:'barista',cwmSemanticId:8},{id:'cup',cwmSemanticId:11}]}}
}
