// A track must survive three detections. Require two consecutive opposite-side observations before counting.
// Return the frame of confirmation, ignoring jitter inside the neutral band.
export function crossing(previous, distance) {
  const side = Math.abs(distance) <= 3 ? 0 : Math.sign(distance)
  const hits = (previous?.hits ?? 0) + 1
  const origin = previous?.origin || side
  const opposite = origin * side === -1 ? (previous?.opposite ?? 0) + 1 : 0
  const crossed = !previous?.done && hits >= 3 && opposite >= 2
  return {hits, origin, opposite, done: crossed || Boolean(previous?.done),
    direction: crossed ? (side > 0 ? 'down' : 'up') : null}
}

export function replay(sample, line) {
  const tracks=new Map(), events=[]
  const history=sample.frames.map((boxes,frame)=>{
    for (const [,top,,bottom,kind,track] of boxes) {
      const state=crossing(tracks.get(track),(top+bottom)/2 - line*sample.h)
      if (state.direction) events.push({frame,kind,track,direction:state.direction})
      tracks.set(track,state)
    }
    return boxes.length
  })
  return {events, history}
}
