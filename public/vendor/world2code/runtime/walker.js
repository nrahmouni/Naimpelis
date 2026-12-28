// Character controller for horizontal walkable surfaces, including miniature sets.
// Rapier works in body lengths so a 2 cm explorer gets the same contact tolerance.
import R from '@dimforge/rapier3d-compat'
import * as THREE from 'three'
await R.init()

export function walker(actor,height,radius=height*.145){
  const space=new R.World({x:0,y:0,z:0})
  const motor=space.createCharacterController(.004)
  motor.setSlideEnabled(true)
  const scale=1/height
  const shape=spec=>space.createCollider(spec)
  const body=shape(R.ColliderDesc.capsule(.48-radius*scale,radius*scale))
  const loc=(x,y,z)=>({x:x*scale,y:y*scale,z:z*scale})
  function place(c,x,y,z,yaw=0){
    c.setTranslation(loc(x,y,z))
    c.setRotation({x:0,y:Math.sin(yaw/2),z:0,w:Math.cos(yaw/2)})
  }
  function box(x,y,z,w,h,d,yaw){
    const c=shape(R.ColliderDesc.cuboid(w*scale/2,h*scale/2,d*scale/2))
    place(c,x,y,z,yaw)
    return c
  }
  function wall(x,z,w,d,yaw){
    return box(x,actor.position.y+height/2,z,w,height*2,d,yaw)
  }
  function bounds(x1,x2,z1,z2){
    const w=x2-x1,d=z2-z1
    for(const sign of [-1,1]){
      wall((x1+x2)/2+sign*(w+height)/2,(z1+z2)/2,height,d+2*height)
      wall((x1+x2)/2,(z1+z2)/2+sign*(d+height)/2,w,height)
    }
  }
  function mesh(obj){
    const g=obj.geometry,attr=g.attributes.position
    obj.updateWorldMatrix(true,false)
    const pts=new Float32Array(attr.count*3),v=new THREE.Vector3()
    for(let i=0;i<attr.count;i++)v.fromBufferAttribute(attr,i).applyMatrix4(obj.matrixWorld).multiplyScalar(scale).toArray(pts,3*i)
    const indices=g.index?new Uint32Array(g.index.array):Uint32Array.from({length:attr.count},(_,i)=>i)
    return shape(R.ColliderDesc.trimesh(pts,indices))
  }
  function move({x,z},speed){
    const p=actor.position
    place(body,p.x,p.y+height/2,p.z)
    space.step()
    const length=Math.hypot(x,z)
    if(!length)return false
    const step=speed/(24*length)
    motor.computeColliderMovement(body,loc(x*step,0,z*step))
    const delta=motor.computedMovement()
    p.x+=delta.x/scale
    p.z+=delta.z/scale
    actor.rotation.y=Math.atan2(x,z)
    return motor.numComputedCollisions()>0
  }
  return {box,wall,bounds,mesh,place,move,dispose(){space.free()}}
}

// Keep the screen axes fixed. A ring marks an available interaction and
// the pointer stays beside the player while its destination is off screen.
export function marker(scene,height,T=THREE){
  const group=new T.Group()
  const mat=new T.MeshBasicMaterial({color:0xffbc35,side:T.DoubleSide,depthWrite:false})
  const circle=new T.Mesh(new T.RingGeometry(.31,.345,48),mat)
  circle.rotation.x=-Math.PI/2
  const arrow=new T.Mesh(new T.ConeGeometry(.09,.22,4),mat)
  arrow.rotation.x=Math.PI/2
  group.add(circle,arrow)
  scene.add(group)
  return (p,target,near=false,size=height)=>{
    group.visible=!!target
    if(!target)return
    const dx=target.x-p.x,dz=target.z-p.z
    group.scale.setScalar(size)
    group.position.copy(near?target:p)
    group.position.y=p.y+.022*size
    group.rotation.y=Math.atan2(dx,dz)
    arrow.position.z=.4
    arrow.visible=!near
    circle.visible=near
    mat.color.setHex(near?0x38ceb2:0xffb52f)
  }
}
