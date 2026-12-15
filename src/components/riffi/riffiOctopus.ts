import * as THREE from 'three';
export function createRiffiOctopus(){
  const root=new THREE.Group(),head=new THREE.Group();root.add(head);
  const materials:THREE.Material[]=[],geometries:THREE.BufferGeometry[]=[];
  const material=(color:number,roughness:number,metalness=0,clearcoat=0)=>{
    const m=new THREE.MeshPhysicalMaterial({color,roughness,metalness,clearcoat,clearcoatRoughness:.22});materials.push(m);return m;
  };
  const skin=material(0x20172e,.42,0,.52),belly=material(0x39263f,.51,0,.28),sucker=material(0x9676ad,.43,0,.3),suckerInside=material(0x48295e,.56);
  const fabric=material(0xece3d3,.87),fold=material(0xc8bcac,.92),seamDark=material(0x8c8274,.95),armor=material(0x25212f,.29,.45,.45);
  const eyeWhite=material(0xd8d2dc,.28,0,.6),iris=material(0xc3a3ff,.21,0,.7),pupil=material(0x0b0810,.15,0,.8),mouthMat=material(0x140b19,.5);iris.emissive.setHex(0x8055d0);iris.emissiveIntensity=.65;
  const sphere=new THREE.SphereGeometry(1,28,20),torus=new THREE.TorusGeometry(1,.17,10,36);geometries.push(sphere,torus);
  const mesh=(parent:THREE.Object3D,g:THREE.BufferGeometry,m:THREE.Material,x:number,y:number,z:number,sx:number,sy:number,sz:number)=>{const o=new THREE.Mesh(g,m);o.position.set(x,y,z);o.scale.set(sx,sy,sz);parent.add(o);return o;};
  mesh(head,sphere,skin,0,.37,0,.94,.87,.76);
  mesh(head,sphere,belly,0,.015,.35,.68,.38,.43);
  const eyes:THREE.Group[]=[],brows:THREE.Mesh[]=[];
  for(const side of [-1,1]){
    const e=new THREE.Group();e.position.set(side*.37,.37,.69);head.add(e);eyes.push(e);
    mesh(e,sphere,skin,0,0,-.05,.34,.39,.17);
    mesh(e,sphere,eyeWhite,0,0,0,.30,.19,.17);
    mesh(e,sphere,iris,side*-.025,-.015,.15,.125,.135,.075);
    mesh(e,sphere,pupil,side*-.025,-.015,.21,.055,.105,.032);
    mesh(e,sphere,eyeWhite,-.055,.065,.235,.047,.05,.024);
    mesh(e,sphere,eyeWhite,.045,-.06,.233,.018,.02,.012);
    const brow=mesh(head,sphere,skin,side*.37,.53,.82,.38,.125,.15);brow.rotation.z=side*.46;brows.push(brow);
    const cheek=mesh(head,sphere,armor,side*.60,.04,.57,.16,.07,.07);cheek.rotation.z=side*.40;
  }
  const mouth=mesh(head,sphere,mouthMat,0,-.055,.76,.25,.041,.045);
  mesh(head,sphere,belly,0,-.12,.746,.21,.027,.03);
  // Rif-inspired tightly wound off-white cloth: low silhouette, asymmetric folds,
  // no fantasy jewel. The dark styling belongs to the fictional character.
  const turban=new THREE.Group();turban.position.y=.99;head.add(turban);
  mesh(turban,sphere,fabric,0,.075,-.02,.96,.40,.78);
  for(let i=0;i<7;i++){
    const band=mesh(turban,torus,i%3===0?fold:fabric,0,-.17+i*.065,0,.96-i*.019,.76-i*.013,.26);
    band.rotation.x=Math.PI/2+.065;band.rotation.z=(i%2?.13:-.09);
  }
  for(const side of [-1,1]){
    const drape=mesh(turban,sphere,fabric,side*.29,-.105,.64,.63,.115,.14);drape.rotation.z=side*.25;
    const seam=mesh(turban,sphere,fold,side*.30,-.145,.65,.56,.035,.105);seam.rotation.z=side*.25;
  }
  mesh(turban,sphere,fold,.70,-.06,.40,.19,.20,.18);
  const tail=mesh(turban,sphere,fabric,.81,-.31,-.08,.14,.53,.13);tail.rotation.z=.25;
  const tailSeam=mesh(turban,sphere,seamDark,.85,-.37,.02,.025,.40,.02);tailSeam.rotation.z=.25;
  // Historical Rif flag: red field, white diamond, green crescent and six-point star.
  const flagCanvas=document.createElement('canvas');flagCanvas.width=384;flagCanvas.height=256;
  const ctx=flagCanvas.getContext('2d');
  if(ctx){
    ctx.fillStyle='#bd1e2d';ctx.fillRect(0,0,384,256);
    ctx.fillStyle='#fff9ec';ctx.beginPath();ctx.moveTo(192,13);ctx.lineTo(355,128);ctx.lineTo(192,243);ctx.lineTo(29,128);ctx.closePath();ctx.fill();
    ctx.fillStyle='#17784b';ctx.beginPath();ctx.arc(168,128,56,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='#fff9ec';ctx.beginPath();ctx.arc(187,116,48,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='#17784b';ctx.beginPath();
    for(let i=0;i<12;i++){const ang=-Math.PI/2+i*Math.PI/6,r=i%2?18:32;const x=233+Math.cos(ang)*r,y=128+Math.sin(ang)*r;if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);}
    ctx.closePath();ctx.fill();
    ctx.globalAlpha=.07;ctx.strokeStyle='#120b17';for(let y=0;y<256;y+=3){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(384,y);ctx.stroke();}ctx.globalAlpha=1;
  }
  const flagTexture=new THREE.CanvasTexture(flagCanvas);flagTexture.colorSpace=THREE.SRGBColorSpace;flagTexture.anisotropy=4;
  const flagMaterial=new THREE.MeshPhysicalMaterial({map:flagTexture,roughness:.88,side:THREE.DoubleSide,metalness:0});materials.push(flagMaterial);
  const flagGeometry=new THREE.PlaneGeometry(.79,.53,18,12);flagGeometry.translate(.395,-.265,0);geometries.push(flagGeometry);
  const flag=new THREE.Group();root.add(flag);
  const flagCloth=new THREE.Mesh(flagGeometry,flagMaterial);flagCloth.frustumCulled=false;flag.add(flagCloth);
  const tie=mesh(flag,torus,seamDark,0,0,0,.10,.10,.10);tie.rotation.y=.6;
  const flagRest=(flagGeometry.getAttribute('position') as THREE.BufferAttribute).array.slice();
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
    const spread=.39+l*(1.12*t-.18*t*t),twist=.20*Math.sin(time*2.7+a*2+t*5)*t*energy;
    return out.set(Math.cos(a+twist)*spread,-.17-.90*Math.sin(t*Math.PI*.72)+.28*t*t+.13*Math.sin(time*3+a+t*7)*t*energy,Math.sin(a+twist)*spread*.77);
  }
  function frame(a:number,l:number,t:number,time:number,energy:number){
    path(a,l,t,time,energy,center);path(a,l,t+.004,time,energy,ahead);tangent.copy(ahead).sub(center).normalize();
    radial.set(Math.cos(a),0,Math.sin(a));normal.crossVectors(tangent,radial).normalize();if(normal.lengthSq()<.001)normal.set(0,0,1);binormal.crossVectors(tangent,normal).normalize();
  }
  const radius=(t:number)=>.25*Math.pow(1-t,.80)+.018;
  function animate(time:number,mood='idle',happy=false,talking=false,look=0){
    const sleep=mood==='sleep',dead=mood==='dead',dance=mood==='dance',eat=mood==='eat',boss=mood==='boss',energy=dead?.07:sleep?.16:boss?2.1:dance?1.9:happy?1.45:1;
    root.rotation.z=dead?1.16:sleep?-.16:dance?Math.sin(time*8)*.13:Math.sin(time*2)*.027;
    root.rotation.y=Math.sin(time*1.1)*.075+look*.16;
    head.position.y=Math.sin(time*3)*.035*energy;head.scale.set(1+.024*Math.sin(time*3)*energy,1-.022*Math.sin(time*3)*energy,1);
    const blink=sleep||dead?.055:time%4.6>4.42?.09:boss?.58:happy?.79:.69;eyes.forEach((e,i)=>{e.scale.y=blink;e.rotation.z=(i?1:-1)*.12;});
    brows.forEach((b,i)=>b.rotation.z=(i?1:-1)*(boss?.63:happy?.25:dead?.12:.51+Math.sin(time*1.6)*.025));
    mouth.scale.y=eat||talking?.04+Math.abs(Math.sin(time*12))*.065:.041;
    tail.rotation.z=.42+Math.sin(time*3)*.08*energy;
    skin.color.setHex(boss?0x5d1e30:0x20172e);iris.color.setHex(boss?0xff9a53:0xc3a3ff);iris.emissive.setHex(boss?0xd03d19:0x9367eb);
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
    const carrier=tentacles[0];path(carrier.angle,carrier.length,.74,time,energy,center);flag.position.copy(center);flag.position.z+=.13;flag.rotation.set(.04*Math.sin(time*2),-.13+.12*Math.sin(time*2.5),-.09+.08*Math.sin(time*3));
    const cloth=flagGeometry.getAttribute('position') as THREE.BufferAttribute;for(let i=0;i<cloth.count;i++){const x=Number(flagRest[i*3]),y=Number(flagRest[i*3+1]);cloth.setXYZ(i,x,y,.095*Math.sin(x*11-time*3+y*3)*Math.min(1,x*2));}cloth.needsUpdate=true;flagGeometry.computeVertexNormals();
  }
  animate(0);
  return {root,animate,dispose:()=>{geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());flagTexture.dispose();}};
}
