import React,{useEffect,useRef} from 'react';
import * as THREE from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

export function RiffiAvatar3D({mood,happy,onReady}:{mood:string;happy:boolean;onReady:(ready:boolean)=>void}){
  const canvas=useRef<HTMLCanvasElement>(null);
  const state=useRef({mood,happy});state.current={mood,happy};
  const notify=useRef(onReady);notify.current=onReady;
  useEffect(()=>{
    const node=canvas.current;if(!node)return;
    if(document.documentElement.dataset.lite==='true'||(typeof window.matchMedia==='function'&&window.matchMedia('(prefers-reduced-motion: reduce)').matches))return;
    let renderer:THREE.WebGLRenderer;
    try{renderer=new THREE.WebGLRenderer({canvas:node,alpha:true,antialias:true,powerPreference:'low-power'});}catch{return;}
    const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(36,1,.1,100);
    camera.position.set(0,.35,8.4);camera.lookAt(0,.05,0);
    renderer.setClearColor(0,0);renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
    renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.35;
    let env:THREE.WebGLRenderTarget|undefined;
    try{const pmrem=new THREE.PMREMGenerator(renderer),room=new RoomEnvironment();env=pmrem.fromScene(room,.05);scene.environment=env.texture;room.dispose();pmrem.dispose();}catch{}
    scene.add(new THREE.HemisphereLight(0xe4ddff,0x382b55,1.3));
    const key=new THREE.DirectionalLight(0xffffff,3);key.position.set(-3,4,5);scene.add(key);
    const rim=new THREE.DirectionalLight(0x8655ff,3.8);rim.position.set(3,1,-2);scene.add(rim);
    const fill=new THREE.DirectionalLight(0x70e8ff,1.25);fill.position.set(-3,-2,2);scene.add(fill);
    const shell=new THREE.MeshPhysicalMaterial({color:0xc2b6e3,metalness:.65,roughness:.27,clearcoat:1,clearcoatRoughness:.18});
    const trim=new THREE.MeshPhysicalMaterial({color:0x7355bf,metalness:.76,roughness:.29,clearcoat:.65});
    const dark=new THREE.MeshPhysicalMaterial({color:0x101827,metalness:.65,roughness:.16,clearcoat:1});
    const joint=new THREE.MeshStandardMaterial({color:0x38334a,metalness:.82,roughness:.38});
    const light=new THREE.MeshStandardMaterial({color:0xbdfbff,emissive:0x45e1ff,emissiveIntensity:2,roughness:.3});
    const glow=new THREE.MeshBasicMaterial({color:0x9aefff,transparent:true,opacity:.27,depthWrite:false,blending:THREE.AdditiveBlending});
    const materials=[shell,trim,dark,joint,light,glow];
    const sphere=new THREE.SphereGeometry(1,32,24),torus=new THREE.TorusGeometry(1,.12,12,32),cylinder=new THREE.CylinderGeometry(1,1,1,24),cone=new THREE.ConeGeometry(1,1,20),box=new RoundedBoxGeometry(1,1,1,4,.17);
    const geometries=[sphere,torus,cylinder,cone,box];
    const robot=new THREE.Group();scene.add(robot);
    function add(parent:THREE.Object3D,g:THREE.BufferGeometry,m:THREE.Material,x:number,y:number,z:number,sx:number,sy:number,sz:number){
      const o=new THREE.Mesh(g,m);o.position.set(x,y,z);o.scale.set(sx,sy,sz);parent.add(o);return o;
    }
    const head=new THREE.Group();head.position.y=.79;robot.add(head);
    add(head,sphere,shell,0,0,0,.95,.73,.68);
    add(head,sphere,trim,0,-.045,.39,.86,.61,.41);
    add(head,sphere,dark,0,-.025,.48,.78,.53,.34);
    const eyes=[add(head,box,light,-.29,.08,.777,.22,.33,.06),add(head,box,light,.29,.08,.777,.22,.33,.06)];
    const mouth=add(head,box,light,0,-.22,.805,.17,.047,.03);
    for(const side of [-1,1]){
      const ear=add(head,cylinder,joint,side*.92,0,0,.23,.13,.23);ear.rotation.z=Math.PI/2;
      const cap=add(head,cylinder,trim,side*.99,0,0,.18,.1,.18);cap.rotation.z=Math.PI/2;
      add(head,torus,light,side*1.04,0,0,.115,.115,.115).rotation.y=Math.PI/2;
      add(head,sphere,shell,side*.64,.49,-.13,.14,.12,.19);
    }
    add(head,cylinder,joint,0,.79,0,.044,.21,.044);add(head,sphere,light,0,.93,0,.11,.11,.11);
    const body=new THREE.Group();body.position.y=-.28;robot.add(body);
    add(body,sphere,shell,0,0,0,.63,.66,.48);add(body,sphere,joint,0,-.03,.31,.49,.5,.24);
    add(body,torus,trim,0,-.01,.53,.24,.24,.24);add(body,sphere,light,0,-.01,.56,.14,.14,.04);
    add(body,box,trim,0,-.38,.35,.32,.13,.12);
    const arms:THREE.Group[]=[];
    for(const side of [-1,1]){
      const arm=new THREE.Group();arm.position.set(side*.61,.12,0);body.add(arm);arms.push(arm);
      add(arm,sphere,joint,0,0,0,.15,.15,.16);add(arm,box,shell,side*.14,-.18,.01,.28,.52,.33);add(arm,sphere,trim,side*.22,-.43,.04,.16,.19,.16);
      for(let i=0;i<3;i++)add(arm,box,shell,side*.22+(i-1)*.075,-.54,.15,.06,.12,.12);
      add(body,sphere,trim,side*.26,-.59,.05,.22,.16,.26);
    }
    add(body,cylinder,joint,0,-.67,0,.24,.18,.24);
    add(body,torus,light,0,-.77,0,.18,.18,.18).rotation.x=Math.PI/2;
    const jet=add(body,cone,glow,0,-1.03,0,.18,.6,.18);jet.rotation.z=Math.PI;
    let frame=0,last=0,elapsed=0,disposed=false,mixer:THREE.AnimationMixer|undefined,external:THREE.Object3D|undefined;
    const disposeObject=(o:THREE.Object3D)=>o.traverse(child=>{if(child instanceof THREE.Mesh){child.geometry.dispose();for(const m of Array.isArray(child.material)?child.material:[child.material])m.dispose();}});
    // Optional original, licensed GLB with baked Mixamo-compatible animation clips.
    const asset=node.dataset.model;
    if(asset?.startsWith('/assets/riffi/'))new GLTFLoader().load(asset,gltf=>{
      if(disposed){disposeObject(gltf.scene);return;}
      external=gltf.scene;const bounds=new THREE.Box3().setFromObject(external),size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3());
      const scale=3.15/Math.max(.01,size.y);external.scale.multiplyScalar(scale);external.position.sub(center.multiplyScalar(scale));scene.add(external);robot.visible=false;
      mixer=new THREE.AnimationMixer(external);if(gltf.animations[0])mixer.clipAction(gltf.animations[0]).play();
    },undefined,()=>{});
    const resize=()=>{const w=Math.max(1,node.clientWidth),h=Math.max(1,node.clientHeight);renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();};
    const observer=typeof ResizeObserver==='function'?new ResizeObserver(resize):null;observer?.observe(node);resize();
    const tick=(now:number)=>{if(disposed)return;frame=requestAnimationFrame(tick);if(document.hidden){last=now;return;}if(last&&now-last<32)return;const dt=Math.min(.08,last?(now-last)/1000:0);last=now;elapsed+=dt;
      const {mood,happy}=state.current;const sleeping=mood==='sleep',dance=mood==='dance',eating=mood==='eat',dead=mood==='dead';
      robot.position.y=Math.sin(elapsed*3)*.06;robot.rotation.z=dead?1.2:dance?Math.sin(elapsed*9)*.18:sleeping?-.16:Math.sin(elapsed*1.7)*.035;
      robot.rotation.y=Math.sin(elapsed*1.2)*.12;head.rotation.x=sleeping?.22:eating?Math.sin(elapsed*7)*.09:0;
      const blink=sleeping||dead||elapsed%4.5>4.34?.08:happy?.65:1;for(const e of eyes)e.scale.y=.33*blink;
      mouth.scale.y=eating?.05+Math.abs(Math.sin(elapsed*11))*.08:.047;
      arms.forEach((arm,i)=>{arm.rotation.z=(i?1:-1)*(.13+(happy||dance?Math.sin(elapsed*8+i)*.55:.04*Math.sin(elapsed*3+i)));});
      jet.scale.y=.6+Math.sin(elapsed*20)*.12;jet.visible=!dead&&!sleeping;light.emissiveIntensity=dead?.1:2;
      mixer?.update(dt);renderer.render(scene,camera);
    };
    const lost=(e:Event)=>{e.preventDefault();notify.current(false);cancelAnimationFrame(frame);};
    node.addEventListener('webglcontextlost',lost);renderer.render(scene,camera);notify.current(true);frame=requestAnimationFrame(tick);
    return()=>{disposed=true;cancelAnimationFrame(frame);observer?.disconnect();node.removeEventListener('webglcontextlost',lost);mixer?.stopAllAction();if(external)disposeObject(external);for(const g of geometries)g.dispose();for(const m of materials)m.dispose();env?.dispose();renderer.dispose();};
  },[]);
  return <canvas className="riffi-3d-canvas" ref={canvas} aria-hidden="true"/>;
}
