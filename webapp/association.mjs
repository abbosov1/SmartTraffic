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
 return {ordered,matched}
}
