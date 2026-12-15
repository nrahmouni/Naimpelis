import React,{useEffect,useRef} from 'react';
import * as THREE from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {createRiffiRat} from './riffiRat';

export function RiffiAvatar3D({mood,happy,talking=false,facing=1,onReady}:{mood:string;happy:boolean;talking?:boolean;facing?:number;onReady:(ready:boolean)=>void}){
  const canvas=useRef<HTMLCanvasElement>(null);
  const state=useRef({mood,happy,talking,facing});state.current={mood,happy,talking,facing};
  const notify=useRef(onReady);notify.current=onReady;
  useEffect(()=>{
    const node=canvas.current;if(!node)return;
    notify.current(false);
    if(document.documentElement.dataset.lite==='true')return;
    const reduce=typeof window.matchMedia==='function'&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let renderer:THREE.WebGLRenderer;
    try{renderer=new THREE.WebGLRenderer({canvas:node,alpha:true,antialias:true,powerPreference:'low-power'});}catch{return;}
    const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(36,1,.1,100);
    camera.position.set(0,.82,6.35);camera.lookAt(0,.32,0);
    renderer.setClearColor(0,0);renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
    renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.1;
    let env:THREE.WebGLRenderTarget|undefined;
    try{const pmrem=new THREE.PMREMGenerator(renderer),room=new RoomEnvironment();env=pmrem.fromScene(room,.05);scene.environment=env.texture;room.dispose();pmrem.dispose();}catch{}
    scene.add(new THREE.HemisphereLight(0xffeddf,0x443053,1.3));
    const key=new THREE.DirectionalLight(0xfff0da,3);key.position.set(-3,4,5);scene.add(key);
    const rim=new THREE.DirectionalLight(0xa185ff,2.7);rim.position.set(3,1,-2);scene.add(rim);
    const fill=new THREE.DirectionalLight(0x9fe5ff,1.4);fill.position.set(-3,-2,2);scene.add(fill);
    const rat=createRiffiRat();scene.add(rat.root);
    let frame=0,last=0,elapsed=0,disposed=false;
    const resize=()=>{const w=Math.max(1,node.clientWidth),h=Math.max(1,node.clientHeight);renderer.setSize(w,h,false);camera.aspect=w/h;const distance=Math.max(3.05,2.7/camera.aspect)/(2*Math.tan(THREE.MathUtils.degToRad(camera.fov/2)));camera.position.set(.18,.73,distance*1.05);camera.lookAt(.10,.18,0);camera.updateProjectionMatrix();renderer.render(scene,camera);};
    const observer=typeof ResizeObserver==='function'?new ResizeObserver(resize):null;observer?.observe(node);resize();
    const tick=(now:number)=>{if(disposed)return;frame=requestAnimationFrame(tick);if(document.hidden){last=now;return;}if(last&&now-last<33)return;const dt=Math.min(.08,last?(now-last)/1000:0);last=now;if(!reduce)elapsed+=dt;
      const {mood,happy,talking,facing}=state.current;rat.animate(elapsed,mood,happy,talking,mood==='walk'?facing:0);renderer.render(scene,camera);
    };
    const lost=(e:Event)=>{e.preventDefault();notify.current(false);cancelAnimationFrame(frame);};
    node.addEventListener('webglcontextlost',lost);renderer.render(scene,camera);notify.current(true);frame=requestAnimationFrame(tick);
    return()=>{disposed=true;cancelAnimationFrame(frame);observer?.disconnect();node.removeEventListener('webglcontextlost',lost);rat.dispose();env?.dispose();renderer.dispose();};
  },[]);
  return <canvas className="riffi-3d-canvas" ref={canvas} aria-hidden="true"/>;
}
