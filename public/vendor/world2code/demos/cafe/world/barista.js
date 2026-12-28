// The visitor uses Rapier. The barista and cup follow the service timeline.
import * as T from 'three'
import {createFixedHuman} from '../../../runtime/fixed-human.js'
const clamp=x=>Math.max(0,Math.min(1,x))
function smooth(x){x=clamp(x);return x*x*(3-2*x)}
const lerp=(a,b,u)=>a.map((x,i)=>x+(b[i]-x)*u)
const v=(...p)=>new T.Vector3(...p)
export function server(scene){
 const person=createFixedHuman({height:1.695,color:0x188985})
 person.userData.entityId='barista'
 const cup=new T.Group();cup.userData.entityId='cup'
 const part=(g,c,y)=>{let a=new T.Mesh(g,new T.MeshStandardMaterial({color:c}));a.position.y=y;cup.add(a);return a}
 part(new T.CylinderGeometry(.092,.057,.12,28),0xfff9e4,0)
 part(new T.CylinderGeometry(.084,.084,.004,28),0x53291b,.062)
 part(new T.TorusGeometry(.047,.012,10,22),0xfff9e4,.003).position.x=.092
 part(new T.CylinderGeometry(.117,.105,.015,32),0xfff9e4,-.068)
 scene.add(person,cup)
 const path=new T.CatmullRomCurve3([[-0.351, 0, -5.332], [-0.243, 0, -5.059], [-0.055, 0, -4.64], [0.116, 0, -3.58], [0.291, 0, -2.528], [0.382, 0, -1.9740000000000002]].map(p=>v(...p)))
 const home=v(0.114,0,-5.49)
 let greet=null,order=null,serving='use-bistro-1'
 let delivery=path,offer=[.556,1.054,-1.419],rest=[.831,.822,-1.388]
 function request(t,body,table){
   if(!body.seated||order!==null)return false
   serving=body.seated
   const west=table==='west'
   if(west){
     delivery=new T.CatmullRomCurve3([home,v(-.31,0,-4.68),v(-.7,0,-3.23),v(-1.2,0,-2.14),v(-1.26,0,-1.81)])
     offer=[-1.64,1.03,-1.85];rest=[-1.962,.822,-1.86]
   }
   if(greet===null)action('greet',t,body)
   return action('order',Math.max(t,greet+.72),body)
 }
 function action(name,t,body){
   if(!body?.seated||body.seated!==serving)return false
   if(name==='greet'&&greet===null){greet=t;return true}
   if(name==='order'&&greet!==null&&t>=greet+.72&&order===null){order=t;return true}
   return false
 }
 function frame(t){
   const since=greet===null?-1:t-greet,k=order===null?-1:(t-order)*24
   const phase=k>=170?'served':k>=151?'accept':k>=134?'offer':k>=47?'carry':k>=20?'pickup':k>=0?'order':since>=0?'greet':'ready'
   const q=clamp((k-47)/87),u=.72*q+.28*smooth(q)
   const sidestep=smooth((k-3)/20)
   const p=home.clone().lerp(delivery.getPointAt(u),sidestep)
   const d=delivery.getTangentAt(u)
   const turn=smooth((k-36)/17)*(1-smooth((k-114)/20))
   const face=.06+.292*smooth(q)-1.41*smooth((k-1)/20)*(1-smooth((k-31)/16))
   const a=(1-turn)*face+Math.atan2(d.x,d.z)*turn
   person.position.copy(p);person.rotation.set(.024*Math.sin(Math.PI*clamp(since/.86))+.056*Math.sin(Math.PI*clamp((k-11)/28)),a,0,'YXZ')
   const lift=smooth((k-24)/14),walk=smooth((k-36)/13),give=smooth((k-133)/18),take=smooth((k-151)/19)
   const start=[-0.871,1.006,-5.332],held=[p.x+Math.sin(a)*.314+.051*Math.cos(a),1.094,p.z+.314*Math.cos(a)-.051*Math.sin(a)]
   let c=lerp(start,[-0.657,1.15,-5.282],lift)
   c=lerp(c,held,walk)
   c=lerp(c,offer,give)
   c=lerp(c,rest,take)
   cup.position.fromArray(c)
   const owner=k<24?'counter':k<151?'barista':k<170?'guest':'table'
   return {phase,owner,cup:c,server:p.toArray(),angle:a,greet,order,canOrder:since>=.72&&order===null}
 }
 frame(0)
 return {action,request,frame,person,cup}
}
// Bind the same rigid guide to the visitor through the full transfer. Only its root moves.
export function bindChairPose(scene,hero){
 const height=1.72,hip=.506*height
 const guide=createFixedHuman({height,color:0xf3a333})
 guide.userData.entityId=hero;scene.add(guide)
 const vertices=guide.geometry.attributes.position,ref=vertices.array.slice()
 const indices=guide.geometry.index.array,reference=indices.slice()
 return (h,first=false,grip=0)=>{
   const body=h.state.embodied,f=body.seatBlend??0
   for(const o of scene.children)if(o!==guide&&o.userData.entityId===hero)o.visible=false
   guide.visible=!first;guide.position.fromArray(h.position)
   guide.position.y+=(body.seatHeight||0)-hip*f
   const pitch=.132*grip+.237*Math.sin(Math.PI*(body.transfer||0))**2-.13*f
   guide.rotation.set(pitch,h.yaw,0,'YXZ')
   const pivot=new T.Vector3(0,hip*(1-grip),0)
   guide.position.add(pivot.clone().sub(pivot.clone().applyQuaternion(guide.quaternion)))
   if(guide.children.length||guide.scale.lengthSq()!==3||vertices.array.some((x,i)=>x!==ref[i])||indices.some((x,i)=>x!==reference[i]))throw Error('Avatar changed')
   return {blend:f,base:guide.position.toArray(),height,pitch,hipWorld:guide.position.y+hip*Math.cos(pitch),vertices:vertices.count,rigid:true}
 }
}

export function roomLight(scene,renderer){
 scene.background=new T.Color(0xdddcd3)
 scene.add(new T.HemisphereLight(0xfff5db,0xd4d9e2,1.85))
 const key=new T.DirectionalLight(0xfff6eb,1.92)
 key.position.set(-2.15,4.8,-.61);scene.add(key);key.target.position.set(.28,0,-4);scene.add(key.target)
 const lamp=new T.PointLight(0xffcc76,4.05,4.4,1.9)
 lamp.position.set(-.28,2.36,-7.42);scene.add(lamp)
 for(const child of scene.children)child.traverse(o=>{if(o.isMesh&&o.material?.color?.getHex()===0xffda84){o.material.emissive?.setHex(0xffad52);o.material.emissiveIntensity=.8}})
}
