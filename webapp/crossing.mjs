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

// Deterministic nearest-pair association. Consider all eligible pairs before
// claiming a track; detector output order must not decide which vehicle wins.
export function associate(boxes, tracks, frame){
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
 // Greedy is already optimal in count if every detection has a track.
 // On small gated graphs, try a bounded single-displacement repair:
 // an unmatched detection may take an occupied eligible track only if its
 // current owner can move to a currently free eligible track. Each success
 // adds exactly one match; no previously matched detection is left unassigned,
 // and no change is attempted on dense graphs. This is not a global assignment optimizer.
 const MAX_REPAIR_EDGES=4096, MAX_REPAIR_CHECKS=8192
 if(matched.size===ordered.length||!pairs.length||pairs.length>MAX_REPAIR_EDGES)return {ordered,matched}
 const byDetection=new Map(),owner=new Map()
 for(const p of pairs){
  if(!byDetection.has(p.j))byDetection.set(p.j,[])
  byDetection.get(p.j).push(p)
  if(matched.get(ordered[p.j])===p.id)owner.set(p.id,p.j)
 }
 let checks=0
 repair:for(const j of [...byDetection.keys()].sort((a,b)=>a-b)){
  if(matched.has(ordered[j]))continue
  for(const p of byDetection.get(j)){
   if(++checks>MAX_REPAIR_CHECKS)break repair
   const k=owner.get(p.id)
   if(k===undefined)continue
   // Pairs are in the original nearest-distance/track-ID order.
   for(const alt of byDetection.get(k)){
    if(++checks>MAX_REPAIR_CHECKS)break repair
    if(owner.has(alt.id))continue
    matched.set(ordered[k],alt.id);owner.set(alt.id,k)
    matched.set(ordered[j],p.id);owner.set(p.id,j)
    continue repair
   }
  }
 }
 return {ordered,matched}
}
