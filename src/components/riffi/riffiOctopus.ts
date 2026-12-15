import * as THREE from 'three';
export function createRiffiOctopus(){
  const root=new THREE.Group(),head=new THREE.Group();root.add(head);
  const materials:THREE.Material[]=[],geometries:THREE.BufferGeometry[]=[];
  const material=(color:number,roughness:number,metalness=0,clearcoat=0)=>{
    const m=new THREE.MeshPhysicalMaterial({color,roughness,metalness,clearcoat,clearcoatRoughness:.22});materials.push(m);return m;
  };
  const skin=material(0x9256bd,.37,0,.62),belly=material(0xb77ed0,.48,0,.3),sucker=material(0xf5b2bf,.42,0,.3),suckerInside=material(0x8e416c,.56);
  const fabric=material(0xf4e8d1,.82),fold=material(0xdac6a7,.87),gold=material(0xdba950,.3,.78),gem=material(0x1b8c8d,.19,.35,.9);
  const eyeWhite=material(0xfffaf1,.25,0,.7),iris=material(0x36a1aa,.22,0,.7),pupil=material(0x14101c,.15,0,.8),mouthMat=material(0x4a1f51,.48);
  const sphere=new THREE.SphereGeometry(1,28,20),torus=new THREE.TorusGeometry(1,.17,10,36);geometries.push(sphere,torus);
  const mesh=(parent:THREE.Object3D,g:THREE.BufferGeometry,m:THREE.Material,x:number,y:number,z:number,sx:number,sy:number,sz:number)=>{const o=new THREE.Mesh(g,m);o.position.set(x,y,z);o.scale.set(sx,sy,sz);parent.add(o);return o;};
  mesh(head,sphere,skin,0,.37,0,.86,.86,.73);
  mesh(head,sphere,belly,0,.03,.35,.65,.46,.43);
  const eyes:THREE.Group[]=[],brows:THREE.Mesh[]=[];
  for(const side of [-1,1]){
    const e=new THREE.Group();e.position.set(side*.34,.40,.65);head.add(e);eyes.push(e);
    mesh(e,sphere,skin,0,0,-.05,.34,.39,.17);
    mesh(e,sphere,eyeWhite,0,0,0,.285,.32,.18);
    mesh(e,sphere,iris,side*-.025,-.015,.15,.166,.197,.075);
    mesh(e,sphere,pupil,side*-.025,-.015,.21,.091,.125,.032);
    mesh(e,sphere,eyeWhite,-.055,.065,.235,.047,.05,.024);
    mesh(e,sphere,eyeWhite,.045,-.06,.233,.018,.02,.012);
    const brow=mesh(head,sphere,skin,side*.34,.79,.64,.29,.071,.11);brow.rotation.z=side*-.13;brows.push(brow);
    mesh(head,sphere,sucker,side*.50,.06,.65,.11,.065,.035);
  }
  const mouth=mesh(head,sphere,mouthMat,0,-.045,.76,.19,.072,.045);
  mesh(head,sphere,belly,0,-.11,.746,.16,.03,.03);
  // Draped fabric layers have real curved geometry, not painted stripes.
  const turban=new THREE.Group();turban.position.y=1.04;head.add(turban);
  mesh(turban,sphere,fabric,0,.14,-.035,.96,.58,.77);
  for(let i=0;i<5;i++){
    const band=mesh(turban,torus,i%2?fold:fabric,0,-.14+i*.103,0,.88-i*.043,.69-i*.028,.23);
    band.rotation.x=Math.PI/2+.11;band.rotation.z=(i%2?.15:-.12);
  }
  for(const side of [-1,1]){
    const drape=mesh(turban,sphere,fabric,side*.34,-.065,.60,.59,.15,.16);drape.rotation.z=side*.38;
    const seam=mesh(turban,sphere,fold,side*.36,-.105,.62,.48,.045,.12);seam.rotation.z=side*.38;
  }
  mesh(turban,sphere,fold,.10,.03,.71,.18,.18,.13);
  mesh(turban,sphere,gold,.10,.04,.80,.135,.17,.065);
  mesh(turban,sphere,gem,.10,.04,.855,.087,.113,.04);
  const tail=mesh(turban,sphere,fabric,.68,-.29,-.15,.20,.53,.18);tail.rotation.z=.42;
  // Eight independently animated tapered tubes, each with a row of suction cups.
  const steps=22,sides=10;
  const tentacles:Array<{angle:number;geometry:THREE.BufferGeometry;cups:THREE.Group[];length:number}>=[];
  for(let a=0;a<8;a++){
    const positions=new Float32Array((steps+1)*(sides+1)*3),indices:number[]=[];
    for(let i=0;i<steps;i++)for(let j=0;j<sides;j++){const v=i*(sides+1)+j;indices.push(v,v+1,v+sides+1,v+1,v+sides+2,v+sides+1);}
    const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(positions,3).setUsage(THREE.DynamicDrawUsage));geometry.setIndex(indices);geometries.push(geometry);
    const tube=new THREE.Mesh(geometry,skin);tube.frustumCulled=false;root.add(tube);
    const cups:THREE.Group[]=[];
    for(let k=0;k<6;k++){
      const cup=new THREE.Group();root.add(cup);cups.push(cup);
      mesh(cup,torus,sucker,0,0,0,1,1,.75);
      mesh(cup,sphere,suckerInside,0,0,-.08,.72,.72,.18);
    }
    tentacles.push({angle:a*Math.PI/4+Math.PI/8,geometry,cups,length:.85+(a%3)*.10});
  }
  const center=new THREE.Vector3(),ahead=new THREE.Vector3(),tangent=new THREE.Vector3(),normal=new THREE.Vector3(),binormal=new THREE.Vector3(),radial=new THREE.Vector3(),point=new THREE.Vector3(),cupNormal=new THREE.Vector3(),axisZ=new THREE.Vector3(0,0,1);
  function path(a:number,l:number,t:number,time:number,energy:number,out:THREE.Vector3){
    const spread=.39+l*(1.12*t-.18*t*t),twist=.19*Math.sin(time*2.7+a*2+t*5)*t*energy;
    return out.set(Math.cos(a+twist)*spread,-.17-.90*Math.sin(t*Math.PI*.72)+.28*t*t+.13*Math.sin(time*3+a+t*7)*t*energy,Math.sin(a+twist)*spread*.77);
  }
  function frame(a:number,l:number,t:number,time:number,energy:number){
    path(a,l,t,time,energy,center);path(a,l,t+.004,time,energy,ahead);tangent.copy(ahead).sub(center).normalize();
    radial.set(Math.cos(a),0,Math.sin(a));normal.crossVectors(tangent,radial).normalize();if(normal.lengthSq()<.001)normal.set(0,0,1);binormal.crossVectors(tangent,normal).normalize();
  }
  const radius=(t:number)=>.22*Math.pow(1-t,.80)+.018;
  function animate(time:number,mood='idle',happy=false,talking=false,look=0){
    const sleep=mood==='sleep',dead=mood==='dead',dance=mood==='dance',eat=mood==='eat',boss=mood==='boss',energy=dead?.07:sleep?.16:boss?2.1:dance?1.9:happy?1.45:1;
    root.rotation.z=dead?1.16:sleep?-.16:dance?Math.sin(time*8)*.13:Math.sin(time*2)*.027;
    root.rotation.y=Math.sin(time*1.1)*.075+look*.16;
    head.position.y=Math.sin(time*3)*.035*energy;head.scale.set(1+.024*Math.sin(time*3)*energy,1-.022*Math.sin(time*3)*energy,1);
    const blink=sleep||dead?.055:time%4.6>4.42?.09:boss?.65:happy?.76:1;eyes.forEach(e=>e.scale.y=blink);
    brows.forEach((b,i)=>b.rotation.z=(i?1:-1)*(boss?.44:happy?-.25:dead?.22:.1+Math.sin(time*1.6)*.035));
    mouth.scale.y=eat||talking?.055+Math.abs(Math.sin(time*12))*.07:.072;
    tail.rotation.z=.42+Math.sin(time*3)*.08*energy;
    skin.color.setHex(boss?0x8c315d:0x9256bd);iris.color.setHex(boss?0xff9635:0x36a1aa);
    for(const arm of tentacles){
      const attr=arm.geometry.getAttribute('position') as THREE.BufferAttribute;
      for(let i=0;i<=steps;i++){
        const t=i/steps;frame(arm.angle,arm.length,t,time,energy);const r=radius(t);
        for(let j=0;j<=sides;j++){const angle=j/sides*Math.PI*2;point.copy(center).addScaledVector(normal,Math.cos(angle)*r).addScaledVector(binormal,Math.sin(angle)*r);attr.setXYZ(i*(sides+1)+j,point.x,point.y,point.z);}
      }
      attr.needsUpdate=true;arm.geometry.computeVertexNormals();
      arm.cups.forEach((cup,i)=>{
        const t=.18+i*.123;frame(arm.angle,arm.length,t,time,energy);
        cupNormal.set(0,-.78,.65);cupNormal.addScaledVector(tangent,-cupNormal.dot(tangent)).normalize();
        if(cupNormal.lengthSq()<.001)cupNormal.copy(binormal);
        cup.position.copy(center).addScaledVector(cupNormal,radius(t)*.94);cup.quaternion.setFromUnitVectors(axisZ,cupNormal);cup.scale.setScalar(radius(t)*.61);
      });
    }
  }
  animate(0);
  return {root,animate,dispose:()=>{geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());}};
}
