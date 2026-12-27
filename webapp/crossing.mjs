// A track must survive three detections. Require two consecutive sampled-frame opposite-side observations before counting.
// Return the frame of confirmation, ignoring jitter inside the neutral band.
export function crossing(previous, distance, frame = (previous?.frame ?? -1) + 1) {
  const side = Math.abs(distance) <= 3 ? 0 : Math.sign(distance)
  const hits = (previous?.hits ?? 0) + 1
  const origin = previous?.origin || side
  // A missing sampled frame invalidates the pending second hit; keep the origin and done lock.
  const consecutive = previous && frame === previous.frame + 1
  const opposite = origin * side === -1 ? (consecutive ? previous.opposite : 0) + 1 : 0
  const crossed = !previous?.done && hits >= 3 && opposite >= 2
  return {frame, hits, origin, opposite, done: crossed || Boolean(previous?.done),
    direction: crossed ? (side > 0 ? 'down' : 'up') : null}
}

export function replay(sample, line) {
  const tracks=new Map(), events=[]
  const history=sample.frames.map((boxes,frame)=>{
    for (const [,top,,bottom,kind,track] of boxes) {
      const state=crossing(tracks.get(track),(top+bottom)/2 - line*sample.h, frame)
      if (state.direction) events.push({frame,kind,track,direction:state.direction})
      tracks.set(track,state)
    }
    return boxes.length
  })
  return {events, history}
}
