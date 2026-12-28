export function circuit(T,scene,cam,update,spec,bundle,poles){
    const post=new T.BoxGeometry(.16,1.17,.16),band=new T.BoxGeometry(.17,.26,.17)
    const white=new T.MeshStandardMaterial({color:'#e7ebea'}),black=new T.MeshStandardMaterial({color:'#22272c'})
    for(const p of poles){
      const obj=new T.Mesh(post,white),head=new T.Mesh(band,black)
      obj.position.set(...p);head.position.y=.31;obj.add(head);scene.add(obj)
    }
    // The detailed grandstand shares the central bleacher footprint.
    const removed=['middle_grandstand_roof','middle_grandstand_deck']
    const stand=new T.Group()
    stand.position.set(-260.24,.8,-147.19)
    stand.rotation.y=1.65
    stand.scale.set(1,.74,1)
    scene.add(stand)
    const iron=0x35404a,metal=0x7a8a96,alum=0xb4c2c9,roof=0x303a46, fascia=0xf0f1ec
    const cube=new T.BoxGeometry(1,1,1)
    const mesh=(geo,c)=>{
      let o=new T.Mesh(geo,new T.MeshStandardMaterial({color:c,roughness:1,side:T.DoubleSide}))
      stand.add(o);return o
    }
    function block(x,y,z,w,h,d,c){
      const o=mesh(cube,c);o.position.set(x,y,z);o.scale.set(w,h,d);return o
    }
    const vec=(x,y,z)=>new T.Vector3(x,y,z)
    function strut(a,b,r,c,h=r){
      const x=vec(...a),y=vec(...b),ab=y.clone().sub(x)
      const o=block(0,0,0,r,h,ab.length(),c)
      o.position.lerpVectors(x,y,.5)
      o.quaternion.setFromUnitVectors(vec(0,0,1),ab.normalize())
    }
    function panel(a,b,c,m){
      const g=new T.BufferGeometry()
      g.setAttribute("position",new T.Float32BufferAttribute([...a,...b,...c],3))
      g.computeVertexNormals()
      mesh(g,m)
    }
    const width=15.8,D=7.4,X=width/2
    const deck=1.88,n=7,rise=.375
    for(let i=0;i<n;i++){
      let z=D/2-(i+.5)*D/n,y=deck+i*rise
      block(0,y,z,width,.19,D/n+.015,metal)
      if(i>0)block(0,y-rise/2,z+D/(2*n),width,rise,.12,iron)
      for(let side of [-1,1]){
        const x=side*(X-.04)
        block(x,y+.5,z,.088,.99,.09,alum)
        block(x,y+.98,z,.085,.088,D/n+.04,alum)
      }
    }
    for(let x of [-X,-X/2,0,X/2,X]){
      const front=[x,1.75,3.7],back=[x,4.02,-3.71]
      strut(front,back,.17,alum,.25)
      for(let k of [-1,1]){
        const z=k*3.21,foot=k>0?1.92:4.08
        strut([x,-1.55,z],[x,foot,z],.17,iron)
      }
      strut([x,1.16,-3.21],[x,1.67,3.21],.105,iron)
      strut([x,3.97,-3.21],[x,1.6,3.21],.108,iron)
      for(let y of [1.44,2.58])strut([x,y,-3.21],[x,y,-.2],.085,iron)
      strut([x,-1.75,0],[x,3,0],.13,iron)
    }
    block(0,1.14,3.73,width,.98,.14,fascia)
    block(0,1.76,3.74,width,.2,.17,iron)
    for(let i=0;i<=14;i++)block(-X+width*i/14,2.35,3.69,.085,1.05,.085,alum)
    for(let y of [2.42,2.9])block(0,y,3.68,width,.085,.08,alum)
    // Continuous shallow pitched canopy and triangular end plates measured on the source frames.
    const W=X+.54,near=5.04,back=-4.16,fH=6.93,bH=5.90
    const tip=fH/(1-0.212)
    let cap=block(0,(fH+bH)/2,(near+back)/2,2*W,.225,Math.hypot(near-back,fH-bH),roof)
    cap.rotation.x=-Math.atan2(fH-bH,near-back)
    strut([-W,fH,near],[W,fH,near],.14,alum)
    for(const s of [-1,1]){
      const x=W*s
      panel([x,bH,back],[x,fH-.06,near],[x,tip,near],roof)
      strut([x,bH,back],[x,tip,near],.1,metal)
      strut([x,bH,back],[x,fH,near],.12,iron)
      strut([x,fH,near],[x,tip,near],.105,iron)
    }
    for(let x of [-X+.4,0,X-.4]){
      for(let k of [-1,1]){
        let z=k>0?2.6:-3.18,t=k>0?6.58:5.82
        strut([x,k>0?1.78:4,z],[x,t,z],.158,iron)
        for(let dir of [-1,1])strut([x,t-1.16,z],[x,t+.026*dir,z+dir*1.29],.108,metal)
      }
      strut([x,bH-.16,back],[x,fH-.16,near],.16,alum)
    }
    // Match the high corners, concave ridge, low central tether and dark reverse faces of the two sails.
    const sail=(id,theta)=>{
      removed.push(id)
      const ref=bundle.assets.find(a=>a.id===id).parts[0].vertices
      const p=ref.slice(0,8).map(a=>vec(...a)),mid=p.reduce((a,b)=>a.add(b),vec(0,0,0)).multiplyScalar(.125)
      const w=p[0].distanceTo(p[4])*.5,d=p[0].distanceTo(p[1])*.5
      const height=mid.y - Math.min(...ref.slice(8).map(p=>p[1]))
      const g=new T.Group();scene.add(g)
      g.position.copy(mid);g.position.y-=height
      g.rotation.y=theta
      const mat=(c,lit=true)=>lit?new T.MeshStandardMaterial({color:c,side:T.DoubleSide,roughness:1}):new T.MeshBasicMaterial({color:c,side:T.DoubleSide})
      const rope=mat(0x444e55), edge=mat(0xcccfc8),front=mat(0xfaf8ee,false),reverse=mat(0x303745,false)
      function tube(pts,r,m){
        const c=new T.CatmullRomCurve3(pts)
        g.add(new T.Mesh(new T.TubeGeometry(c,Math.max(3,pts.length),r,5,false),m))
      }
      function cloth(fn,m){
        const geom=new T.BufferGeometry(),positions=[],tri=[],N=32,M=10
        for(let j=0;j<=M;j++)for(let i=0;i<=N;i++){
          let q=fn((i/N)*2-1,j/M)
          positions.push(q.x,q.y,q.z)
          if(j&&i){let o=j*(N+1)+i;tri.push(o-N-2,o-N-1,o,o-N-2,o,o-1)}
        }
        geom.setAttribute('position',new T.Float32BufferAttribute(positions,3));geom.setIndex(tri);geom.computeVertexNormals();g.add(new T.Mesh(geom,m))
      }
      const sag=0.1915
      function wing(u,v){
        const k=Math.abs(u),s=k*k
        const rid=height*(1-sag*(1-s)-.055*u)
        const lip=height*(.16+.84*(1-Math.pow(1-k,1.68))-.055*u)
        return vec(w*u,rid*(1-v)+v*lip-.16*Math.sin(v*Math.PI)*(1-k),d*((1-k)*v-.1*(1-s)))
      }
      cloth(wing,front)
      tube(Array.from({length:41},(_,i)=>wing(i/20-1,1)),.035,edge)
      const apex=wing(0,1)
      tube([apex,vec(0,-1.04,apex.z)],.053,rope)
      function inner(u,v){
        const a=wing(u,0),t=Math.abs(u)
        const hem=vec(w*.91*u,height*(.14+.65*(1-Math.pow(t,2.6))),-d)
        const p=a.clone().lerp(hem,v)
        p.y+=.14*Math.sin(v*Math.PI)*(1-u*u);return p
      }
      cloth(inner,reverse)
      const lipPoints=Array.from({length:41},(_,i)=>inner(i/20-1,1))
      tube(lipPoints,.04,edge)
      for(const side of [-1,1]){
        const tip=wing(side,0),foot=inner(side,1)
        tube([foot,vec(foot.x,-1,foot.z)],.076,rope)
        tube([tip,foot],.049,edge)
        tube([tip,vec(.37*side*w,.14,-.6*d)],.057,rope)
        tube([tip,apex],.037,rope)
        tube([tip,vec(side*1.03*w,-.35,.3*d)],.035,rope)
        tube([foot,wing(side*.56,0)],.044,rope)
        tube([apex,vec(.4*side*w,height*.56,0)],.06,rope)
      }
    }
    sail('middle_stand_near_white_sail',.76)
    sail('middle_stand_far_white_sail',.54)

    // Three curved shade structures before the straight, seen edge-on by the car.
    for(const id of ['entry_sail_outer','entry_sail_middle','entry_sail_near']){
      removed.push(id)
      const v=bundle.assets.find(o=>o.id===id).parts[0].vertices
      const p=v.slice(0,8).map(a=>vec(...a)),mid=p.reduce((a,b)=>a.add(b),vec(0,0,0)).multiplyScalar(.125)
      const w=p[0].distanceTo(p[4])/2,d=p[0].distanceTo(p[1])/2,H=mid.y-Math.min(...v.slice(8).map(a=>a[1]))
      const g=new T.Group();g.position.set(mid.x,mid.y-H,mid.z);g.rotation.y=-.115;scene.add(g)
      const edge=new T.MeshBasicMaterial({color:0xf8f2df}),dark=new T.MeshBasicMaterial({color:0x333c4b})
      function patch(u,t){
        const xx=w*u*(.97-.2*Math.sin(t*Math.PI))
        const h=H-.6*(1-u*u)-.12*t
        const low=.3+(H-.3)*(1-Math.pow(1-Math.abs(u),2.9))
        return vec(xx,(1-t)*h+t*low,-d+(2*d-.24*Math.pow(u,2))*t)
      }
      const ps=[],idx=[]
      for(let j=0;j<=20;j++)for(let i=0;i<=32;i++){
        ps.push(...patch(i/16-1,j/20).toArray())
        let a=j*33+i
        if(i*j!==0)idx.push(a-34,a-33,a,a-34,a,a-1)
      }
      const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(ps,3));geo.setIndex(idx);geo.computeVertexNormals()
      for(const [side,color] of [[T.FrontSide,0x252834],[T.BackSide,0xe5dfd1]]){
        g.add(new T.Mesh(geo,new T.MeshBasicMaterial({color,side})))
      }
      const pipe=(a,r,m)=>g.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(a),32,r,5,false),m))
      for(let t of [0,1])pipe(Array.from({length:33},(_,i)=>patch(i/16-1,t)),.041,edge)
      for(let u of [-1,1]){
        pipe(Array.from({length:21},(_,j)=>patch(u,j/20)),.037,edge)
        pipe([patch(u,0),vec(.08*u,-.5,-d)],.045,dark)
      }
      pipe([patch(0,1),vec(0,-1,d)],.075,dark)
      pipe([patch(0,0),vec(0,-.8,-d)],.062,dark)
    }
    // The foreground farmhouse occludes the stand from the straight. Keep its footprint and ridge elevation.
    {
      const id='field_tile_roof_building'
      removed.push(id)
      const a=bundle.assets.find(o=>o.id===id),p=a.parts[0].vertices.map(t=>vec(...t))
      const g=new T.Group();g.position.set(a.center[0],0,a.center[2]);g.rotation.y=-1.1345;scene.add(g)
      function b(x,y,z,w,h,d,color,ang=0){
        const o=new T.Mesh(cube,new T.MeshStandardMaterial({color,roughness:1}))
        o.scale.set(w,h,d);o.rotation.x=ang;o.position.set(x,y,z);g.add(o)
      }
      const w=p[0].distanceTo(p[4]),d=p[0].distanceTo(p[1]),wall=0xdcc4a4,roof=0xa9593b
      b(0,1.34,0,w,3.44,d,wall)
      const pitch=Math.atan2(1.51,3.73)
      for(const sign of [-1,1]){
        b(0,3.69,sign*1.865,w+1.08,.149,4.065,roof,sign*pitch)
        for(const u of [-1,1])b(sign*(w*.5+.014),2.15,u*1.5,.04,1.02,.95,0x54433d)
        for(const u of [-5,-2,2,5])b(u,2.1,sign*(d/2+.01),1.05,1.05,.05,0x574944)
        const geo=new T.BufferGeometry()
        const x=sign*w*.5
        geo.setAttribute('position',new T.Float32BufferAttribute([x,3.01,-d*.5,x,3.01,d*.5,x,4.4,0],3));geo.computeVertexNormals()
        g.add(new T.Mesh(geo,new T.MeshStandardMaterial({color:wall,side:T.DoubleSide})))
      }
      b(0,4.46,0,w+1.09,.14,.26,0x944930)
    }

    return (s)=>{
      s.events=[]
      update(s,false,null,null,'follow')
      for(const id of removed)update.meshes.get(id).visible=false
      const car=s.entities.find(e=>e.id===spec.cameras.target)
      const p=new T.Vector3(...car.position),yaw=car.yaw
      const off=Math.max(0,1-s.time/1.4)**2
      const a=s.chase-.21*off
      const fwd=new T.Vector3(Math.sin(a),0,Math.cos(a))
      const k=Math.min(1,Math.max(0,(s.time-4.5)/2.7))
      const eased=k*k*(3-2*k)
      const left=new T.Vector3(Math.cos(a),0,-Math.sin(a))
      const lat=0
      cam.fov=40+4*s.surge;cam.updateProjectionMatrix()
      cam.position.copy(p).addScaledVector(fwd,-7.14-.51*eased).addScaledVector(left,-.13*lat*eased)
      cam.position.y+=2.28+.43*eased
      const aim=cam.position.clone().addScaledVector(fwd,10)
      aim.y-=2.12+.30*eased;aim.x+=.53*off*Math.cos(a);aim.z-=.53*off*Math.sin(a)
      cam.lookAt(aim)
  }
}
