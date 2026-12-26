// node test.js — speelt een hele training af tegen een nagemaakte Woodrower
const {chromium}=require('playwright'),assert=require('assert')
;(async()=>{
  const b=await chromium.launch(),p=await b.newPage({viewport:{width:390,height:844}}),errs=[]
  p.on('pageerror',e=>errs.push(e.message))
  await p.addInitScript(()=>{
    const ch=()=>Object.assign(new EventTarget(),{startNotifications:async()=>{},writeValueWithResponse:async v=>{sent.push([...v])}})
    window.sent=[];window.data=ch();window.ctl=ch()
    const dev=Object.assign(new EventTarget(),{gatt:{connected:true,connect:async()=>({getPrimaryService:async()=>({getCharacteristic:async u=>u==='00002ad1-0000-1000-8000-00805f9b34fb'?data:ctl})})}})
    window.dev=dev
    Object.defineProperty(navigator,'bluetooth',{value:{requestDevice:async()=>dev}})
    // spm 24, slagen, afstand, tempo 125 s, 180 W
    window.feed=(strokes,dist)=>{const v=new DataView(new ArrayBuffer(12));v.setUint16(0,0b101100,true);v.setUint8(2,48);v.setUint16(3,strokes,true);v.setUint16(5,dist&65535,true);v.setUint8(7,dist>>16);v.setUint16(8,125,true);v.setInt16(10,180,true);data.value=v;data.dispatchEvent(new Event('characteristicvaluechanged'))}
  })
  await p.goto('file://'+__dirname+'/index.html')
  const ev=f=>p.evaluate(f),txt=id=>p.textContent('#'+id)
  assert.deepEqual(await ev(()=>['1:30','5','2,5','0','x','1:75'].map(t=>parseAmount(t,'s'))),[90,300,150,0,NaN,NaN])
  // maken: 2 × 100 m met 1 s rust, daarna 1 blok van 1 s
  await p.click('#new');await p.fill('#name','<b>Test</b>')
  await p.fill('[data-k=reps]','2');await p.selectOption('[data-k=unit]','m')
  await p.fill('[data-k=amount]','100');await p.fill('[data-k=res]','15');await p.fill('[data-k=rest]','0:01')
  await p.click('#add')
  const f=p.locator('.blk').nth(1)
  await f.locator('[data-k=reps]').fill('1');await f.locator('[data-k=unit]').selectOption('s');await f.locator('[data-k=amount]').fill('0:01');await f.locator('[data-k=res]').fill('3');await f.locator('[data-k=rest]').fill('0')
  await p.click('#form .main');await p.reload()
  assert.match(await txt('list'),/<b>Test<\/b>.*2 × 100 m \+ 0:01/)
  await p.locator('[data-start]').last().click();assert.match(await txt('note'),/Verbind eerst/)
  // eerst: niets gekozen, daarna alle toestellen, waarbij de eerste verbindpoging mislukt
  await ev(()=>{window.ok=navigator.bluetooth.requestDevice;navigator.bluetooth.requestDevice=async()=>{throw new DOMException('weg','NotFoundError')}})
  await p.click('#connect');await p.waitForSelector('#all:visible');assert.match(await txt('note'),/toestel kiezen: NotFoundError weg/)
  await ev(()=>{navigator.bluetooth.requestDevice=async o=>{window.opt=o;return ok()};const c=dev.gatt.connect;dev.gatt.connect=async()=>{dev.gatt.connect=c;throw Error('x')}})
  await p.click('#all');await p.waitForFunction(()=>linked);assert.equal(await ev(()=>opt.acceptAllDevices),true);assert.equal(await p.isVisible('#note'),false)
  await p.locator('[data-start]').last().click();await p.waitForTimeout(100)
  assert.deepEqual(await ev(()=>sent),[[0],[7],[0],[4,150]])
  await ev(()=>feed(10,70000));assert.equal(await ev(()=>S.state),'wait')
  await ev(()=>feed(11,70060));await p.waitForTimeout(250)
  assert.equal(await txt('left'),'40 m');assert.equal(await txt('split'),'2:05');assert.equal(await txt('spm'),'24');assert.equal(await txt('watt'),'180')
  // verbinding weg: pauze, opnieuw verbinden, teller van de roeier begint op 0
  await ev(()=>dev.dispatchEvent(new Event('gattserverdisconnected')));assert.equal(await ev(()=>S.state),'pause')
  await p.click('#pause');await p.waitForFunction(()=>linked);await p.click('#pause')
  await ev(()=>{feed(0,0);feed(1,40)});assert.equal(await ev(()=>S.i),1)
  await p.waitForFunction(()=>S.i===2);await ev(()=>feed(2,140))
  await p.waitForFunction(()=>S===null,null,{timeout:5000})
  const l=await ev(()=>JSON.parse(localStorage.roeibaan).log[0]);assert.equal(l.m,200);assert.equal(l.parts.length,2)
  assert.deepEqual((await ev(()=>sent)).at(-1),[4,30])
  // deellink: heen en terug, dubbel openen geeft één training, foute links worden geweigerd
  const w={name:'Zoë (6/4) 100% <i>',blocks:[{reps:6,unit:'m',amount:500,spm:26,res:8,rest:90},{reps:1,unit:'s',amount:300,spm:0,res:3,rest:0}]}
  const url=await p.evaluate(w=>link(w),w),n=await ev(()=>db.workouts.length)
  assert.deepEqual(await p.evaluate(u=>parseLink(new URL(u).hash),url),w)
  for(let i=0;i<2;i++){await p.evaluate(u=>{location.hash=new URL(u).hash},url);await p.waitForFunction(()=>!location.hash)}
  assert.equal(await ev(()=>db.workouts.length),n+1);assert.equal(await ev(()=>db.workouts[0].name),w.name)
  assert.deepEqual(await ev(()=>['#1s300.20.16.0/x','#0s300.20.5.0/x','#1s300.20.5/x','#1s300.20.5.0/%','#x'].map(parseLink)),[null,null,null,null,null])
  // browser zonder bluetooth: uitleg en kopieerknop
  const q=await b.newPage();q.on('pageerror',e=>errs.push(e.message))
  await q.addInitScript(()=>Object.defineProperty(navigator,'bluetooth',{value:undefined}))
  await q.goto(url);assert.match(await q.textContent('#note'),/Bluefy/);assert.equal(await q.isVisible('#copy'),true)
  assert.deepEqual(errs,[])
  await b.close();console.log('ok')
})().catch(e=>{console.error(e);process.exit(1)})
