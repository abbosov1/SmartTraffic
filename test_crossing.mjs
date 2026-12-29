import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {crossing,replay,associate} from './webapp/crossing.mjs'
const events=distances=>{
  let state
  return distances.map(d=>(state=crossing(state,d)).direction).filter(Boolean)
}
test('Early crossing is confirmed once on the third detection',()=>{
  assert.deepEqual(events([-6,6,8,12,-9]),['down'])
  assert.deepEqual(events([7,-8,-10]),['up'])
})
test('Short tracks, jitter and an early reversal produce no count',()=>{
  assert.deepEqual(events([-5,5]),[])
  assert.deepEqual(events([-6,7,-7]),[])
  assert.deepEqual(events([-6,3,-2,0,3]),[])
})
test('Frozen 210-frame trace',()=>{
  const trace=JSON.parse(readFileSync(new URL('./webapp/trace.json',import.meta.url)))
  const {events,history}=replay(trace,.56)
  assert.equal(history.length,210)
  assert.equal(new Set(events.map(x=>x.track)).size,events.length)
  assert.equal(events.length,7)
  assert.equal(events.filter(x=>x.direction==='up').length,2)
  assert.deepEqual(events.map(({frame,direction})=>[frame,direction]),[[5,'down'],[10,'up'],[11,'down'],[11,'down'],[41,'up'],[104,'down'],[173,'down']])
})

test('A one-detection spike or separated opposite points cannot count',()=>{
  assert.deepEqual(events([-8,-9,6,-8]),[])
  assert.deepEqual(events([-8,-9,6,0,8]),[])
  assert.deepEqual(events([-8,-9,6,9]),['down'])
  assert.deepEqual(events([8,9,-6,-9]),['up'])
  assert.deepEqual(events([-8,-9,6,9,-8,-9,8,9]),['down'])
})

test('A missed sampled frame restarts confirmation while preserving origin and emitted lock',()=>{
  const detect=(points)=>{
    let state
    const result=[]
    for(const [frame,d] of points.entries()){
      if(d===null) continue
      state=crossing(state,d,frame)
      if(state.direction) result.push([frame,state.direction])
    }
    return result
  }
  assert.deepEqual(detect([-8,-9,6,null,9]),[])
  assert.deepEqual(detect([-8,-9,6,null,9,12]),[[5,'down']])
  assert.deepEqual(detect([8,9,-6,null,-9,-12]),[[5,'up']])
  assert.deepEqual(detect([-8,-9,6,null,9,null,12]),[])
  assert.deepEqual(detect([-8,-9,6,9,null,-8,-9,8,9]),[[3,'down']])
  let state=crossing(undefined,-8,0)
  state=crossing(state,6,1)
  state=crossing(state,9,3)
  assert.equal(state.opposite,1)
  assert.equal(state.origin,-1)
  assert.equal(state.done,false)
  state=crossing(state,10,4)
  assert.equal(state.done,true)
  state=crossing(state,-8,6)
  assert.equal(state.done,true)
})

const detection=(x,kind='car')=>[x-10,88,x+10,112,kind]
const motion=(x,f=0,kind='car')=>({x,y:100,dx:0,dy:0,f,kind})
test('association resolves distance ties deterministically, regardless of box or track order',()=>{
 const left=detection(80),right=detection(120)
 const tracks=new Map([[2,motion(100)],[1,motion(100)]])
 for(const boxes of [[left,right],[right,left]]){
  const {ordered,matched}=associate(boxes,tracks,1)
  assert.deepEqual(ordered,[left,right])
  assert.equal(matched.get(left),1)
  assert.equal(matched.get(right),2)
 }
})
test('association preserves label, strict predicted-distance gate and three-frame expiry',()=>{
 const a=detection(100),b=detection(100,'bus')
 const tracks=new Map([[1,motion(100,0,'car')],[2,motion(100,1,'bus')]])
 assert.equal(associate([a,b],tracks,3).matched.get(a),1)
 assert.equal(associate([a,b],tracks,3).matched.get(b),2)
 assert.equal(associate([a,b],tracks,4).matched.has(a),false)
 assert.equal(associate([a,b],tracks,4).matched.get(b),2)
 const far=detection(140)
 assert.equal(associate([far],tracks,1).matched.has(far),false)
 const moving=new Map([[1,{...motion(100),dx:20}]])
 assert.equal(associate([far],moving,2).matched.get(far),1)
})

// Exact original nearest-pair reference from source 6ccc27d1504ae69f8f32cde07081ee5048d303f1.
function greedyReference(boxes, tracks, frame){
 const ordered=[...boxes].sort((a,b)=>{
  for(let i=0;i<4;i++){const delta=a[i]-b[i];if(delta)return delta}
  return a[4]<b[4]?-1:a[4]>b[4]?1:0
 })
 const pairs=[]
 for(let j=0;j<ordered.length;j++){
  const [l,t,r,b,kind]=ordered[j],x=(l+r)/2,y=(t+b)/2
  const gate=Math.max(24,Math.hypot(r-l,b-t)*.95)
  for(const [id,v] of tracks){
   if(v.kind!==kind||frame-v.f>3)continue
   const distance=Math.hypot(v.x+v.dx*(frame-v.f)-x,v.y+v.dy*(frame-v.f)-y)
   if(distance<gate)pairs.push({j,id,distance})
  }
 }
 pairs.sort((a,b)=>a.distance-b.distance||a.id-b.id||a.j-b.j)
 const claimed=new Set(),matched=new Map()
 for(const {j,id} of pairs){
  if(claimed.has(id)||matched.has(ordered[j]))continue
  claimed.add(id);matched.set(ordered[j],id)
 }
 return {ordered,matched}
}

function tracked(points, matcher=associate, reverse=false){
 const tracks=new Map(),events=[]
 for(let f=0;f<points.length;f++){
  const boxes=points[f].map(([x,y,kind='car'])=>[x-5,y-5,x+5,y+5,kind])
  if(reverse)boxes.reverse()
  const {ordered,matched}=matcher(boxes,tracks,f)
  for(const box of ordered){
   const [l,t,r,b,kind]=box,x=(l+r)/2,y=(t+b)/2
   const id=matched.get(box)??tracks.size+1,v=tracks.get(id)
   const state=crossing(v,y,f)
   if(state.direction)events.push([f,id,state.direction])
   tracks.set(id,{x,y,kind,f,...state,dx:v?(x-v.x)/(f-v.f):0,dy:v?(y-v.y)/(f-v.f):0})
  }
 }
 return events
}
const snapshot=result=>result.ordered.map(b=>[b,result.matched.get(b)??null])
test('one-displacement repair recovers both crossings in the original four-frame fixture',()=>{
 const frames=[[[0,-8],[20,-8]],[[0,-8],[20,-8]],[[-14,8],[8,8]],[[-28,24],[-4,24]]]
 for(const rev of [false,true]){
  assert.deepEqual(tracked(frames,greedyReference,rev),[])
  assert.deepEqual(tracked(frames,associate,rev),[[3,1,'down'],[3,2,'down']])
 }
})
test('normal single, parallel, opposite, genuinely unmatched and gap controls remain exact',()=>{
 for(const frames of [
  [[[0,-8]],[[0,-8]],[[0,8]],[[0,24]]],
  [[[0,-8],[12,-8]],[[0,-8],[12,-8]],[[0,8],[12,8]],[[0,24],[12,24]]],
  [[[0,-8],[60,8]],[[0,-8],[60,8]],[[0,8],[60,-8]],[[0,24],[60,-24]]],
  [[[0,-8]],[[0,-8]],[[60,8]],[[60,24]]],
  [[[0,-8]],[[0,-8]],[[0,8]],[],[[0,24]]]
 ])for(const rev of [false,true])assert.deepEqual(tracked(frames,associate,rev),tracked(frames,greedyReference,rev))
})
test('1000 seeded mixed class, motion, expiry graphs never lose a match and are deterministic',()=>{
 let seed=20261229,random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32)
 let gains=0,delta=0,same=0
 for(let i=0;i<1000;i++){
  const n=1+i%20,m=1+(i*7)%23
  const boxes=Array.from({length:n},()=>{const x=(random()-.5)*100,y=(random()-.5)*100;return[x-5,y-5,x+5,y+5,random()<.2?'bus':'car']})
  const tracks=new Map(Array.from({length:m},(_,j)=>[j+1,{x:(random()-.5)*100,y:(random()-.5)*100,dx:(random()-.5)*4,dy:(random()-.5)*4,f:Math.floor(random()*4),kind:random()<.2?'bus':'car'}]))
  const old=greedyReference(boxes,tracks,4),res=associate(boxes,tracks,4)
  assert.ok(res.matched.size>=old.matched.size)
  assert.deepEqual(snapshot(res),snapshot(associate([...boxes].reverse(),new Map([...tracks].reverse()),4)))
  assert.equal(new Set(res.matched.values()).size,res.matched.size)
  for(const [box,id] of res.matched){
   const tr=tracks.get(id);assert.equal(tr.kind,box[4]);assert.ok(4-tr.f<=3)
   assert.ok(Math.hypot(tr.x+tr.dx*(4-tr.f)-(box[0]+box[2])/2,tr.y+tr.dy*(4-tr.f)-(box[1]+box[3])/2)<24)
  }
  if(res.matched.size>old.matched.size){gains++;delta+=res.matched.size-old.matched.size}
  else{same++;assert.deepEqual(snapshot(res),snapshot(old))}
 }
 assert.deepEqual([gains,delta,same],[150,168,850])
})
test('two-hop chain is deliberately not repaired; dense disconnected fallback is exact greedy',()=>{
 const box=x=>[x-5,95,x+5,105,'car'],track=x=>({x,y:100,dx:0,dy:0,f:0,kind:'car'})
 const chain=[box(80),box(110),box(140)],tracks=new Map([[1,track(100)],[2,track(130)],[3,track(160)]])
 // A feasible 3-pair assignment exists, but requires two displacements.
 const old=greedyReference(chain,tracks,1),repaired=associate(chain,tracks,1)
 assert.equal(old.matched.size,2);assert.deepEqual(snapshot(repaired),snapshot(old))
 const small=[box(86),box(108)],smallTracks=new Map([[1,track(100)],[2,track(120)]])
 assert.equal(greedyReference(small,smallTracks,1).matched.size,1)
 assert.equal(associate(small,smallTracks,1).matched.size,2)
 // Same repairable component plus 65x65 independent dense edges >4096.
 const crowded=small.concat(Array.from({length:65},()=>box(1000)))
 const crowdedTracks=new Map([...smallTracks,...Array.from({length:65},(_,i)=>[i+3,track(1000)])])
 assert.deepEqual(snapshot(associate(crowded,crowdedTracks,1)),snapshot(greedyReference(crowded,crowdedTracks,1)))
})
test('dense and Hall-deficient stress stay exact greedy, report timing without flaky absolute CI limit',()=>{
 for(const mode of ['spread','tie','random','near','hallDense','hallSmall','emptySparse']){
  let seed=9,rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32)
  const n=mode==='hallDense'?900:mode==='hallSmall'?64:300,m=mode==='hallDense'?300:mode==='hallSmall'?32:900
  const boxes=Array.from({length:n},(_,i)=>{
   const x=mode==='spread'?i%30:mode==='random'?rand()*20:mode==='near'?rand()*.01:mode==='emptySparse'?10000+i*100:0
   const y=mode==='random'?rand()*20:mode==='near'?rand()*.01:0
   return [x-5,y-5,x+5,y+5,'car']
  })
  const tracks=new Map(Array.from({length:m},(_,i)=>[i+1,{
   x:['tie','hallDense','hallSmall','emptySparse'].includes(mode)?0:mode==='spread'?i%30:rand()*20,
   y:['tie','spread','hallDense','hallSmall','emptySparse'].includes(mode)?0:rand()*20,
   dx:0,dy:0,f:i%3,kind:'car'}]))
  const start=performance.now(),old=greedyReference(boxes,tracks,3),mid=performance.now(),now=associate(boxes,tracks,3),end=performance.now()
  assert.deepEqual(snapshot(now),snapshot(old),mode)
  console.log('association stress',mode,JSON.stringify({detections:n,tracks:m,matches:now.matched.size,greedy_ms:Math.round(mid-start),candidate_ms:Math.round(end-mid)}))
 }
})
