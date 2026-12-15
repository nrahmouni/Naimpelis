import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';

/** Original stylized ninja rat, shared by the floating companion and boss arena. */
export function createRiffiRat(){
  const root=new THREE.Group(),body=new THREE.Group(),head=new THREE.Group();
  root.add(body);body.add(head);head.position.set(0,.61,0);
  const materials:THREE.Material[]=[],geometries:THREE.BufferGeometry[]=[];
  const mat=(color:number,roughness=.65,metalness=0,clearcoat=0)=>{
    const m=new THREE.MeshPhysicalMaterial({color,roughness,metalness,clearcoat});materials.push(m);return m;
  };
  const fur=mat(0x514b55,.86),darkFur=mat(0x282630,.84),muzzle=mat(0x8c7d80,.78),earInside=mat(0x986877,.78),nose=mat(0x211c25,.29,0,.4);
  const cloth=mat(0x17141e,.91),clothEdge=mat(0x342b43,.82),wrap=mat(0xe4d9c6,.88),wrapShade=mat(0xb3a38f,.94);
  const gold=mat(0xd1a34b,.3,.78),steel=mat(0x9ea9b7,.24,.84),steelEdge=mat(0xe0e5ef,.2,.9);
  const eyesWhite=mat(0xded7cf,.4),iris=mat(0xd8a24d,.27),pupil=mat(0x120c19,.17),teeth=mat(0xe7d8b8,.64);
  iris.emissive.setHex(0x9e5d19);iris.emissiveIntensity=.32;
  const furCanvas=document.createElement('canvas');furCanvas.width=128;furCanvas.height=128;const fc=furCanvas.getContext('2d');if(fc){fc.fillStyle='#888888';fc.fillRect(0,0,128,128);let seed=17;for(let i=0;i<3200;i++){seed=(seed*1664525+1013904223)>>>0;const x=seed%128;seed=(seed*1664525+1013904223)>>>0;const y=seed%128;fc.strokeStyle=i%3?'#a1a1a1':'#666666';fc.beginPath();fc.moveTo(x,y);fc.lineTo(x+1,y+3);fc.stroke();}}const furTexture=new THREE.CanvasTexture(furCanvas);furTexture.wrapS=furTexture.wrapT=THREE.RepeatWrapping;furTexture.repeat.set(2,2);fur.bumpMap=furTexture;fur.bumpScale=.035;darkFur.bumpMap=furTexture;darkFur.bumpScale=.02;
  const sphere=new THREE.SphereGeometry(1,28,20),torus=new THREE.TorusGeometry(1,.13,10,36),box=new RoundedBoxGeometry(1,1,1,3,.12);
  geometries.push(sphere,torus,box);
  function mesh(parent:THREE.Object3D,g:THREE.BufferGeometry,m:THREE.Material,x:number,y:number,z:number,sx:number,sy:number,sz:number){
    const o=new THREE.Mesh(g,m);o.position.set(x,y,z);o.scale.set(sx,sy,sz);parent.add(o);return o;
  }
  // Slim angular silhouette: elongated snout, rounded rat ears, thick eyebrows.
  mesh(head,sphere,fur,0,.22,0,.62,.65,.49);
  for(const side of [-1,1]){
    const ear=mesh(head,sphere,darkFur,side*.56,.65,-.04,.28,.34,.15);ear.rotation.z=side*-.30;
    const inner=mesh(head,sphere,earInside,side*.59,.66,.08,.19,.25,.055);inner.rotation.z=side*-.30;
  }
  mesh(head,sphere,fur,0,-.045,.30,.49,.35,.37);
  mesh(head,sphere,muzzle,0,-.09,.57,.32,.23,.37);
  for(const side of [-1,1])mesh(head,sphere,muzzle,side*.18,-.13,.62,.19,.17,.22);
  mesh(head,sphere,nose,0,-.055,.91,.135,.095,.105);
  const eyes:THREE.Group[]=[],brows:THREE.Mesh[]=[];
  for(const side of [-1,1]){
    const e=new THREE.Group();e.position.set(side*.29,.22,.40);head.add(e);eyes.push(e);
    mesh(e,sphere,darkFur,0,0,0,.24,.19,.16);
    mesh(e,sphere,eyesWhite,0,0,.088,.198,.136,.10);
    mesh(e,sphere,iris,side*-.025,0,.169,.087,.10,.043);
    mesh(e,sphere,pupil,side*-.025,0,.20,.041,.076,.023);
    const b=mesh(head,sphere,darkFur,side*.29,.335,.54,.24,.092,.10);b.rotation.z=side*.42;brows.push(b);
    // Fine whiskers built from curves.
    for(let i=0;i<3;i++){
      const points=[new THREE.Vector3(side*.22,-.11-i*.045,.72),new THREE.Vector3(side*.51,-.08-i*.06,.79),new THREE.Vector3(side*.76,-.04-i*.1,.69)];
      const g=new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points),8,.009,5,false);geometries.push(g);mesh(head,g,wrapShade,0,0,0,1,1,1);
    }
  }
  const jaw=new THREE.Group();jaw.position.set(0,-.22,.58);head.add(jaw);
  mesh(jaw,sphere,darkFur,0,0,0,.23,.083,.19);
  for(const side of [-1,1])mesh(jaw,box,teeth,side*.049,-.015,.15,.076,.10,.045);
  // Wrapped cloth turban with visible asymmetrical bands, no oversized jewelry.
  const turban=new THREE.Group();turban.position.y=.69;head.add(turban);
  mesh(turban,sphere,wrap,0,.035,-.05,.64,.29,.49);
  for(let i=0;i<5;i++){
    const band=mesh(turban,torus,i%2?wrap:wrapShade,0,-.13+i*.052,0,.61-i*.015,.44-i*.01,.18);band.rotation.x=Math.PI/2+.065;band.rotation.z=i%2?.13:-.09;
  }
  for(const side of [-1,1]){const band=mesh(turban,sphere,wrap,side*.18,-.06,.40,.43,.075,.09);band.rotation.z=side*.28;}
  const knot=mesh(turban,sphere,wrap,.50,-.04,.18,.13,.15,.12);
  const loose=mesh(turban,sphere,wrap,.57,-.25,-.04,.085,.33,.09);loose.rotation.z=.24;
  // Black streetwear/ninja jacket, layered sash and small gold chain.
  mesh(body,sphere,cloth,0,-.20,0,.44,.60,.29);
  for(const side of [-1,1]){
    const lapel=mesh(body,box,clothEdge,side*.13,.02,.245,.14,.53,.065);lapel.rotation.z=side*.43;
    mesh(body,box,clothEdge,side*.31,-.42,.12,.17,.26,.18);
  }
  mesh(body,box,clothEdge,0,-.47,.07,.85,.14,.57);
  mesh(body,box,gold,0,-.47,.37,.14,.10,.035);
  const chain=mesh(body,torus,gold,0,.16,.29,.27,.25,.075);chain.rotation.x=.14;
  mesh(body,box,gold,0,-.065,.36,.105,.15,.04);
  const arms:THREE.Group[]=[],legs:THREE.Group[]=[];
  for(const side of [-1,1]){
    const arm=new THREE.Group();arm.position.set(side*.39,.15,0);body.add(arm);arms.push(arm);
    mesh(arm,sphere,cloth,side*.07,-.20,0,.15,.32,.15);
    mesh(arm,box,wrapShade,side*.10,-.45,.02,.19,.13,.19);
    mesh(arm,sphere,fur,side*.10,-.56,.04,.13,.15,.12);
    const leg=new THREE.Group();leg.position.set(side*.22,-.60,0);body.add(leg);legs.push(leg);
    mesh(leg,sphere,cloth,0,-.16,0,.18,.30,.18);
    mesh(leg,box,clothEdge,0,-.43,.10,.27,.18,.42);
    mesh(leg,box,wrapShade,0,-.48,.10,.28,.055,.43);
  }
  // Stylized fantasy machete, carried in the right hand.
  const machete=new THREE.Group();arms[1].add(machete);machete.position.set(.13,-.55,.10);machete.rotation.z=.30;
  mesh(machete,box,darkFur,0,.06,0,.105,.24,.10);
  mesh(machete,box,gold,0,.20,0,.23,.05,.12);
  const shape=new THREE.Shape();shape.moveTo(-.07,.23);shape.lineTo(.11,.23);shape.lineTo(.20,.93);shape.quadraticCurveTo(.12,1.08,-.09,1.12);shape.lineTo(-.13,.40);shape.closePath();
  const blade=new THREE.ExtrudeGeometry(shape,{depth:.045,bevelEnabled:true,bevelSegments:2,steps:1,bevelSize:.014,bevelThickness:.012});geometries.push(blade);
  mesh(machete,blade,steel,0,0,-.022,1,1,1);
  const edge=mesh(machete,box,steelEdge,-.103,.65,.025,.026,.64,.018);edge.rotation.z=.035;
  // Rat tail, softly articulated by rotating its curved base.
  const tail=new THREE.Group();body.add(tail);tail.position.set(0,-.58,-.22);
  const tailCurve=new THREE.CatmullRomCurve3([new THREE.Vector3(0,0,0),new THREE.Vector3(-.25,-.21,-.19),new THREE.Vector3(-.66,-.32,-.20),new THREE.Vector3(-.98,-.19,-.12),new THREE.Vector3(-1.1,.10,-.08)]);
  const tailGeo=new THREE.TubeGeometry(tailCurve,30,.065,9,false);geometries.push(tailGeo);mesh(tail,tailGeo,earInside,0,0,0,1,1,1);
  // Historical Rif flag sewn onto the front of the turban as a fabric patch.
  const flagCanvas=document.createElement('canvas');flagCanvas.width=192;flagCanvas.height=128;
  const ctx=flagCanvas.getContext('2d');if(ctx){
    ctx.fillStyle='#bd1e2d';ctx.fillRect(0,0,192,128);ctx.fillStyle='#fff9ec';ctx.beginPath();ctx.moveTo(96,6);ctx.lineTo(178,64);ctx.lineTo(96,122);ctx.lineTo(14,64);ctx.closePath();ctx.fill();
    ctx.fillStyle='#17784b';ctx.beginPath();ctx.arc(84,64,28,0,Math.PI*2);ctx.fill();ctx.fillStyle='#fff9ec';ctx.beginPath();ctx.arc(94,58,24,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='#17784b';ctx.beginPath();for(let i=0;i<12;i++){const a=-Math.PI/2+i*Math.PI/6,r=i%2?9:16,x=116+Math.cos(a)*r,y=64+Math.sin(a)*r;i?ctx.lineTo(x,y):ctx.moveTo(x,y);}ctx.closePath();ctx.fill();
  }
  const tex=new THREE.CanvasTexture(flagCanvas);tex.colorSpace=THREE.SRGBColorSpace;
  const flagMat=new THREE.MeshStandardMaterial({map:tex,side:THREE.DoubleSide,roughness:.92});materials.push(flagMat);
  const flagGeo=new THREE.PlaneGeometry(.36,.24,12,8);geometries.push(flagGeo);
  const flag=mesh(turban,flagGeo,flagMat,.12,.035,.525,1,1,1);flag.rotation.z=-.065;
  const rest=(flagGeo.getAttribute('position') as THREE.BufferAttribute).array.slice();
  function animate(time:number,mood='idle',happy=false,talking=false,look=0){
    const dead=mood==='dead',sleep=mood==='sleep',dance=mood==='dance',boss=mood==='boss'||mood==='rage',eat=mood==='eat',walk=mood==='walk';const stride=Math.sin(time*12);
    root.rotation.z=dead?1.18:sleep?-.16:dance?Math.sin(time*8)*.16:mood==='rage'?Math.sin(time*7)*.07:Math.sin(time*2)*.025;
    root.rotation.y=walk?look*.95:Math.sin(time*1.1)*.07+look*.22;
    body.position.y=walk?Math.abs(stride)*.075:0;body.rotation.z=walk?Math.sin(time*12)*.045:0;
    head.rotation.x=sleep?.20:boss?-.075:.02*Math.sin(time*3);
    const blink=dead||sleep?.06:time%4.7>4.5?.08:happy?.87:boss?.58:.76;eyes.forEach(e=>e.scale.y=blink);
    brows.forEach((b,i)=>b.rotation.z=(i?1:-1)*(boss?.60:happy?.20:.42));
    jaw.rotation.x=eat||talking?.12+Math.abs(Math.sin(time*13))*.20:0;
    arms[0].rotation.x=walk?stride*.48:0;
    arms[0].rotation.z=-.20+(dance||happy?Math.sin(time*8)*.40:Math.sin(time*2)*.07);
    arms[1].rotation.z=boss?.85+Math.sin(time*5)*.30:.35+Math.sin(time*2.6)*.08;
    arms[1].rotation.x=boss?-.3+Math.sin(time*4)*.26:walk?-stride*.30:0;
    legs.forEach((l,i)=>l.rotation.x=walk?Math.sin(time*12+i*Math.PI)*.65:dance?Math.sin(time*8+i*Math.PI)*.35:.045*Math.sin(time*3+i));
    tail.rotation.y=Math.sin(time*(walk?9:boss?5:2.5))*(walk?.35:.22);
    loose.rotation.z=.24+Math.sin(time*2.7)*.09;
    iris.color.setHex(boss?0xff8a4c:0xd8a24d);iris.emissiveIntensity=mood==='rage'?1.5:boss?.75:.32;
    const p=flagGeo.getAttribute('position') as THREE.BufferAttribute;for(let i=0;i<p.count;i++){const x=Number(rest[3*i]),y=Number(rest[3*i+1]);p.setXYZ(i,x,y,-.55*x*x-.35*y*y);}p.needsUpdate=true;flagGeo.computeVertexNormals();
  }
  animate(0);
  return {root,animate,dispose:()=>{geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());tex.dispose();furTexture.dispose();}};
}
