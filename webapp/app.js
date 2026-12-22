import {$,html,notice,stat,plot,action,save,table,load} from './tools.js'
const sample=await load('trace.json'),categories={2:'car',3:'motorcycle',5:'bus',7:'truck'}
html('#work',`<div class="panel stack">
<div class="between"><h2 id="title">Namunadagi transport izlari</h2><button class="light sm" id="reset">Namunani ko‘rish</button></div>
<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(370px,100%),1fr));gap:22px">
<div><canvas id="track" width="864" height="486" style="width:100%;border-radius:13px;background:#11282e"></canvas>
<label id="slider">Kadr <output id="at"></output><input id="frame" type="range" value="90" min="0" max="209"></label>
<small id="caption">Roboflow videosidan olingan koordinatalar. Slayder orqali kadrni tanlang.</small></div>
<div class="stack">
<label>Video · MP4 yoki WebM<input type="file" id="videoFile" accept="video/mp4,video/webm"></label>
<video id="src" muted hidden playsinline preload="auto"></video>
<label>Hisob chizig‘i · <output id="height">56%</output><input id="line" type="range" min="15" max="85" value="56"></label>
<label>Hisoblash tezligi<select id="fps"><option value="5">5 kadr / soniya</option><option value="10">10 kadr / soniya</option><option value="2">2 kadr / soniya</option></select></label>
<small>Video qurilmada qoladi. 100 MB gacha. Dastlabki 240 ta tanlangan kadr tekshiriladi. Model va hisoblash moduli taxminan 22 MB.</small>
<div class="row"><button id="run" disabled>Videoni tahlil qilish →</button><button class="light" id="stop" hidden>To‘xtatish</button></div></div></div>
<div id="totals" class="grid3"></div></div>
<div class="panel stack"><div class="between"><h2>Har bir kadrdagi transport soni</h2><button id="csv" class="light sm">Hodisalar · CSV ↓</button></div><div id="chart"></div><div id="events"></div></div>`)
const cv=$('#track'),ctx=cv.getContext('2d'),video=$('#src'),line=()=>+$('#line').value/100
let events=[],history=[],source='',session,ort,cancel=false

$('#totals').insertAdjacentHTML('afterend',`<div class="panel stack"><h2>Qo‘lda sanash bilan tekshirish</h2><small>Aynan tahlil qilingan kadrlarni sanang. Bir xil chiziq va ikki yo‘nalishni ishlating.</small><div class="fields"><label>↑ Yuqoriga<input id="refUp" type="number" step="1" min="0" required></label><label>↓ Pastga<input id="refDown" type="number" step="1" min="0" required></label></div><output id="countError" role="status"></output><button type="button" class="compact" id="auditSave">Solishtirish · CSV</button></div>`)
function audit(){
 const up=events.filter(e=>e.direction==='up').length,down=events.length-up,a=$('#refUp'),b=$('#refDown')
 const ok=history.length&&a.checkValidity()&&b.checkValidity()
 $('#auditSave').disabled=!ok
 const du=Math.abs(up-a.valueAsNumber),dd=Math.abs(down-b.valueAsNumber)
 $('#countError').textContent=ok?`Mutlaq farq · ↑ ${du} · ↓ ${dd} · Ikki yo‘nalishda o‘rtacha ${(du+dd)/2}`:'Ikkala sanoqni ham kiriting.'
 $('#auditSave').onclick=()=>save('counts.csv',`direction,frames,line_pct,manual,model,absolute_error\nup,${history.length},${$('#line').value},${a.valueAsNumber},${up},${du}\ndown,${history.length},${$('#line').value},${b.valueAsNumber},${down},${dd}`)
}
function resetAudit(){$('#refUp').value=$('#refDown').value='';audit()}
$('#refUp').oninput=$('#refDown').oninput=audit
for(const q of ['#line','#videoFile','#fps','#run','#reset'])$(q).addEventListener(q==='#line'?'input':q==='#videoFile'||q==='#fps'?'change':'click',resetAudit)

const lineY=()=>cv.height*line()
function draw(boxes,i){
 if(!source){
  ctx.fillStyle='#102d32';ctx.fillRect(0,0,cv.width,cv.height)
  ctx.lineWidth=1;ctx.strokeStyle='#26434b'
  for(let x=0;x<cv.width;x+=48){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,cv.height);ctx.stroke()}
  for(let y=0;y<cv.height;y+=48){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(cv.width,y);ctx.stroke()}
 }else ctx.drawImage(video,0,0,cv.width,cv.height)
 const y=lineY();ctx.strokeStyle='#ffdb67';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(cv.width,y);ctx.stroke()
 ctx.font='bold 17px system-ui';ctx.fillStyle='#ffdb67';ctx.fillText('↑  /  ↓',14,y-8)
 for(const [l,t,r,b,type,id] of boxes){
  const color=type==='car'?'#63f5d0':'#ffb982'
  ctx.strokeStyle=color;ctx.lineWidth=3;ctx.strokeRect(l,t,r-l,b-t)
  ctx.fillStyle=color;const top=Math.max(0,t-24);ctx.fillRect(l,top,ctx.measureText(type+' '+id).width+14,24)
  ctx.fillStyle='#09262a';ctx.fillText(type+' '+id,l+7,top+18)
 }
 $('#at').textContent=i+1
}
function counts(){
 const up=events.filter(e=>e.direction==='up').length
 html('#totals',stat('Kesib o‘tdi',events.length)+stat('↑ Yuqoriga',up)+stat('↓ Pastga',events.length-up))
}
function results(){
 audit()
 counts();html('#chart',history.length?plot([['Transport soni',history,'#00796a']]):'')
 html('#events',events.length?table(['Kadr','Yo‘nalish','Tur','Iz'],events.map(e=>[e.frame+1,e.direction==='up'?'Yuqoriga':'Pastga',e.kind,e.track])):'Kesib o‘tish aniqlanmadi.')
}
function demo(){
 const a=+$('#frame').value,side=new Map(),done=new Set()
 events=[];history=sample.frames.map((boxes,i)=>{
  for(const [,y,,b,kind,id] of boxes){
   const v=(y+b)/2-line()*sample.h;if(Math.abs(v)<=3)continue
   if(side.has(id)&&side.get(id)*v<0&&!done.has(id)){events.push({frame:i,kind,track:id,direction:v<0?'up':'down'});done.add(id)}
   side.set(id,v)
  }return boxes.length
 })
 draw(sample.frames[a].map(([l,t,r,b,k,i])=>[l*864/sample.w,t*486/sample.h,r*864/sample.w,b*486/sample.h,k,i]),a);results()
}
$('#frame').oninput=demo
$('#reset').onclick=()=>{if(source)URL.revokeObjectURL(source);source='';video.removeAttribute('src');$('#videoFile').value='';$('#line').value=56;$('#height').textContent='56%';$('#title').textContent='Namunadagi transport izlari';$('#run').disabled=true;$('#slider').hidden=$('#caption').hidden=false;cv.height=486;notice('');demo()}
$('#line').oninput=()=>{$('#height').textContent=$('#line').value+'%';if(!source)demo();else{draw([],0);events=[];history=[];results();notice('Chiziq o‘zgardi. Videoni qayta tahlil qiling.')}}
function ready(event){
 return new Promise((resolve,reject)=>{
  const finish=error=>{clearTimeout(timer);video.removeEventListener(event,ok);video.removeEventListener('error',bad);error?reject(Error('Video ochilmadi. MP4 H.264 formatini sinang.')):resolve()}
  const ok=()=>finish(false),bad=()=>finish(true),timer=setTimeout(bad,15000)
  video.addEventListener(event,ok);video.addEventListener('error',bad)
 })
}
$('#videoFile').onchange=action(async e=>{
 const f=e.target.files[0];if(!f)return
 $('#run').disabled=true
 if(f.size>100e6)throw Error('100 MB gacha video tanlang.')
 if(source)URL.revokeObjectURL(source);source=URL.createObjectURL(f)
 const task=ready('loadeddata');video.src=source;await task
 if(!Number.isFinite(video.duration)||video.videoHeight>video.videoWidth*3)throw Error('Video formati qo‘llanmaydi')
 cv.height=Math.round(864*video.videoHeight/video.videoWidth)
 $('#slider').hidden=$('#caption').hidden=true;$('#title').textContent=f.name.slice(0,48);$('#run').disabled=false;history=[];events=[];draw([],0);results()
})
const sq=document.createElement('canvas');sq.width=sq.height=640;const g=sq.getContext('2d',{willReadFrequently:true})
async function detect(){
 const w=cv.width,h=cv.height,s=Math.min(640/w,640/h),x=(640-w*s)/2,y=(640-h*s)/2
 g.fillStyle='#727272';g.fillRect(0,0,640,640);g.drawImage(video,x,y,w*s,h*s)
 let px=g.getImageData(0,0,640,640).data,L=640*640,z=new Float32Array(L*3)
 for(let i=0;i<L;i++){z[i]=px[i*4]/255;z[L+i]=px[i*4+1]/255;z[2*L+i]=px[i*4+2]/255}
 const pred=(await session.run({images:new ort.Tensor('float32',z,[1,3,640,640])}))[session.outputNames[0]].data,out=[]
 for(let i=0;i<pred.length;i+=6){
  const label=categories[pred[i+5]]
  if(label&&pred[i+4]>=.35)out.push([(pred[i]-x)/s,(pred[i+1]-y)/s,(pred[i+2]-x)/s,(pred[i+3]-y)/s,label])
 }
 return out
}
$('#stop').onclick=()=>{cancel=true}
$('#run').onclick=action(async()=>{
 cancel=false;$('#stop').hidden=false
 const controls=['#line','#videoFile','#reset','#fps','#csv'].map($)
 controls.forEach(el=>el.disabled=true)
 try{
  if(!session){notice('YOLOv10n yuklanmoqda…');ort=await import('./ort.wasm.min.mjs');ort.env.wasm.numThreads=1;ort.env.wasm.wasmPaths=new URL('./',location.href).href;session=await ort.InferenceSession.create('./yolo.onnx',{executionProviders:['wasm']})}
  const fps=+$('#fps').value,N=Math.min(240,Math.ceil(video.duration*fps)),tracks=new Map()
  resetAudit()
  events=[];history=[];results()
  for(let f=0;f<N&&!cancel;f++){
   if(video.currentTime!==f/fps){const wait=ready('seeked');video.currentTime=f/fps;await wait}
   const boxes=await detect(),seen=new Set()
   for(const box of boxes){
    const [l,t,r,b,kind]=box,x=(l+r)/2,y=(t+b)/2,side=Math.abs(y-lineY())<3?0:Math.sign(y-lineY())
    let best=Math.max(24,Math.hypot(r-l,b-t)*.95),id
    for(const [k,v] of tracks){
     if(v.kind!==kind||f-v.f>3||seen.has(k))continue
     let d=Math.hypot(v.x+v.dx*(f-v.f)-x,v.y+v.dy*(f-v.f)-y)
     if(d<best){best=d;id=k}
    }
    id??=tracks.size+1;seen.add(id)
    const v=tracks.get(id)
    const hit=v&&v.hits>=2&&v.side*side<0&&!v.done
    if(hit)events.push({frame:f,kind,track:id,direction:side>0?'down':'up'})
    tracks.set(id,{x,y,kind,f,done:!!hit||v?.done,hits:(v?.hits||0)+1,side:side||v?.side||0,dx:v?(x-v.x)/(f-v.f):0,dy:v?(y-v.y)/(f-v.f):0});box.push(id)
   }
   history.push(boxes.length);draw(boxes,f);counts();notice('Tahlil · '+(f+1)+' / '+N+' kadr')
  }
  results();notice((cancel?'To‘xtatildi · ':'Tayyor · ')+history.length+' kadr tekshirildi.')
 }finally{controls.forEach(el=>el.disabled=false);$('#stop').hidden=true}
})
$('#csv').onclick=()=>save('traffic.csv',['frame,track,kind,direction',...events.map(e=>[e.frame+1,e.track,e.kind,e.direction].join(','))].join('\n'))
demo()
