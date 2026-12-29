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

// Rectangular minimum-cost assignment (rows <= columns). Iteration order
// breaks exact ties reproducibly; dummy columns represent unmatched boxes.
function assign(cost) {
 const n=cost.length,m=cost[0].length
 const u=new Float64Array(n+1),v=new Float64Array(m+1)
 const p=new Int32Array(m+1),way=new Int32Array(m+1)
 for(let i=1;i<=n;i++){
  p[0]=i
  let j0=0
  const min=new Float64Array(m+1).fill(Infinity),used=new Uint8Array(m+1)
  do{
   used[j0]=1
   const i0=p[j0]
   let delta=Infinity,j1=0
   for(let j=1;j<=m;j++){
    if(used[j])continue
    const cur=cost[i0-1][j-1]-u[i0]-v[j]
    if(cur<min[j]){min[j]=cur;way[j]=j0}
    if(min[j]<delta){delta=min[j];j1=j}
   }
   for(let j=0;j<=m;j++){
    if(used[j]){u[p[j]]+=delta;v[j]-=delta}
    else min[j]-=delta
   }
   j0=j1
  }while(p[j0]!==0)
  do{
   const j1=way[j0];p[j0]=p[j1];j0=j1
  }while(j0!==0)
 }
 return p
}

// Maximize eligible matches before minimizing total predicted distance.
// Solve independently per connected component of the gated same-class graph.
export function associate(boxes, tracks, frame){
 const ordered=[...boxes].sort((a,b)=>{
  for(let i=0;i<4;i++){const delta=a[i]-b[i];if(delta)return delta}
  return a[4]<b[4]?-1:a[4]>b[4]?1:0
 })
 const edges=ordered.map(()=>new Map()),reverse=new Map()
 for(let j=0;j<ordered.length;j++){
  const [l,t,r,b,kind]=ordered[j],x=(l+r)/2,y=(t+b)/2
  const gate=Math.max(24,Math.hypot(r-l,b-t)*.95)
  for(const [id,w] of tracks){
   if(w.kind!==kind||frame-w.f>3)continue
   const d=Math.hypot(w.x+w.dx*(frame-w.f)-x,w.y+w.dy*(frame-w.f)-y)
   if(d<gate){
    edges[j].set(id,d)
    if(!reverse.has(id))reverse.set(id,[])
    reverse.get(id).push(j)
   }
  }
 }
 const seen=new Set(),matched=new Map()
 for(let j=0;j<ordered.length;j++){
  if(seen.has(j)||!edges[j].size)continue
  const rows=[j],ids=new Set()
  seen.add(j)
  let maxDistance=0
  for(let k=0;k<rows.length;k++){
   for(const [id,d] of edges[rows[k]]){
    maxDistance=Math.max(maxDistance,d)
    if(ids.has(id))continue
    ids.add(id)
    for(const row of reverse.get(id))
     if(!seen.has(row)){seen.add(row);rows.push(row)}
   }
  }
  rows.sort((a,b)=>a-b)
  const cols=[...ids].sort((a,b)=>a-b)
  // One additional match always beats any possible total-distance saving.
  // A forbidden edge costs more than an always-available dummy column.
  const penalty=(rows.length+1)*(maxDistance+1)
  const cost=rows.map(row=>[
   ...cols.map(id=>edges[row].get(id)??2*penalty),
   ...Array(rows.length).fill(penalty)
  ])
  const p=assign(cost)
  for(let k=1;k<=cols.length;k++){
   if(!p[k])continue
   const row=rows[p[k]-1],id=cols[k-1]
   if(edges[row].has(id))matched.set(ordered[row],id)
  }
 }
 return {ordered,matched}
}
