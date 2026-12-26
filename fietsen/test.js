// node fietsen/test.js — speelt trainingen af tegen een nagemaakte fiets, over FTMS en over Cycling Power + Cadence
const {chromium}=require('playwright'),assert=require('assert')
;(async()=>{
  const b=await chromium.launch(),p=await b.newPage({viewport:{width:390,height:844}}),errs=[]
  p.on('pageerror',e=>errs.push(e.message))
  await p.addInitScript(()=>{
    const full=x=>`0000${x}-0000-1000-8000-00805f9b34fb`
    window.has=['1826'] // diensten die de fiets aanbiedt
    window.ch={}
    for(const c of ['2ad2','2a63','2a5b'])ch[full(c)]=ch[c]=Object.assign(new EventTarget(),{startNotifications:async()=>{}})
    const gatt={connected:false,disconnect(){this.connected=false},connect:async()=>(gatt.connected=true,gatt),
      getPrimaryService:async s=>{if(!has.some(h=>full(h)===s))throw new DOMException('geen dienst','NotFoundError');return{getCharacteristic:async u=>ch[u]}}}
    window.dev=Object.assign(new EventTarget(),{name:'Race 4',gatt})
    Object.defineProperty(navigator,'bluetooth',{value:{requestDevice:async()=>dev}})
    window.feed=(c,bytes)=>{ch[c].value=new DataView(new Uint8Array(bytes).buffer);ch[c].dispatchEvent(new Event('characteristicvaluechanged'))}
    window.drop=()=>{gatt.connected=false;dev.dispatchEvent(new Event('gattserverdisconnected'))}
  })
  await p.goto('file://'+__dirname+'/index.html')
  const ev=(f,a)=>p.evaluate(f,a),txt=id=>p.textContent('#'+id)
  assert.deepEqual(await ev(()=>['1:30','5','2,5','0','1:00:00','x','1:75'].map(parseTime)),[90,300,150,0,3600,NaN,NaN])
  // pakketten: FTMS met alle velden vóór watt, Cycling Power met alle velden vóór de cranks, Cadence met wieldata
  const V=a=>`new DataView(new Uint8Array(${JSON.stringify(a)}).buffer)`
  assert.deepEqual(await p.evaluate(`parseBike(${V([126,0, 1,1, 2,2, 180,0, 3,3, 4,4,4, 5,0, 44,1])})`),{rpm:90,watt:300})
  assert.deepEqual(await p.evaluate(`parseBike(${V([1,0])})`),{}) // vervolgpakket zonder velden
  assert.deepEqual(await p.evaluate(`parsePower(${V([53,0, 200,0, 9, 9,9, 1,1,1,1,1,1, 7,0, 0,4])})`),{watt:200,revs:7,time:1024})
  assert.deepEqual(await p.evaluate(`parseCadence(${V([3, 1,1,1,1,1,1, 7,0, 0,4])})`),{revs:7,time:1024})
  assert.deepEqual(await ev(()=>{const c=counter();return[c({revs:65535,time:65024}),c({revs:1,time:512})]}),[{},{rpm:120}]) // teller springt over 65535

  // maken: 2 × 1 s met 1 s rust, daarna 1 blok van 30 s; foute invoer blokkeert
  await p.click('#new');await p.fill('#name','<b>Test</b>')
  await p.fill('[data-k=watt]','5');assert.equal(await ev(()=>$('form').checkValidity()),false)
  await p.fill('[data-k=reps]','2');await p.fill('[data-k=amount]','0:01');await p.fill('[data-k=watt]','200');await p.fill('[data-k=rest]','0:01')
  await p.click('#add')
  const f=p.locator('.blk').nth(1)
  await f.locator('[data-k=reps]').fill('1');await f.locator('[data-k=amount]').fill('0:30');await f.locator('[data-k=watt]').fill('');await f.locator('[data-k=rest]').fill('0')
  await p.click('#form .main');await p.reload()
  assert.match(await txt('list'),/<b>Test<\/b>.*2 × 0:01 op 200 W \+ 0:30/)
  const start=()=>p.locator('[data-start]').last().click()
  await start();assert.match(await txt('note'),/Verbind eerst/)

  // FTMS: 90 omw/min, 200 W; start pas als er getrapt wordt
  await p.click('#connect');await p.waitForFunction(()=>linked);await start()
  await ev(()=>feed('2ad2',[69,0,0,0,0,0]));assert.equal(await ev(()=>S.state),'wait')
  await ev(()=>feed('2ad2',[69,0,180,0,200,0]));await p.waitForTimeout(300)
  assert.equal(await txt('watt'),'200');assert.equal(await txt('rpm'),'90');assert.match(await txt('wattgoal'),/doel 200: goed/);assert.equal(await txt('avg'),'200')
  await p.waitForFunction(()=>S.i===4)
  // verbinding weg: pauze, daarna verder waar je was
  await ev(()=>drop());assert.equal(await ev(()=>S.state),'pause')
  await p.click('#pause');await p.waitForFunction(()=>linked);await p.click('#pause');assert.equal(await ev(()=>S.i),4)
  await p.click('#pause');await p.click('#stop')
  const l=await ev(()=>JSON.parse(localStorage.fietsbaan).log[0])
  assert.equal(l.parts.length>=2,true);assert.equal(Math.round(l.parts[0].joule/l.parts[0].t),200);assert.equal(Math.round(l.parts[0].revs/l.parts[0].t*60),90)
  assert.match(await txt('log'),/gemiddeld \d+ W en \d+ toeren\/min/)

  // fiets met alleen Cycling Power en Cadence
  await ev(()=>{drop();has=['1818','1816']});await p.click('#connect');await p.waitForFunction(()=>linked);await start()
  await ev(()=>{feed('2a63',[0,0,150,0]);feed('2a5b',[2,1,0,0,0]);feed('2a5b',[2,2,0,0,3])});await p.waitForTimeout(250)
  assert.equal(await txt('watt'),'150');assert.equal(await txt('rpm'),'80')
  await p.click('#pause');await p.click('#stop')
  // toestel zonder fietsdienst: duidelijke fout
  await ev(()=>{drop();has=[]});await p.click('#connect');await p.waitForSelector('#all:visible');assert.match(await txt('note'),/fietsgegevens openen op Race 4: NotFoundError/)

  // deellink: heen en terug, dubbel openen geeft één training, foute links worden geweigerd
  const w={name:'Zoë (6/4) 100% <i>',blocks:[{reps:6,amount:120,watt:180,rpm:90,rest:90},{reps:1,amount:300,watt:0,rpm:0,rest:0}]}
  const url=await ev(w=>link(w),w),n=await ev(()=>db.workouts.length)
  assert.deepEqual(await ev(u=>parseLink(new URL(u).hash),url),w)
  for(let i=0;i<2;i++){await ev(u=>{location.hash=new URL(u).hash},url);await p.waitForFunction(()=>!location.hash)}
  assert.equal(await ev(()=>db.workouts.length),n+1);assert.equal(await ev(()=>db.workouts[0].name),w.name)
  assert.deepEqual(await ev(()=>['#1x300.20.80.0/x','#0x300.100.80.0/x','#1x300.100.80/x','#1x300.100.80.0/%','#x'].map(parseLink)),[null,null,null,null,null])
  // browser zonder bluetooth: uitleg en kopieerknop
  const q=await b.newPage();q.on('pageerror',e=>errs.push(e.message))
  await q.addInitScript(()=>Object.defineProperty(navigator,'bluetooth',{value:undefined}))
  await q.goto(url);assert.match(await q.textContent('#note'),/Bluefy/);assert.equal(await q.isVisible('#copy'),true)
  assert.deepEqual(errs,[])
  await b.close();console.log('ok')
})().catch(e=>{console.error(e);process.exit(1)})
