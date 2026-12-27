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
})

test('A one-detection spike or separated opposite points cannot count',()=>{
  assert.deepEqual(events([-8,-9,6,-8]),[])
  assert.deepEqual(events([-8,-9,6,0,8]),[])
  assert.deepEqual(events([-8,-9,6,9]),['down'])
  assert.deepEqual(events([8,9,-6,-9]),['up'])
  assert.deepEqual(events([-8,-9,6,9,-8,-9,8,9]),['down'])
})
