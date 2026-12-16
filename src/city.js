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
function world(s,d,o,y){return[s.a[0]+s.ux*d+s.rx*o,y,s.a[1]+s.uz*d+s.rz*o];}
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
function drawRoad(B,r,p){
  const half=r.width/2,rr=[]; const z=ROAD+Math.min(.0004,Number(r.layer)||0)*.25;
  for(let i=0;i<p.length;i++){
    const t=tangentAt(p,i), here=i<p.length-1?direction(p[i],p[i+1]):direction(p[i-1],p[i]);
    const k=clamp(1/Math.max(.6,t[0]*here[0]+t[1]*here[1]),1,1.62);
    const side=[-t[1],t[0]];
    rr.push([offset(p[i],side,-half*k),offset(p[i],side,half*k)]);
  }
  for(let j=0;j<rr.length-1;j++){
    // Same material/color at junction overlaps. Triangle winding for positive Y.
    deck(B,rr[j][0],rr[j+1][0],rr[j+1][1],rr[j][1],z,col(palette.asphalt[0]));
  }
  if(r.loop===false||length(p[0],p.at(-1))>.1){
    for(const s of [p[0],p.at(-1)])fill(B,disk(...s,half,12),[],z,col(palette.asphalt[0]));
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
function facade(s,kind,H,seed,B,Glass,front,mode,foundation){
  const {l}=s;if(l<1.8||H<2.4)return;
  const tall=kind==='tower', wing=kind==='wing', park=kind==='park', neutral=pick(palette.inset,seed,4), accent=pick(palette.accent,seed,7);
  const trim=pick(palette.ledge,seed,8),siding=tall?pick(palette.tower,seed,3):pick(palette.stucco,seed,4);
  const store=pick(palette.store,seed,8);
  const shop=front&&H>=4.6&&!park&&!wing&&mode!=='skyline';
  const bay=shop?(tall?5.15:3.72):Math.min(3.1,H*.24),top=H-.44;
  const ground=Math.min(top,bay+foundation),x=.34,span=l-x*2;
  if(span<.6)return;
  if(mode==='skyline'){
    // Far façades retain visible floor/grouped window bands without submitting individual panes.
    const levels=Math.max(1,Math.min(34,Math.floor((H-foundation)/(tall?7.2:3.5))));
    if(tall)fac(Glass,s,.19,l-.38,foundation+2.18,Math.max(.1,H-foundation-2.62),col(pick(palette.tower,seed,71),.85),-.017);
    for(let j=0;j<levels;j++){
      const y=foundation+(H-foundation-.39)*(j+1)/(levels+1);
      if(!tall)fac(Glass,s,.58,l-1.16,y-.24,Math.min(1.49,H-.31-y),col(pick(palette.teal,seed,j+10),.84),-.023);
      fac(B,s,.018,l-.036,y-.45,tall?.125:.083,col(trim,.92),-.038);
    }
    return;
  }
  const story=H<8?Math.max(2.55,H-bay-.85):(tall?3.61:3.17);
  const stepX=park?5.7:(tall?3.15:3.26);const n=Math.max(1,Math.min(60,Math.floor(span/stepX+.3)));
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
      fac(Glass,s,.27,l-.54,ground,top-ground,col(pick(palette.tower,seed,27),.89),-.014);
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
export function buildCity({scene,map,detail='auto'}={}){
  if(!scene?.isObject3D||!map||!map.bounds)throw new Error('buildCity requires scene and metric map.bounds');
  let {minX,minZ,maxX,maxZ}=map.bounds;
  if(![minX,minZ,maxX,maxZ].every(Number.isFinite)||minX>=maxX||minZ>=maxZ||Math.max(maxX-minX,maxZ-minZ)>1e4)
    throw new Error('City extent must be finite and between 0 and 10000 metres.');
  const root=new T.Group(); root.name='Biscayne City · footprint-based';scene.add(root);
  const lists=new Map(),mats=new Map();
  const counts={buildings:0,water:0,parks:0,roads:0,segments:0,intersections:0,colliders:0,windowTriangles:0,triangles:0,meshes:0,drawCallsUnculled:0,props:{palms:0,lamps:0,benches:0,signals:0},meshByKind:{}};
  const B=(kind,x=0,z=0,far=false)=>{
    const t=far?'all':Math.floor(x/CS)+':'+Math.floor(z/CS),k=kind+'/'+t;
    if(!lists.has(k))lists.set(k,new Batch(kind,k));
    return lists.get(k);
  };
  const roads=new Grid(30), footprint=new Grid(22), waters=new Grid(72), lawns=new Grid(42), nodes=new Map(), propOcc=new Grid(8);
  const segments=[],areas=[],blgs=[],junctions=[];
  const blocked=(x,z,extra=0,unless=null)=>roads.get(x,z).some(o=>o!==unless&&d2(x,z,o)<=(o.w/2+extra)**2);
  const closest=(x,z)=>roads.get(x,z).reduce((d,s)=>Math.min(d,Math.sqrt(d2(x,z,s))-s.w/2),Infinity);
  const fullMode=detail!=='low';
  const race=clean(map.route?.map(o=>Array.isArray(o)?o:[o.x,o.z])||[]);
  const raceSeg=race.slice(1).map((p,i)=>segment(race[i],p)).filter(x=>x.l>.1);
  const raceDistance=(x,z)=>raceSeg.length?Math.sqrt(raceSeg.reduce((sum,s)=>Math.min(sum,d2(x,z,s)),Infinity)):45;
  const v2Opacity=fullMode?.42:.40;
  let id=0;
  for(const [i,r] of (map.roads||[]).entries()){
    const p=clean(r.points), w=clamp(Number(r.width)||7.4,1.9,38), walk=['pedestrian','footway','path','cycleway','steps'].includes(r.highway),
          bridge=!!r.bridge||Number(r.layer)>0&&r.highway!=='motorway_link';
    if(p.length<2)continue;
    const center=p[Math.floor(p.length/2)];counts.roads++;
    if(walk)counts.walks=(counts.walks||0)+1;
    const meta={...r,width:w};
    // Long ways split by adjacent segments so the GPU can frustum-cull street sheets.
    for(let j=0,travel=0;j<p.length-1;j++){
      const s=segment(p[j],p[j+1],{travel,w,roadId:i,index:j,id:id++,lanes:r.lanes,oneway:r.oneway===true||String(r.oneway)==='yes'||r.oneway==='1',
                          walk,bridge,r});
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
      drawRoad(B('road',...center),meta,p);
    }
  }
  for(const {a,ss} of nodes.values()){
    if(ss.length<3)continue;
    const veh=ss.filter(x=>!x.s.bridge&&!x.s.walk);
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
  for(const o of map.water||[]){
    const p=polygon(o.points);if(p.length<3||Math.abs(area(p))<.2)continue;
    const b={p,holes:(o.holes||[]).map(polygon).filter(h=>h.length>2),extent:span(p)};
    areas.push(b);waters.insert(...box2(p),b);
    fill(B('water',0,0,true),p,b.holes,WATER,col(0x3b9ba1));
    counts.water++;
  }
  const inWater=(x,z)=>waters.get(x,z).some(b=>inPoly(x,z,b));
  for(const o of map.parks||map.green||[]){
    const p=polygon(o.points);if(p.length<3||Math.abs(area(p))<1)continue;
    const b={p,holes:(o.holes||[]).map(polygon).filter(h=>h.length>2),extent:span(p)};
    lawns.insert(...box2(p),b);counts.parks++;
    fill(B('land',b.extent.x,b.extent.z),p,b.holes,GR+.009,col(pick(palette.ground,String(o.id||p[0]),7),.96));
  }
  fill(B('land',0,0,true),[[minX-53,minZ-53],[maxX+53,minZ-53],[maxX+53,maxZ+53],[minX-53,maxZ+53]],[],GR,col(0xa6ac9a));
  for(const [i,x] of (map.buildings||[]).entries()){
    const p=polygon(x.points);if(p.length<3||Math.abs(area(p))<.7)continue;
    const extent=span(p);
    if(!Number.isFinite(extent.w)||extent.w>1e3||extent.d>1e3)continue;
    const H=clamp(Number(x.height)||8.5,1.5,267),foundation=clamp(Number(x.minHeight)||0,0,H-.55),
       holes=(x.holes||[]).map(polygon).filter(h=>h.length>2),seed=String(x.id||p[0]||i);
    const tagged=String(x.building||x.kind||'');
    const type=tagged.includes('parking')?'park':H>27?'tower':H<6.2?'wing':rnd(seed,71)<.098&&H>11&&H<26?'park':'block';
    const rr=raceDistance(extent.x,extent.z);
    if(tagged==='roof'&&foundation===0){ // OSM covered loading/porch roof polygons are not full masonry walls.
      if(H<3.5)continue;
    }
    const b={p,extent,H,holes,type,foundation,seed,rr};
    footprint.insert(...box2(p),b);blgs.push(b);counts.buildings++;
  }
  const inBuilding=(x,z,eps=0)=>footprint.get(x,z).some(b=>inPoly(x,z,b)||eps>0&&outline(b.p).some(s=>d2(x,z,s)<eps*eps));
  const colliders=[];
  for(const b of blgs){
    const {x,z}=b.extent, seed=b.seed;
    const walls=B('solid',x,z),glass=B('glass',x,z),edges=outline(b.p),siding=b.type==='tower'?
      pick(palette.tower,seed,3):pick(palette.stucco,seed,4);
    fill(walls,b.p,b.holes,b.H,col(pick(palette.roof,seed,7),1.03));
    if(b.foundation>.25)fill(walls,b.p,b.holes,b.foundation,col(siding,.79));
    const mode=(b.rr>178||!fullMode&&b.rr>89)?'skyline':fullMode&&b.H>=3.1&&b.rr<76?'full':'reduced';
    const [cx,cz]=[b.extent.x,b.extent.z];
    for(const s of edges){
      const [sx,,sz]=world(s,s.l*.5,0,0);
      const near=closest(sx,sz),front=near<13.5 && !blocked(sx,sz);
      const shade=clamp01(.86+.07*s.ux-.06*s.uz+v2Opacity*.18);
      fac(walls,s,0,s.l,Math.max(GR,b.foundation),b.H-Math.max(GR,b.foundation),col(siding,shade));
      facade(s,b.type,b.H,seed+'/'+Math.round(s.a[0]*100)+','+Math.round(s.a[1]*100),walls,glass,front,mode,b.foundation);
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
    for(const h of b.holes)for(const s of outline(h)){
      // Courtyard inner side faces the hole; keep geometry visible from inside.
      fac(walls,segment(s.b,s.a),0,s.l,Math.max(GR,b.foundation),b.H-Math.max(GR,b.foundation),col(siding,.77));
    }
    if(b.H>45||mode==='full')roofObjects(walls,b,seed);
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
      if(nearJunction(x,z,2.5))return true;
      return roads.get(x,z).some(xtra=>xtra.roadId!==s.roadId&&!xtra.walk&&d2(x,z,xtra)<(xtra.w/2+.39)**2&&Math.abs(s.ux*xtra.ux+s.uz*xtra.uz)<.965);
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
      if(s.bridge||s.w>10){
        for(let k=0;k<s.l;k+=3.3)for(const o of [-h+.30,h-.30])marking(k,Math.min(s.l,k+3.2997),o,.078,0xc6cdbf);
      }
    }
    if(s.bridge||s.r.highway==='service'&&!s.r.name)continue;
    const dist=raceDistance(...mid);
    for(const sign of [-1,1]){
      const w=s.w>=12?2.53:s.w>6?1.86:s.w>4.6?1.28:.77;
      for(let i=0,curbStep=dist<100?1.95:4.1;i<s.l;i+=curbStep){
        const d0=i,d1=Math.min(s.l,i+curbStep),d=(d0+d1)*.5;
        if(d1-d0<.025)continue;
        const nearPt=world(s,d,sign*(h+.16),0), farPt=world(s,d,sign*(h+w),0);
        if(blocked(nearPt[0],nearPt[2],.16,s)||blocked(farPt[0],farPt[2],.13,s))continue;
        if(inWater(farPt[0],farPt[2]))continue;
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
    if(!fullMode||inWater(...a)||raceDistance(...a)>145)continue;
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
  counts.quayM=0;
  // Interpretive promenade on the dry side of the actual bay/river edge. Not surveyed paths/fences.
  if(fullMode)for(const b of areas){
    if(b.extent.w<150||b.extent.d<120)continue;
    for(const s of outline(b.p)){
      const mid=mix2(s.a,s.b,.5),dist=raceDistance(...mid);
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
    m.castShadow=b.kind==='solid'||b.kind==='props';
    m.receiveShadow=b.kind!=='water';
    root.add(m);
    counts.triangles+=b.idx.length/3;counts.meshes++;
    if(b.kind==='glass')counts.windowTriangles+=b.idx.length/3;
    counts.meshByKind[b.kind]=(counts.meshByKind[b.kind]||0)+1;
  }
  counts.drawCallsUnculled=counts.meshes;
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
  return {root,counts,colliders,update,dispose};
}
