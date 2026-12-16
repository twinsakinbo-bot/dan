// Procedurally dressed Downtown Miami urban slice.
// No downloaded models, photographs, satellite imagery or baked real façades.
// Geometry uses map footprints in metres; Three.js X east, Z south, Y up.
import * as T from 'three';
const GR= -0.038, ROAD=.003, SIDE=.047, WATER=-.022, CS=224;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const clamp01=x=>clamp(x,0,1);
const lerp=(a,b,t)=>a+(b-a)*t;
const hypot=Math.hypot;
const length=(a,b)=>hypot(b[0]-a[0],b[1]-a[1]);
const mix2=(a,b,t)=>[lerp(a[0],b[0],t),lerp(a[1],b[1],t)];
const area=p=>p.reduce((s,a,i)=>{const b=p[(i+1)%p.length];return s+a[0]*b[1]-a[1]*b[0];},0)*.5;
function clean(p){
  if(!Array.isArray(p))return [];
  const r=[];
  for(const q of p){
    if(!Array.isArray(q)||!Number.isFinite(q[0])||!Number.isFinite(q[1]))continue;
    if(r.length&&length(q,r.at(-1))<.01)continue;
    r.push([q[0],q[1]]);
  }
  return r;
}
const polygon=p=>{const r=clean(p);if(r.length>2&&length(r[0],r.at(-1))<.02)r.pop();return area(r)<0?r.reverse():r;};
function touches2(a,b,c,d){
  const f=(p,q,r)=>(q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]);
  const u=f(a,b,c),v=f(a,b,d),w=f(c,d,a),x=f(c,d,b);
  const e=1e-10;
  return u*v<=e&&w*x<=e&&a[0]>=Math.min(c[0],d[0])-e&&a[0]<=Math.max(c[0],d[0])+e&&
    a[1]>=Math.min(c[1],d[1])-e&&a[1]<=Math.max(c[1],d[1])+e&&(Math.abs(u)+Math.abs(v)+Math.abs(w)+Math.abs(x)<e)||
    u*v<-e&&w*x<-e;
}
const box2=p=>p.reduce(([x,z,X,Z],v)=>[Math.min(x,v[0]),Math.min(z,v[1]),Math.max(X,v[0]),Math.max(Z,v[1])],[Infinity,Infinity,-Infinity,-Infinity]);
const direction=(a,b)=>{const l=length(a,b);return l?[(b[0]-a[0])/l,(b[1]-a[1])/l]:[1,0];};
const offset=(p,n,t)=>[p[0]+n[0]*t,p[1]+n[1]*t];
const outline=(p,q)=>p.map((a,i)=>segment(a,p[(i+1)%p.length],q)).filter(s=>s.l>=.01);
const d2=(x,z,s)=>{
  const t=clamp01(((x-s.a[0])*s.ux+(z-s.a[1])*s.uz)/s.l),dx=x-(s.a[0]+t*s.l*s.ux),dz=z-(s.a[1]+t*s.l*s.uz);
  return dx*dx+dz*dz;
};
function segment(a,b,data={}){
  const l=length(a,b),[ux,uz]=direction(a,b);
  return{a,b,l,ux,uz,rx:-uz,rz:ux,...data};
}
const roadRise=(s,d)=>s.g0===undefined?0:lerp(s.g0,s.g1,clamp01(d/s.l));
function world(s,d,o,y){return[s.a[0]+s.ux*d+s.rx*o,y+roadRise(s,d),s.a[1]+s.uz*d+s.rz*o];}
const hash=s=>{let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return h>>>0;};
const rnd=(seed,i)=>(hash(seed+':'+i)%163811)/163811;
const cache=new Map();
function col(h,s=1){
  if(!cache.has(h)){const c=new T.Color(h);cache.set(h,[c.r,c.g,c.b]);}
  const c=cache.get(h);
  return s===1?c:c.map(v=>v*s);
}
const palette={
  stucco:[0xd7cabe,0xe0dacb,0xe2d7bf,0xcfd3c9,0xe4d7ce,0xd6c9b2,0xd4cfbd,0xdcc7bf,0xc7cccd],
  inset:[0xd2bdb2,0xdad3bb,0xadbab4,0xcfb8aa,0xc9cdbe,0xaab8bd,0xc7b9ab],
  accent:[0x39847b,0x467886,0xd08475,0xb49867,0x758a67,0x729eaa,0xb9585f,0xd1b576],
  tower:[0x426474,0x547789,0x547b7d,0x627387,0x557286,0x8e9c9f,0x638685],
  brickell:[0x5a7988,0x5a8786,0x608c9c,0x82918b,0x67899b,0x637e8b,0x506f7e],
  brickellTrim:[0xd6c9b6,0xe2dacc,0xb6bdad,0xb5b7b3,0xa0b6ba],
  teal:[0x3b5663,0x335264,0x496879,0x3b636f,0x527982,0x44687d,0x678087],
  store:[0x2a3737,0x3f4d4b,0x556767,0x465357,0x657573,0x546570,0x87938b],
  wood:[0x72634e,0x9b7e55,0x8a6650], asphalt:[0x35383c,0x3b3e42,0x53504e], sidewalk:[0xbfc2b5,0xcac4b9,0xb8b8ad],
  ground:[0x969f85,0x9da88c,0xa6a997,0x989f8a], palm:[0x417549,0x578848,0x85a85b,0x2e6451,0x6b9360,0x376547],
  ledge:[0xb8c3bc,0xa0b3b2,0xafb8be,0xc3c8c5], roof:[0xa89e8f,0x828d92,0xb5b2a5,0x9b9f9b], neon:[0xffcfc0,0x77ded4,0xf5d993]
};
const pick=(options,seed,i)=>options[Math.floor(rnd(seed,i)*options.length)];
class Grid{
  constructor(cell){this.cell=cell;this.tiles=new Map();}
  key(x,z){return Math.floor(x/this.cell)+','+Math.floor(z/this.cell);}
  insert(x,z,X,Z,v){
    for(let a=Math.floor(x/this.cell);a<=Math.floor(X/this.cell);a++)for(let b=Math.floor(z/this.cell);b<=Math.floor(Z/this.cell);b++){
      const k=a+','+b, tile=this.tiles.get(k)||[];if(!this.tiles.has(k))this.tiles.set(k,tile);tile.push(v);
    }
  }
  get(x,z){return this.tiles.get(this.key(x,z))||[];}
}
function contains(x,z,p){
  let inside=false;
  for(let i=0,j=p.length-1;i<p.length;j=i++){
    const a=p[i],b=p[j];
    if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])inside=!inside;
  }
  return inside;
}
function inPoly(x,z,b){return contains(x,z,b.p)&&!b.holes.some(h=>contains(x,z,h));}
function span(p){
  const [minX,minZ,maxX,maxZ]=box2(p);
  return{minX,minZ,maxX,maxZ,x:(minX+maxX)*.5,z:(minZ+maxZ)*.5,w:maxX-minX,d:maxZ-minZ};
}
class Batch{
  constructor(kind,key){this.kind=kind;this.key=key;this.pos=[];this.colors=[];this.idx=[];}
  add(vertices,c,faces){
    const j=this.pos.length/3;
    for(let i=0;i<vertices.length;i++){const q=vertices[i];this.pos.push(...q);this.colors.push(...(Array.isArray(c[0])?c[i]:c));}
    for(const f of faces)this.idx.push(j+f);
  }
  tri(a,b,c,cc){this.add([a,b,c],cc,[0,1,2]);}
  quad(a,b,c,d,cc){this.add([a,b,c,d],cc,[0,1,2,0,2,3]);}
  mesh(mat){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.pos,3));
    g.setAttribute('color',new T.Float32BufferAttribute(this.colors,3));
    g.setIndex(this.idx);
    g.computeVertexNormals();g.computeBoundingSphere();
    return new T.Mesh(g,mat);
  }
}
function fill(B,p,holes,y,shade){
  try{
    const points=[p,...holes].map(h=>h.map(x=>new T.Vector2(...x)));
    const index=T.ShapeUtils.triangulateShape(points[0],points.slice(1));
    const vertices=[p,...holes].flat().map(([x,z])=>[x,y,z]);
    // All flat polygon faces have a +Y normal (triangulation emits +Z as 2D).
    B.add(vertices,shade,index.flatMap(([a,b,c])=>[a,c,b]));
  }catch{/* malformed polygons cannot block all scenery */}
}
const deck=(B,a,b,c,d,y,cl)=>B.quad([a[0],y,a[1]],[d[0],y,d[1]],[c[0],y,c[1]],[b[0],y,b[1]],cl);
function ribbon(B,s,a,b,o,p,y,c){
  B.quad(world(s,a,o,y),world(s,a,p,y),world(s,b,p,y),world(s,b,o,y),c);
}
function strip(B,s,from,to,width,y,r=0,c=0xb1b1a0){ribbon(B,s,from,to,r-width/2,r+width/2,y,col(c));}
function ring(B,s,d,y,w,h,t,col1,offset=0){
  let [x,,z]=world(s,d,offset,y);
  const a=world(s,d-w,offset-h,y),b=world(s,d-w,offset+h,y),c=world(s,d+w,offset+h,y),e=world(s,d+w,offset-h,y);
  B.quad(a,b,c,e,col1);
}
function fac(B,s,x,w,y,h,c,inset=0){
  if(w<.012||h<.012)return;
  B.quad(world(s,x,inset,y),world(s,x,inset,y+h),world(s,x+w,inset,y+h),world(s,x+w,inset,y),c);
}
function cube(B,s,a,b,y,h,p,q,c){
  const d=Array.isArray(c)?c:col(c),light=d.map(x=>x*1.10),side=d.map(x=>x*.82);
  const A=world(s,a,p,y),C=world(s,b,p,y),E=world(s,b,q,y),G=world(s,a,q,y),
    U=world(s,a,p,y+h),V=world(s,b,p,y+h),W=world(s,b,q,y+h),Z=world(s,a,q,y+h);
  B.quad(A,U,V,C,d);B.quad(C,V,W,E,side);B.quad(E,W,Z,G,d);B.quad(G,Z,U,A,side);B.quad(U,Z,W,V,light);
}
const disk=(x,z,r,n=12)=>Array.from({length:n},(_,i)=>[x+r*Math.cos(i*2*Math.PI/n),z+r*Math.sin(i*2*Math.PI/n)]);
function cylinder(B,x,z,foot,h,r0,r1,c,n=8,dx=0,dz=0){
  const a=disk(x,z,r0,n),b=disk(x+dx,z+dz,r1,n);
  for(let i=0;i<n;i++){
    const j=(i+1)%n,co=col(c,.78+i/n*.26);
    B.quad([a[i][0],foot,a[i][1]],[b[i][0],foot+h,b[i][1]],[b[j][0],foot+h,b[j][1]],[a[j][0],foot,a[j][1]],co);
  }
  if(r1>.00001)fill(B,b,[],foot+h,col(c,1.16));
}
function material(kind){
  const m=new T.MeshStandardMaterial({vertexColors:true,roughness:kind==='glass'?.28:kind==='water'?.32:kind==='paint'?.70:.93,metalness:kind==='glass'?.23:kind==='water'?.12:0,side:T.FrontSide});
  if(!['road','water','land'].includes(kind))return m;
  // One analytical, view-distance attenuated detail layer. No texture requests, no animation pass.
  m.onBeforeCompile=s=>{
    s.vertexShader='varying vec3 vCityWorld;\n'+s.vertexShader.replace('#include <worldpos_vertex>','#include <worldpos_vertex>\n vCityWorld=(modelMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader=`varying vec3 vCityWorld;
float cityHash(vec2 p){return fract(sin(dot(mod(p,1307.),vec2(27.28,71.43)))*43783.117);}
float cityNoise(vec2 p){
  vec2 id=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(cityHash(id),cityHash(id+vec2(1.,0.)), f.x),mix(cityHash(id+vec2(0.,1.)), cityHash(id+vec2(1.)), f.x),f.y);
}
`+s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n'+(kind==='water'?`
 vec2 w=vCityWorld.xz;
 float nearWater=1.-smoothstep(30.,135.,distance(vCityWorld,cameraPosition));
 float waves=sin(w.x*.19+w.y*.49+sin(w.x*.17)*.6)+sin(w.x*.51-w.y*.76)*.49+sin(w.x*.78+w.y*.39)*.62;
 float ripples=smoothstep(1.15,1.75,waves)*nearWater;
 float shoal=cityNoise(w*.023);
 diffuseColor.rgb*= .89+shoal*.20;
 diffuseColor.rgb+=vec3(.040,.066,.079)*ripples*.48;
 `:kind==='road'?`
 vec2 roadLoc=vCityWorld.xz;
 float closeRoad=1.-smoothstep(13.,72.,distance(vCityWorld,cameraPosition));
 float fleck=cityNoise(roadLoc*14.)-.5;
 float wear=cityNoise(roadLoc*.2)-.5;
 diffuseColor.rgb*=1.+.21*fleck*closeRoad+.16*wear;
 `:`diffuseColor.rgb*=.93+.135*cityNoise(vCityWorld.xz*.071);`));
  };
  m.customProgramCacheKey=()=>`bv-city-${kind}-v1`;
  return m;
}
function tangentAt(p,i){
  if(i===0)return direction(p[0],p[1]);
  if(i===p.length-1)return direction(p[i-1],p[i]);
  const a=direction(p[i-1],p[i]),b=direction(p[i],p[i+1]),d=[a[0]+b[0],a[1]+b[1]],l=hypot(...d);
  return l>.25?d.map(v=>v/l):b;
}
function preparedRoad(r){
  if(r.elevations===undefined)return {points:clean(r.points),elevations:null};
  if(!Array.isArray(r.points)||!Array.isArray(r.elevations)||r.points.length!==r.elevations.length||r.points.length<2||
     !r.elevations.every(v=>Number.isFinite(v)&&v>=-.005&&v<40))
    throw new Error('Malformed bridge/profile elevations (metres): '+(r.id||r.name||'unnamed road'));
  const points=[],elevations=[];
  for(const [i,p] of r.points.entries()){
    if(!Array.isArray(p)||!Number.isFinite(p[0])||!Number.isFinite(p[1]))
      throw new Error('Non-finite point in elevated road');
    const n=points.length, y=Math.max(0,r.elevations[i]);
    if(n){
      const distance=length(p,points[n-1]),dh=Math.abs(y-elevations[n-1]);
      if(distance<.08){
        if(dh>.004)throw new Error('Height step at a duplicate bridge/profile vertex: '+(r.id||r.name||i));
        continue;
      }
      if(dh/distance>.22)throw new Error('Bridge/profile slope exceeds the driveable candidate envelope: '+(r.id||r.name||i));
    }
    points.push([p[0],p[1]]);elevations.push(y);
  }
  return {points,elevations};
}
function shortP(p,y){return [p[0],y,p[1]];}
function drawRoad(B,r,p,ys,ways,deckSurfaces,join,wet,counts){
  const half=r.width/2,rr=[],layer=Number(r.layer)||0,base=ys?ROAD:ROAD+clamp(layer,-2,.0004)*.00025;
  for(let i=0;i<p.length;i++){
    let t=tangentAt(p,i);
    const end=i===0||i===p.length-1;
    const here=i<p.length-1?direction(p[i],p[i+1]):direction(p[i-1],p[i]);
    if(end && ys){
      const others=ways.get(join(p[i]))||[];
      // Adjacent ways split at a true graph node share a mitred profile edge, including reversed OSM way order.
      for(const a of others){
        if(a.id===r.routeIndex||Math.abs(a.y-ys[i])>.006)continue;
        const dot=a.d[0]*here[0]+a.d[1]*here[1], f=dot<0?-1:1;
        if(Math.abs(dot)<.82)continue;
        const dx=here[0]+f*a.d[0],dz=here[1]+f*a.d[1],v=hypot(dx,dz);
        t=[dx/v,dz/v];
        break;
      }
    }
    // Symmetric miter scale from both segment bearings; preserves continuity at the joints.
    const k=clamp(1/Math.max(.6,t[0]*here[0]+t[1]*here[1]),1,1.62);
    const nx=-t[1],nz=t[0],y=base+(ys?.[i]||0);
    rr.push([shortP(offset(p[i],[nx,nz],-half*k),y),shortP(offset(p[i],[nx,nz],half*k),y)]);
  }
  for(let j=0;j<rr.length-1;j++){
    const [a,b]=rr[j],[d,c]=rr[j+1];
    const screened=wet && (!ys || Math.max(ys[j],ys[j+1])<.008);
    const q=[a,b,c,d];
    if(!screened||!wet(q.map(v=>[v[0],v[2]])))B.quad(a,b,c,d,col(palette.asphalt[0]));
    else{
      // Render only shoreline-safe patches. Leave wet/unprofiled bridges visibly closed rather
      // than promise a flat roadway the physics does not provide. At most 2.6m setback.
      const n=Math.ceil(length(p[j],p[j+1])/2.6);
      for(let k=0;k<n;k++){
        const t=k/n,u=(k+1)/n,h=[mix3(a,d,t),mix3(b,c,t),mix3(b,c,u),mix3(a,d,u)];
        if(!wet(h.map(v=>[v[0],v[2]])))B.quad(...h,col(palette.asphalt[0]));
        else counts.omittedWetRoadPatches++;
      }
    }
    // Every collider face uses the exact render vertices/diagonal; never rebuild a crooked deck from a midpoint box.
    if(ys && r.driveable!==false && Math.max(ys[j],ys[j+1])>.008)
      deckSurfaces.push({a,b,c,d,roadId:r.id??r.routeIndex,w:r.width});
  }
  if((!ys||Math.max(...ys)<.008) && (r.loop===false||length(p[0],p.at(-1))>.1)){
    for(const pt of [p[0],p.at(-1)]){
      const cap=disk(...pt,half,12);
      if(!wet||!wet(cap))fill(B,cap,[],base,col(palette.asphalt[0]));
    }
  }
}
const mix3=(a,b,t)=>[lerp(a[0],b[0],t),lerp(a[1],b[1],t),lerp(a[2],b[2],t)];
function girder(B,A,C,width,side,y0,y1,c){
  const [ux,uz]=direction([A[0],A[2]],[C[0],C[2]]),nx=-uz,nz=ux;
  const h=width/2,p=side-h,q=side+h;
  const P=(r,o,y)=>[r[0]+nx*o,r[1]+y,r[2]+nz*o];
  const a=P(A,p,y0),b=P(A,q,y0),c_=P(C,q,y0),d=P(C,p,y0);
  const A1=P(A,p,y1),B1=P(A,q,y1),C1=P(C,q,y1),D1=P(C,p,y1);
  const co=col(c),caps=col(c,1.12),edge=col(c,.79);
  B.quad(A1,B1,C1,D1,caps);B.quad(d,c_,b,a,edge);
  B.quad(a,A1,D1,d,co);B.quad(c_,C1,B1,b,co);
  B.quad(a,b,B1,A1,edge);B.quad(c_,d,D1,C1,edge);
}
function bridgeStructure(parts,roads,surfaces,colliders,waterTest,detail,counts) {
  for(const q of surfaces){
    const V=mix3(q.a,q.b,.5),W=mix3(q.d,q.c,.5);
    const m=mix3(V,W,.5),B=parts('solid',m[0],m[2]),P=parts('props',m[0],m[2]),M=parts('paint',m[0],m[2]);
    const L=hypot(W[0]-V[0],W[2]-V[2]);if(L<.079)continue;
    const [ux,uz]=direction([V[0],V[2]],[W[0],W[2]]);
    // Deck slab side walls follow true mitred edge, with no decorative obstacle in a driving lane.
    const k=-Math.min(.78,Math.max(.018,m[1]-.016));
    const under=v=>[v[0],Math.max(GR-.07,v[1]+k),v[2]];
    B.quad(q.a,q.d,under(q.d),under(q.a),col(0x727d79,.86));
    B.quad(q.c,q.b,under(q.b),under(q.c),col(0x748382,.89));
    B.quad(under(q.d),under(q.c),under(q.b),under(q.a),col(0x5b6260));
    // Shore supports are deliberately generic; mapped river data does not survey the bascule structure.
    if(detail!=='low'&&L>19&&m[1]>3.25&&waterTest(m[0],m[2])){
      const near=mix3(V,W,.235),far=mix3(V,W,.765);
      for(const pt of [near,far]){
        if(!waterTest(pt[0],pt[2])||pt[1]<2.5)continue;
        for(const d of [-1,1]){
          const x=pt[0]-uz*q.w*.23*d,z=pt[2]+ux*q.w*.23*d;
          cylinder(B,x,z,GR-.13,pt[1]-.47,.83,.57,0x9d9c91,8);
        }
      }
    }
    for(const [A,C,sign] of [[q.a,q.d,-1],[q.b,q.c,1]]){
      const edge=hypot(C[0]-A[0],C[2]-A[2]);if(edge<.19)continue;
      const g=Math.min(13,Math.max(1,Math.ceil(edge/4.4)));
      for(let j=0;j<g;j++){
        const p=mix3(A,C,j/g),u=mix3(A,C,(j+1)/g),c=mix3(p,u,.5);
        if(c[1]<.67)continue;
        const s=segment([p[0],p[2]],[u[0],u[2]]);
        const x=c[0]+s.rx*.22*sign,z=c[2]+s.rz*.22*sign;
        // Interior side of adjacent parallel copies is not a useful rail. Skip conflicting raised road surfaces.
        const near=roads.get(x,z).some(s_=>{
          if(s_.r.id===q.roadId||s_.roadId===q.roadId||s_.g0===undefined)return false;
          const d=clamp((x-s_.a[0])*s_.ux+(z-s_.a[1])*s_.uz,0,s_.l);
          return Math.abs(ROAD+roadRise(s_,d)-c[1])<.85 && d2(x,z,s_)<(s_.w/2+.07)**2;
        });
        if(near)continue;
        girder(P,p,u,.235,sign*.075,.012,.352,0xb8b5aa);
        girder(P,p,u,.075,sign*.091,.988,1.065,0x52686b);
        girder(P,p,u,.058,sign*.091,.655,.705,0x718684);
        const h=.92,dy=u[1]-p[1],pitch=Math.atan2(dy,s.l);
        cylinder(P,x,z,c[1]+.27,.72,.052,.045,0x778786,6);
        colliders.push({x,z,y:c[1]+.105+h*.5,hx:hypot(s.l,dy)*.5+.009,hz:.135,hy:h*.5,yaw:-Math.atan2(s.uz,s.ux),pitch});
        counts.bridgeRailColliders++;
      }
      // Pale-painted lane edge lies inside the actual mesh edge and follows the exact grade.
      const X=mix3(q.a,q.b,sign<0?.019:.981), Y=mix3(q.d,q.c,sign<0?.019:.981);
      girder(M,X,Y,.077,0,.006,.007,0xcad2bd);
    }
  }
}
const shops=['BAY COFFEE','MARINA MARKET','ORCHID STUDIO','PALM CAFE','TIDE GALLERY','COAST DELI','BAY BICYCLES','CORAL GOODS','MANGO CLUB'];
// Hand drawn square-stroke type, authored for these scenery signs. Blank/no third-party font.
const letters={
 A:[[0,0,2,4],[2,4,4,0],[.8,1.6,3.2,1.6]], B:[[0,0,0,4],[0,4,2.8,4],[2.8,4,3.7,2.9],[3.7,2.9,2.8,2],[2.8,2,0,2],[2.8,2,4,1],[4,1,3,0],[3,0,0,0]],
 C:[[4,3.4,3.2,4],[3.2,4,.8,4],[.8,4,0,3],[0,3,0,1],[0,1,.8,0],[.8,0,3.6,0]], D:[[0,0,0,4],[0,4,2.5,4],[2.5,4,4,3],[4,3,4,1],[4,1,2.5,0],[2.5,0,0,0]],
 E:[[4,4,0,4],[0,4,0,0],[0,2,3.1,2],[0,0,4,0]],F:[[4,4,0,4],[0,4,0,0],[0,2,3.1,2]], G:[[4,3.5,3.4,4],[3.4,4,0,4],[0,4,0,0],[0,0,4,0],[4,0,4,2.1],[4,2.1,2.1,2.1]],
 H:[[0,0,0,4],[0,2,4,2],[4,0,4,4]], I:[[0,4,4,4],[2,4,2,0],[0,0,4,0]], J:[[4,4,4,0],[4,0,0,0],[0,0,0,1.2]],
 K:[[0,0,0,4],[0,1.8,4,4],[0,1.8,4,0]], L:[[0,4,0,0],[0,0,4,0]], M:[[0,0,0,4],[0,4,2,2],[2,2,4,4],[4,4,4,0]],
 N:[[0,0,0,4],[0,4,4,0],[4,0,4,4]], O:[[0,0,0,4],[0,4,4,4],[4,4,4,0],[4,0,0,0]], P:[[0,0,0,4],[0,4,4,4],[4,4,4,2],[4,2,0,2]],
 Q:[[0,0,0,4],[0,4,4,4],[4,4,4,0],[4,0,0,0],[2.4,1.4,4.4,-.4]], R:[[0,0,0,4],[0,4,4,4],[4,4,4,2],[4,2,0,2],[2,2,4,0]], S:[[4,4,0,4],[0,4,0,2],[0,2,4,2],[4,2,4,0],[4,0,0,0]],
 T:[[0,4,4,4],[2,0,2,4]], U:[[0,4,0,0],[0,0,4,0],[4,0,4,4]],V:[[0,4,2,0],[2,0,4,4]],W:[[0,4,0,0],[0,0,2,2],[2,2,4,0],[4,0,4,4]],X:[[0,4,4,0],[4,4,0,0]],Y:[[0,4,2,2],[4,4,2,2],[2,2,2,0]],Z:[[0,4,4,4],[4,4,0,0],[0,0,4,0]]
};
function caption(B,s,x,y,o,message,height,c){
  const q=height/4,center=(message.length*5.6-1.6)*q/2;
  // Positive s points along the polygon's clockwise-from-top edge: face glyph order reverses.
  for(const [i,k] of [...message].entries()){
    for(const [a,b,d,e] of letters[k]||[]){
      const dx=d-a,dz=e-b,l=hypot(dx,dz),ut=-dz/l*.27,vt=dx/l*.27;
      const f=(j,h)=>world(s,x+center-(i*5.6+j)*q,o,y+h*q);
      B.quad(f(a-ut,b-vt),f(d-ut,e-vt),f(d+ut,e+vt),f(a+ut,b+vt),c);
    }
  }
}
function facade(s,kind,H,seed,B,Glass,front,mode,foundation,brickell){
  const {l}=s;if(l<1.8||H<2.4)return;
  const tall=kind==='tower', wing=kind==='wing', park=kind==='park', neutral=pick(palette.inset,seed,4), accent=pick(palette.accent,seed,7);
  const trim=pick(brickell?palette.brickellTrim:palette.ledge,seed,8),towers=brickell?palette.brickell:palette.tower;
  const siding=tall?pick(towers,seed,3):pick(palette.stucco,seed,4);
  const store=pick(palette.store,seed,8);
  const shop=front&&H>=4.6&&!park&&!wing&&mode!=='skyline';
  const bay=shop?(tall?(brickell?5.75:5.15):3.72):Math.min(3.1,H*.24),top=H-.44;
  const ground=Math.min(top,bay+foundation),x=.34,span=l-x*2;
  if(span<.6)return;
  if(mode==='skyline'){
    // Far façades retain visible floor/grouped window bands without submitting individual panes.
    const levels=Math.max(1,Math.min(34,Math.floor((H-foundation)/(tall?7.2:3.5))));
    if(tall)fac(Glass,s,.19,l-.38,foundation+2.18,Math.max(.1,H-foundation-2.62),col(pick(towers,seed,71),.85),-.017);
    for(let j=0;j<levels;j++){
      const y=foundation+(H-foundation-.39)*(j+1)/(levels+1);
      if(!tall)fac(Glass,s,.58,l-1.16,y-.24,Math.min(1.49,H-.31-y),col(pick(palette.teal,seed,j+10),.84),-.023);
      fac(B,s,.018,l-.036,y-.45,tall?.125:.083,col(trim,.92),-.038);
    }
    return;
  }
  const story=H<8?Math.max(2.55,H-bay-.85):(tall?3.61:3.17);
  const stepX=park?5.7:(tall?3.15:3.26)*(brickell&&mode==='reduced'?1.35:1);const n=Math.max(1,Math.min(60,Math.floor(span/stepX+.3)));
  const step=span/n,bits=mode==='full';
  const m=Math.min(85,Math.max(0,Math.floor((top-ground+.45)/story)));
  const gradient=(i,j)=>col(pick(palette.teal,seed,i*97+j*11+19),.85+rnd(seed,j*37+i)*.24);
  if(shop){
    const nG=Math.min(n,Math.max(1,Math.floor(l/2.75)));
    const wG=span/nG;
    fac(B,s,x,span,foundation+.12,bay-.16,col(neutral),-.018);
    fac(B,s,0,l,foundation+.08,.24,col(trim),-.065);
    for(let i=0;i<nG;i++){
      let X=x+i*wG+.14,w=wG-.28;
      if(w<.2)continue;
      const y0=foundation+.35;
      fac(Glass,s,X,w,y0,bay-1.08,col(store,.80+rnd(seed,3+i)*.45),-.043);
      fac(B,s,X+.02,.056,y0,bay-1.08,col(0x303c3f),-.061);
      fac(B,s,X+w-.083,.054,y0,bay-1.09,col(0x263034),-.060);
      if(w>.9)fac(B,s,X+w/2,.038,y0,bay-1.08,col(0x344144),-.057);
      fac(B,s,X+.04,w-.08,y0+(bay-1.08)*.76,.053,col(0x485255),-.063);
      if(bits&&i%3===1){
        fac(B,s,X+w*.72,.11,foundation+1.23,.055,col(0xb3b6a9),-.073);
        fac(B,s,X+w*.65,.14,foundation+1.38,.20,col(pick(palette.neon,seed,i)), -.060);
      }
    }
    if(bits){
      const shopsOnEdge=Math.min(Math.max(1,Math.floor(l/8)),6);
      for(let i=0;i<shopsOnEdge;i++){
        const W=span/shopsOnEdge;
        if(W<2.7)continue;
        const left=x+W*i+.13,right=x+W*(i+1)-.18;
        // Small cantilevered canopies; only on road-facing fronts.
        cube(B,s,left,right,foundation+bay-.17,.13,-.48,-.004,col(accent,.88));
        const nslat=Math.ceil((right-left)/.48),name=pick(shops,seed,i+121);
        for(let k=0;k<nslat;k+=2){
          const d=lerp(left,right,k/nslat),e=lerp(left,right,(k+1)/nslat);
          cube(B,s,d,e,foundation+bay-.016,.014,-.441,-.045,col(accent,1.27));
        }
        if(right-left>3.4){
          fac(B,s,left+.03,right-left-.06,foundation+bay-.666,.47,col(0x293c40),-.067);
          caption(B,s,(left+right)/2,foundation+bay-.56,-.074,name,Math.min(.263,Math.max(.07,(right-left-2)*4/(name.length*5.6))),col(pick(palette.neon,seed,i+550)));
        }
      }
    }
  }
  if(park){
    for(let k=0;k<Math.min(18,m+1);k++){
      const y=foundation+.42+k*story;
      if(y+1.15>top)break;
      fac(B,s,.45,l-.90,y+.52,Math.min(1.61,story-.69),col(0x323a3a),-.034);
      fac(B,s,0,l,y,.35,col(trim),-.077);
      for(let i=0;i<=n;i++)fac(B,s,x+i*step-.114,.22,y,.52+Math.min(1.61,story-.69),col(siding),-.052);
      if(bits)fac(B,s,.45,l-.9,y+.500,.05,col(0x70787a),-.069);
    }
  }else{
    if(m===0&&shop)return;
    if(tall&&m>0){
      fac(Glass,s,.27,l-.54,ground,top-ground,col(pick(towers,seed,27),.89),-.014);
    }
    for(let j=0;j<m;j++){
      const y=ground+j*story, y1=y+(tall?.12:.41),h=Math.min(top-y1,tall?story-.27:Math.min(story-.75,1.76));
      if(h<.2)continue;
      // Horizontal bands define a floor rhythm rather than a single noisy shader.
      if(tall||j%2===1||wing)fac(B,s,0,l,y,tall?.135:.105,col(trim,tall?.86:1.10),-.036);
      for(let i=0;i<n;i++){
        const bayX=x+i*step, mull=step*(tall?.083:.155),width=step-mull*2;
        if(width<.26)continue;
        fac(Glass,s,bayX+mull,width,y1,h,gradient(i,j),-.024);
        if(tall){
          if(bits||j%3===0){
            fac(B,s,bayX+mull,width,y1+h*.22,.055,col(trim,.74),-.030);
            if(i%2===0)fac(B,s,bayX+step*.50,.043,y1,h,col(0x748381),-.040);
          }
          if(i%3===0&&bits)fac(B,s,bayX+.01,.102,y1,h,col(trim,.89),-.037);
        }else if(bits&&j<16){
          fac(B,s,bayX+mull-.05,width+.10,y1-.065,.072,col(trim,.99),-.033);
          fac(B,s,bayX+step*.50-.022,.044,y1,h,col(trim,.70),-.041);
          if((i+j)%3===0&&!wing&&H>8&&front&&j<5&&step>1.8){
            cube(B,s,bayX+.04,bayX+step-.04,y1-.17,.10,-.46,-.006,col(trim,.94));
            fac(B,s,bayX+.073,step-.146,y1-.06,.18,col(0x6b8584),-.425);
            fac(B,s,bayX+.067,step-.134,y1+.12,.031,col(trim,.93),-.427);
          }
        }
      }
    }
  }
  if(tall&&brickell&&mode!=='skyline'&&l>7&&H>30){
    // Brickell styling: entry podium and thinner pale horizontal bands. No building imitates an existing facade.
    const ledge=col(trim,.92);
    const y=shop?bay+foundation:foundation+3.2;
    for(const t of [y-.08,y+2.95]){
      if(t>=H-.2) continue;
      cube(B,s,.08,l-.08,t,.20,-(bits?.24:.17),-.005,ledge);
    }
    if(front&&bits)for(let j=1;j<Math.min(m,22);j+=4){
      const y1=Math.min(top-.16,ground+story*j);
      cube(B,s,.063,l-.063,y1,.092,-.15,-.006,col(trim,.89));
    }
  }
  if(bits){
    const topY=H-.52;
    if(!tall){
      // Shallow projection mimics the eyebrow cornice common in coastal Miami buildings.
      cube(B,s,.04,l-.04,topY,.115,-.17,-.004,col(trim,1.07));
      if(l>6.5&&wing===false)fac(B,s,.2,l-.4,topY-.25,.071,col(accent,.90),-.043);
    }else fac(B,s,.04,l-.08,topY,.26,col(trim,.92),-.059);
  }
}
function lamp(B,s,d,o,h=5.45){
  const [x,,z]=world(s,d,o,0),r=Math.sign(o);
  cylinder(B,x,z,SIDE,.14,.206,.151,0x525b59,8);
  cylinder(B,x,z,SIDE+.09,h,.084,.049,0x6c7776,7);
  cube(B,s,d-.067,d+.067,SIDE+h-.106,.106,o,o-r*.80,col(0x818a8a));
  const center=o-r*.935;
  cube(B,s,d-.116,d+.116,SIDE+h-.171,.076,center-.246,center+.247,col(0x899492));
  cube(B,s,d-.082,d+.082,SIDE+h-.177,.017,center-.163,center+.197,col(0xdcedd8));
}
function palm(B,s,d,o,seed,rich=false){
  const [x,,z]=world(s,d,o,0),h=4.08+rnd(seed,22)*3.04, lean=rnd(seed,23)*.92-.46;
  fill(B,disk(x,z,.54,8),[],SIDE+.003,col(0x75663f));
  fill(B,disk(x,z,.356,8),[],SIDE+.005,col(0x8e8460));
  cylinder(B,x,z,SIDE,h*.52,.157,.104,0xa18a64,7,lean*.25,lean*.28);
  cylinder(B,x+lean*.25,z+lean*.28,SIDE+h*.52,h*.48,.105,.076,0x8b7759,7,lean*.75,lean*.27);
  const cx=x+lean,cz=z+lean*.55,Y=SIDE+h;
  cylinder(B,cx,cz,Y-.31,.47,.128,.227,0x526245,8,.017,0);
  const theta=rnd(seed,14)*6.28;
  if(rich){
    // Near-route palms use feather-like split pinnae rather than a single opaque blade.
    for(let j=0;j<8;j++){
      const a=theta+j/8*6.28+rnd(seed,j)*.16,dx=Math.cos(a),dz=Math.sin(a);
      const l=1.24+rnd(seed,32+j)*1.1,h=(j%3===0?.66:.49)*l;
      const p=(t,w=0,drop=0)=>[cx+dx*l*t+dz*w,Y+h*Math.sin(t*2.8)-l*t*t*.16+drop,cz+dz*l*t-dx*w];
      const c=pick(palette.palm,seed,17+j),fine=pick(palette.palm,seed,4+j);
      for(let k=0;k<6;k++){
        const t=k/6,n=(k+1)/6,aa=(1-t)*.025+.004,bb=(1-n)*.025+.004;
        B.quad(p(t,aa),p(n,bb),p(n,-bb),p(t,-aa),col(c,1.08));
        B.quad(p(t,-aa),p(n,-bb),p(n,bb),p(t,aa),col(c,.70));
      }
      for(let k=0;k<10;k++){
        const t=.18+k*.079,f=Math.sin((t-.11)*Math.PI)*(.32+rnd(seed,j+k)*.15),
          late=.092+(.3*f)/l;
        for(const d of [-1,1]){
          const tip=p(Math.min(1.058,t+late),d*f,-f*.54),a=p(t,d*.012),b=p(Math.min(1.035,t+.08),d*.011),
                mid=p(t+.069,d*f*.60,-f*.18);
          B.quad(a,mid,tip,b,col(k%4===1?fine:c,.86+(j+k%5)*.045));
          B.quad(b,tip,mid,a,col(c,.76));
        }
      }
    }
    return;
  }
  for(let j=0;j<9;j++){
    const A=theta+j/9*6.28, l=(j%3===0?.8:1)*(1.38+rnd(seed,32+j)*.77),dx=Math.cos(A),dz=Math.sin(A);
    const ht=l*(j%3===0?.73:.45);
    const P=(t,w,dy=0)=>[cx+dx*l*t-dz*w,Y+ht*Math.sin(t*2.84)-l*t*t*.30+dy,cz+dz*l*t+dx*w];
    const cl=pick(palette.palm,seed,17+j);
    let a=P(0,0);
    for(let k=1;k<=5;k++){
      const t=k/5,prev=(k-1)/5,w=Math.sin(t*Math.PI)*(.23+(j%3)*.07),wp=Math.sin(prev*Math.PI)*(.21+(j%3)*.07),b=P(t,0),
          c=P(t,w,-w*.24),d=P(prev,wp,-wp*.24),e=P(t,-w,-w*.24),f=P(prev,-wp,-wp*.24);
      // Separate leaf-rib halves and reverse underside – the planter mesh uses front faces only.
      const s1=col(cl,1.1),s2=col(cl,.78),s3=col(cl,.60);
      if(k===1||k===5){
        const edge=k===1?b:a,other=k===1?a:b;
        B.tri(other,edge,k===1?c:d,s1); B.tri(edge,other,k===1?e:f,s2);
        B.tri(edge,other,k===1?c:d,s3); B.tri(other,edge,k===1?e:f,s3);
      }else{
        B.quad(a,b,c,d,s1); B.quad(a,f,e,b,s2);B.quad(d,c,b,a,s3); B.quad(b,e,f,a,s3);
      }
      a=b;
    }
  }
}
function bench(B,s,d,o){
  for(const off of [-.38,-.25,-.12,.01]){
    cube(B,s,d-.811,d+.81,SIDE+.463,.058,o+off,o+off+.095,col(0x9b7f59));
  }
  for(let i=0;i<3;i++)cube(B,s,d-.805,d+.80,SIDE+.592+i*.105,.065,o+.028,o+.095,col(0xab8e65));
  for(const dx of [-.64,.57]){
    cube(B,s,d+dx,d+dx+.061,SIDE,.49,o-.31,o-.257,col(0x4a5354));
    cube(B,s,d+dx,d+dx+.061,SIDE,.92,o+.03,o+.082,col(0x465153));
  }
  const [x,,z]=world(s,d+1.44,o-.09,0);
  cylinder(B,x,z,SIDE,.663,.17,.205,0x73817d,9);
  cylinder(B,x,z,SIDE+.627,.037,.219,.215,0x4e625e,9);
}
function signal(B,s,d,o){
  const [x,,z]=world(s,d,o,0),sgn=Math.sign(o),h=4.64;
  cylinder(B,x,z,SIDE,h,.106,.084,0x465154,8);
  cube(B,s,d-.074,d+.069,SIDE+h-.097,.094,Math.min(o,o-sgn*2.7),Math.max(o,o-sgn*2.7),col(0x485455));
  const q=o-sgn*2.35;
  cube(B,s,d-.14,d+.14,SIDE+h-.76,.71,q-.142,q+.142,col(0x282f31));
  for(let i=0;i<3;i++){
    const co=[0x875344,0x795f37,0x649481][i];
    for(const sign of [-1,1]){
      const k=d+sign*.141;
      cube(B,s,Math.min(k,k+sign*.017),Math.max(k,k+sign*.017),SIDE+h-.224-i*.197,.118,q-.086,q+.086,col(co));
    }
  }
}
function roofObjects(B,b,seed){
  const {x,z,w,d}=b.extent,H=b.H;
  if(w<6||d<6||H<4) return;
  const bottom=H+.010, edges=outline(b.p);
  const pp=b.p.reduce((a,q)=>[a[0]+q[0]/b.p.length,a[1]+q[1]/b.p.length],[0,0]);
  // Rooftop mechanical structures must land inside the actual footprint.
  for(let j=0;j<Math.min(4,1+Math.floor(Math.min(w,d)/12));j++){
    const x=pp[0]+(rnd(seed,j)*2-1)*w*.22,z=pp[1]+(rnd(seed,j+12)*2-1)*d*.23;
    const hx=clamp(w*.10,1.0,5.2),hz=clamp(d*.09,.95,4.1);
    if(![[-1,-1],[-1,1],[1,-1],[1,1],[0,0]].every(([a,b_])=>inPoly(x+a*hx,z+b_*hz,b)))continue;
    if(edges.some(s=>d2(x,z,s)<(Math.max(hx,hz)*1.15)**2))continue;
    const ref=segment([x,z],[x+1,z]),hh=clamp(H*.061,.61,2.5);
    cube(B,ref,-hx,hx,bottom,hh,-hz,hz,col(pick(palette.roof,seed,j+31),1.03));
    if(w>20){
      cube(B,ref,-hx*.75,hx*.75,bottom+hh+.004,.125,-hz*.8,hz*.8,col(0xa8ab9f));
      for(let i=0;i<4;i++)cube(B,ref,-hx*.68,hx*.68,bottom+hh+.141,.056,-hz*.65+i*hz*.35,-hz*.65+i*hz*.35+.22,col(0x6d7c7c));
    }
  }
  for(const s of edges){
    if(s.l<.38)continue;
    cube(B,s,.017,s.l-.017,H-.07,b.type==='tower'?.35:.31,0,.087,col(pick(palette.ledge,seed,7)));
  }
}
// Landmark-specific art direction on mapped footprints. Prototype silhouettes, never survey elevations or photo assets.
const landmarkSpecs={
  'osm/way/290629021':{
    id:'freedom-tower',name:'Freedom Tower',district:'Downtown',reference:'https://freedomtower.mdc.edu/about/',
    description:'Miami Dade College’s historic tower. Look for the warm stone shaft, layered cornices and lantern roof.'
  },
  'osm/way/676817045':{
    id:'panorama-tower',name:'Panorama Tower',district:'Brickell',reference:'https://www.panoramatower.com/',
    description:'A mixed-use Brickell high-rise, interpreted with a broad podium and pale balcony ribbons.'
  }
};
function shell(B,rings,levels,c,cap=true){
  for(let i=0;i<rings.length-1;i++){
    const p=rings[i],q=rings[i+1],u=levels[i],v=levels[i+1];
    for(let j=0;j<p.length;j++){
      const k=(j+1)%p.length,cc=col(c,.88+.10*(j%5)/4);
      B.quad(shortP(p[j],u),shortP(q[j],v),shortP(q[k],v),shortP(p[k],u),cc);
    }
  }
  if(cap)fill(B,rings.at(-1),[],levels.at(-1),col(c,1.10));
}
function scaledRing(p,x,z,amount,dX=0,dZ=0){
  return p.map(q=>[x+(q[0]-x)*amount+dX,z+(q[1]-z)*amount+dZ]);
}
function rectRing(p,x,z,W,D){
  const d=outline(p).sort((a,b)=>b.l-a.l)[0];
  const [u,v]=d?[d.ux,d.uz]:[1,0];
  return [[-W,-D],[W,-D],[W,D],[-W,D]].map(([a,b])=>[x+u*a-v*b,z+v*a+u*b]);
}
function arch(B,s,x,w,y,h,c,out=0){
  if(w<.15||h<.18)return;
  const l=x-w/2,r=x+w/2,a=h-w*.44;
  const P=(d,v)=>world(s,d,out,v);
  B.quad(P(l,y),P(l,y+a),P(r,y+a),P(r,y),c);
  for(let j=0;j<8;j++){
    const d=(1-j/8)*Math.PI,e=(1-(j+1)/8)*Math.PI;
    B.tri(P(x+w*.5*Math.cos(d),y+a+w*.44*Math.sin(d)),P(x+w*.5*Math.cos(e),y+a+w*.44*Math.sin(e)),P(x,y+a),c);
  }
}
function freedom(b,B,Gul,bits){
  const {x,z,w,d}=b.extent,H=b.H,bas=H*.17,shaft=H*.72,attic=H*.83,lan=H*.92;
  const cream=0xcfc1a3,mold=0xede0c4,shadow=0x8b7a61,coal=0x31505a;
  const half=Math.min(w,d)*.239;
  const sq=k=>rectRing(b.p,x,z,half*k,half*k*.93);
  const S=sq(1),T=sq(.87),U=sq(.64),V=sq(.49);
  shell(B,[b.p,b.p],[0,bas],cream);
  shell(B,[S,S],[bas,shaft],0xdfcfab);
  shell(B,[S,S],[shaft-.72,shaft+.43],mold);
  shell(B,[S,T],[shaft+.43,shaft+1.72],0xb0a082);
  shell(B,[T,T],[shaft+1.72,attic],cream);
  shell(B,[T,U],[attic,attic+.78],mold);
  shell(B,[U,U],[attic+.78,lan],0xd5c29a);
  const lead=disk(x,z,half*.50,16),rise=disk(x,z,half*.41,16),shoulder=disk(x,z,half*.27,16),tip=disk(x,z,half*.14,16);
  shell(B,[lead,lead,rise,shoulder,tip],[lan-.21,lan+.57,H*.947,H*.974,H*.989],0xb99572);
  shell(B,[tip,tip],[H*.989,H],0xe9d6a4);
  for(const e of outline(b.p)){
    if(e.l<1.8)continue;
    for(const y of [2.06,bas-2.2,bas-.54]){
      cube(B,e,.045,e.l-.045,y,.23,-.18,-.005,col(mold,.95));
    }
    const n=Math.max(1,Math.floor(e.l/3.18));
    for(let j=0;j<n;j++){
      const pos=(j+.5)*e.l/n,tw=Math.min(e.l/n*.56,1.52);
      arch(Gul,e,pos,tw*1.22,2.30,3.35,col(shadow),-.022);
      arch(Gul,e,pos,tw,2.44,3.02,col(coal,.93),-.031);
      fac(Gul,e,pos-tw*.29,tw*.58,7.24,Math.max(1.15,bas*.23),col(coal,.84),-.025);
      if(bits&&j%2===0)cube(B,e,pos-tw*.76,pos-tw*.59,.16,bas-.45,-.18,-.007,col(mold,.92));
    }
  }
  for(const e of outline(S)){
    const stories=bits?12:9;
    for(let j=0;j<stories;j++){
      const y=bas+(shaft-bas-1.03)*j/(stories+.32),ht=Math.min(2.65,shaft-y-1);
      if(ht<.2)continue;
      for(const pos of [.26,.50,.74]){
        fac(Gul,e,e.l*pos-.64,1.28,y+.42,ht,col(coal,.81+j%3*.06),-.016);
        fac(B,e,e.l*pos-.78,1.56,y+.31,.109,col(mold),-.038);
      }
    }
    for(const pos of [.042,.93])cube(B,e,e.l*pos,e.l*pos+.28,bas-.06,shaft-bas-.03,-.24,-.004,col(mold,.96));
  }
  for(const r of [T,U])for(const e of outline(r)){
    const isLow=r===T, y=isLow?shaft+2.28:attic+1.16, ht=Math.max(.96,(isLow?attic:lan)-y-.47);
    for(const pos of [.25,.50,.75]){
      arch(Gul,e,e.l*pos,Math.min(1.55,e.l*.19),y,ht,col(coal,.79),-.026);
    }
  }
}
function panorama(b,B,Gul,bits){
  const {x,z}=b.extent,H=b.H,P=b.p;
  // Generously stepped podium, continuous pale slab edges, slim upper service crown.
  const plinth=H*.156,terrace=H*.187,gl=H*.949,cap=H*.979;
  const upper=scaledRing(P,x,z,.786,1.15,-1.12), inset=scaledRing(P,x,z,.642,1.5,-1.8),
        crown=scaledRing(P,x,z,.535,.82,-2.1);
  const warm=0xb5b2a7,pearl=0xd4d9d6,ocean=0x789497,seam=0x40545b;
  shell(B,[P,P],[0,plinth],warm);
  shell(B,[P,upper],[plinth,terrace],pearl);
  shell(B,[upper,upper],[terrace,gl],ocean);
  shell(B,[upper,inset],[gl,gl+1.4],pearl);
  shell(B,[inset,inset],[gl+1.4,cap],0x8ea4ae);
  shell(B,[inset,crown,crown],[cap-1.14,cap+1.15,H],0xd6ddd8);
  for(const e of outline(P)){
    if(e.l<2.2)continue;
    const n=Math.min(17,Math.ceil(e.l/3.8)),gate=e.l/n;
    for(let b0=0;b0<n;b0++){
      const a=b0*gate+.11,W=gate-.22;
      if(W>.35)fac(Gul,e,a,W,.75,6.59,col(0x376572,.84+b0%4*.03),-.022);
      fac(B,e,a-.071,.093,0,7.37,col(pearl),-.056);
      if(bits&&b0%2===1&&W>1){
        cube(B,e,a+.06,a+W-.06,6.91,.23,-.38,-.008,col(0x7e827d));
        fac(Gul,e,a+.05,W-.1,7.19,.40,col(seam),-.027);
      }
    }
    const strips=bits?7:6;
    for(let j=0;j<strips;j++){
      const y=8.3+j*(plinth-9.45)/strips;
      if(e.l>2.5)fac(Gul,e,.195,e.l-.37,y,1.14,col(j%3===2?0x698589:0x4d666a),-.016);
      cube(B,e,.034,e.l-.034,y+1.32,.112,-.19,-.003,col(pearl,.92));
    }
  }
  for(const e of outline(upper)){
    if(e.l<2)continue;
    const step=bits?3.14:4.45,max=Math.min(74,Math.floor((gl-terrace-.23)/step));
    const n=clamp(Math.round(e.l/3.66),1,16);
    for(let j=0;j<max;j++){
      const y=terrace+.45+j*step, w=e.l/n;
      // Continuous horizontal relief stays readable from the bridge, without a transparency pass.
      fac(Gul,e,.104,e.l-.208,y,Math.min(2.13,step*.74),col(ocean,.88+(j%7)*.015),-.016);
      if(j%2===0||bits)fac(B,e,0,e.l,y-.102,.171,col(pearl,1.03),-.052);
      if(bits&&j<15)for(let i=1;i<n;i++)fac(B,e,i*w-.029,.058,y,2.08,col(seam,.98),-.031);
    }
    if(bits&&e.l>5.85){
      for(const f of [.047,.89])cube(B,e,e.l*f,e.l*f+.27,terrace-.03,gl-terrace+.26,-.19,-.004,col(pearl,.96));
    }
  }
  for(const e of outline(inset))if(e.l>2)fac(B,e,.14,e.l-.28,gl+2.1,cap-gl-2.6,col(0x647e85),-.014);
}
export function buildCity({scene,map,detail='auto'}={}){
  if(!scene?.isObject3D||!map||!map.bounds)throw new Error('buildCity requires scene and metric map.bounds');
  let {minX,minZ,maxX,maxZ}=map.bounds;
  if(![minX,minZ,maxX,maxZ].every(Number.isFinite)||minX>=maxX||minZ>=maxZ||Math.max(maxX-minX,maxZ-minZ)>1e4)
    throw new Error('City extent must be finite and between 0 and 10000 metres.');
  const root=new T.Group(); root.name='Biscayne City · footprint-based';
  const lists=new Map(),mats=new Map(),landmarks=[],landmarkMeshes=[],poi=new Map();
  const counts={buildings:0,water:0,parks:0,roads:0,segments:0,intersections:0,colliders:0,windowTriangles:0,triangles:0,meshes:0,drawCallsUnculled:0,props:{palms:0,lamps:0,benches:0,signals:0},meshByKind:{},deckSurfaces:0,bridgeRailColliders:0,omittedWetRoadPatches:0};
  const B=(kind,x=0,z=0,far=false,key='')=>{
    const t=key|| (far?'all':Math.floor(x/chunkSize)+':'+Math.floor(z/chunkSize)),k=kind+'/'+t;
    if(!lists.has(k))lists.set(k,new Batch(kind,k));
    return lists.get(k);
  };
  const roads=new Grid(30), footprint=new Grid(22), waters=new Grid(72), lawns=new Grid(42), nodes=new Map(), propOcc=new Grid(8);
  const segments=[],areas=[],greens=[],blgs=[],junctions=[];
  const blocked=(x,z,extra=0,unless=null)=>roads.get(x,z).some(o=>o!==unless&&d2(x,z,o)<=(o.w/2+extra)**2);
  const closest=(x,z)=>roads.get(x,z).reduce((d,s)=>Math.min(d,Math.sqrt(d2(x,z,s))-s.w/2),Infinity);
  const fullMode=detail!=='low';
  const extentSize=Math.max(maxX-minX,maxZ-minZ),chunkSize=extentSize>2280?256:CS;
  for(const o of map.water||[]){
    const p=polygon(o.points);if(p.length<3||Math.abs(area(p))<.2)continue;
    const b={p,holes:(o.holes||[]).map(polygon).filter(h=>h.length>2),extent:span(p)};
    areas.push(b);waters.insert(...box2(p),b);
    fill(B('water',0,0,true),p,b.holes,WATER,col(0x3b9ba1));counts.water++;
  }
  const inWater=(x,z)=>waters.get(x,z).some(b=>inPoly(x,z,b));
  const shore=new Grid(28);
  if(maxZ>1120)for(const b of areas)for(const r of [b.p,...b.holes])
    for(let i=0;i<r.length;i++){
      const a=r[i],p=r[(i+1)%r.length],[x,z,X,Z]=box2([a,p]);
      if(length(a,p)>.01)shore.insert(x,z,X,Z,{a,p});
    }
  const wet=maxZ>1120?(q)=>{
    if(q.some(([x,z])=>inWater(x,z)))return true;
    const [x,z,X,Z]=box2(q),c=shore.cell;
    for(let i=Math.floor(x/c);i<=Math.floor(X/c);i++)for(let j=Math.floor(z/c);j<=Math.floor(Z/c);j++)
      for(const {a,p} of shore.tiles.get(i+','+j)||[]){
        if(contains(...a,q)||contains(...p,q)||q.some((u,k)=>touches2(u,q[(k+1)%q.length],a,p)))return true;
      }
    return false;
  }:null;
  const ways=new Map(),deckSurfaces=[];
  const join=p=>p.map(v=>Math.round(v*100)).join(',');
  const roadsPrepared=(map.roads||[]).map(preparedRoad);
  for(const [i,{points:p,elevations:y}] of roadsPrepared.entries()){
    if(!y||p.length<2)continue;
    for(const j of [0,p.length-1]){
      const key=join(p[j]),v=ways.get(key)||[],d=tangentAt(p,j);
      v.push({id:i,y:y[j],d});ways.set(key,v);
    }
  }
  const race=clean(map.route?.map(o=>Array.isArray(o)?o:[o.x,o.z])||[]);
  const raceSeg=race.slice(1).map((p,i)=>segment(race[i],p)).filter(x=>x.l>.1);
  const raceDistance=(x,z)=>raceSeg.length?Math.sqrt(raceSeg.reduce((sum,s)=>Math.min(sum,d2(x,z,s)),Infinity)):45;
  const addedSouth=maxZ>1120;
  const districtFocus=new Grid(94);
  if(addedSouth)for(const [j,r] of (map.roads||[]).entries()){
    if(!/(brickell avenue|south miami avenue|southwest 8th street|southeast 8th street|brickell bay drive)/i.test(r.name||''))continue;
    const p=roadsPrepared[j].points;
    for(let i=1;i<p.length;i++){
      if(Math.max(p[i][1],p[i-1][1])<746)continue;
      const s=segment(p[i-1],p[i]),[x,z,X,Z]=box2([s.a,s.b]);
      if(s.l>.08)districtFocus.insert(x-82,z-82,X+82,Z+82,s);
    }
  }
  const scenicDistance=(x,z)=>{
    const r=raceDistance(x,z);
    if(z<700||r<59||!addedSouth)return r;
    const d=districtFocus.get(x,z).reduce((d,s)=>Math.min(d,d2(x,z,s)),Infinity);
    // Keep additional north-south corridors lively while preserving a compact southern draw budget.
    return Math.min(r,59+Math.sqrt(d)*.86);
  };
  const v2Opacity=fullMode?.42:.40;
  let id=0;
  for(const [i,r] of (map.roads||[]).entries()){
    const {points:p,elevations:g}=roadsPrepared[i], w=clamp(Number(r.width)||7.4,1.9,38), walk=['pedestrian','footway','path','cycleway','steps'].includes(r.highway),
          bridge=!!r.bridge||Number(r.layer)>0&&r.highway!=='motorway_link';
    if(p.length<2)continue;
    const center=p[Math.floor(p.length/2)];counts.roads++;
    if(walk)counts.walks=(counts.walks||0)+1;
    const meta={...r,width:w,routeIndex:i};
    // Long ways split by adjacent segments so the GPU can frustum-cull street sheets.
    for(let j=0,travel=0;j<p.length-1;j++){
      const s=segment(p[j],p[j+1],{travel,w,roadId:i,index:j,id:id++,lanes:r.lanes,oneway:r.oneway===true||String(r.oneway)==='yes'||r.oneway==='1',
                          walk,bridge,g0:g?.[j],g1:g?.[j+1],grade:!!g&&(Math.max(g[j],g[j+1])>.013),r});
      if(s.l<.08)continue;
      counts.segments++;segments.push(s);
      const [x,z,X,Z]=box2([s.a,s.b]), m=w/2+19;
      roads.insert(x-m,z-m,X+m,Z+m,s);travel+=s.l;
      const c=(a,end)=>{
        const key=Math.round(a[0]*2)+','+Math.round(a[1]*2);
        if(!nodes.has(key))nodes.set(key,{a,ss:[]});
        nodes.get(key).ss.push({s,end});
      };
      if(!walk){c(s.a,false);c(s.b,true);}
    }
    if(walk){
      for(let j=0;j<p.length-1;j++){
        const s=segment(p[j],p[j+1]), mid=mix2(s.a,s.b,.5);
        if(s.l>.13)ribbon(B('land',...mid),s,0,s.l,-w/2,w/2,.006,col(0xbfc9b5));
      }
    }else{
      // Apply the actual polyline's cross-section continuity across each original OSM way.
      drawRoad(B('road',...center),meta,p,g,ways,deckSurfaces,join,wet,counts);
    }
  }
  for(const {a,ss} of nodes.values()){
    if(ss.length<3)continue;
    const veh=ss.filter(x=>!x.s.bridge&&!x.s.walk&&!x.s.grade);
    if(veh.length<3)continue;
    // Paved intersection radius joins buffered approaches. Flags denote simulated markings, not surveyed lane designs.
    const size=Math.min(7.25,Math.max(...veh.map(x=>x.s.w*.46)));
    junctions.push({a,ss:veh,r:size});
  }
  counts.intersections=junctions.length;
  const jt=new Grid(19);
  for(const j of junctions){
    const [x,z]=j.a,r=j.r+8;
    jt.insert(x-r,z-r,x+r,z+r,j);
  }
  for(const o of map.parks||map.green||[]){
    const p=polygon(o.points);if(p.length<3||Math.abs(area(p))<1)continue;
    const b={p,holes:(o.holes||[]).map(polygon).filter(h=>h.length>2),extent:span(p)};
    lawns.insert(...box2(p),b);greens.push({...b,seed:String(o.id||p[0])});counts.parks++;
    fill(B('land',b.extent.x,b.extent.z),p,b.holes,GR+.009,col(pick(palette.ground,String(o.id||p[0]),7),.96));
  }
  const boundary=(map.coveragePolygons||[]).map(polygon).filter(p=>p.length>2);
  if(boundary.length)for(const p of boundary)fill(B('land',0,0,true),p,[],GR,col(0xa6ac9a));
  else fill(B('land',0,0,true),[[minX-53,minZ-53],[maxX+53,minZ-53],[maxX+53,maxZ+53],[minX-53,maxZ+53]],[],GR,col(0xa6ac9a));
  for(const [i,x] of (map.buildings||[]).entries()){
    const p=polygon(x.points);if(p.length<3||Math.abs(area(p))<.7)continue;
    const extent=span(p);
    if(!Number.isFinite(extent.w)||extent.w>1e3||extent.d>1e3)continue;
    const H=clamp(Number(x.height)||8.5,1.5,267),foundation=clamp(Number(x.minHeight)||0,0,H-.55),
       holes=(x.holes||[]).map(polygon).filter(h=>h.length>2),seed=String(x.id||p[0]||i);
    const tagged=String(x.building||x.kind||'');
    const type=tagged.includes('parking')?'park':H>27?'tower':H<6.2?'wing':rnd(seed,71)<.098&&H>11&&H<26?'park':'block';
    const rr=scenicDistance(extent.x,extent.z);
    if(tagged==='roof'&&foundation===0){ // OSM covered loading/porch roof polygons are not full masonry walls.
      if(H<3.5)continue;
    }
    const brickell=String(x.district||'').toLowerCase()==='brickell'||addedSouth&&extent.z>812;
    const id=String(x.id||'');
    const landmark=addedSouth?landmarkSpecs[id.split('/').slice(0,3).join('/').split('#')[0]]:null;
    const b={p,extent,H,holes,type,foundation,seed,rr,brickell,landmark,osmId:id};
    footprint.insert(...box2(p),b);blgs.push(b);counts.buildings++;
  }
  const inBuilding=(x,z,eps=0)=>footprint.get(x,z).some(b=>inPoly(x,z,b)||eps>0&&outline(b.p).some(s=>d2(x,z,s)<eps*eps));
  const colliders=[];
  bridgeStructure(B,roads,deckSurfaces,colliders,inWater,detail,counts);counts.deckSurfaces=deckSurfaces.length;
  for(const b of blgs){
    const {x,z}=b.extent, seed=b.seed;
    const info=b.landmark,tag=info?'poi:'+info.id:'',walls=B('solid',x,z,false,tag),glass=B('glass',x,z,false,tag),edges=outline(b.p),siding=b.type==='tower'?
      pick(b.brickell?palette.brickell:palette.tower,seed,3):pick(palette.stucco,seed,4);
    if(info){
      const record={...info,x,z,heightM:b.H,osmId:b.osmId,style:'Interpretive exterior, no interior'};
      poi.set(tag,record);landmarks.push(record);
      (info.id==='freedom-tower'?freedom:panorama)(b,walls,glass,fullMode);
    }else{
      fill(walls,b.p,b.holes,b.H,col(pick(palette.roof,seed,7),1.03));
      if(b.foundation>.25)fill(walls,b.p,b.holes,b.foundation,col(siding,.79));
    }
    const farLOD=addedSouth?(b.brickell?137:163):178;
    const mode=(b.rr>farLOD||!fullMode&&b.rr>89)?'skyline':fullMode&&b.H>=3.1&&b.rr<76?'full':'reduced';
    const [cx,cz]=[b.extent.x,b.extent.z];
    for(const s of edges){
      const [sx,,sz]=world(s,s.l*.5,0,0);
      const near=closest(sx,sz),front=near<13.5 && !blocked(sx,sz);
      const shade=clamp01(.86+.07*s.ux-.06*s.uz+v2Opacity*.18);
      if(!info) {
        fac(walls,s,0,s.l,Math.max(GR,b.foundation),b.H-Math.max(GR,b.foundation),col(siding,shade));
        facade(s,b.type,b.H,seed+'/'+Math.round(s.a[0]*100)+','+Math.round(s.a[1]*100),walls,glass,front,mode,b.foundation,b.brickell);
      }
      if(s.l>2.35&&b.foundation<1&&b.H>1.2){
        // Narrow solid boundary. Split long walls; do not fill irregular or courtyard lots with oversized rectangles.
        const n=Math.max(1,Math.ceil(s.l/30));
        const rise=Math.min(.29,s.l*.24);
        for(let k=0;k<n;k++){
          const a=s.l*k/n,b_=s.l*(k+1)/n,l=b_-a,fx=(a+b_)*.5;
          const loc=world(s,fx,rise*.58,0);
          if(closest(loc[0],loc[2])>27||blocked(loc[0],loc[2],.12))continue;
          if([a+.12,b_-.12].some(p=>{const [x_,,z_]=world(s,p,rise*.65,0);return blocked(x_,z_,.11);}))continue;
          colliders.push({x:loc[0],z:loc[2],hx:Math.max(.1,l*.5-.05),hz:rise*.66,yaw:-Math.atan2(s.uz,s.ux)});
        }
      }
    }
    if(!info)for(const h of b.holes)for(const s of outline(h)){
      // Courtyard inner side faces the hole; keep geometry visible from inside.
      fac(walls,segment(s.b,s.a),0,s.l,Math.max(GR,b.foundation),b.H-Math.max(GR,b.foundation),col(siding,.77));
    }
    if(!info&&(b.H>45||mode==='full'))roofObjects(walls,b,seed);
  }
  const nearJunction=(x,z,r=0)=>jt.get(x,z).some(o=>hypot(x-o.a[0],z-o.a[1])<o.r+r);
  const roadIsWideEnough=s=>s.w>=5.8;
  for(const s of segments){
    if(s.walk)continue;
    const mid=mix2(s.a,s.b,.5),mark=B('paint',...mid);
    const h=s.w/2,seed='r'+s.roadId+';'+s.index;
    if(s.l<1)continue;
    const crossing=(d,o=0)=>{
      const [x,,z]=world(s,d,o,0);
      if(!s.grade&&(nearJunction(x,z,2.5)||wet&&inWater(x,z)))return true;
      return roads.get(x,z).some(xtra=>xtra.roadId!==s.roadId&&!xtra.walk&&d2(x,z,xtra)<(xtra.w/2+.39)**2&&(!s.grade||Math.max(xtra.g0||0,xtra.g1||0)>(roadRise(s,d)-2))&&Math.abs(s.ux*xtra.ux+s.uz*xtra.uz)<.965);
    };
    const laneY=ROAD+.0034;
    if(roadIsWideEnough(s)){
      const marking=(from,to,o,w,cc)=>{
        if(to-from>.22&&!crossing(from+.11,o)&&!crossing((from+to)*.5,o)&&!crossing(to-.11,o))strip(mark,s,from,to,w,laneY,o,cc);
      };
      if(!s.oneway){
        if(s.w>=9){
          // Twin no-passing divider, gently worn, broken by all intersections.
          for(let j=0;j<s.l;j+=2.5)for(const o of [-.13,.13])marking(j,Math.min(s.l,j+2.4995),o,.098,0xd7b46a);
        }else{
          for(let k=-(s.travel%10);k<s.l;k+=10)marking(Math.max(0,k),Math.min(s.l,k+3.8),0,.105,0xcfad61);
        }
      }
      const lanes=clamp(parseInt(s.lanes,10)||(s.w>=12?4:2),1,7);
      const span=s.w-1.08;
      for(let i=1;i<lanes;i++){
        if(!s.oneway&&i===lanes/2)continue;
        if(!s.oneway&&lanes%2===1&&i===Math.ceil(lanes/2))continue;
        const o=-span/2+i*span/lanes;
        if(Math.abs(o)<.62&&!s.oneway)continue;
        for(let k=-(s.travel%9.7);k<s.l;k+=9.7)marking(Math.max(0,k),Math.min(s.l,k+3.2),o,.092,0xc7ccbc);
      }
      if(!s.grade&&(s.bridge||s.w>10)){
        for(let k=0;k<s.l;k+=3.3)for(const o of [-h+.30,h-.30])marking(k,Math.min(s.l,k+3.2997),o,.078,0xc6cdbf);
      }
    }
    if(s.bridge||s.grade||s.r.highway==='service'&&!s.r.name)continue;
    const dist=scenicDistance(...mid);
    for(const sign of [-1,1]){
      const w=s.w>=12?2.53:s.w>6?1.86:s.w>4.6?1.28:.77;
      for(let i=0,curbStep=dist<100?1.95:4.1;i<s.l;i+=curbStep){
        const d0=i,d1=Math.min(s.l,i+curbStep),d=(d0+d1)*.5;
        if(d1-d0<.025)continue;
        const nearPt=world(s,d,sign*(h+.16),0), farPt=world(s,d,sign*(h+w),0);
        if(blocked(nearPt[0],nearPt[2],.16,s)||blocked(farPt[0],farPt[2],.13,s))continue;
        if(inWater(farPt[0],farPt[2])||wet&&inWater(nearPt[0],nearPt[2]))continue;
        const off=[sign*(h+.012),sign*(h+w)];
        const p=Math.min(...off),q=Math.max(...off),side=B('solid',...mid);
        ribbon(side,s,d0,d1,p,q,SIDE,col(pick(palette.sidewalk,'road'+s.roadId+':'+sign,4),.96+(i%13)*.002));
        side.quad(world(s,d0,off[0],ROAD),world(s,d0,off[0],SIDE),world(s,d1,off[0],SIDE),world(s,d1,off[0],ROAD),col(0xaaa99a));
        if(roadIsWideEnough(s)&&!nearJunction(nearPt[0],nearPt[2],.8)){
          const t=sign*(h+.137);
          strip(side,s,d0,d1,.092,SIDE+.001,t,0xcac8ad);
          if(i>0&&(Math.round(i/1.95)%2===0))ribbon(side,s,d0+.003,Math.min(d1,d0+.019),p+.054,q-.047,SIDE+.002,col(0xa6a99c));
        }
      }
      if(!roadIsWideEnough(s)||dist>260||!fullMode&&dist>105)continue;
      const o=sign*(h+w*.59), accepted=(d,minDistance)=>{
        const [x,,z]=world(s,d,o,0);
        if(inWater(x,z)||inBuilding(x,z,.60)||nearJunction(x,z,5.2)||blocked(x,z,.81,s)||propOcc.get(x,z).some(q=>hypot(x-q[0],z-q[1])<minDistance))return false;
        propOcc.insert(x-7,z-7,x+7,z+7,[x,z]);return true;
      };
      const props=B('props',...mid), spacing=dist<100&&s.w>10?20.25:34.8;
      for(let d=spacing-rnd(seed,sign+15)*3-(s.travel%spacing);d<=s.l-1.2;d+=spacing){
        if(d<1.2||!accepted(d,3.0))continue;
        if((s.roadId+sign)%3===1||rnd(seed,d)>.43){
          palm(props,s,d,o,seed+sign+d,fullMode&&dist<47);counts.props.palms++;
        }else{
          lamp(props,s,d,o);counts.props.lamps++;
        }
      }
      if(fullMode&&dist<105&&s.w>=9.5&&s.l>19&&rnd(seed,20)>.68){
        const d=s.l*.73;
        if(accepted(d,3.1)){bench(props,s,d,o);counts.props.benches++;}
      }
    }
  }
  for(const {a,ss,r} of junctions){
    if(!fullMode||inWater(...a)||scenicDistance(...a)>142)continue;
    let signals=0;
    for(const {s,end} of ss){
      if(s.w<6.4||s.l<r+3.65)continue;
      const d=end?s.l-r-1.8:r+1.8,h=s.w/2,w=s.w>7.8?2.4:1.9;
      const M=B('paint',...a),o=h+w*.39,center=world(s,d,o,0);
      const pt=world(s,d,-o,0);
      // Major-street zebra + curb return; never stamp into a building or water surface.
      if(ss.filter(x=>x.s.w>=6.4).length<2||inWater(center[0],center[2])||inWater(pt[0],pt[2])||
          inBuilding(center[0],center[2])||inBuilding(pt[0],pt[2]))continue;
      const N=clamp(Math.floor(s.w/.8),7,22),p0=d-.99,p1=d+.99;
      for(let i=0;i<N;i++){
        const q=lerp(-h+.29,h-.29,(i+.5)/N);
        ribbon(M,s,p0,p1,q-.148,q+.148,.011,col(0xdae0ca,.92-i%3*.046));
      }
      const br=end?d-2.0:d+2.0;
      ribbon(M,s,br-.08,br+.08,s.oneway?-h+.21:.27,h-.21,.0108,col(0xd9dfcf));
      if(signals<2&&s.w>=9.4&&ss.length>=3){
        let p=world(s,d,o,0);
        if(!blocked(p[0],p[2],.38,s)&&!inBuilding(p[0],p[2],.48)){
          signal(B('props',...a),s,d,o);
          counts.props.signals++;signals++;
        }
      }
    }
  }
  counts.parkPalms=0;
  if(addedSouth)for(const b of greens){
    if(b.extent.w<13||b.extent.d<13||b.extent.w*b.extent.d>110000)continue;
    let placed=0;
    for(let x=b.extent.minX+6;x<b.extent.maxX-6;x+=17.5)for(let z=b.extent.minZ+6;z<b.extent.maxZ-6;z+=17.5){
      if(placed>=Math.min(38,Math.floor(Math.abs(area(b.p))/265))||scenicDistance(x,z)>125)continue;
      const X=x+(rnd(b.seed,Math.round(x+z))-.5)*7,Z=z+(rnd(b.seed,Math.round(x+z+3))-.5)*7;
      if(blocked(X,Z,2.23)||inBuilding(X,Z,1.5)||inWater(X,Z)||!inPoly(X,Z,b)||
          propOcc.get(X,Z).some(q=>hypot(X-q[0],Z-q[1])<7.4)||
          !inPoly(X-1.9,Z,b)||!inPoly(X+1.9,Z,b)||!inPoly(X,Z-1.9,b)||!inPoly(X,Z+1.9,b))continue;
      const s=segment([X,Z],[X+1,Z]);
      palm(B('props',X,Z),s,0,0,b.seed+'/'+Math.round(X)+'/'+Math.round(Z),false);
      propOcc.insert(X-8,Z-8,X+8,Z+8,[X,Z]);
      placed++;counts.parkPalms++;
    }
  }
  counts.ornamentalVergeM2=0;
  if(addedSouth&&fullMode){
    const used=new Grid(15);
    for(const s of segments){
      const mid=mix2(s.a,s.b,.5),sd=scenicDistance(...mid);
      if(s.l<27||s.w<8.5||s.w>22||s.bridge||s.grade||sd>105||s.walk)continue;
      for(const sign of [-1,1]){
        const depth=2.5+rnd('verge'+s.roadId,s.index+sign)*1.45,h=s.w*.5;
        const o=[sign*(h+3.0),sign*(h+3.0+depth)],q0=Math.min(...o),q1=Math.max(...o);
        const a=Math.min(5.8,s.l*.24),b=s.l-a;
        for(let d=a;d<b-5;d+=10.1){
          const e=Math.min(b,d+8.8),qc=(q0+q1)*.5,dd=(d+e)*.5,
                center=world(s,dd,qc,0);
          if(used.get(center[0],center[2]).some(p=>hypot(p[0]-center[0],p[1]-center[2])<8.2))continue;
          const clear=(p)=>!inWater(p[0],p[2])&&!inBuilding(p[0],p[2],.85)&&!blocked(p[0],p[2],1.0)&&!nearJunction(p[0],p[2],1.25);
          if(![center,world(s,d,q0,0),world(s,d,q1,0),world(s,e,q0,0),world(s,e,q1,0)].every(clear))continue;
          used.insert(center[0]-12,center[2]-12,center[0]+12,center[2]+12,[center[0],center[2]]);
          const Bk=B('land',...mid),shade=pick([0x879e79,0x8b9d82,0x8f9d73,0x809475],String(s.roadId),19);
          ribbon(Bk,s,d,e,q0,q1,GR+.013,col(shade));
          strip(Bk,s,d,e,.098,GR+.015,q1-.09,0xa4aa8d);
          strip(Bk,s,d,e,.098,GR+.015,q0+.09,0xa4aa8d);
          counts.ornamentalVergeM2+=Math.round((e-d)*depth);
        }
      }
    }
  }
  counts.quayM=0;
  // Interpretive promenade on the dry side of the actual bay/river edge. Not surveyed paths/fences.
  if(fullMode)for(const b of areas){
    if(b.extent.w<150||b.extent.d<120)continue;
    for(const s of outline(b.p)){
      const mid=mix2(s.a,s.b,.5),dist=scenicDistance(...mid);
      if(dist>265||s.l<1.7)continue;
      const eps=2.3, x0=world(s,s.l*.5,-eps,0);
      if(x0[0]<minX+2||x0[0]>maxX-2||x0[2]<minZ+2||x0[2]>maxZ-2)continue;
      const Bk=B('solid',...mid),P=B('props',...mid);
      for(let i=.045;i<s.l;i+=4.2){
        const d1=Math.min(i+4.135,s.l-.04),d=(i+d1)*.5;
        if(d1-i<.53)continue;
        const [x,,z]=world(s,d,-2.05,0),rock=world(s,d,.93,0);
        if(inWater(x,z)||!inWater(rock[0],rock[2])||inBuilding(x,z,.40)||blocked(x,z,.65))continue;
        const outside=world(s,d,-4.15,0);
        if(inBuilding(outside[0],outside[2],.20)||blocked(outside[0],outside[2],.11)||inWater(outside[0],outside[2]))continue;
        cube(Bk,s,i,d1,GR-.043,.13,-.353,.044,col(0xa6a898));
        ribbon(Bk,s,i,d1,-4.25,-.353,.023,col(0xb8b3a1,.99+(i%27)*.001));
        strip(Bk,s,i,d1,.12,.026,-3.57,0xc6c6ae);
        counts.quayM+=d1-i;
        // Mixed dark metal hand rails, benches, planted palms; all decorative.
        const end=world(s,d,-.54,0);
        if(i%8.4<.05||i%8.4>8.37)cylinder(P,end[0],end[2],SIDE,.9,.042,.034,0x465752,6);
        cube(P,s,i,d1,.892,.055,-.565,-.501,col(0x536b66));
        cube(P,s,i,d1,.51,.026,-.552,-.521,col(0x87948c));
        if(Math.round(i/4.2)%6===3){
          const [x,,z]=world(s,d,-3.15,0);
          if(!propOcc.get(x,z).some(q=>hypot(x-q[0],z-q[1])<5.6)){
            propOcc.insert(x-7,z-7,x+7,z+7,[x,z]);
            palm(P,s,d,-3.15,'quay/'+Math.round(x)+'/'+Math.round(z),dist<105);
            counts.props.palms++;
          }
        }
        if(Math.round(i/4.2)%11===4&&s.l>16){
          bench(P,s,d-.16,-1.61);
          counts.props.benches++;
        }
      }
    }
  }
  counts.quayM=Math.round(counts.quayM);
  counts.colliders=colliders.length;
  for(const b of lists.values()){
    if(!b.idx.length)continue;
    if(!mats.has(b.kind))mats.set(b.kind,material(b.kind));
    const m=b.mesh(mats.get(b.kind));
    m.name='BV city '+b.key;
    const tag=poi.get(b.key.split('/')[1]);
    if(tag){m.userData.landmark=tag;landmarkMeshes.push(m);}
    m.castShadow=b.kind==='solid'||b.kind==='props';
    m.receiveShadow=b.kind!=='water';
    root.add(m);
    counts.triangles+=b.idx.length/3;counts.meshes++;
    if(b.kind==='glass')counts.windowTriangles+=b.idx.length/3;
    counts.meshByKind[b.kind]=(counts.meshByKind[b.kind]||0)+1;
  }
  counts.drawCallsUnculled=counts.meshes;counts.landmarks=landmarks.length;
  // In the chase/low camera, cap occupancy past distance. Useful in dense downtown; no terrain or collision holes.
  function update(camera,distance=440){
    if(!camera?.position)return;
    const p=camera.position,max=Math.max(distance,190),v=new T.Vector3();
    for(const m of root.children){
      if(!(m.name.startsWith('BV city props/')||m.name.startsWith('BV city glass/')||m.name.startsWith('BV city paint/')))continue;
      v.copy(m.geometry.boundingSphere.center);root.localToWorld(v);
      const k=m.name.startsWith('BV city props/')?1:m.name.startsWith('BV city paint/')?1.25:1.38;
      m.visible=v.distanceToSquared(p)<(m.geometry.boundingSphere.radius+max*k)**2;
    }
  }
  function dispose(){
    for(const mesh of root.children)mesh.geometry.dispose();
    for(const m of mats.values())m.dispose();
    root.removeFromParent();root.clear();
  }
  function pickLandmark(raycaster){
    if(!raycaster?.intersectObjects)return null;
    const target=raycaster.intersectObjects(landmarkMeshes.filter(o=>o.visible),false)[0];
    if(!target)return null;
    // Use the small bounds pass of Three meshes. A click behind another façade must not select a hidden tower.
    const blockers=root.children.filter(o=>o.visible&&!o.userData.landmark&&o.name.startsWith('BV city solid/'));
    const obstruction=raycaster.intersectObjects(blockers,false)[0];
    if(obstruction && obstruction.distance+.065<target.distance)return null;
    return {...target.object.userData.landmark,distance:target.distance,point:target.point.toArray()};
  }
  scene.add(root);
  return {root,counts,colliders,deckSurfaces,landmarks,pickLandmark,update,dispose};
}
