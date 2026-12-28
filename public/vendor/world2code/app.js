if(new URLSearchParams(location.search).get('embed')==='1')document.documentElement.classList.add('embed')
import * as T from 'three'
import {OrbitControls} from './vendor/OrbitControls.js'
const $=id=>document.getElementById(id)
const params=new URLSearchParams(location.search)
const id=params.get('demo'),base='./demos/'+id+'/',dir=base+'world/'
const play=$('play'),seek=$('seek'),canvas=$('view'),embed=$('embed'),orbit=$('orbit'),drive=$('drive')
async function readJSON(path){
  const r=await fetch(path)
  if(!r.ok)throw Error('Unable to load '+path)
  return await r.json()
}
const read=k=>readJSON(dir+k+'.json')
const scene=new T.Scene(),cam=new T.PerspectiveCamera()
const parts={
  'rabbit-hole':[['forest','Forest',214,0],['fridge','Reveal',90,214],['shelf','Shelf',180,304]],
  cafe:[['garden','Table',174,0],['street','Crossing',288,174],['approach','Approach',69,462],['entrance','Entrance',97,531],['service','Café',394,628]]
}
const modes={racing:'Replay and drive',wukong:'Duel and replay'}
const isRace=id==='racing'
const held=new Set(),taps=new Set()
function pressed(key){return taps.has(key)||held.has(key)}
function gameKeys(spec,actions,actor){
  const moveX=+pressed('KeyD')-pressed('KeyA'),moveZ=+pressed('KeyS')-pressed('KeyW')
  if(isRace)return {steer:moveX,throttle:-moveZ,boost:pressed('KeyE'),brake:+pressed('Space'),drift:pressed('ShiftLeft'),recover:taps.has('KeyR')}
  const forward=cam.getWorldDirection(new T.Vector3())
  const input={moveX,moveZ,hold:true,controlTarget:1,moveHeading:Math.atan2(forward.x,forward.z)}
  const features=spec.userInteractions.features
  if(taps.has('KeyX'))input.leave=true
  for(const [index,{verb,target}] of features.entries()){
    const key={guide:'KeyG',ride:'KeyR',climb:'KeyE',sit:'KeyE'}[verb]
    if(!key||!taps.has(key))continue
    if(verb==='sit'){
      const seat=spec.controls.embodied.targets.indexOf(target)
      if(seat<0)throw Error('Unknown seat')
      input.use=true
      input.useTarget=seat+1
      input.useAction=actor.state.embodied.seated?actions.stand:actions.sit
    }else input.feature=index+1
  }
  return input
}
const hints={
  bicycle:'WASD to move · E bench · G guide bicycle · R ride · X leave',
  museum:'WASD to move · E climb · X descend',
  racing:'W throttle · S reverse · A/D steer · Space brake · Shift drift · E boost · R recover'
}
async function simulation(){
  const engine=isRace?'racing':'ride'
  const [{createUniversalWorldRuntime,createSession,universalView,embodiedActions},bundle,spec,cal,commands]=await Promise.all([
    import('./runtime/'+engine+'.js'),read('scene_bundle'),read('world.spec'),
    isRace?read('calibration'):{},read('commands')
  ])
  if(spec.controls.embodied&&spec.avatarProxy!=='fixed-skeleton-v1')throw Error('Expected a fixed skeleton')
  const runtime=createUniversalWorldRuntime(bundle,spec,cal)
  const session=createSession(runtime),update=universalView(scene,bundle,runtime)
  const target=()=>session.state.entities.find(a=>a.id===spec.cameras.target)
  const heading=new T.Vector3()
  const eye=new T.Vector3(),aim=new T.Vector3()
  let firstLive=true,exitRequested=false
  session.takeover()
  scene.add(new T.HemisphereLight('#f3f9ff','#ada39a',2.4))
  const sun=new T.DirectionalLight('#fff4df',2.4)
  sun.position.set(-2,6,3)
  scene.add(sun)
  let tick=0,chase=null,surge=0,drawTrack,motion,camera,reference,maxDrift=0
  if(isRace){
    const [{circuit},poles,ref]=await Promise.all([import(dir+'circuit.js'),read('poles'),read('reference')])
    drawTrack=circuit(T,scene,cam,update,spec,bundle,poles)
    reference=ref
    Object.assign(cam,{fov:40,near:.04,far:4200,aspect:960/544})
    cam.updateProjectionMatrix()
  }else{
    [motion,camera]=await Promise.all([read('motion'),read('camera')])
  }
  function show(state,i,live){
    const actor=state.entities.find(a=>a.id===spec.cameras.target)
    if(isRace){
      // Follow the archived film poses during replay. The running solver owns live control.
      const poses=live?{}:reference[i]
      const entities=state.entities.map(e=>poses[e.id]?{...e,...poses[e.id]}:e)
      const hero=entities.find(e=>e.id===actor.id)
      const [x,,z]=hero.velocity,v=Math.hypot(x,z),dir=Math.atan2(x,z)
      if(chase===null)chase=hero.yaw
      if(v>3)chase+=.15*Math.atan2(Math.sin(dir-chase),Math.cos(dir-chase))
      surge+=.124*(T.MathUtils.clamp((v-30)/14,0,1)-surge)
      drawTrack({...state,entities,chase,surge,time:Math.max(0,state.time-25/120)})
      if(!live)maxDrift=Math.max(maxDrift,Math.hypot(...actor.position.map((v,k)=>v-hero.position[k])))
    }else{
      const pose=live?[]:motion[i].actors
      const entities=state.entities.map(e=>{
        const a=pose.find(a=>a.id===e.id)
        if(!a)return e
        const yaw=a.yaw
        // The archived root and heading include the final presentation pass.
        const state={...e.state}
        if(a.motion)state.bodyMotion=a.motion
        if(a.performance)state.performance=a.performance
        if(a.rotation)state.rotationDrive=a.rotation
        return {...e,position:a.root,yaw,quaternion:[0,Math.sin(yaw/2),0,Math.cos(yaw/2)],state}
      })
      update({...state,entities},false,null,null,'free',spec.cameras.target,{yaw:0,pitch:0,zoom:1})
      const f=camera[i]
      if(live){
        const delta=new T.Vector3(...actor.position).sub(new T.Vector3(...motion[i].actors.find(a=>a.id===actor.id).root))
        // A support may shift the origin from the feet to the saddle or grip.
        // Follow the visible body and keep the camera below overhead geometry.
        const rig=update.meshes.get(actor.id).getObjectByName('FixedHuman')
        const to=rig.localToWorld(rig.geometry.boundingSphere.center.clone())
        const from=new T.Vector3(...f.eye).add(delta)
        from.y=f.eye[1]+.15*(to.y-f.target[1])
        const radius=rig.geometry.boundingSphere.radius
        const minDist=1.22*radius/Math.sin(T.MathUtils.degToRad(f.fov/2))
        if(from.distanceTo(to)<minDist)from.sub(to).setLength(minDist).add(to)
        if(firstLive){
          eye.copy(cam.position)
          aim.copy(eye).addScaledVector(cam.getWorldDirection(heading),from.distanceTo(to))
          firstLive=false
        }
        cam.position.copy(eye.lerp(from,.34))
        cam.lookAt(aim.lerp(to,.34))
      }else{
        cam.position.fromArray(f.eye)
        cam.lookAt(...f.target)
      }
      Object.assign(cam,{aspect:f.w/f.h,fov:f.fov,near:f.near??.02,far:1000})
      cam.updateProjectionMatrix()
    }
    const action=actor.state.performance
    const notice=live&&action?.noticeUntil>state.time?action.notice:null
    return {notice,exitRequested,tick:state.tick,position:isRace&&!live?reference[i][actor.id].position:actor.position,
      maxSolverDrift:maxDrift,stage:actor.state.bodyMotion?.stage,
      speed:Math.hypot(...actor.velocity),boost:actor.state.boost?.level}

  }
  return {
    frame(i){
      const end=isRace?25+i*5:motion[i].tick
      while(tick<end)session.replayStep(commands[tick++])
      return show(session.state,i,false)
    },
    advance(i){
      const actor=target()
      const input=gameKeys(spec,embodiedActions,actor)
      const action=actor.state.performance
      if(input.leave&&action?.mode)exitRequested=true
      if(exitRequested){
        if(!action.mode||action.phase==='exit')exitRequested=false
        else{
          input.moveX=input.moveZ=0
          input.leave=action.phase==='active'&&Math.abs(action.speed||0)<.2
          if(input.leave)exitRequested=false
        }
      }
      for(let j=0;j<5;j++){
        session.replayStep({tick:++tick,source:'player',input})
        delete input.use
        delete input.useAction
        delete input.useTarget
        delete input.feature
        delete input.leave
        delete input.recover
      }
      taps.clear()
      return show(session.state,i,true)
    },
    dispose(){session.dispose()}
  }
}
async function player(item){
  const choices=parts[id]||[[id,'',item.frames,0]]
  const [initial,title,count,start]=choices.find(p=>p[0]===params.get('chapter'))||choices[id==='cafe'?1:0]
  let part=initial,street=false
  $('title').textContent=item.name
  document.title=item.name+' · World2Code'
  $('viewer').hidden=false
  const link=(text,url)=>'<a href="'+url+'">'+text+'</a>'
  $('links').innerHTML=[link('Comparison ↗',item.comparison),link('Proxy','https://raw.githubusercontent.com/Westlake-AGI-Lab/World2Code/c2f7df82aabba8cc709b1e59dbdff40bb5605a01/demos/'+id+'/proxy.mp4'),link('Prompts',base+'render/prompts.json'),link('First frame','https://raw.githubusercontent.com/Westlake-AGI-Lab/World2Code/c2f7df82aabba8cc709b1e59dbdff40bb5605a01/demos/'+id+'/render/first.png')].join('')
  function tabs(){if(choices.length>1)$('parts').innerHTML=choices.map(([p,t])=>'<a '+(part===p?'class="active"':'')+' href="?demo='+id+'&chapter='+p+(params.get('embed')==='1'?'&embed=1':'')+'">'+t+'</a>').join('')}
  if(id==='wukong'){
    $('stage').style.maxHeight='none'
    embed.hidden=false
    const fit=()=>{
      const scale=Math.min(1,$('stage').clientWidth/1100)
      embed.style.transformOrigin='top left'
      embed.style.transform='scale('+scale+')'
      embed.style.width=embed.style.height=(100/scale)+'%'
    }
    new ResizeObserver(fit).observe($('stage'))
    embed.onload=()=>{fit();$('loading').hidden=true}
    embed.src=dir+'play.html'
    $('guide').innerHTML=link('Open full duel ↗',embed.src)+' · Click the arena · WASD move · J attack · K parry · T reset · Gold button for replay'
    return
  }
  let renderer,controls,world
  const cityParts=['street','approach','entrance']
  async function openCity(chapter,liveFrame){
    const file=liveFrame==null?chapter:'entrance'
    const loaded=new Promise((resolve,reject)=>{
      embed.onload=resolve
      embed.onerror=()=>reject(Error('Cannot open the city'))
    })
    embed.src=dir+file+'.html?shot'
    await loaded
    for(let i=0;!embed.contentWindow?.showFrame;i++){
      if(i===400)throw Error('Street scene load timed out.')
      await new Promise(r=>setTimeout(r,40))
    }
    if(liveFrame!=null){
      const {visit}=await import(dir+'city.js')
      return visit(embed.contentWindow.city,chapter,liveFrame)
    }
    return {frame:i=>embed.contentWindow.showFrame(i)}
  }
  function initCanvas(){
    canvas.hidden=false
    renderer=new T.WebGLRenderer({canvas,antialias:true})
    const [width,height]=id==='museum'?[1152,864]:id==='bicycle'?[1440,810]:isRace?[960,544]:part==='garden'?[1008,567]:[1008,576]
    renderer.setSize(width,height,false)
    controls=new OrbitControls(cam,canvas)
    controls.enabled=false
    controls.addEventListener('change',()=>{if(controls.enabled)renderer.render(scene,cam)})
  }
  async function build(chapter=initial,liveFrame=null){
    world?.dispose?.()
    world=null
    part=chapter
    tabs()
    street=cityParts.includes(part)
    canvas.hidden=street
    embed.hidden=!street
    orbit.hidden=street
    scene.traverse(o=>{
      o.geometry?.dispose()
      for(const m of [].concat(o.material||[]))m.dispose?.()
    })
    scene.clear()
    scene.background=null
    if(street){
      world=await openCity(part,liveFrame)
      return
    }
    if(embed.hasAttribute('src'))embed.removeAttribute('src')
    if(!renderer)initCanvas()
    cam.clearViewOffset()
    if(!parts[id])world=await simulation()
    else{
      const [{prepare},opt]=await Promise.all([import(dir+part+'.js'),read(part)])
      world=await prepare({T,scene,renderer,cam,opt,read,arriving:liveFrame!=null})
    }
  }
  let at=-1,playing=false,live=false,mark=0,busy=false,stats,raf,decoding
  function replayGuide(){
    if(cityParts.includes(initial))return link('Open the independent city simulation ↗',dir+initial+'.html')
    if(initial==='garden')return 'Take over starts at the street crossing.'
    if(initial==='service')return 'Take over here, or start outside in Crossing.'
    return hints[id]||'Drag to orbit in Inspect 3D.'
  }
  const originalGuide=replayGuide()
  $('guide').innerHTML=originalGuide
  const chapterGame=!!parts[id]
  const input=()=>({x:+pressed('KeyD')-pressed('KeyA'),z:+pressed('KeyS')-pressed('KeyW'),
    use:taps.has('KeyE'),order:taps.has('KeyC'),leave:taps.has('KeyX'),drag:taps.has('KeyG')})
  async function enter(chapter,frame,from){
    lock(true)
    $('loading').hidden=false
    try{
      if(chapter!==part||street)await build(chapter,frame)
      if(!street&&from)stats=world.frame(frame)
      world.start?.(frame,from)
      held.clear();taps.clear()
    }finally{
      $('loading').hidden=true
      lock(false)
    }
  }
  const shot=cam.clone()
  function lock(active){
    busy=active
    for(const button of [play,drive,seek,orbit,$('reset')])button.disabled=active
    orbit.disabled=seek.disabled=active||live
  }
  async function show(i,step=false){
    if(i<at&&!street&&!world.seek)await build()
    // Advance all intermediate events, including interaction triggers.
    if(step&&chapterGame){
      stats=world.advance(input())
      taps.clear()
      if(stats.next){
        await enter(stats.next,stats.frame??0,part)
        stats=world.advance(input())
      }
      $('guide').textContent=stats.guide
    }
    else if(step)stats=world.advance(at)
    else if(street)stats=world.frame(i)
    else if(world.seek){
      decoding=world.seek(i)
      await decoding
      decoding=null
    }
    else for(let f=at>i?0:at+1;f<=i;f++)stats=world.frame(f)
    at=i
    if(!street)renderer.render(scene,cam)
    seek.value=at
    $('time').textContent=live?(isRace?Math.round(stats.speed*3.6)+' km/h':stats.stage||'Live'):'Frame '+(at+start)+' / '+(count+start-1)
    if(live&&!isRace&&!chapterGame){
      const message={blocked_entry:'Approach from the other side',blocked_landing:'No space to land',out_of_reach:'Move closer',busy:'Finish the current action'}
      $('time').textContent=stats.exitRequested?'Stopping…':message[stats.notice]||stats.stage||'Live'
    }
    document.body.dataset.frame=at
  }
  function pause(){
    playing=false
    held.clear();taps.clear()
    cancelAnimationFrame(raf)
    play.textContent=live?'Resume':'Play'
  }
  function fixed(){
    if(!controls?.enabled)return
    controls.enabled=false
    cam.copy(shot)
    world.inspect?.(false)
    renderer.render(scene,cam)
    orbit.textContent='Inspect 3D'
  }
  async function jump(i){
    if(busy)return
    lock(true)
    try{
      pause()
      if(decoding)await decoding
      fixed()
      if(live){
        live=false
        drive.textContent='Take over'
        if(chapterGame)$('viewer').append($('guide'))
        $('guide').innerHTML=originalGuide
        await build()
        at=-1
        pause()
      }
      await show(T.MathUtils.clamp(Math.round(i),0,count-1))
    }finally{lock(false)}
  }
  async function loop(t){
    if(!playing)return
    if(t-mark>=1000/24){
      mark=Math.max(t-90,mark+1000/24)
      if(!live&&at===count-1){pause();return}
      const request=raf
      await show(live?at:at+1,live)
      if(request!==raf)return
    }
    if(playing)raf=requestAnimationFrame(loop)
  }
  async function run(){
    if(busy)return
    if(playing){pause();return}
    if(decoding)await decoding
    if(!live&&at===count-1)await jump(0)
    fixed()
    playing=true
    play.textContent='Pause'
    mark=performance.now()
    raf=requestAnimationFrame(loop)
  }
  seek.max=count-1
  seek.onchange=()=>jump(+seek.value)
  seek.oninput=()=>{pause();$('time').textContent='Frame '+(+seek.value+start)}
  $('reset').onclick=()=>jump(0)
  play.onclick=run
  orbit.onclick=async()=>{
    pause()
    if(decoding)await decoding
    if(controls.enabled)fixed()
    else{
      shot.copy(cam)
      const center=world.inspect?.(true)
      const dist=part==='shelf'?.18:part==='fridge'?.65:isRace?7:3
      if(center)controls.target.copy(center)
      else controls.target.copy(cam.position).addScaledVector(cam.getWorldDirection(new T.Vector3()),dist)
      controls.enabled=true
      controls.update()
      renderer.render(scene,cam)
      orbit.textContent='Shot camera'
    }
  }
  await build()
  if(world.advance||chapterGame){
    drive.hidden=false
    drive.onclick=async()=>{
      if(busy)return
      if(live){await jump(at);return}
      if(decoding)await decoding
      pause()
      fixed()
      live=true
      orbit.disabled=true
      drive.textContent='Back to replay'
      seek.disabled=true
      if(chapterGame){
        $('guide').textContent=''
        $('stage').append($('guide'))
        const garden=part==='garden'
        await enter(garden?'street':part,garden?0:at,garden?'garden':null)
      }else $('guide').textContent=hints[id]
      held.clear();taps.clear()
      await run()
    }
    // Clicking a city canvas must not leave keyboard focus trapped in the iframe.
    if(chapterGame)embed.style.pointerEvents='none'
    window.addEventListener('keydown',e=>{
      if(!live||e.ctrlKey||e.metaKey||e.altKey)return
      if(e.code==='Space')e.preventDefault()
      if(!playing)return
      if(!e.repeat)taps.add(e.code)
      held.add(e.code)
    })
    window.addEventListener('keyup',e=>held.delete(e.code))
    window.addEventListener('blur',()=>{held.clear();taps.clear();pause()})
  }
  await show(0)
  $('bar').hidden=false
  $('loading').hidden=true
  document.body.dataset.ready='true'
  window.demo={jump,get chapter(){return part},get frame(){return at},get state(){return stats}}
}
function error(e){
  $('warning').textContent=e.message||String(e)
  $('loading').hidden=true
}
window.addEventListener('unhandledrejection',e=>error(e.reason))
window.addEventListener('error',e=>error(e.error||e.message))
try{
  const entries=await readJSON('catalog.json')
  const item=entries.find(x=>x.id===id)
  if(item)await player(item)
  else{
    $('gallery').hidden=false
    $('cards').innerHTML=entries.map(x=>'<a href="?demo='+x.id+'"><img alt="" src="./demos/'+x.id+'/preview.jpg"><b>'+x.name+'</b><small>'+(modes[x.id]||'Replay and take over')+' · '+(x.frames/24).toFixed(1)+' s</small></a>').join('')
  }
}catch(e){error(e);console.error(e)}
