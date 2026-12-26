// Het meer: een skiff die vaart op de echte snelheid en slagen van de roeier.
// Varen gaat naar -z; de roeier zit met het gezicht naar +z, dus naar de camera.
import * as T from './three.module.min.js'
import {Water} from './Water.js'

const V=(x,y,z)=>new T.Vector3(x,y,z),mix=(a,b,t)=>a+(b-a)*t,step=T.MathUtils.smoothstep
const LOOP=600 // de oever herhaalt zich om de 600 m
const TOP=[new T.Color('#0f0e0d'),new T.Color('#efe9df')],MID=[new T.Color('#4a3a30'),new T.Color('#f3e6d0')],LOW=[new T.Color('#e09a5f'),new T.Color('#fff3dc')]
const HILL=[new T.Color('#1b1815'),new T.Color('#a89a84')]

// getState() geeft {speed m/s, spm, strokes, on, rest, m}
export function start(canvas,getState){
  const gl=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'})
  let ratio=Math.min(devicePixelRatio,1.5)
  const scene=new T.Scene(),cam=new T.PerspectiveCamera(52,1,.1,3000)
  scene.fog=new T.Fog(0,60,520)
  const sunDir=V(-.32,.1,-1).normalize()

  // Lucht en zon
  const skyU={top:{value:new T.Color()},mid:{value:new T.Color()},low:{value:new T.Color()},sun:{value:sunDir}}
  const sky=new T.Mesh(new T.SphereGeometry(1500,32,24),new T.ShaderMaterial({side:T.BackSide,depthWrite:false,uniforms:skyU,
    vertexShader:'varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec3 d;uniform vec3 top,mid,low,sun;void main(){vec3 n=normalize(d);float h=max(n.y,0.);
      vec3 c=mix(low,mid,smoothstep(0.,.13,h));c=mix(c,top,smoothstep(.08,.42,h));
      float s=max(dot(n,sun),0.);c+=low*(pow(s,18.)*.28+pow(s,220.)*.5)+vec3(1.,.93,.8)*smoothstep(.9988,.9992,s);
      gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
    }`}))
  scene.add(sky)
  const hemi=new T.HemisphereLight('#ffe9cc','#2a2520',1.2),sunL=new T.DirectionalLight('#ffbd80',2.4),key=new T.DirectionalLight('#fff1dd',1.5)
  sunL.position.copy(sunDir).multiplyScalar(10);key.position.set(3,4,8)
  scene.add(hemi,sunL,key)

  // Water: normaalkaart uit golven die naadloos aansluiten
  const N=256,px=new Uint8Array(N*N*4),waves=Array.from({length:26},(_,i)=>{const f=1+i*.7,a=i*2.4;return [Math.round(Math.cos(a)*f),Math.round(Math.sin(a)*f),i*1.7,1/(1+i*.35)]})
  for(let y=0;y<N;y++)for(let x=0;x<N;x++){
    let dx=0,dy=0
    for(const [u,v,p,h] of waves){const c=Math.cos((u*x+v*y)/N*Math.PI*2+p)*h;dx+=c*u*.05;dy+=c*v*.05}
    const n=V(-dx,-dy,1).normalize(),i=(y*N+x)*4
    px[i]=n.x*127+128;px[i+1]=n.y*127+128;px[i+2]=n.z*127+128;px[i+3]=255
  }
  const nm=new T.DataTexture(px,N,N);nm.wrapS=nm.wrapT=T.RepeatWrapping;nm.magFilter=T.LinearFilter;nm.minFilter=T.LinearMipmapLinearFilter;nm.generateMipmaps=true;nm.needsUpdate=true
  const water=new Water(new T.PlaneGeometry(3000,3000),{textureWidth:512,textureHeight:512,waterNormals:nm,sunDirection:sunDir,sunColor:'#ffb878',waterColor:'#10181a',distortionScale:1.6,fog:true})
  water.rotation.x=-Math.PI/2;water.material.uniforms.size.value=5
  scene.add(water)

  // Heuvels aan de horizon
  const far=new T.Group();scene.add(far)
  const hills=[[900,95,.35,1],[700,62,.6,2.3],[520,34,.85,4.1]].map(([z,h,k,s])=>{
    const p=[],seg=90,y=x=>h*(.45+.3*Math.sin(x*.006+s)+.17*Math.sin(x*.017+s*3)+.05*Math.sin(x*.05+s))
    for(let i=0;i<seg;i++){const a=mix(-1600,1600,i/seg),b=mix(-1600,1600,(i+1)/seg);p.push(a,-5,0,b,-5,0,b,y(b),0,a,-5,0,b,y(b),0,a,y(a),0)}
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3))
    const m=new T.Mesh(g,new T.MeshBasicMaterial({fog:false}));m.position.z=-z;m.userData.k=k;far.add(m);return m
  })

  // Oevers met bomen
  let seed=7;const rnd=()=>(seed=seed*16807%2147483647)/2147483647
  const shore=new T.Group();scene.add(shore)
  const wave=(z,s)=>{const a=z/LOOP*Math.PI*2;return Math.sin(a*2+s)*9+Math.sin(a*5+s*2)*5+Math.sin(a*13)*1.6}
  const edge=(z,s)=>30+wave(z,s),height=(d,z)=>d<0?d*.3:Math.min(d*.14,4)+Math.max(0,d-20)*.12+Math.sin(z*.1+d*.3)*.25
  const trees=[]
  for(const s of [-1,1]){
    const g=new T.PlaneGeometry(130,LOOP*2,26,200);g.rotateX(-Math.PI/2)
    const p=g.attributes.position
    for(let i=0;i<p.count;i++){const z=p.getZ(i),d=p.getX(i)+65-8;p.setX(i,s*(edge(z,s)+d));p.setY(i,height(d,z))}
    if(s<0)g.index.array.reverse()
    g.computeVertexNormals()
    const m=new T.Mesh(g,new T.MeshStandardMaterial({color:'#4b4a33',roughness:1,flatShading:true}));m.position.z=-LOOP/2;shore.add(m)
    for(let i=0;i<170;i++){const z=rnd()*LOOP,d=3+rnd()**1.6*70,h=4+rnd()*7;for(const k of [0,-LOOP])trees.push([s*(edge(z,s)+d),height(d,z),z+k-LOOP/2+LOOP/2,h,i%3])}
  }
  const inst=(geo,color,list,place)=>{const m=new T.InstancedMesh(geo,new T.MeshStandardMaterial({color,roughness:1,flatShading:true}),list.length),o=new T.Object3D();list.forEach((t,i)=>{place(o,t);o.updateMatrix();m.setMatrixAt(i,o.matrix)});m.frustumCulled=false;return m}
  const pine=trees.filter(t=>t[4]),leaf=trees.filter(t=>!t[4])
  shore.add(
    inst(new T.ConeGeometry(.5,1,7),'#2f3b2c',pine,(o,[x,y,z,h])=>{o.position.set(x,y+h*.58,z);o.scale.set(h*.52,h*.9,h*.52);o.rotation.y=x}),
    inst(new T.IcosahedronGeometry(.5,1),'#8a5a35',leaf,(o,[x,y,z,h])=>{o.position.set(x,y+h*.6,z);o.scale.set(h*.7,h*.75,h*.7);o.rotation.y=x}),
    inst(new T.CylinderGeometry(.12,.18,1,5),'#3a2c22',trees,(o,[x,y,z,h])=>{o.position.set(x,y+h*.12,z);o.scale.set(1,h*.4,1)}))

  // Boeienlijn om de 10 m en een bord om de 100 m
  const buoys=inst(new T.SphereGeometry(.17,10,8),'#d9a476',Array.from({length:70},(_,i)=>[i%2?-4.6:4.6,-(i>>1)*10+20]),(o,[x,z])=>o.position.set(x,.05,z));scene.add(buoys)
  const cv=Object.assign(document.createElement('canvas'),{width:256,height:128}),cx=cv.getContext('2d'),signT=new T.CanvasTexture(cv);signT.colorSpace=T.SRGBColorSpace
  const sign=new T.Group(),board=new T.Mesh(new T.PlaneGeometry(2.6,1.3),new T.MeshBasicMaterial({map:signT,side:T.DoubleSide}));board.position.y=1.9
  const post=new T.Mesh(new T.CylinderGeometry(.05,.05,2.4),new T.MeshStandardMaterial({color:'#1d1b17'}));post.position.y=.9;sign.add(board,post);sign.position.x=6.6;scene.add(sign)
  let signNo=0
  function paintSign(n){signNo=n;cx.fillStyle='#efe9df';cx.fillRect(0,0,256,128);cx.fillStyle='#141312';cx.font='800 62px Bri,sans-serif';cx.textAlign='center';cx.textBaseline='middle';cx.fillText(n+' m',128,68);signT.needsUpdate=true}

  // Boot
  const boat=new T.Group();scene.add(boat)
  const mat=(color,r=.6)=>new T.MeshStandardMaterial({color,roughness:r}),creme=mat('#efe9df',.35),ink=mat('#1a1816',.5),skin=mat('#c98f68',.7),amber=mat('#d9a476'),metal=mat('#8d877c',.4)
  const add=(geo,m,parent=boat)=>{const x=new T.Mesh(geo,m);parent.add(x);return x}
  const hull=add(new T.SphereGeometry(1,24,32),creme);hull.scale.set(.27,.17,4.1);hull.position.y=.06
  const pit=add(new T.SphereGeometry(1,20,16),ink);pit.scale.set(.2,.09,1.05);pit.position.set(0,.165,.2)
  const seat=add(new T.BoxGeometry(.28,.04,.2),amber)
  const LOCK=V(.95,.42,.38),IN=.85,OUT=1.95
  const Y=V(0,1,0),tmp=V(0,0,0),q=new T.Quaternion()
  const bone=(r,len,m)=>add(new T.CapsuleGeometry(r,Math.max(.01,len-r*.6),4,10),m)
  const between=(mesh,a,b)=>{mesh.position.copy(a).add(b).multiplyScalar(.5);mesh.quaternion.setFromUnitVectors(Y,tmp.copy(b).sub(a).normalize())}
  for(const s of [-1,1])for(const z of [-.15,.75]){const r=add(new T.CylinderGeometry(.014,.014,1),metal),a=V(s*.18,.17,z),b=V(s*LOCK.x,LOCK.y,LOCK.z);between(r,a,b);r.scale.y=a.distanceTo(b)}
  const oars=[-1,1].map(s=>{
    const g=new T.Group();boat.add(g)
    const shaft=add(new T.CylinderGeometry(.02,.024,IN+OUT),ink,g);shaft.position.y=(OUT-IN)/2
    const grip=add(new T.CylinderGeometry(.028,.028,.2),amber,g);grip.position.y=-IN+.08
    const blade=add(new T.BoxGeometry(.025,.52,.24),creme,g);blade.position.y=OUT+.1
    return{s,g,blade}
  })

  // Roeier
  const torso=add(new T.CapsuleGeometry(.155,.34,6,16),creme);torso.scale.set(1.12,1,.78)
  const hips=add(new T.SphereGeometry(.165,16,12),ink);hips.scale.set(1.1,.8,.95)
  const head=add(new T.SphereGeometry(.115,18,14),skin);head.scale.set(.88,1.12,1)
  const hair=add(new T.SphereGeometry(.122,18,10,0,Math.PI*2,0,1.45),mat('#2b2019',.9))
  const neck=bone(.05,.14,skin)
  const logo=add(new T.PlaneGeometry(.19,.19),new T.MeshBasicMaterial({map:new T.TextureLoader().load(new URL('../stijl/logo.png',import.meta.url).href),transparent:true,polygonOffset:true,polygonOffsetFactor:-2}))
  const limbs=[-1,1].map(s=>({s,thigh:bone(.075,.46,ink),shin:bone(.052,.46,skin),shoe:add(new T.BoxGeometry(.09,.2,.06),creme),up:bone(.045,.31,skin),low:bone(.037,.31,skin),hand:add(new T.SphereGeometry(.045,10,8),skin)}))
  // Knie of elleboog tussen a en b, gebogen in de richting van pole
  function joint(a,b,l,pole){const d=b.clone().sub(a),n=Math.min(d.length(),l*1.998);d.normalize();const side=pole.clone().addScaledVector(d,-pole.dot(d)).normalize();return a.clone().addScaledVector(d,n/2).addScaledVector(side,Math.sqrt(Math.max(0,l*l-n*n/4)))}
  const M=new T.Matrix4(),X=V(0,0,0),Z=V(0,0,0)
  function pose(p){ // p=0 inpik, .38 uitpik
    const drive=p<.38,d=.5-.5*Math.cos(Math.PI*(drive?p/.38:1-(p-.38)/.62))
    const legs=step(d,0,.65),body=step(d,.25,.88),arms=step(d,.55,1)
    const hip=V(0,.33,mix(.26,-.28,legs)),lean=mix(.45,-.38,body),up=V(0,Math.cos(lean),Math.sin(lean)),front=V(0,-Math.sin(lean),Math.cos(lean))
    const sh=hip.clone().addScaledVector(up,.5),handZ=sh.z+mix(.55,.17,arms)
    // Het blad is alleen tijdens de haal in het water
    const wet=drive?step(p,0,.035)*(1-step(p,.345,.38)):0,dip=mix(.115,.235,wet),feather=drive?1-step(p,.36,.38):step(p,.9,.99)
    seat.position.set(0,.22,hip.z);hips.position.copy(hip)
    torso.position.copy(hip).addScaledVector(up,.27);torso.rotation.x=lean
    logo.position.copy(hip).addScaledVector(up,.36).addScaledVector(front,.125);logo.rotation.x=lean
    head.position.copy(sh).addScaledVector(up,.2).add(tmp.set(0,.02,.02));hair.position.copy(head.position).add(tmp.set(0,.022,-.018));hair.rotation.x=-.35
    between(neck,sh,head.position)
    oars.forEach((o,i)=>{
      const oz=T.MathUtils.clamp(-(handZ-LOCK.z)/IN,-.9,.9),oy=-Math.sin(dip),dir=V(o.s*Math.sqrt(1-oz*oz-oy*oy),oy,oz)
      Z.set(0,1,0).addScaledVector(dir,-dir.y).normalize();X.crossVectors(dir,Z)
      o.g.position.set(o.s*LOCK.x,LOCK.y,LOCK.z);o.g.quaternion.setFromRotationMatrix(M.makeBasis(X,dir,Z));o.blade.rotation.y=(1-feather)*1.4
      const L=limbs[i],hand=o.g.position.clone().addScaledVector(dir,-IN+.05),s=V(o.s*.18,sh.y-.03,sh.z)
      const elbow=joint(s,hand,.31,V(o.s*.7,-1,-.4));between(L.up,s,elbow);between(L.low,elbow,hand);L.hand.position.copy(hand)
      const h=V(o.s*.09,hip.y,hip.z),foot=V(o.s*.09,.27,.6),knee=joint(h,foot,.45,V(o.s*.25,1,.1));between(L.thigh,h,knee);between(L.shin,knee,foot);L.shoe.position.copy(foot).add(tmp.set(0,.02,.03));L.shoe.rotation.x=.5
    })
    return wet
  }
  // Kringen waar het blad het water verlaat
  const ringG=new T.RingGeometry(.82,1,32);ringG.rotateX(-Math.PI/2)
  const rings=Array.from({length:16},()=>{const m=new T.Mesh(ringG,new T.MeshBasicMaterial({color:'#efe9df',transparent:true,opacity:0,depthWrite:false}));m.userData.t=9;scene.add(m);return m})
  let ringI=0
  function splash(){boat.updateMatrixWorld();for(const o of oars){const r=rings[ringI++%rings.length];o.blade.getWorldPosition(r.position);r.position.y=.03;r.userData.t=0}}

  function size(){
    const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return
    gl.setPixelRatio(ratio);gl.setSize(w,h,false);cam.aspect=w/h
    cam.fov=w>h?38:52 // staand: hoger beeld, cijfers bovenaan; liggend: boot rechts naast de cijfers
    if(w>h)cam.setViewOffset(w,h,-w*.2,-h*.1,w,h);else cam.setViewOffset(w,h,0,-h*.1,w,h)
  }
  const ro=new ResizeObserver(size);ro.observe(canvas);size()

  let raf,last=performance.now(),pos=0,v=0,phase=.38,seen,wasWet=0,light=getState().rest?1:0,slow=0,t=0,dead=false
  const col=(out,pair)=>out.copy(pair[0]).lerp(pair[1],light)
  function frame(now){
    if(dead)return
    raf=requestAnimationFrame(frame)
    const real=(now-last)/1000,dt=Math.min(.1,real);last=now
    // Toestel te traag? Dan minder scherp tekenen.
    slow=real>.045?slow+1:Math.max(0,slow-1);if(slow>40&&ratio>.7){ratio*=.75;slow=0;size()}
    const s=getState();t+=dt
    v+=(s.speed-v)*Math.min(1,dt*(s.on?1.5:.5))
    if(s.on&&s.spm>0){
      phase+=dt*s.spm/60
      // shortcut: een getelde slag geldt als inpik, bijstellen zodra bekend is wanneer de roeier telt
      if(seen!==undefined&&s.strokes!==seen)phase-=(phase-Math.round(phase))*.35
      phase=(phase+1)%1
    }else phase+=(.38-phase)*Math.min(1,dt*2)
    seen=s.strokes
    const wet=pose(phase);if(s.on&&wasWet>.5&&wet<=.5)splash();wasWet=wet
    const surge=v*(1+.12*Math.sin((phase-.15)*Math.PI*2)*(s.on?1:0));pos+=surge*dt
    boat.position.set(0,Math.sin(t*1.1)*.012,-pos);boat.rotation.set(Math.sin(phase*Math.PI*2)*.006,0,Math.sin(t*.8)*.012)
    for(const r of rings){const a=r.userData.t+=dt;r.visible=a<2.6;r.scale.setScalar(.15+a*.45);r.material.opacity=.4*Math.max(0,1-a/2.6)}
    const tall=cam.aspect<1;cam.position.set((tall?1.7:2.1)+Math.sin(t*.13)*.25,tall?2.15:1.75,-pos+(tall?9.6:6.1));cam.lookAt(0,tall?1.75:1.45,-pos-(tall?.6:4))
    sky.position.copy(cam.position);far.position.z=water.position.z=-pos
    shore.position.z=-Math.floor(pos/LOOP)*LOOP;buoys.position.z=-Math.floor(pos/10)*10
    let n=Math.max(100,Math.ceil((s.m-4)/100)*100);if(n!==signNo)paintSign(n);sign.position.z=-pos-(n-s.m)
    light+=((s.rest?1:0)-light)*Math.min(1,dt*1.6)
    col(skyU.top.value,TOP);col(skyU.mid.value,MID);col(skyU.low.value,LOW)
    scene.fog.color.copy(skyU.low.value).lerp(skyU.mid.value,.55)
    for(const h of hills)col(h.material.color,HILL).lerp(scene.fog.color,1-h.userData.k)
    hemi.intensity=mix(.9,2.2,light);key.intensity=mix(1.5,1.9,light)
    water.material.uniforms.time.value=t*.35
    gl.render(scene,cam)
  }
  raf=requestAnimationFrame(frame)
  return()=>{dead=true;cancelAnimationFrame(raf);ro.disconnect();scene.traverse(o=>{o.geometry?.dispose();o.material?.map?.dispose();o.material?.dispose()});nm.dispose();gl.dispose()}
}
