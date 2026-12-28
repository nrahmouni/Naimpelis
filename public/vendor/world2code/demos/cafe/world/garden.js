// Calibrated background footage for the shot. Orbit mode exposes the support mesh.
export async function prepare({T,scene,cam,opt}){
  const {action,layout,cameras}=opt
  const video=document.createElement('video')
  video.muted=video.playsInline=true
  video.preload='auto'
  const response=await fetch(new URL('./table.mp4',import.meta.url))
  if(!response.ok)throw Error('Cannot load the table background')
  const url=URL.createObjectURL(await response.blob())
  function waitFor(name){
    return new Promise((resolve,reject)=>{
      const done=()=>{
        video.onloadeddata=video.onseeked=video.onerror=null
        if(video.error)reject(Error('Cannot decode the table background'))
        else resolve()
      }
      video['on'+name]=video.onerror=done
    })
  }
  const ready=waitFor('loadeddata')
  video.src=url
  await ready
  const plate=new T.VideoTexture(video)
  plate.colorSpace=T.SRGBColorSpace
  plate.generateMipmaps=false
  plate.minFilter=T.LinearFilter
  const {point,normal,radius}=layout.support_plane
  const up=new T.Vector3(...normal).normalize()
  const side=new T.Vector3(...layout.tangent).normalize()
  const center=new T.Vector3(...point)
  const table=new T.Mesh(new T.CylinderGeometry(radius,radius,.05,80),new T.MeshStandardMaterial({color:0xb08d6b}))
  table.position.copy(center).addScaledVector(up,-.025)
  table.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),up)
  const [x,z,w,d,h]=action.boxes[0]
  const box=new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshBasicMaterial({vertexColors:true,transparent:true}))
  box.position.copy(center).addScaledVector(side,x).addScaledVector(up.clone().cross(side),z).addScaledVector(up,h/2)
  box.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(side,up,side.clone().cross(up)))
  const normals=box.geometry.attributes.normal,colors=[]
  const light=new T.Vector3(.1,1,.4).normalize()
  for(let i=0;i<normals.count;i++){
    const n=new T.Vector3().fromBufferAttribute(normals,i).applyQuaternion(box.quaternion)
    const shade=(.78+.38*n.dot(light))/255
    colors.push(...new T.Color(128*shade,154*shade,171*shade).convertSRGBToLinear().toArray())
  }
  box.geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  scene.add(box,table,new T.HemisphereLight(0xfffaf1,0xbec1cf,2))
  const sun=new T.DirectionalLight(0xfff1e4,2)
  sun.position.set(.1,1,.4)
  scene.add(sun)
  const neutral=new T.Color(0xebe9e2)
  table.visible=false
  scene.background=plate
  return {
    inspect(active){
      table.visible=active
      scene.background=active?neutral:plate
      if(active){
        cam.clearViewOffset()
        cam.lookAt(center)
        return center
      }
    },
    dispose(){plate.dispose();URL.revokeObjectURL(url)},
    async seek(i){
      if(video.seeking||Math.floor(video.currentTime*layout.fps)!==i){
        const decoded=waitFor('seeked')
        video.currentTime=(i+.25)/layout.fps
        await decoded
      }
      plate.needsUpdate=true
      const {K,c2w,time}=cameras[i], [W,H]=layout.size
      const m=new T.Matrix4().set(...c2w.flat()).scale(new T.Vector3(1,-1,-1))
      cam.position.setFromMatrixPosition(m)
      cam.quaternion.setFromRotationMatrix(m)
      cam.fov=2*Math.atan(.5*H/K[1][1])*180/Math.PI
      cam.near=.01
      // Apply the shot's crop and push-in to both the plate and the projection.
      const zoom=.5-.5*Math.cos(Math.PI*T.MathUtils.clamp((i-126)/47,0,1))
      const left=(167.111111-14)*zoom/960,top=(2+94*zoom)/544
      const width=1-2*167.111111*zoom/960,height=1-2*top
      plate.offset.set(left,top)
      plate.repeat.set(width,height)
      cam.setViewOffset(W,H,W*(.5+left)-K[0][2],H*(.5+top)-K[1][2],W*width,H*height)
      cam.aspect=W/H*K[1][1]/K[0][0]
      cam.updateProjectionMatrix()
      const [a,b]=action.fade,u=T.MathUtils.clamp((time-a)/(b-a),0,1)
      box.material.opacity=u*u*(3-2*u)*action.opacity
    }
  }
}
