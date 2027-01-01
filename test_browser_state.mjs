import test, {after} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

const read=name=>readFileSync(new URL(name,import.meta.url),'utf8')
const trace=JSON.parse(read('./webapp/trace.json'))
const app=read('./webapp/app.js')
const tools=read('./webapp/tools.js')
const crossing=read('./webapp/crossing.mjs')
const dataURL=source=>'data:text/javascript;base64,'+Buffer.from(source).toString('base64')
const model=`export const env={wasm:{}}; export class Tensor{}; export const InferenceSession={create:()=>globalThis.testModel.create()}`
let nonce=0
// Expected error paths should not print megabytes of data-URL stack text in CI.
const originalWarn=console.warn
console.warn=(error,...args)=>originalWarn(error instanceof Error?error.message:error,...args)
after(()=>{console.warn=originalWarn})

// Execute the real handlers and crossing module. Media decoding, inference, DOM and
// file download are deterministic stubs: this tests data provenance, not accuracy.
async function page(){
 const downloads=[],listeners=new Map()
 const context={
  fillRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},strokeRect(){},
  fillText(){},drawImage(){},measureText(){return {width:20}},
  getImageData(){return {data:new Uint8ClampedArray(640*640*4)}}
 }
 const make=(id='')=>{
  let val=id==='#line'?56:id==='#fps'?5:id==='#frame'?90:''
  let events=new Map()
  return {id,tagName:['#run','#stop','#reset','#csv','#auditSave','#scopeSave'].includes(id)?'BUTTON':'INPUT',
   disabled:false,hidden:false,textContent:'',innerHTML:'',className:'',
   width:864,height:486,videoWidth:864,videoHeight:486,duration:.6,
   get value(){return String(val)},set value(v){val=v},get valueAsNumber(){return val===''?NaN:Number(val)},
   checkValidity(){return val!==''&&Number.isInteger(+val)&&+val>=0},
   insertAdjacentHTML(){},getContext(){return context},removeAttribute(k){delete this[k]},
   addEventListener(k,fn){if(!events.has(k))events.set(k,new Set());events.get(k).add(fn)},
   removeEventListener(k,fn){events.get(k)?.delete(fn)},
   fire(k,arg){for(const fn of [...(events.get(k)||[])])fn(arg)},
  }
 }
 const get=id=>{if(!listeners.has(id))listeners.set(id,make(id));return listeners.get(id)}
 const video=get('#src');let time=0
 Object.defineProperty(video,'currentTime',{get:()=>time,set:t=>{time=t;queueMicrotask(()=>video.fire('seeked'))}})
 globalThis.document={querySelector:get,createElement(type){
  if(type==='canvas')return make()
  return {href:'',download:'',click(){downloads.push({name:this.download,blob:blobs.get(this.href)})}}
 }}
 const blobs=new Map();let urlId=0
 URL.createObjectURL=value=>{const key='blob:test-'+(++urlId);blobs.set(key,value);return key}
 URL.revokeObjectURL=key=>blobs.delete(key)
 globalThis.fetch=async()=>({ok:true,json:async()=>trace})
 globalThis.location={href:'https://test.invalid/'}
 const state={defer:null,fail:false,failLoad:false,runs:0}
 globalThis.testModel={create:async()=>{
  if(state.failLoad)throw Error('model load failed')
  return {outputNames:['out'],async run(){
   state.runs++
   if(state.defer){const gate=state.defer;state.defer=null;await gate}
   if(state.fail)throw Error('inference failed')
   const f=Math.round(time*Number(get('#fps').value))
   if(state.frames){
    const s=640/864
    return {out:{data:state.frames[f].flatMap(([x,d,kind='car'])=>{
     const y=.56*486+d
     return [(x-10)*s,(y-12)*s+140,(x+10)*s,(y+12)*s+140,.9,kind==='bus'?5:2]
    })}}
   }
   const y=.56*486+[-8,6,9,12][Math.min(f,3)]
   const s=640/864,c=y*s+140
   return {out:{data:[100,c-30,145,c+30,.9,2]}}
  }}
 }}
 const transformed=app.replace("'./tools.js'",JSON.stringify(dataURL(tools)))
 .replace("'./crossing.mjs'",JSON.stringify(dataURL(crossing)))
 .replace("'./ort.wasm.min.mjs'",JSON.stringify(dataURL(model.replace('export const env','// '+nonce+'\nexport const env'))))
 await import(dataURL(transformed+'\n// isolated page '+nonce++))
 async function file(name='clip.mp4',size=10,finish='loadeddata'){
  const el=get('#videoFile')
  el.fire('change')
  const pending=el.onchange({target:{files:[{name,size}]},currentTarget:el,preventDefault(){}})
  if(finish)video.fire(finish)
  await pending
 }
 async function cancelPicker(){const el=get('#videoFile');await el.onchange({target:{files:[]},currentTarget:el,preventDefault(){}})}
 async function button(id){const el=get(id);if(!el.disabled){el.fire('click');await el.onclick({currentTarget:el,preventDefault(){}})}}
 async function resultCSV(){await button('#csv');return downloads.length?downloads.at(-1).blob.text():null}
 function setting(id,value,event){const e=get(id);e.value=value;e.fire(event);e['on'+event]?.()}
 function manual(){for(const id of ['#refUp','#refDown'])setting(id,0,'input')}
 return {get,video,state,file,cancelPicker,button,resultCSV,setting,manual,downloads}
}

test('frozen replay remains seven events and cancelling the file picker changes nothing',async()=>{
 const p=await page(),before=await p.resultCSV()
 assert.equal(before.split('\n').length,8)
 p.manual();assert.equal(p.get('#auditSave').disabled,false)
 await p.cancelPicker()
 assert.equal(await p.resultCSV(),before)
 assert.equal(p.get('#auditSave').disabled,false)
})

test('new file immediately invalidates sample, even while media is pending',async()=>{
 const p=await page();p.manual()
 const el=p.get('#videoFile');el.fire('change');const pending=el.onchange({target:{files:[{name:'pending.mp4',size:10}]},currentTarget:el,preventDefault(){}})
 try{
  assert.equal(p.get('#csv').disabled,true);assert.equal(p.get('#scopeSave').disabled,true)
  assert.equal(p.get('#auditSave').disabled,true)
  assert.equal(p.get('#reset').disabled,true)
  assert.equal(p.get('#videoFile').disabled,true)
  assert.equal(p.get('#events').innerHTML,'')
 }finally{p.video.fire('loadeddata');await pending}
 assert.equal(p.get('#run').disabled,false)
 assert.equal(p.get('#csv').disabled,true);assert.equal(p.get('#scopeSave').disabled,true)
})

test('oversized file and decode error cannot export an older source; reset restores sample',async()=>{
 const p=await page();await p.file('large.mp4',101e6,null)
 assert.equal(p.get('#run').disabled,true)
 assert.equal(p.get('#csv').disabled,true);assert.equal(p.get('#scopeSave').disabled,true)
 assert.equal(p.get('#auditSave').disabled,true)
 assert.equal(p.get('#events').innerHTML,'')
 await p.file('bad.mp4',10,'error')
 assert.equal(p.get('#run').disabled,true)
 assert.equal(p.get('#csv').disabled,true);assert.equal(p.get('#scopeSave').disabled,true)
 assert.equal(p.get('#events').innerHTML,'')
 await p.button('#reset')
 assert.equal((await p.resultCSV()).split('\n').length,8)
})

test('ordinary video run counts direction, then FPS change invalidates the result and audit',async()=>{
 const p=await page();await p.file();await p.button('#run')
 assert.match(await p.resultCSV(),/\n3,1,car,down$/)
 p.manual();assert.equal(p.get('#auditSave').disabled,false)
 await p.button('#auditSave')
 assert.equal(await p.downloads.at(-1).blob.text(),'direction,frames,line_pct,manual,model,absolute_error,source_kind,analysis_status,sampling_fps,video_duration_s,selection_end_exclusive_s,last_sample_s\nup,3,56,0,0,0,video,completed,5,0.6,0.6,0.4\ndown,3,56,0,1,1,video,completed,5,0.6,0.6,0.4')
 p.setting('#fps',10,'change')
 assert.equal(p.get('#csv').disabled,true);assert.equal(p.get('#scopeSave').disabled,true)
 assert.equal(p.get('#events').innerHTML,'')
 assert.equal(p.get('#auditSave').disabled,true)
 await p.button('#run')
 assert.match(await p.resultCSV(),/\n3,1,car,down$/)
})

test('line change requires analysis again; no new source on file picker cancellation',async()=>{
 const p=await page();await p.file();await p.button('#run')
 const before=await p.resultCSV();await p.cancelPicker()
 assert.equal(await p.resultCSV(),before)
 p.setting('#line',60,'input')
 assert.equal(p.get('#csv').disabled,true);assert.equal(p.get('#scopeSave').disabled,true)
 assert.equal(p.get('#events').innerHTML,'')
 assert.equal(p.get('#run').disabled,false)
})

test('while an analysis runs, audit and exports stay unavailable; stop retains measured partial result',async()=>{
 const p=await page();await p.file()
 let release; p.state.defer=new Promise(r=>release=r)
 const running=p.button('#run')
 try{
  while(!p.state.runs)await new Promise(resolve=>setImmediate(resolve))
  assert.equal(p.get('#csv').disabled,true);assert.equal(p.get('#scopeSave').disabled,true)
  assert.equal(p.get('#refUp').disabled,true)
  assert.equal(p.get('#refDown').disabled,true)
  p.manual();assert.equal(p.get('#auditSave').disabled,true)
  await p.button('#stop')
 }finally{release();await running}
 assert.match(p.get('#notice').textContent,/To‘xtatildi · 1 kadr/)
 assert.equal(p.get('#csv').disabled,false)
 assert.equal(await p.resultCSV(),'frame,track,kind,direction')
 assert.match(p.get('#resultScope').textContent,/To‘xtatildi · 1 kadr/)
 assert.match(p.get('#resultScope').textContent,/0–0\.2 s \/ video 0\.6 s · oxirgi tanlangan kadr 0 s/)
 assert.match(p.get('#auditScope').textContent,/Faqat 0–0\.2 s/)
 await p.cancelPicker()
 assert.match(p.get('#resultScope').textContent,/To‘xtatildi · 1 kadr/)
 p.manual();assert.equal(p.get('#auditSave').disabled,false)
})

test('model loading failure yields no export and allows retry',async()=>{
 const p=await page();await p.file();p.state.failLoad=true
 await p.button('#run')
 assert.equal(p.get('#csv').disabled,true);assert.equal(p.get('#scopeSave').disabled,true)
 assert.equal(p.get('#events').innerHTML,'')
 assert.match(p.get('#notice').textContent,/model load failed/)
 p.state.failLoad=false;await p.button('#run')
 assert.match(await p.resultCSV(),/\n3,1,car,down$/)
})

test('inference failure after a prior success cannot leave stale export or comparison',async()=>{
 const p=await page();await p.file();await p.button('#run');p.manual()
 assert.equal(p.get('#auditSave').disabled,false)
 p.state.fail=true;await p.button('#run')
 assert.equal(p.get('#csv').disabled,true);assert.equal(p.get('#scopeSave').disabled,true)
 assert.equal(p.get('#auditSave').disabled,true)
 assert.equal(p.get('#events').innerHTML,'')
 assert.match(p.get('#notice').textContent,/inference failed/)
 p.state.fail=false;await p.button('#run')
 assert.match(await p.resultCSV(),/\n3,1,car,down$/)
})

const pathA=[-35,-25,-15,8,18,30].map(y=>[100,y])
const pathB=[30,25,20,-7,-12,-18].map(y=>[120,y])
async function traceEvents(frames){
 const p=await page();p.state.frames=frames;p.video.duration=frames.length/5
 await p.file();await p.button('#run')
 return (await p.resultCSV()).split('\n').slice(1)
}
test('live browser association is invariant to opposite vehicle detection order',async()=>{
 const forward=pathA.map((a,i)=>[a,pathB[i]])
 const reverse=forward.map(boxes=>[...boxes].reverse())
 const expected=['5,1,car,down','5,2,car,up']
 assert.deepEqual(await traceEvents(forward),expected)
 assert.deepEqual(await traceEvents(reverse),expected)
 const alternating=forward.map((boxes,i)=>i%2?[...boxes].reverse():boxes)
 assert.deepEqual(await traceEvents(alternating),expected)
 assert.deepEqual(await traceEvents(pathA.map(a=>[a])),[expected[0]])
 assert.deepEqual(await traceEvents(pathB.map(b=>[b])),['5,1,car,up'])
})
test('live browser matching retains class and short gaps, but expires beyond three sampled frames',async()=>{
 const mixed=pathA.map((a,i)=>[a,[...pathB[i],'bus']])
 assert.deepEqual(await traceEvents(mixed),['5,1,car,down','5,2,bus,up'])
 const gap=[[-8],[-9],[6],[],[9],[12]].map((ys)=>ys.map(y=>[100,y]))
 assert.deepEqual(await traceEvents(gap),['6,1,car,down'])
 const expired=[[-8],[-9],[],[],[],[9],[12],[15]].map(ys=>ys.map(y=>[100,y]))
 assert.deepEqual(await traceEvents(expired),[])
})

test('same 60-second upload: frame cap changes scope and synthetic 30s crossing availability',async()=>{
 for(const [fps,frames,end,last,count] of [[2,120,60,59.5,1],[5,240,48,47.8,1],[10,240,24,23.9,0]]){
  const p=await page()
  p.video.duration=60
  p.setting('#fps',fps,'change')
  p.state.frames=Array.from({length:frames},(_,f)=>[[100,f/fps<30?-10:10]])
  await p.file();await p.button('#run')
  assert.equal(p.state.runs,frames)
  const s=p.get('#resultScope').textContent
  assert.ok(s.startsWith(fps===2?'Tayyor · to‘liq':'240 kadr limiti · qisman'),s)
  assert.ok(s.includes(`0–${end} s / video 60 s · oxirgi tanlangan kadr ${last} s`),s)
  assert.ok(p.get('#auditScope').textContent.includes(`Faqat 0–${end} s`))
  assert.match(p.get('#auditScope').textContent,/oraliqning oxirgi chegarasi kirmaydi/)
  assert.equal((await p.resultCSV()).split('\n').length-1,count)
  p.manual();await p.button('#auditSave')
  assert.equal((await p.downloads.at(-1).blob.text()).split('\n')[0],'direction,frames,line_pct,manual,model,absolute_error,source_kind,analysis_status,sampling_fps,video_duration_s,selection_end_exclusive_s,last_sample_s')
  p.setting('#fps',fps===5?10:5,'change')
  assert.equal(p.get('#resultScope').textContent,'Natija yo‘q.')
  assert.equal(p.get('#csv').disabled,true);assert.equal(p.get('#scopeSave').disabled,true)
  await p.button('#reset')
  assert.match(p.get('#resultScope').textContent,/Namuna · 210 kadr/)
  assert.doesNotMatch(p.get('#resultScope').textContent,/video 60 s/)
  assert.match(p.get('#auditScope').textContent,/namunaning 210 kadrini/)
 }
})
test('exact 240-frame boundary is complete, fractional duration ends at source duration',async()=>{
 const p=await page();p.video.duration=24;p.setting('#fps',10,'change')
 // A change exactly at the endpoint would occur in frame 240, not sampled.
 p.state.frames=Array.from({length:241},(_,f)=>[[100,f<240?-10:10]])
 await p.file();await p.button('#run')
 assert.match(p.get('#resultScope').textContent,/Tayyor · to‘liq · 240 kadr/)
 assert.ok(p.get('#resultScope').textContent.includes('0–24 s / video 24 s · oxirgi tanlangan kadr 23.9 s'))
 assert.equal(await p.resultCSV(),'frame,track,kind,direction')
 assert.match(p.get('#auditScope').textContent,/oraliqning oxirgi chegarasi kirmaydi/)
 p.state.frames=null;p.video.duration=.65;p.setting('#fps',5,'change');await p.file();await p.button('#run')
 assert.match(p.get('#resultScope').textContent,/Tayyor · to‘liq · 4 kadr/)
 assert.ok(p.get('#resultScope').textContent.includes('0–0.65 s / video 0.65 s · oxirgi tanlangan kadr 0.6 s'))
})

const scopeHeader='source_kind,analysis_status,analyzed_frames,analysis_line_pct,sampling_fps,video_duration_s,selection_end_exclusive_s,last_sample_s,crossings,up,down'
async function scopeCSV(p){await p.button('#scopeSave');const d=p.downloads.at(-1);assert.equal(d.name,'analysis-scope.csv');return d.blob.text()}
test('empty event CSV is not zero-duration: scope distinguishes capped 5/10 fps and preserves sample unknown time',async()=>{
 const p=await page()
 assert.equal(await scopeCSV(p),scopeHeader+'\nsample,sample,210,56,,,,,7,2,5')
 for(const [fps,end,last] of [[5,48,47.8],[10,24,23.9]]){
  p.video.duration=60;p.setting('#fps',fps,'change');p.state.frames=Array.from({length:240},()=>[])
  await p.file();await p.button('#run')
  assert.equal(await p.resultCSV(),'frame,track,kind,direction')
  assert.equal(await scopeCSV(p),scopeHeader+`\nvideo,capped,240,56,${fps},60,${end},${last},0,0,0`)
  p.manual();await p.button('#auditSave')
  const audit=await p.downloads.at(-1).blob.text()
  assert.ok(audit.endsWith(`down,240,56,0,0,0,video,capped,${fps},60,${end},${last}`))
  p.setting('#line',55,'input');assert.equal(p.get('#scopeSave').disabled,true)
  await p.button('#reset')
 }
})
test('completed and stopped scopes retain actual sampled interval, not unprocessed video',async()=>{
 const p=await page();await p.file();await p.button('#run')
 assert.equal(await scopeCSV(p),scopeHeader+'\nvideo,completed,3,56,5,0.6,0.6,0.4,1,0,1')
 let release;p.state.defer=new Promise(r=>release=r);const start=p.state.runs,running=p.button('#run')
 try{
  while(p.state.runs===start)await new Promise(resolve=>setImmediate(resolve))
  assert.equal(p.get('#scopeSave').disabled,true);await p.button('#stop')
 }finally{release();await running}
 assert.equal(await scopeCSV(p),scopeHeader+'\nvideo,stopped,1,56,5,0.6,0.2,0,0,0,0')
 await p.cancelPicker();assert.equal(await scopeCSV(p),scopeHeader+'\nvideo,stopped,1,56,5,0.6,0.2,0,0,0,0')
 p.state.fail=true;await p.button('#run');assert.equal(p.get('#scopeSave').disabled,true)
})
