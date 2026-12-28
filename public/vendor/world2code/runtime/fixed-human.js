// Three.js visual proxy. Foot origin, +Y up, +Z forward. One static mesh.
// The world owns the root transform and the physics collider.
import * as T from '../vendor/three.module.min.js';

export function createFixedHuman({height=1.7,color=0xff4019}={}) {
  if (!(Number.isFinite(height) && height>0)) throw new RangeError('height must be positive');
  const xyz=[], normals=[], index=[];
  const up=new T.Vector3(0,1,0);
  function add(g) {
    const first=xyz.length/3;
    for(const k of g.index.array)index.push(first+k);
    xyz.push(...g.attributes.position.array);
    normals.push(...g.attributes.normal.array);
    g.dispose();
  }
  function bar(from,to,radius){
    const a=new T.Vector3(...from), b=new T.Vector3(...to);
    const line=b.clone().sub(a);
    const g=new T.CapsuleGeometry(radius,line.length(),3,12);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(up,line.normalize()));
    g.translate(...a.lerp(b,.5).toArray());
    add(g);
  }
  // All dimensions in units of total height. No per-frame pose or joint data.
  add(new T.SphereGeometry(.062,24,16).translate(0,.938,.010));
  bar([0,.54,0],[0,.900,0],.026);
  for(const s of [-1,1]){
    const shoulder=[s*.113,.815,0], hip=[s*.073,.506,0];
    bar([0,.833,0],shoulder,.021);
    bar(shoulder,[s*.137,.507,.026],.020);
    bar([0,.54,0],hip,.023);
    bar(hip,[s*.073,.022,0],.022);
    // Only the short toe projects forward. No finger or shoe detail.
    bar([s*.073,.016,0],[s*.073,.016,.059],.016);
  }
  const geo=new T.BufferGeometry();
  geo.setIndex(index);
  geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  geo.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  geo.scale(height,height,height);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  const mesh=new T.Mesh(geo,new T.MeshBasicMaterial({color,toneMapped:false}));
  mesh.name='FixedHuman';
  return mesh;
}

// The rig has one transform. Contact points remain simulation / caption data.
export function fixedAvatar(root,actor,color) {
  const mesh=createFixedHuman({height:actor.size[1],color});
  root.add(mesh);

  const h=actor.size[1], up=new T.Vector3(0,1,0), axis=new T.Vector3(), hip=new T.Vector3();
  const bindHip=new T.Vector3(0,.496*h,0);
  const revision=mesh.geometry.attributes.position.version;
  root.userData.updateAvatar=(a,first)=>{
    mesh.visible=!first;
    const pose=a.state?.bodyMotion;
    mesh.position.set(0,0,0); mesh.quaternion.identity();
    if(!pose||first)return;
    // On a support the simulation origin can move from feet to saddle.
    // Follow the pelvis and torso by a single rigid transform, without
    // changing bone lengths, limb angles or the global yaw. Leave free walking
    // in the same upright pose throughout the stride.
    if(!['step','idle','approach'].includes(pose.stage)){
      hip.fromArray(pose.hip);
      axis.fromArray(pose.top).sub(hip).normalize();
      mesh.quaternion.setFromUnitVectors(up,axis);
      mesh.position.copy(bindHip).applyQuaternion(mesh.quaternion).negate().add(hip);
    }
    if(mesh.geometry.attributes.position.version!==revision || mesh.scale.lengthSq()!==3 || root.children.length!==1)
      throw Error('Non-rigid avatar');
  };
  return mesh;
}
