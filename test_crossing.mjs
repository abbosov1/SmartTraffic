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
