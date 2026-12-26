// A track must survive three detections. Remember its first side until then.
// Return the frame of confirmation, ignoring jitter inside the neutral band.
export function crossing(previous, distance) {
  const side = Math.abs(distance) <= 3 ? 0 : Math.sign(distance)
  const hits = (previous?.hits ?? 0) + 1
  const origin = previous?.origin || side
  const crossed = !previous?.done && hits >= 3 && origin * side === -1
  return {hits, origin, done: crossed || Boolean(previous?.done),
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
