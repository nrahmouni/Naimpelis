import {walker,marker} from '../../../runtime/walker.js'

export function visit(city,chapter,i){
 const {T,scene,cam,render,hero,heroH,traffic,sim,facades,leaves,shopGroup,doorX,doorZ,groundY,open,DT}=city.beginVisit(chapter,i)
 const p=hero.position,door=p.clone().set(doorX,groundY,doorZ)
 const radius=heroH*.138,mark=marker(scene,heroH,T)
 const motor=walker(hero,heroH,radius)
 const panels=leaves.map(()=>motor.box(0,0,0,1.67,2.56,.13))
 for(const {mesh,id} of facades){
   if(id!==7&&id!==27)motor.mesh(mesh)
 }
 for(const m of shopGroup.children)if(m.isMesh)motor.mesh(m)
 // Keep the player inside the walkable street block.
 motor.bounds(80,132,doorZ-2,-.3)
 const others=traffic.actors.flatMap(({g},index)=>{
   if(g===hero)return []
   const o=sim.all[index]
   const halfX=o.car?o.width/2:.27,halfZ=o.car?o.length/2:.27
   const collider=motor.box(0,0,0,2*halfX,heroH,2*halfZ)
   return [{o,halfX,halfZ,collider}]
 })
 let amount=open,opening=open>=.5,carry=0
 function tick(){
   // Traffic follows its normal signal and lane rules. A blocked actor
   // yields instead of crossing the visitor's occupied space.
   const close=[]
   for(const {o,halfX,halfZ} of others){
     if(Math.hypot(o.x-p.x,-o.d-p.z)>halfZ+halfX+2)continue
     close.push({o,halfX,halfZ,last:{x:o.x,d:o.d,s:o.s,yaw:o.yaw,odo:o.odo,leg:o.leg}})
   }
   sim.step()
   for(const {o,halfX,halfZ,last} of close){
     const a=Math.sin(o.yaw),b=Math.cos(o.yaw),x=p.x-o.x,z=p.z+o.d
     if(Math.abs(x*b-z*a)<halfX+radius+.035&&Math.abs(x*a+z*b)<halfZ+radius+.035&&
        Math.hypot(x,z)<Math.hypot(p.x-last.x,p.z+last.d)){
       Object.assign(o,last,{v:0,brake:true})
     }
   }
 }
 function advance(input){
   const onStep=Math.abs(p.z-doorZ)<.7
   const reach=Math.abs(p.x-doorX)<1.74&&p.distanceTo(door)<3
   if(input.use&&reach&&(!opening||!onStep))opening=!opening
   amount=Math.max(0,Math.min(1,amount+(opening?1:-1)/16))
   leaves.forEach(([sign,g],j)=>{
     const x=doorX+sign*(.845+amount)
     g.position.set(x,0,doorZ)
     motor.place(panels[j],x,1.795,doorZ)
   })
   carry+=1/24
   while(carry>=DT){tick();carry-=DT}
   for(const {o,collider} of others)motor.place(collider,o.x,groundY+heroH/2,-o.d,o.yaw)
   const hit=motor.move(input,onStep?2.25:3.75)
   if(Math.abs(p.x-doorX)<1.4&&p.z<doorZ-.34&&amount>.55)return {next:'service'}
   // The simulation owns the crowd. Only the visitor's transform is replaced.
   const visitor=sim.all[48],saved=[visitor.x,visitor.d,visitor.yaw]
   visitor.x=p.x;visitor.d=-p.z;visitor.yaw=hero.rotation.y
   traffic.update(sim)
   ;[visitor.x,visitor.d,visitor.yaw]=saved
   p.y=groundY
   const distance=p.distanceTo(door)
   mark(p,door,reach)
   cam.position.set(p.x,p.y+3.55,p.z+4.65)
   cam.lookAt(p.x,p.y+1.28,p.z-.95)
   cam.fov=58
   cam.near=.05
   cam.updateProjectionMatrix()
   render.render(scene,cam)
   const dx=doorX-p.x,dz=doorZ-p.z
   const keys=[Math.abs(dx)>.9&&(dx>0?'D':'A'),Math.abs(dz)>.9&&(dz<0?'W':'S')].filter(Boolean).join(' + ')
   const through=Math.abs(dx)>.73?(dx>0?'D move right':'A move left')+' to enter':'W walk through the open door'
   const guide=reach?(opening?through:'E open the café door'):'WASD walk · Follow the gold arrow to the café · '+keys
   return {stage:reach?(opening?'Door open':'Café door'):'Café · '+Math.ceil(distance)+' m',guide,position:p.toArray(),open:amount,hit}
 }
 return {advance,dispose:motor.dispose}
}
