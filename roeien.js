const $=id=>document.getElementById(id)
const esc=s=>String(s).replace(/[&<>"']/g,c=>`&#${c.charCodeAt(0)};`)
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v))
const mmss=s=>{s=Math.max(0,Math.round(s));const h=s/3600|0,m=(s/60|0)%60,x=String(s%60).padStart(2,0);return h?`${h}:${String(m).padStart(2,0)}:${x}`:`${m}:${x}`}
const pace=(t,m)=>m>0?mmss(t/m*500):'–'

// ---------- Training: een lijst blokken {reps, unit:'s'|'m', amount, spm, res, rest} ----------
function expand(blocks){
  const steps=blocks.flatMap(b=>Array.from({length:b.reps},()=>[{...b,kind:'work'},...(b.rest?[{kind:'rest',unit:'s',amount:b.rest,spm:0,res:b.res}]:[])]).flat())
  if(steps.at(-1)?.kind==='rest')steps.pop()
  return steps
}
const EST=.28 // geschatte seconden per meter (2:20 per 500 m), alleen voor de tekening en totaaltijd
const secs=s=>s.unit==='s'?s.amount:s.amount*EST
const amount=s=>s.unit==='s'?mmss(s.amount):s.amount+' m'
function parseAmount(txt,unit){
  txt=txt.trim().replace(',','.')
  if(unit==='m')return /^\d+$/.test(txt)?+txt:NaN
  const m=txt.match(/^(\d+):([0-5]\d)$/)
  return m?m[1]*60+ +m[2]:/^\d+(\.\d+)?$/.test(txt)?Math.round(txt*60):NaN
}
const describe=w=>{const st=expand(w.blocks),t=st.reduce((a,s)=>a+secs(s),0);return `${st.some(s=>s.unit==='m')?'ongeveer ':''}${Math.round(t/60)} min`+(st.length<2&&st[0].unit==='s'?'':', '+w.blocks.map(b=>(b.reps>1?b.reps+' × ':'')+amount(b)).join(' + '))}

const B=(reps,unit,amount,spm,res,rest)=>({reps,unit,amount,spm,res,rest})
let db={workouts:[
  {id:'duur',name:'Rustige duur 20 min',blocks:[B(1,'s',1200,20,5,0)]},
  {id:'500',name:'6 × 500 meter',blocks:[B(1,'s',300,20,4,0),B(6,'m',500,26,8,90),B(1,'s',300,18,3,0)]},
  {id:'pir',name:'Tempowissels',blocks:[B(1,'s',300,20,4,0),B(5,'s',120,24,7,60),B(5,'s',60,28,9,60),B(1,'s',240,18,3,0)]}],log:[]}
try{db=JSON.parse(localStorage.roeibaan)}catch{}
function save(){try{localStorage.roeibaan=JSON.stringify(db)}catch{note('Bewaren lukt niet: deze browser blokkeert opslag.')}}

// ---------- Delen: #6m500.26.8.90_1s300.18.3.0/Naam = blokken als herhaal, soort, hoeveelheid, tempo, weerstand, rust ----------
const link=w=>location.href.split('#')[0]+'#'+w.blocks.map(b=>`${b.reps}${b.unit}${b.amount}.${b.spm}.${b.res}.${b.rest}`).join('_')+'/'+encodeURIComponent(w.name).replace(/[()'*!~]/g,c=>'%'+c.charCodeAt(0).toString(16))
function parseLink(hash){
  const [,list,name]=hash.match(/^#([\dsm._]+)\/(.+)$/)||[]
  if(!list)return null
  const blocks=list.split('_').map(x=>{
    const m=x.match(/^(\d+)([sm])(\d+)\.(\d+)\.(\d+)\.(\d+)$/)
    if(!m)return null
    const b=B(+m[1],m[2],+m[3],+m[4],+m[5],+m[6]),ok=(v,a,z)=>v>=a&&v<=z
    return ok(b.reps,1,50)&&ok(b.amount,1,b.unit==='m'?50000:14400)&&(!b.spm||ok(b.spm,10,50))&&ok(b.res,1,15)&&ok(b.rest,0,3600)?b:null
  })
  if(blocks.length>50||blocks.includes(null))return null
  try{return{name:decodeURIComponent(name).slice(0,60),blocks}}catch{return null}
}
async function copy(url){try{await navigator.clipboard.writeText(url);note('Link gekopieerd.')}catch{prompt('Kopieer deze link:',url)}}
function receive(){
  if(S||location.hash.length<2)return
  const w=parseLink(location.hash)
  if(!w)return note('Deze trainingslink klopt niet. Vraag een nieuwe link.')
  if(!navigator.bluetooth){
    $('copybar').hidden=false
    return note(`"${w.name}" staat klaar, maar deze browser kan niet met de roeier verbinden. Kopieer de link en open hem op een iPhone in de app Bluefy, op Android of een computer in Chrome.`)
  }
  const same=x=>x.name===w.name&&JSON.stringify(x.blocks)===JSON.stringify(w.blocks),old=db.workouts.find(same)
  db.workouts=[old||{id:Date.now().toString(36),...w},...db.workouts.filter(x=>x!==old)]
  save();history.replaceState(null,'',location.pathname+location.search)
  view('home');note(`"${w.name}" staat bovenaan je trainingen. Verbind je roeier en tik op Start.`)
}

// ---------- Bluetooth: FTMS (service 0x1826) ----------
// Rower Data 0x2AD1. Velden staan alleen in het pakket als hun vlag aan staat; bit 0 is omgekeerd.
function parseRower(v){
  const f=v.getUint16(0,true),o={};let i=2
  const u8=()=>v.getUint8(i++),u16=()=>(i+=2,v.getUint16(i-2,true)),s16=()=>(i+=2,v.getInt16(i-2,true))
  if(!(f&1)){o.spm=u8()/2;o.strokes=u16()}
  if(f&2)u8()
  if(f&4){const lo=u16();o.dist=lo+u8()*65536}
  if(f&8){const p=u16();o.split=p===65535?0:p}
  if(f&16)u16()
  if(f&32)o.watt=s16()
  return o // de rest (gemiddelden, calorieën, hartslag) gebruiken we niet
}
const uuid=x=>`0000${x}-0000-1000-8000-00805f9b34fb`,FTMS=uuid('1826') // voluit, voor Bluefy
let device,ctrl,queue=Promise.resolve(),demo=0,linked=false
let live={spm:0,split:0,watt:0},last={},strokeAt=0

function note(t){$('note').hidden=!t;$('note').firstElementChild.textContent=t||''}
function send(...bytes){
  if(!ctrl)return
  const c=ctrl
  queue=queue.then(()=>(c.writeValueWithResponse||c.writeValue).call(c,new Uint8Array(bytes))).catch(()=>{if(linked)note('De roeier reageert niet op de weerstand. Stel die zelf in.')})
}
// De Woodrower heeft 15 standen en verwacht stand × 10 in één byte.
function setRes(level){send(0);send(4,level*10)}

function onData(v){
  const d=parseRower(v),now=performance.now()
  Object.assign(live,d)
  const dm=d.dist!==undefined&&last.dist!==undefined&&d.dist>last.dist?d.dist-last.dist:0 // teller kan terug naar 0 springen
  const stroke=d.strokes!==undefined&&last.strokes!==undefined&&d.strokes!==last.strokes
  if(stroke||dm)strokeAt=now
  Object.assign(last,d)
  if(S?.state==='wait'&&(stroke||dm))go()
  if(dm)advance(0,dm)
}
async function connect(all){
  if(!navigator.bluetooth)return note('Deze browser kan geen bluetooth gebruiken. Open deze pagina in Chrome of Edge op een computer of Android-toestel, of in de app Bluefy op een iPhone. Het adres moet met https beginnen of een bestand op je computer zijn.')
  $('connect').disabled=true
  let step='toestel kiezen'
  try{
    if(!device){
      device=await navigator.bluetooth.requestDevice(all===true?{acceptAllDevices:true,optionalServices:[FTMS]}:{filters:[{services:[FTMS]},{namePrefix:'DOMYOS'},{namePrefix:'Domyos'}],optionalServices:[FTMS]})
      device.addEventListener('gattserverdisconnected',lost)
    }
    step='verbinden met '+(device.name||'toestel')
    note('Bezig met '+step+'…')
    let g
    try{g=await device.gatt.connect()}catch{await new Promise(r=>setTimeout(r,1000));g=await device.gatt.connect()} // eerste poging mislukt vaak als de roeier net wakker wordt
    step='roeidienst zoeken op '+(device.name||'toestel')
    const s=await g.getPrimaryService(FTMS)
    step='roeigegevens openen'
    const data=await s.getCharacteristic(uuid('2ad1'))
    last={}
    data.addEventListener('characteristicvaluechanged',e=>onData(e.target.value))
    await data.startNotifications()
    try{
      const c=await s.getCharacteristic(uuid('2ad9'))
      c.addEventListener('characteristicvaluechanged',e=>{const r=e.target.value;if(r.byteLength>2&&r.getUint8(1)===4&&r.getUint8(2)!==1)note('De roeier weigerde de weerstand. Stel die zelf in.')})
      await c.startNotifications()
      ctrl=c
    }catch{note('Verbonden, maar de weerstand is niet te bedienen vanuit de app.')}
    clearInterval(demo);demo=0;linked=true;$('all').hidden=true
    if(ctrl)note('')
    if(S){setRes(S.steps[S.i].res)}
  }catch(e){
    const picked=device;device=null
    if(picked?.gatt.connected)picked.gatt.disconnect()
    $('all').hidden=false
    note((picked?'Verbinden lukt niet.':'Geen toestel gekozen, of bluetooth staat uit. Staat je roeier niet in de lijst? Tik op Toon alle toestellen.')+` Trek aan de greep zodat de console aangaat en sluit andere roei-apps. (Fout bij ${step}: ${e?.name||''} ${e?.message||e})`)
  }
  $('connect').disabled=false;status();draw()
}
function lost(){
  linked=false;ctrl=null;live={spm:0,split:0,watt:0}
  if(S?.state==='run')S.state='pause'
  note('Verbinding met de roeier is weg. Trek aan de greep en verbind opnieuw.')
  status();draw()
}
function status(){$('connect').textContent=linked?'Roeier verbonden':demo?'Verbind roeier':device?'Verbind opnieuw':'Verbind roeier';$('connect').disabled=linked;$('demo').hidden=linked;$('demo').textContent=demo?'Demo uit':'Demo zonder roeier'}
function toggleDemo(){
  last={}
  if(demo){clearInterval(demo);demo=0;live={spm:0,split:0,watt:0};note('')}
  else{
    let m=0,n=0,k=0
    note('Demo: verzonnen cijfers, er wordt niets bewaard.')
    demo=setInterval(()=>{
      const v=new DataView(new ArrayBuffer(12)),spm=(S?.steps[S.i].spm||20)+Math.round(Math.sin(k++/9)*2)
      m+=1.95;n+=spm/120
      v.setUint16(0,0b101100,true);v.setUint8(2,spm*2);v.setUint16(3,n,true);v.setUint16(5,m,true);v.setUint16(8,128,true);v.setInt16(10,165,true)
      onData(v)
    },500)
  }
  status()
}

// ---------- Sessie ----------
let S=null,audio,lock,shown
function beep(f,d=.15){if(!audio)return;const o=audio.createOscillator(),g=audio.createGain();o.frequency.value=f;g.gain.value=.25;o.connect(g).connect(audio.destination);o.start();o.stop(audio.currentTime+d)}
async function awake(){try{lock=await navigator.wakeLock.request('screen')}catch{}}
document.addEventListener('visibilitychange',()=>{if(S&&!document.hidden)awake()})
function begin(w){
  if(!linked&&!demo)return note('Verbind eerst je roeier, of zet de demo aan.')
  const steps=expand(w.blocks)
  S={name:w.name,steps,i:0,done:0,state:'wait',t:0,m:0,res:steps.map(()=>[0,0]),at:0,beeped:0}
  audio??=new AudioContext();audio.resume();awake()
  $('live').innerHTML=bars(steps)+BOAT
  send(0);send(7);setRes(steps[0].res) // 7 = start
  view('row');lake()
}
// Het 3D-meer; lukt dat niet (oud toestel, los bestand, minder beweging gewenst), dan blijft de baan onderaan staan.
let stopLake
async function lake(){
  if(matchMedia('(prefers-reduced-motion:reduce)').matches)return
  const mine=S
  try{
    const {start}=await import('./3d/meer.js')
    if(S!==mine)return
    const c=document.createElement('canvas');$('scene').replaceChildren(c)
    stopLake=start(c,()=>{const on=performance.now()-strokeAt<6000;return{on,speed:on&&live.split?500/live.split:0,spm:live.spm,strokes:live.strokes,m:S?.m||0,rest:S?.steps[S.i].kind==='rest'}})
    $('row').classList.add('d3')
  }catch(e){console.warn('Geen 3D:',e)}
}
function go(){S.state='run';S.at=performance.now();beep(880,.4);draw()}
function advance(dt,dm){
  if(S?.state!=='run')return
  S.t+=dt;S.m+=dm
  S.res[S.i][0]+=dt;S.res[S.i][1]+=dm
  const s=S.steps[S.i]
  S.done+=s.unit==='s'?dt:dm
  if(S.done>=s.amount)next(S.done-s.amount)
}
function next(over=0){
  const prev=S.steps[S.i]
  if(S.i===S.steps.length-1)return finish()
  S.i++;S.beeped=0
  const s=S.steps[S.i];S.done=s.unit===prev.unit?over:0
  if(s.res!==prev.res)setRes(s.res)
  beep(s.kind==='work'?880:440,.4)
  if(S.done>=s.amount)next(S.done-s.amount)
}
function finish(){
  if(!demo&&S.m>0){
    db.log.unshift({name:S.name,date:Date.now(),t:S.t,m:S.m,parts:S.steps.map((s,i)=>({kind:s.kind,t:S.res[i][0],m:S.res[i][1]})).filter(p=>p.kind==='work'&&p.m>0)})
    save()
  }
  beep(660,.8);S=null;stopLake?.();stopLake=null;$('scene').replaceChildren();$('row').classList.remove('d3');lock?.release();lock=null
  view('home')
}
setInterval(()=>{
  if(!S)return
  const now=performance.now()
  if(S.state==='run'){const dt=(now-S.at)/1000;S.at=now;advance(dt,0)}
  if(S)draw()
},200)

// ---------- Schermen ----------
const oar=(y,b)=>`<g class="oar ${b}" style="transform-origin:92px ${y}px"><path d="M92 ${y}V${b?100:10}" stroke="#9d968b" stroke-width="3"/><path d="M92 ${b?88:22}v${b?16:-16}" stroke="#efe9df" stroke-width="9"/></g>`
const BOAT=`<svg class="boat" viewBox="0 0 190 110" aria-hidden="true">${oar(48,'')}${oar(62,'b')}<path d="M2 55Q60 40 100 43T188 55Q140 67 100 67T2 55Z" fill="#efe9df"/><path d="M62 55q30-8 62 0q-32 8-62 0" fill="#0d0d0c"/><circle cx="92" cy="55" r="8" fill="#d9a476"/></svg>`
const bars=st=>`<div class="bars">${st.map(s=>`<i class="${s.kind}" style="flex:${secs(s)} 0 0;--r:${s.res}"></i>`).join('')}</div>`
function view(id){for(const v of ['home','edit','row'])$(v).hidden=v!==id;if(id==='home')home();draw();scrollTo(0,0)}
function home(){
  $('hero').innerHTML=(db.workouts[0]?bars(expand(db.workouts[0].blocks)):'')+BOAT
  $('hero').querySelector('.boat').style.left='62%'
  $('list').innerHTML=db.workouts.map(w=>`<li><div class="mini" aria-hidden="true">${bars(expand(w.blocks))}</div><div class="txt"><b>${esc(w.name)}</b><span>${describe(w)}</span></div><button data-edit="${w.id}" aria-label="Bewerk ${esc(w.name)}">Bewerk</button><button class="main" data-start="${w.id}" aria-label="Start ${esc(w.name)}">Start</button></li>`).join('')||'<li>Nog geen trainingen. Maak je eerste met de knop hierboven.</li>'
  $('logbox').hidden=!db.log.length
  $('log').innerHTML=db.log.map(l=>`<li><details><summary><b>${esc(l.name)}</b>, ${new Date(l.date).toLocaleDateString('nl-BE',{day:'numeric',month:'long',year:'numeric'})}: ${l.m} m in ${mmss(l.t)}</summary>${l.parts.map((p,i)=>`<div>Blok ${i+1}: ${p.m} m in ${mmss(p.t)}, ${pace(p.t,p.m)} per 500 m</div>`).join('')}</details></li>`).join('')
}
function draw(){
  if(!S)return
  const s=S.steps[S.i],work=s.kind==='work',rem=Math.max(0,s.amount-S.done),on=performance.now()-strokeAt<6000,nx=S.steps[S.i+1]
  $('row').classList.toggle('rest',!work)
  const wn=S.steps.slice(0,S.i+1).filter(x=>x.kind==='work').length,wt=S.steps.filter(x=>x.kind==='work').length
  $('what').textContent=work?`Blok ${wn} van ${wt}, weerstand ${s.res}`:'Rust'
  $('hint').textContent=S.state==='wait'?'Begin te roeien, dan start de training.':S.state==='pause'?'Gepauzeerd':nx?`Hierna: ${nx.kind==='rest'?'rust':'roeien'} ${amount(nx)}${nx.spm?' op tempo '+nx.spm:''}`:'Laatste blok'
  $('left').textContent=s.unit==='s'?mmss(Math.ceil(rem)):rem+' m'
  $('split').textContent=on&&live.split?mmss(live.split):'–'
  $('spm').textContent=on?Math.round(live.spm):'–'
  const d=Math.round(live.spm)-s.spm
  $('spmgoal').textContent='slagen per minuut'+(s.spm?`, doel ${s.spm}`+(on&&S.state==='run'?d>1?': rustiger':d<-1?': sneller':': goed':''):'')
  $('watt').textContent=on?live.watt:'–'
  $('pause').textContent=S.state==='run'?'Pauze':!linked&&!demo?'Verbind opnieuw':S.state==='wait'?'Start nu':'Ga verder'
  $('stop').hidden=S.state==='run'
  $('stop').textContent=S.m&&!demo?'Stop en bewaar':'Stop'
  $('sum').textContent=`${S.m} m in ${mmss(S.t)}`
  // Voortgang op dezelfde schaal als de blokken; de riemen slaan in het doeltempo.
  const tot=S.steps.reduce((a,x)=>a+secs(x),0),pos=S.steps.slice(0,S.i).reduce((a,x)=>a+secs(x),0)+secs(s)*Math.min(1,S.done/s.amount)
  const boat=$('live').querySelector('.boat')
  boat.style.left=pos/tot*100+'%'
  const beat=60/(s.spm||20)+'s'
  if(boat.style.getPropertyValue('--beat')!==beat)boat.style.setProperty('--beat',beat)
  $('live').classList.toggle('still',S.state!=='run'||!work)
  if(S.state==='run'&&s.unit==='s'){const c=Math.ceil(rem);if(c<=3&&c>0&&c!==S.beeped){S.beeped=c;beep(600)}}
}

// ---------- Bewerken ----------
let editing
function openEdit(w){
  editing=w?structuredClone(w):{id:Date.now().toString(36),name:'',blocks:[B(1,'s',300,20,5,0)]}
  $('name').value=editing.name;$('del').hidden=!w
  drawBlocks();view('edit')
}
function drawBlocks(){
  $('blocks').innerHTML=editing.blocks.map((b,i)=>`<fieldset class="blk" data-i="${i}" aria-label="Blok ${i+1}">
<label>Herhaal<input data-k="reps" type="number" min="1" max="50" required value="${b.reps}"></label>
<label>Soort<select data-k="unit"><option value="s">Tijd</option><option value="m"${b.unit==='m'?' selected':''}>Afstand</option></select></label>
<label>${b.unit==='m'?'Meters':'Duur (min:sec)'}<input data-k="amount" inputmode="${b.unit==='m'?'numeric':'text'}" required value="${b.unit==='m'?b.amount:mmss(b.amount)}"></label>
<label>Tempo (slagen)<input data-k="spm" type="number" min="10" max="50" placeholder="vrij" value="${b.spm||''}"></label>
<label>Weerstand 1–15<input data-k="res" type="number" min="1" max="15" required value="${b.res}"></label>
<label>Rust erna<input data-k="rest" required value="${mmss(b.rest)}"></label>
<button type="button" data-rm="${i}" aria-label="Verwijder blok ${i+1}"${editing.blocks.length<2?' disabled':''}>Weg</button></fieldset>`).join('')
  preview()
}
function preview(){$('prev').innerHTML=bars(expand(editing.blocks));$('total').textContent=describe(editing)}
$('blocks').addEventListener('input',e=>{
  const k=e.target.dataset.k,b=editing.blocks[e.target.closest('.blk').dataset.i],v=e.target.value
  if(k==='unit'){b.unit=v;b.amount=v==='m'?500:120;return drawBlocks()}
  let n=k==='amount'?parseAmount(v,b.unit):k==='rest'?parseAmount(v,'s'):v===''?(k==='spm'?0:NaN):+v
  const max=k==='rest'?3600:b.unit==='m'?50000:14400
  let bad=''
  if(k==='amount'&&!(n>=1&&n<=max))bad=b.unit==='m'?'Vul een aantal meters in, tot 50000.':'Vul minuten en seconden in, zoals 1:30.'
  if(k==='rest'&&!(n>=0&&n<=max))bad='Vul minuten en seconden in, zoals 1:30, of 0 voor geen rust.'
  if(['reps','spm','res'].includes(k)&&!Number.isInteger(n))bad='Vul een heel getal in.'
  e.target.setCustomValidity(bad)
  if(!bad&&e.target.validity.valid){b[k]=n;preview()}
})
$('blocks').onclick=e=>{const i=e.target.dataset.rm;if(i!==undefined){editing.blocks.splice(i,1);drawBlocks()}}
$('add').onclick=()=>{editing.blocks.push({...editing.blocks.at(-1)});drawBlocks()}
$('form').onsubmit=e=>{e.preventDefault();editing.name=$('name').value.trim()||'Training';const i=db.workouts.findIndex(w=>w.id===editing.id);if(i<0)db.workouts.push(editing);else db.workouts[i]=editing;save();view('home')}
$('cancel').onclick=()=>view('home')
$('del').onclick=()=>{if(confirm(`"${editing.name}" verwijderen?`)){db.workouts=db.workouts.filter(w=>w.id!==editing.id);save();view('home')}}
$('share').onclick=()=>copy(link({...editing,name:$('name').value.trim()||'Training'}));$('copy').onclick=()=>copy(location.href)
addEventListener('hashchange',receive)
$('new').onclick=()=>openEdit()
$('list').onclick=e=>{const d=e.target.dataset,f=id=>db.workouts.find(w=>w.id===id);if(d.edit)openEdit(f(d.edit));if(d.start)begin(f(d.start))}
$('connect').onclick=()=>connect();$('all').onclick=()=>connect(true);$('demo').onclick=toggleDemo
$('pause').onclick=()=>{if(S.state==='run')S.state='pause';else if(!linked&&!demo)return connect();else go();draw()}
$('skip').onclick=()=>next()
$('stop').onclick=finish
status();home();receive()
