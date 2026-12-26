const $=id=>document.getElementById(id)
const esc=s=>String(s).replace(/[&<>"']/g,c=>`&#${c.charCodeAt(0)};`)
const mmss=s=>{s=Math.max(0,Math.round(s));const h=s/3600|0,m=(s/60|0)%60,x=String(s%60).padStart(2,0);return h?`${h}:${String(m).padStart(2,0)}:${x}`:`${m}:${x}`}

// ---------- Training: een lijst blokken {reps, amount s, watt, rpm, rest s}; watt of rpm 0 = vrij ----------
// Alleen tijd, geen afstand: niet elke fiets stuurt een afstand door.
function expand(blocks){
  const steps=blocks.flatMap(b=>Array.from({length:b.reps},()=>[{...b,kind:'work'},...(b.rest?[{kind:'rest',amount:b.rest,watt:0,rpm:0}]:[])]).flat())
  if(steps.at(-1).kind==='rest')steps.pop()
  return steps
}
const total=steps=>steps.reduce((a,s)=>a+s.amount,0)
function parseTime(txt){
  txt=txt.trim().replace(',','.')
  const m=txt.match(/^(\d+):([0-5]\d)$/)||txt.match(/^(\d+):([0-5]\d):([0-5]\d)$/)
  return m?m.slice(1).reduce((a,x)=>a*60+ +x,0):/^\d+(\.\d+)?$/.test(txt)?Math.round(txt*60):NaN
}
const LIMIT={reps:[1,50],amount:[1,14400],watt:[30,1000],rpm:[40,140],rest:[0,3600]}
const valid=(k,n)=>Number.isInteger(n)&&(n>=LIMIT[k][0]&&n<=LIMIT[k][1]||n===0&&(k==='watt'||k==='rpm'))
const describe=w=>`${Math.max(1,Math.round(total(expand(w.blocks))/60))} min, `+w.blocks.map(b=>(b.reps>1?b.reps+' × ':'')+mmss(b.amount)+(b.watt?` op ${b.watt} W`:'')).join(' + ')

const B=(reps,amount,watt,rpm,rest)=>({reps,amount,watt,rpm,rest})
let db={workouts:[
  {id:'duur',name:'Rustige duur 30 min',blocks:[B(1,300,80,85,0),B(1,1320,120,85,0),B(1,180,70,80,0)]},
  {id:'int',name:'6 × 2 minuten',blocks:[B(1,300,90,85,0),B(6,120,180,90,90),B(1,300,70,80,0)]},
  {id:'klim',name:'Klimmen, 4 × 4 minuten',blocks:[B(1,300,90,85,0),B(4,240,160,65,120),B(1,240,70,80,0)]}],log:[]}
try{db=JSON.parse(localStorage.fietsbaan)}catch{}
function save(){try{localStorage.fietsbaan=JSON.stringify(db)}catch{note('Bewaren lukt niet: deze browser blokkeert opslag.')}}

// ---------- Delen: #6x120.180.90.90_1x300.70.80.0/Naam = blokken als herhaal x duur, watt, trapfrequentie, rust ----------
const link=w=>location.href.split('#')[0]+'#'+w.blocks.map(b=>`${b.reps}x${b.amount}.${b.watt}.${b.rpm}.${b.rest}`).join('_')+'/'+encodeURIComponent(w.name).replace(/[()'*!~]/g,c=>'%'+c.charCodeAt(0).toString(16))
function parseLink(hash){
  const [,list,name]=hash.match(/^#([\dx._]+)\/(.+)$/)||[]
  if(!list)return null
  const blocks=list.split('_').map(x=>{
    const m=x.match(/^(\d+)x(\d+)\.(\d+)\.(\d+)\.(\d+)$/)
    if(!m)return null
    const b=B(...m.slice(1).map(Number))
    return Object.keys(LIMIT).every(k=>valid(k,b[k]))?b:null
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
    return note(`"${w.name}" staat klaar, maar deze browser kan niet met de fiets verbinden. Kopieer de link en open hem op een iPhone in de app Bluefy, op Android of een computer in Chrome.`)
  }
  const same=x=>x.name===w.name&&JSON.stringify(x.blocks)===JSON.stringify(w.blocks),old=db.workouts.find(same)
  db.workouts=[old||{id:Date.now().toString(36),...w},...db.workouts.filter(x=>x!==old)]
  save();history.replaceState(null,'',location.pathname+location.search)
  view('home');note(`"${w.name}" staat bovenaan je trainingen. Verbind je fiets en tik op Start.`)
}

// ---------- Bluetooth ----------
// Welk protocol de Race 4 spreekt is nergens gedocumenteerd, dus we kunnen de drie standaarden voor fietsen aan:
// FTMS (0x1826), Cycling Power (0x1818) en Cadence (0x1816). De weerstand zit op de draaiknop, die sturen we niet.
const uuid=x=>`0000${x}-0000-1000-8000-00805f9b34fb`,FTMS=uuid('1826'),POWER=uuid('1818'),CADENCE=uuid('1816') // voluit, voor Bluefy
// Velden staan alleen in het pakket als hun vlag aan staat; bij FTMS is bit 0 omgekeerd.
function parseBike(v){ // Indoor Bike Data 0x2AD2
  const f=v.getUint16(0,true),o={};let i=2
  if(!(f&1))i+=2 // snelheid
  if(f&2)i+=2 // gemiddelde snelheid
  if(f&4){o.rpm=v.getUint16(i,true)/2;i+=2}
  if(f&8)i+=2 // gemiddelde trapfrequentie
  if(f&16)i+=3 // afstand
  if(f&32)i+=2 // weerstand
  if(f&64)o.watt=v.getInt16(i,true)
  return o
}
const cranks=(v,i)=>({revs:v.getUint16(i,true),time:v.getUint16(i+2,true)})
function parsePower(v){ // Cycling Power Measurement 0x2A63
  const f=v.getUint16(0,true),o={watt:v.getInt16(2,true)}
  if(f&32)Object.assign(o,cranks(v,4+(f&1?1:0)+(f&4?2:0)+(f&16?6:0)))
  return o
}
function parseCadence(v){const f=v.getUint8(0);return f&2?cranks(v,f&1?7:1):{}} // CSC Measurement 0x2A5B
// Trapfrequentie uit een teller omwentelingen en het tijdstip van de laatste (1/1024 s); beide springen na 65535 naar 0.
function counter(){
  let last,at=0
  return({revs,time,...o})=>{
    if(revs===undefined)return o
    const now=performance.now(),n=last?revs-last.revs&65535:0,dt=last?time-last.time&65535:0
    if(n&&dt){const r=n/dt*1024*60;if(r<250)o.rpm=r;at=now}
    else if(now-at>3000)o.rpm=0
    last={revs,time}
    return o
  }
}

let device,demo=0,linked=false,live={rpm:0,watt:0},dataAt=-1e9
const fresh=()=>performance.now()-dataAt<4000
function note(t){$('note').hidden=!t;$('note').firstElementChild.textContent=t||''}
function onData(d){
  Object.assign(live,d);dataAt=performance.now()
  if(S?.state==='wait'&&(live.rpm>0||live.watt>0))go()
}
async function listen(gatt,service,char,parse){
  const c=await(await gatt.getPrimaryService(service)).getCharacteristic(uuid(char))
  c.addEventListener('characteristicvaluechanged',e=>onData(parse(e.target.value)))
  await c.startNotifications()
}
async function connect(all){
  if(!navigator.bluetooth)return note('Deze browser kan geen bluetooth gebruiken. Open deze pagina in Chrome of Edge op een computer of Android-toestel, of in de app Bluefy op een iPhone. Het adres moet met https beginnen of een bestand op je computer zijn.')
  $('connect').disabled=true
  const services=[FTMS,POWER,CADENCE]
  let step='toestel kiezen'
  try{
    if(!device){
      device=await navigator.bluetooth.requestDevice(all===true?{acceptAllDevices:true,optionalServices:services}:{filters:services.map(s=>({services:[s]})),optionalServices:services})
      device.addEventListener('gattserverdisconnected',lost)
    }
    step='verbinden met '+(device.name||'toestel')
    note('Bezig met '+step+'…')
    let g
    try{g=await device.gatt.connect()}catch{await new Promise(r=>setTimeout(r,1000));g=await device.gatt.connect()} // eerste poging mislukt vaak als het toestel net wakker wordt
    step='fietsgegevens openen op '+(device.name||'toestel')
    live={rpm:0,watt:0}
    let warn=''
    try{await listen(g,FTMS,'2ad2',parseBike)}
    catch{
      const c=counter(),c2=counter()
      let watt=true
      try{await listen(g,POWER,'2a63',v=>c(parsePower(v)))}catch{watt=false;warn='Verbonden, maar deze fiets stuurt geen watt door.'}
      try{await listen(g,CADENCE,'2a5b',v=>c2(parseCadence(v)))}catch(e){if(!watt)throw e}
    }
    if(!g.connected)throw Error('verbinding verbroken')
    clearInterval(demo);demo=0;linked=true;$('all').hidden=true
    note(warn)
  }catch(e){
    const picked=device;device=null
    if(picked?.gatt.connected)picked.gatt.disconnect()
    $('all').hidden=false
    note((picked?'Verbinden lukt niet.':'Geen toestel gekozen, of bluetooth staat uit. Staat je fiets niet in de lijst? Tik op Toon alle toestellen.')+` Trap even zodat de fiets aangaat en sluit andere fietsapps zoals Zwift of Kinomap. (Fout bij ${step}: ${e?.name||''} ${e?.message||e})`)
  }
  status();draw()
}
function lost(e){
  if(e.target!==device||!linked)return
  linked=false;live={rpm:0,watt:0}
  if(S?.state==='run')S.state='pause'
  note('Verbinding met de fiets is weg. Trap even en verbind opnieuw.')
  status();draw()
}
function status(){$('connect').textContent=linked?'Fiets verbonden':device?'Verbind opnieuw':'Verbind fiets';$('connect').disabled=linked;$('demo').hidden=linked;$('demo').textContent=demo?'Demo uit':'Demo zonder fiets'}
function toggleDemo(){
  live={rpm:0,watt:0}
  if(demo){clearInterval(demo);demo=0;note('')}
  else{
    let k=0
    note('Demo: verzonnen cijfers, er wordt niets bewaard.')
    demo=setInterval(()=>{const s=S?.steps[S.i],w=Math.sin(k++/7);onData({watt:Math.round((s?.watt||60)*(1+w*.08)),rpm:(s?.rpm||75)+w*3})},500)
  }
  status()
}

// ---------- Sessie ----------
let S=null,audio,lock
function beep(f,d=.15){if(!audio)return;const o=audio.createOscillator(),g=audio.createGain();o.frequency.value=f;g.gain.value=.25;o.connect(g).connect(audio.destination);o.start();o.stop(audio.currentTime+d)}
async function awake(){try{lock=await navigator.wakeLock.request('screen')}catch{}}
document.addEventListener('visibilitychange',()=>{if(S&&!document.hidden)awake()})
function begin(w){
  if(!linked&&!demo)return note('Verbind eerst je fiets, of zet de demo aan.')
  const steps=expand(w.blocks)
  S={name:w.name,steps,i:0,done:0,state:'wait',res:steps.map(()=>({t:0,joule:0,revs:0})),at:0,beeped:0,trace:[]}
  audio??=new AudioContext();audio.resume();awake()
  $('live').innerHTML=bars(steps);$('trace').setAttribute('points','')
  $('trace').parentNode.setAttribute('viewBox',`0 0 ${total(steps)} ${ceiling(steps)}`)
  view('ride')
}
function go(){S.state='run';S.at=performance.now();beep(880,.4);draw()}
function advance(dt){
  const watt=fresh()?Math.max(0,live.watt):0,rpm=fresh()?live.rpm:0
  while(S&&dt>0){ // na een tijd op de achtergrond kan één tik over meerdere blokken lopen
    const r=S.res[S.i],left=S.steps[S.i].amount-S.done,d=Math.min(dt,left)
    r.t+=d;r.joule+=watt*d;r.revs+=rpm/60*d;S.done+=d;dt-=d
    if(d===left)next()
  }
  if(!S)return
  const x=place(),y=ceiling(S.steps)
  if(x-(S.trace.at(-1)?.[0]??-1)>=1){S.trace.push([x.toFixed(1),y-Math.min(watt,y)]);$('trace').setAttribute('points',S.trace.join(' '))}
}
function next(){
  if(S.i===S.steps.length-1)return finish()
  S.i++;S.done=0;S.beeped=0
  beep(S.steps[S.i].kind==='work'?880:440,.4)
}
const place=()=>total(S.steps.slice(0,S.i))+S.done
const sum=rs=>rs.reduce((a,r)=>({t:a.t+r.t,joule:a.joule+r.joule,revs:a.revs+r.revs}),{t:0,joule:0,revs:0})
const mean=r=>r.t?Math.round(r.joule/r.t):0
function finish(){
  const all=sum(S.res)
  if(!demo&&all.revs+all.joule>0){
    db.log.unshift({name:S.name,date:Date.now(),...all,parts:S.res.filter((r,i)=>S.steps[i].kind==='work'&&r.t>=1)})
    save()
  }
  beep(660,.8);S=null;lock?.release();lock=null
  view('home')
}
setInterval(()=>{
  if(!S)return
  const now=performance.now()
  if(S.state==='run'){const dt=(now-S.at)/1000;S.at=now;advance(dt)}
  draw()
},200)

// ---------- Schermen ----------
const ceiling=st=>Math.max(100,...st.map(s=>s.watt))*1.35 // bovenrand van het profiel in watt
const bars=st=>`<div class="bars">${st.map(s=>`<i class="${s.kind}" style="flex:${s.amount} 0 0;--h:${s.kind==='rest'?10:s.watt?s.watt/ceiling(st)*100:30}%"></i>`).join('')}</div>`
function view(id){for(const v of ['home','edit','ride'])$(v).hidden=v!==id;if(id==='home')home();draw();scrollTo(0,0)}
function home(){
  $('hero').innerHTML=db.workouts[0]?bars(expand(db.workouts[0].blocks)):''
  $('list').innerHTML=db.workouts.map(w=>`<li><div class="mini course" aria-hidden="true">${bars(expand(w.blocks))}</div><div class="txt"><b>${esc(w.name)}</b><span>${describe(w)}</span></div><button data-edit="${w.id}" aria-label="Bewerk ${esc(w.name)}">Bewerk</button><button class="main" data-start="${w.id}" aria-label="Start ${esc(w.name)}">Start</button></li>`).join('')||'<li>Nog geen trainingen. Maak je eerste met de knop hierboven.</li>'
  $('logbox').hidden=!db.log.length
  const line=r=>`${mmss(r.t)}, gemiddeld ${mean(r)} W en ${Math.round(r.revs/r.t*60)} toeren/min`
  $('log').innerHTML=db.log.map(l=>`<li><details><summary><b>${esc(l.name)}</b>, ${new Date(l.date).toLocaleDateString('nl-BE',{day:'numeric',month:'long',year:'numeric'})}: ${line(l)}</summary>${l.parts.map((p,i)=>`<div>Blok ${i+1}: ${line(p)}</div>`).join('')}</details></li>`).join('')
}
const goal=(label,want,have,slack,low,high)=>label+(want?`, doel ${want}`+(S.state==='run'&&fresh()?have>want+slack?': '+high:have<want-slack?': '+low:': goed':''):'')
function draw(){
  if(!S)return
  const s=S.steps[S.i],work=s.kind==='work',rem=Math.ceil(s.amount-S.done),on=fresh(),nx=S.steps[S.i+1],count=a=>a.filter(x=>x.kind==='work').length
  $('ride').classList.toggle('rest',!work)
  $('what').textContent=work?`Blok ${count(S.steps.slice(0,S.i+1))} van ${count(S.steps)}`:'Rust, trap losjes door'
  $('hint').textContent=S.state==='wait'?'Begin te trappen, dan start de training.':S.state==='pause'?'Gepauzeerd':nx?`Hierna: ${nx.kind==='rest'?'rust':'fietsen'} ${mmss(nx.amount)}${nx.watt?` op ${nx.watt} watt`:''}`:'Laatste blok'
  $('left').textContent=mmss(rem)
  $('watt').textContent=on?live.watt:'–'
  $('wattgoal').textContent=goal('watt',s.watt,live.watt,Math.max(8,s.watt*.07),'zwaarder draaien','lichter draaien')
  $('rpm').textContent=on?Math.round(live.rpm):'–'
  $('rpmgoal').textContent=goal('toeren per minuut',s.rpm,live.rpm,4,'sneller','rustiger')
  $('avg').textContent=S.res[S.i].t?mean(S.res[S.i]):'–'
  $('pause').textContent=S.state==='run'?'Pauze':!linked&&!demo?'Verbind opnieuw':S.state==='wait'?'Start nu':'Ga verder'
  const all=sum(S.res)
  $('stop').hidden=S.state==='run'
  $('stop').textContent=all.t&&!demo?'Stop en bewaar':'Stop'
  $('sum').textContent=`${mmss(all.t)} gefietst`
  $('now').style.left=place()/total(S.steps)*100+'%'
  if(S.state==='run'&&rem<=3&&rem>0&&rem!==S.beeped){S.beeped=rem;beep(600)}
}

// ---------- Bewerken ----------
let editing
function openEdit(w){
  editing=w?structuredClone(w):{id:Date.now().toString(36),name:'',blocks:[B(1,300,100,85,0)]}
  $('name').value=editing.name;$('del').hidden=!w
  drawBlocks();view('edit')
}
function drawBlocks(){
  $('blocks').innerHTML=editing.blocks.map((b,i)=>`<fieldset class="blk" data-i="${i}" aria-label="Blok ${i+1}">
<label>Herhaal<input data-k="reps" inputmode="numeric" value="${b.reps}"></label>
<label>Duur (min:sec)<input data-k="amount" value="${mmss(b.amount)}"></label>
<label>Watt<input data-k="watt" inputmode="numeric" placeholder="vrij" value="${b.watt||''}"></label>
<label>Toeren per min<input data-k="rpm" inputmode="numeric" placeholder="vrij" value="${b.rpm||''}"></label>
<label>Rust erna<input data-k="rest" value="${mmss(b.rest)}"></label>
<button type="button" data-rm="${i}" aria-label="Verwijder blok ${i+1}"${editing.blocks.length<2?' disabled':''}>Weg</button></fieldset>`).join('')
  preview()
}
function preview(){$('prev').innerHTML=bars(expand(editing.blocks));$('total').textContent=describe(editing)}
const BAD={reps:'Vul een getal in van 1 tot 50.',amount:'Vul minuten en seconden in, zoals 1:30.',watt:'Vul een getal in van 30 tot 1000, of laat leeg.',rpm:'Vul een getal in van 40 tot 140, of laat leeg.',rest:'Vul minuten en seconden in, zoals 1:30, of 0 voor geen rust. Hoogstens een uur.'}
$('blocks').addEventListener('input',e=>{
  const k=e.target.dataset.k,v=e.target.value.trim(),n=k==='amount'||k==='rest'?parseTime(v):v===''&&k!=='reps'?0:/^\d+$/.test(v)?+v:NaN
  const ok=valid(k,n)
  e.target.setCustomValidity(ok?'':BAD[k])
  if(ok){editing.blocks[e.target.closest('.blk').dataset.i][k]=n;preview()}
})
$('blocks').onclick=e=>{const i=e.target.dataset.rm;if(i!==undefined){editing.blocks.splice(i,1);drawBlocks()}}
$('add').onclick=()=>{const bad=$('blocks').querySelector('input:invalid');if(bad)return bad.reportValidity();editing.blocks.push({...editing.blocks.at(-1)});drawBlocks()}
$('form').onsubmit=e=>{e.preventDefault();editing.name=$('name').value.trim()||'Training';const i=db.workouts.findIndex(w=>w.id===editing.id);if(i<0)db.workouts.push(editing);else db.workouts[i]=editing;save();view('home')}
$('cancel').onclick=()=>view('home')
$('del').onclick=()=>{if(confirm(`"${editing.name}" verwijderen?`)){db.workouts=db.workouts.filter(w=>w.id!==editing.id);save();view('home')}}
$('share').onclick=()=>copy(link({...editing,name:$('name').value.trim()||'Training'}));$('copy').onclick=()=>copy(location.href)
addEventListener('hashchange',receive)
$('new').onclick=()=>openEdit()
$('list').onclick=e=>{const d=e.target.dataset,f=id=>db.workouts.find(w=>w.id===id);if(d.edit)openEdit(f(d.edit));if(d.start)begin(f(d.start))}
$('connect').onclick=()=>connect();$('all').onclick=()=>connect(true);$('demo').onclick=toggleDemo
$('pause').onclick=()=>{if(S.state==='run')S.state='pause';else if(!linked&&!demo)return connect();else go();draw()}
$('skip').onclick=()=>{next();draw()}
$('stop').onclick=finish
status();home();receive()
