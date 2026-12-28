import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {crossing,replay} from './webapp/crossing.mjs'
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

import {associate} from './webapp/association.mjs'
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
