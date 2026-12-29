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
test('crowded four-frame fixture preserves both feasible tracks and crossings',()=>{
 const frames=[[[0,-8],[20,-8]],[[0,-8],[20,-8]],[[-14,8],[8,8]],[[-28,24],[-4,24]]]
 for(const rev of [false,true])assert.deepEqual(tracked(frames,associate,rev),[[3,1,'down'],[3,2,'down']])
})
test('single, parallel, opposite and genuinely unmatched controls',()=>{
 for(const rev of [false,true]){
  assert.deepEqual(tracked([[[0,-8]],[[0,-8]],[[0,8]],[[0,24]]],associate,rev),[[3,1,'down']])
  assert.deepEqual(tracked([[[0,-8],[12,-8]],[[0,-8],[12,-8]],[[0,8],[12,8]],[[0,24],[12,24]]],associate,rev),[[3,1,'down'],[3,2,'down']])
  assert.deepEqual(tracked([[[0,-8],[60,8]],[[0,-8],[60,8]],[[0,8],[60,-8]],[[0,24],[60,-24]]],associate,rev),[[3,1,'down'],[3,2,'up']])
  assert.deepEqual(tracked([[[0,-8]],[[0,-8]],[[60,8]],[[60,24]]],associate,rev),[])
  assert.deepEqual(tracked([[[0,-8]],[[0,-8]],[[0,8]],[],[[0,24]]],associate,rev),[])
 }
})
test('gated matching agrees with exhaustive cardinality and minimum distance on small seeded graphs',()=>{
 let seed=1983
 const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)%81)-40
 for(let iteration=0;iteration<200;iteration++){
  const tracks=new Map(Array.from({length:1+iteration%5},(_,i)=>[i+1,{x:rand(),y:rand(),dx:0,dy:0,f:0,kind:'car'}]))
  const boxes=Array.from({length:1+Math.floor(iteration/5)%5},()=>{const x=rand(),y=rand();return [x-5,y-5,x+5,y+5,'car']})
  const distance=(box,t)=>Math.hypot((box[0]+box[2])/2-t.x,(box[1]+box[3])/2-t.y)
  let bestN=-1,bestD=Infinity
  function visit(i,used,n,d){
   if(i===boxes.length){if(n>bestN||n===bestN&&d<bestD){bestN=n;bestD=d}return}
   visit(i+1,used,n,d)
   for(const [id,t] of tracks){const dd=distance(boxes[i],t);if(dd>=24||used.has(id))continue;used.add(id);visit(i+1,used,n+1,d+dd);used.delete(id)}
  }
  visit(0,new Set(),0,0)
  for(const order of [boxes,[...boxes].reverse()]){
   const {matched}=associate(order,tracks,1)
   assert.equal(matched.size,bestN)
   assert.ok(Math.abs([...matched].reduce((s,[box,id])=>s+distance(box,tracks.get(id)),0)-bestD)<1e-7)
   assert.equal(new Set(matched.values()).size,matched.size)
   assert.deepEqual([...matched].map(([box,id])=>[box,id]).sort((a,b)=>a[1]-b[1]),[...associate(boxes,new Map([...tracks].reverse()),1).matched].map(([box,id])=>[box,id]).sort((a,b)=>a[1]-b[1]))
  }
 }
})
