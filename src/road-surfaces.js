/**
 * Collision topology for the map-coverage branch. Water is open space: a bridge
 * tag is metadata, never a substitute for a proven and rendered deck surface.
 */
const EPS=1e-7;
const fin=Number.isFinite;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const edgeX=(e,z)=>e.x+(z-e.z)*e.m;
const n3=q=>Array.isArray(q)&&q.length===3&&q.every(fin);
const mm=v=>Math.round(v*1e6)*1e-6;
const cell=28;
const key=(x,z)=>Math.floor(x/cell)+':'+Math.floor(z/cell);
function ring(p) {
  if(!Array.isArray(p))return [];
  const q=p.filter(q=>Array.isArray(q)&&q.length>=2&&fin(q[0])&&fin(q[1]))
    .filter((v,i,a)=>i===0||Math.hypot(v[0]-a[i-1][0],v[1]-a[i-1][1])>EPS);
  if(q.length>1&&Math.hypot(q[0][0]-q.at(-1)[0],q[0][1]-q.at(-1)[1])<EPS)q.pop();
  return q;
}
function extent(p) {
  const a=[Infinity,Infinity,-Infinity,-Infinity];
  for(const [x,z] of p){a[0]=Math.min(a[0],x);a[1]=Math.min(a[1],z);a[2]=Math.max(a[2],x);a[3]=Math.max(a[3],z)}
  return a;
}
function inside(p,x,z) {
  let wet=false;
  for(let i=0,j=p.length-1;i<p.length;j=i++){
    const a=p[i],b=p[j];
    if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])wet=!wet;
  }
  return wet;
}
function makeBuilder() {
  const a=[],i=[],vtx=new Map(),seen=new Set();
  function vertex(v) {
    const p=v.map(mm),k=p.join(':');
    if(!vtx.has(k)){vtx.set(k,a.length/3);a.push(...p)}
    return vtx.get(k);
  }
  function triangle(a,b,c) {
    // xz signed area negated = world +Y normal. Keep rendered plane position.
    const up=(b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]);
    if(Math.abs(up)<EPS)return false;
    const t=(up>0?[a,b,c]:[a,c,b]).map(vertex);
    if(new Set(t).size<3)return false;
    const k=[...t].sort((u,v)=>u-v).join(':');
    if(seen.has(k))return false;
    seen.add(k);i.push(...t);
    return true;
  }
  function data(){return {vertices:Float32Array.from(a),indices:Uint32Array.from(i)}}
  return {triangle,data};
}

export function buildRoadSurfaces(map,quadInput=[]) {
  const b=map?.bounds;
  const fallback={minX:-4096,minZ:-4096,maxX:4096,maxZ:4096};
  const valid=b&&[b.minX,b.minZ,b.maxX,b.maxZ].every(fin)&&b.minX<b.maxX&&b.minZ<b.maxZ;
  const bounds=valid?b:fallback;
  const x0=bounds.minX-4,x1=bounds.maxX+4,z0=bounds.minZ-4,z1=bounds.maxZ+4;
  const water=(map?.water??[]).map(p=>({p:ring(p.points),holes:(p.holes??[]).map(h=>ring(h.points??h)).filter(q=>q.length>=3)}))
    .filter(q=>q.p.length>=3).map(q=>({...q,bb:extent(q.p)}));
  const wet=(x,z)=>water.some(q=>x>=q.bb[0]&&x<=q.bb[2]&&z>=q.bb[1]&&z<=q.bb[3]&&
    inside(q.p,x,z)&&!q.holes.some(h=>inside(h,x,z)));
  const coverage=(map?.coveragePolygons??[]).map(ring);
  if(coverage.some(p=>p.length<3))throw Error('Malformed playable coverage polygon.');
  const patches=coverage.map(p=>({p,bb:extent(p)}));
  const covered=(x,z)=>!patches.length||patches.some(q=>x>=q.bb[0]&&x<=q.bb[2]&&z>=q.bb[1]&&z<=q.bb[3]&&inside(q.p,x,z));
  const inBounds=(x,z)=>x>=x0-EPS&&x<=x1+EPS&&z>=z0-EPS&&z<=z1+EPS&&covered(x,z);

  // Sweep z slabs through the exact shoreline edges. Every retained strip is
  // between two straight boundaries and classified by a midpoint; include
  // boundary and cross-ring intersections so ordering cannot flip in a slab.
  const zs=[z0,z1],edges=[{x:x0,z:z0,m:0,low:z0,high:z1},{x:x1,z:z0,m:0,low:z0,high:z1}];
  for(const r of [...water.flatMap(q=>[q.p,...q.holes]),...coverage])for(let i=0;i<r.length;i++){
    const a=r[i],b=r[(i+1)%r.length],low=Math.min(a[1],b[1]),high=Math.max(a[1],b[1]);
    if(a[1]>z0&&a[1]<z1)zs.push(a[1]);
    if(high-low<=EPS||low>=z1||high<=z0)continue;
    edges.push({x:a[0],z:a[1],m:(b[0]-a[0])/(b[1]-a[1]),low:Math.max(z0,low),high:Math.min(z1,high)});
  }
  for(let j=1;j<edges.length;j++)for(let i=0;i<j;i++){
    const a=edges[i],b=edges[j],lo=Math.max(a.low,b.low),hi=Math.min(a.high,b.high),s=a.m-b.m;
    if(hi-lo<=EPS||Math.abs(s)<EPS)continue;
    const z=lo+(edgeX(b,lo)-edgeX(a,lo))/s;
    if(z>lo+EPS&&z<hi-EPS){const x=edgeX(a,z);if(x>=x0-EPS&&x<=x1+EPS)zs.push(z)}
  }
  zs.sort((u,v)=>u-v);
  const cuts=zs.filter((z,i)=>i===0||z-zs[i-1]>EPS),land=makeBuilder();
  for(let i=1;i<cuts.length;i++){
    const za=cuts[i-1],zb=cuts[i],zm=(za+zb)*.5;
    const active=edges.filter(e=>zm>e.low&&zm<e.high)
      .map(e=>({e,x:edgeX(e,zm)}))
      .filter(({x})=>x>=x0-EPS&&x<=x1+EPS).sort((a,b)=>a.x-b.x);
    for(let j=1;j<active.length;j++){
      const l=active[j-1],r=active[j];
      const mid=(l.x+r.x)*.5;
      if(r.x-l.x<=EPS||!covered(mid,zm)||wet(mid,zm))continue;
      const p=[clamp(edgeX(l.e,za),x0,x1),0,za],q=[clamp(edgeX(l.e,zb),x0,x1),0,zb];
      const s=[clamp(edgeX(r.e,zb),x0,x1),0,zb],t=[clamp(edgeX(r.e,za),x0,x1),0,za];
      land.triangle(p,q,s);land.triangle(p,s,t);
    }
  }
  const deck=makeBuilder(),deckGrid=new Map();
  let deckCount=0;
  for(const q of quadInput??[]){
    const corners=[q?.a,q?.b,q?.c,q?.d];
    if(!corners.every(n3))throw Error('Invalid bridge deck quad; expected finite world-space metres.');
    const [a,b,c,d]=corners;
    for(const tri of [[a,b,c],[a,c,d]]) {
      if(!deck.triangle(...tri))continue;
      deckCount++;
      const bounds=extent(tri.map(t=>[t[0],t[2]])),entry={tri,roadId:q.roadId??null};
      for(let z=Math.floor(bounds[1]/cell);z<=Math.floor(bounds[3]/cell);z++)
        for(let x=Math.floor(bounds[0]/cell);x<=Math.floor(bounds[2]/cell);x++){
          const k=x+':'+z;
          if(!deckGrid.has(k))deckGrid.set(k,[]);
          deckGrid.get(k).push(entry);
        }
    }
  }
  function deckAt(x,z,{minY=-Infinity,maxY=Infinity,roadId=null,targetY=null}={}) {
    let hit=null;
    for(const item of (deckGrid.get(key(x,z))??[])){
      if(roadId!==null&&String(roadId)!==String(item.roadId))continue;
      const [a,b,c]=item.tri,ax=b[0]-a[0],az=b[2]-a[2],bx=c[0]-a[0],bz=c[2]-a[2],dx=x-a[0],dz=z-a[2];
      const det=ax*bz-bx*az;
      const u=(dx*bz-bx*dz)/det,v=(ax*dz-dx*az)/det;
      if(u<-EPS||v<-EPS||u+v>1+EPS)continue;
      const y=a[1]+(b[1]-a[1])*u+(c[1]-a[1])*v;
      if(y>=minY&&y<=maxY&&(!hit||(targetY===null?y>hit.y:Math.abs(y-targetY)<Math.abs(hit.y-targetY))))
        hit={y,roadId:item.roadId};
    }
    return hit;
  }
  return {land:land.data(),deck:deck.data(),wet,deckAt,inBounds,deckCount,
    // The nominated surface must exist. Plain OSM tags never make a deck.
    spawnSurface(origin) {
      if(!inBounds(origin.x,origin.z))throw Error('Spawn outside the supported driving district.');
      const requested=fin(origin.y)?origin.y:null;
      const inWater=wet(origin.x,origin.z);
      if(origin.roadId!=null||requested!==null&&Math.abs(requested)>.10||inWater){
        const hit=deckAt(origin.x,origin.z,{roadId:origin.roadId??null,
          minY:requested===null?-Infinity:requested-.45,maxY:requested===null?Infinity:requested+.45,targetY:requested});
        if(hit)return {...hit,kind:'deck'};
        if(inWater||origin.roadId!=null||requested!==null&&requested>.10)throw Error('Spawn over water or above street level needs a verified bridge deck.');
      }
      return {y:0,kind:'land',roadId:null};
    }
  };
}

