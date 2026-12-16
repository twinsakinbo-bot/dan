#!/usr/bin/env python3
"""Offline deterministic ODbL geometry conversion. Run via /usr/bin/python3 (GDAL/OGR + GEOS)."""
import argparse, collections, gzip, hashlib, heapq, json, math, re
from pathlib import Path
from xml.etree import ElementTree as ET
from osgeo import ogr
ogr.UseExceptions()
BBOX=(-80.1995,25.7686,-80.1815,25.7832)
X0=(BBOX[0]+BBOX[2])/2; Y0=(BBOX[1]+BBOX[3])/2
MX=111320*math.cos(math.radians(Y0));MZ=110758.9
XY=lambda lon,lat:((lon-X0)*MX,(Y0-lat)*MZ)
west,south=XY(*BBOX[:2]);east,north=XY(*BBOX[2:])
LNW=(west,north);LNE=(east,north);LSE=(east,south);LSW=(west,south)
FETCH='2026-12-16'
CREDIT='© OpenStreetMap contributors · ODbL 1.0'
COUNT=collections.Counter()
SOURCE_HREF='https://api.openstreetmap.org/api/0.6/map?bbox='+','.join(map(str,BBOX))

def mkline(pts, kind=ogr.wkbLineString):
 l=ogr.Geometry(kind)
 for x,z in pts:l.AddPoint_2D(x,z)
 if kind==ogr.wkbLinearRing:l.CloseRings()
 return l
def polygon(pts, holes=()):
 p=ogr.Geometry(ogr.wkbPolygon)
 p.AddGeometry(mkline(pts,ogr.wkbLinearRing))
 for h in holes:p.AddGeometry(mkline(h,ogr.wkbLinearRing))
 return p
def leaves(g, expect):
 if g is None or g.IsEmpty():return
 if g.GetGeometryName()==expect:yield g
 elif g.GetGeometryName() in ('GEOMETRYCOLLECTION','MULTIPOLYGON','MULTILINESTRING'):
  for i in range(g.GetGeometryCount()):yield from leaves(g.GetGeometryRef(i),expect)
def simple_rings(g):
 return [coords(g.GetGeometryRef(i),True) for i in range(g.GetGeometryCount())]
def coords(g,ring=False):
 ls=[]
 for x,z,*_ in g.GetPoints():
  q=(round(x,2),round(z,2))
  if not ls or ls[-1]!=q:ls.append(q)
 if ring and ls and ls[0]==ls[-1]:ls.pop()
 return ls
clip=polygon([LNW,LNE,LSE,LSW])
def poly_parts(poly, tol, minarea=1):
 if not poly.IsValid():poly=poly.MakeValid()
 if not poly.Intersects(clip):return
 g=poly.Intersection(clip).SimplifyPreserveTopology(tol)
 for p in leaves(g,'POLYGON'):
  if p.GetArea()<minarea:continue
  rr=simple_rings(p)
  if not rr or len(rr[0])<3:continue
  # Use the renderer's explicit holes contract; unclosed point arrays.
  yield rr[0], [q for q in rr[1:] if len(q)>=3]
def tags(e):return {a.get('k'):a.get('v') for a in e.findall('tag')}
def source(raw):
 f=raw.read_bytes();f=gzip.decompress(f) if f[:2]==b'\x1f\x8b' else f
 d=ET.fromstring(f);return d,hashlib.sha256(f).hexdigest()
def chains(segs, *, reverse=True):
 # Assemble connected OSM ways by node IDs; keep coastline direction in original order.
 rest=list(segs); out=[]
 while rest:
  s=list(rest.pop(0));cont=True
  while cont:
   cont=False
   for i,t in enumerate(rest):
    if s[-1]==t[0]: s.extend(t[1:])
    elif s[0]==t[-1]: s=t[:-1]+s
    elif reverse and s[-1]==t[-1]:s.extend(t[:-1][::-1])
    elif reverse and s[0]==t[0]:s=t[1:][::-1]+s
    else:continue
    rest.pop(i);cont=True;break
  if len(s)>1: out.append(s)
 return out
RCLASS={
 'primary':(4,3.31),'secondary':(2,3.30),'tertiary':(2,3.17),'residential':(2,3.04),
 'unclassified':(2,3.04),'living_street':(1,3.75),'service':(1,3.95),
 'primary_link':(1,3.55),'secondary_link':(1,3.55),'tertiary_link':(1,3.35),
}
def num(t):
 try:return float(t)
 except (ValueError,TypeError):return None
def length(raw):
 if raw is None:return None
 m=re.fullmatch(r"\s*(\d+(?:\.\d+)?)\s*(m|ft|feet|')?\s*(?:(\d+(?:\.\d+)?)\s*\")?\s*",raw)
 if not m:return None
 a=float(m[1]);return a*.3048+float(m[3] or 0)*.0254 if m[2] and m[2]!='m' else a
def height(t):
 explicit=length(t.get('height'));floors=num(t.get('building:levels'))
 if explicit and .8<=explicit<=400:return round(explicit,1),'OSM height'
 if floors and 1<=floors<=100:return round(floors*3.28+(1.0 if t.get('roof:shape') not in ('flat',None) else 0),1),'Estimated from OSM levels'
 k=t.get('building')
 return ({'house':7.2,'hotel':22,'apartments':15.8,'retail':8.6,'commercial':12.4,'office':15.5,'parking':10.4,'garage':4.0,'hospital':15,'school':8.2,'roof':4.2,'shed':3.2,'train_station':12.5,'church':14,'museum':9.3,'service':5.4,'civic':13}.get(k,9.3),'Placeholder')
def build(path, river):
 top,h=source(path)
 nodes={x.get('id'):XY(float(x.get('lon')),float(x.get('lat'))) for x in top.findall('node')}
 ways={x.get('id'):([q.get('ref') for q in x.findall('nd')],tags(x)) for x in top.findall('way')}
 rels=top.findall('relation')
 print('BBOX OSM:',path,len(nodes),len(ways),len(rels),h)
 def loc(rr):return [nodes[x] for x in rr if x in nodes]
 def p_rel(rel, rways, pts):
  m=collections.defaultdict(list)
  for q in rel.findall('member'):
   if q.get('type')!='way':continue
   s=rways.get(q.get('ref'))
   if s and s[0]:m[q.get('role') or 'outer'].append(s[0])
  outs=chains(m['outer']);holes=chains(m['inner'])
  if not outs or any(x[0]!=x[-1] for x in outs+holes):return []
  out=[polygon([pts[x] for x in rr]) for rr in outs if len(rr)>3 and all(x in pts for x in rr)]
  for poly in out:
   for ls in holes:
    if len(ls)>3 and all(x in pts for x in ls) and poly.Contains(ogr.CreateGeometryFromWkt('POINT (%s %s)' % pts[ls[0]])):
     poly.AddGeometry(mkline([pts[x] for x in ls],ogr.wkbLinearRing))
  return out
 roads=[];buildings=[];water=[];row_graph={};footprints=[]
 for wid,(ids,t) in ways.items():
  if not ids or any(i not in nodes for i in ids):continue
  typ=t.get('highway');pts=loc(ids)
  if typ in RCLASS and t.get('area')!='yes' and len(pts)>1:
   bridge=t.get('bridge') not in ('no',None);tunnel=t.get('tunnel') not in ('no','building_passage',None)
   layer=int(num(t.get('layer')) or 0)
   if tunnel:COUNT['omitted_tunnel_ways']+=1;continue
   is1=t.get('oneway') in ('yes','1','true','-1') or t.get('junction')=='roundabout'
   reverse_oneway=t.get('oneway')=='-1'
   l0,w0=RCLASS[typ];lanes=min(8,max(1,int(num((t.get('lanes')or '').split(';')[0]) or (1 if is1 else l0))))
   ew=length(t.get('width'));widm=round(ew if ew and 2.5<=ew<=32 else lanes*w0+(1.4 if typ!='service' else .30),2)
   pts=pts[::-1] if reverse_oneway else pts
   row={'osmWay':wid,'width':widm,'widthSource':'OSM width' if ew and 2.5<=ew<=32 else 'Estimated from OSM lanes' if t.get('lanes') else 'Street-class default','name':t.get('name',''),'highway':typ,'lanes':lanes,'oneway':is1,'bridge':bridge,'layer':layer,'indoor':t.get('indoor')=='yes','access':t.get('access','')}
   data=mkline(pts).Intersection(clip).SimplifyPreserveTopology(.14)
   for idx,g in enumerate(leaves(data,'LINESTRING')):
    if g.Length()<2:continue
    cs=coords(g)
    if len(cs)<2:continue
    # GEOS preserves direction generally; explicitly enforce it for clipped one-way pieces.
    if is1:
     def distance_along(p):
      x,z=p;best=(float('inf'),0);prefix=0
      for a,b in zip(pts,pts[1:]):
       dx=b[0]-a[0];dz=b[1]-a[1];s2=dx*dx+dz*dz
       if not s2:continue
       f=max(0,min(1,((x-a[0])*dx+(z-a[1])*dz)/s2));rd=(a[0]+dx*f-x)**2+(a[1]+dz*f-z)**2
       best=min(best,(rd,prefix+f*math.sqrt(s2)));prefix+=math.sqrt(s2)
      return best[1]
     if distance_along(cs[0])>distance_along(cs[-1]):cs.reverse()
    roads.append({**row,'id':f'osm/way/{wid}#{idx}','points':cs})
   if not bridge and layer==0 and typ!='service' and t.get('access') not in ('private','no') and t.get('motor_vehicle')!='no':
    row_graph[wid]=ids[::-1] if reverse_oneway else ids, row
  if t.get('building') not in (None,'no') and len(pts)>=4 and ids[0]==ids[-1]:
   footprints.append((polygon(pts),t,f'osm/way/{wid}',wid))
  if (t.get('natural')=='water' or t.get('waterway')=='riverbank') and len(pts)>=4 and ids[0]==ids[-1]:
   for j,(rr,hh) in enumerate(poly_parts(polygon(pts),.48,20)):
    water.append({'id':f'osm/way/{wid}#{j}','name':t.get('name',''),'points':rr,'holes':hh})
 relation_members=set()
 for ro in rels:
  t=tags(ro);rel_id=ro.get('id')
  if t.get('type')!='multipolygon' or t.get('building') in (None,'no'):continue
  polys=p_rel(ro,ways,nodes)
  if not polys:COUNT['missing_relation_buildings']+=1;continue
  relation_members.update(k.get('ref')for k in ro.findall('member')if k.get('type')=='way')
  for j,p in enumerate(polys):footprints.append((p,t,f'osm/relation/{rel_id}#{j}',None))
 for p,t,bid,wid in footprints:
  if wid in relation_members:continue
  h0,hs=height(t);mh=length(t.get('min_height')) or max(0,(num(t.get('building:min_level')) or 0)*3.28)
  for j,(rr,hh) in enumerate(poly_parts(p,.36,5)):
   buildings.append({'id':bid if j==0 else f'{bid}/{j}','points':rr,'holes':hh,'name':t.get('name',''),'height':h0,'minHeight':round(mh,2) if mh<h0 else 0,'heightSource':hs,'kind':t.get('building','yes')})
 # Directed OSM coastline (land left, water right) crossing the bbox south–north.
 c=chains([ids for ids,t in ways.values() if t.get('natural')=='coastline'],reverse=False)
 co=max([q for q in c if q[0]!=q[-1]],key=len)
 shore=loc(co)
 assert shore[0][1]>south and shore[-1][1]<north, (shore[0],shore[-1])
 bay=polygon(shore+[(east+300,north-1000),(east+300,south+1000)])
 for island in c:
  if island[0]==island[-1] and len(island)>3:
   px=polygon(loc(island))
   if px.IsValid():bay=bay.Difference(px)
 river_hash=None
 if river and river.exists():
  riv,river_hash=source(river)
  n1={x.get('id'):XY(float(x.get('lon')),float(x.get('lat'))) for x in riv.findall('node')}
  w1={x.get('id'):([q.get('ref') for q in x.findall('nd')],tags(x)) for x in riv.findall('way')}
  for ro in riv.findall('relation'):
   if ro.get('id')!='10054043':continue
   for p in p_rel(ro,w1,n1):
    if not p.IsValid():p=p.MakeValid()
    if p.Intersects(clip):
     bay=bay.Union(p)
     COUNT['miami_river_relation']+=1
 for j,(rr,hh) in enumerate(poly_parts(bay,.58,100)):
  water.append({'id':f'osm/coastline+water/{j}','name':'Biscayne Bay / Miami River edge' if COUNT['miami_river_relation'] else 'Biscayne Bay','points':rr,'holes':hh})
 result, route_meta=choose_route(nodes,row_graph)
 used=set(route_meta['osmWays'])
 for rr in roads:
  if rr['osmWay'] in used:rr['raceRoute']=True
 hist=collections.Counter(a['heightSource'] for a in buildings)
 meta={
  'version':1,'regionName':'Downtown Miami · Bayfront District','attribution':CREDIT,
  'attributionUrl':'https://www.openstreetmap.org/copyright','dataLicense':'ODbL-1.0','dataLicenseUrl':'https://opendatacommons.org/licenses/odbl/1-0/','origin':{'lon':X0,'lat':Y0,'coordinates':'X east, Y up, Z south; metres'},
  'bounds':{'minX':round(west,2),'maxX':round(east,2),'minZ':round(north,2),'maxZ':round(south,2)},
  'source':{'retrievedUtcDate':FETCH,'osmBbox':BBOX,'osmBboxUrl':SOURCE_HREF,'osmBboxSha256':h,'miamiRiverFullUrl':'https://api.openstreetmap.org/api/0.6/relation/10054043/full' if river_hash else None,'miamiRiverFullSha256':river_hash,'attributedBuildingHeights':hist},
  'roads':roads,'buildings':buildings,'water':water,**result
 }
 return meta, {'conversionDiagnostics':COUNT,'source':meta['source'],'roadFeatures':len(roads),'walkableBuildingFootprints':len(buildings),'waterFeatures':len(water),'routeProof':route_meta}
def choose_route(nodes,row_graph):
 E=collections.defaultdict(list);ident={}; rawrefs={}
 names=collections.defaultdict(set)
 for wid,(ids,row) in row_graph.items():
  for i,j in zip(ids,ids[1:]):
   if not(clip_contains(nodes[i],45) and clip_contains(nodes[j],45)):continue
   if i==j or nodes[i]==nodes[j]:continue
   L=math.dist(nodes[i],nodes[j]);E[i].append((j,L,wid))
   if not row['oneway']:E[j].append((i,L,wid))
   ident[wid]=row
   if row['name']:
    names[row['name']].update((i,j))
   rawrefs[i]=nodes[i];rawrefs[j]=nodes[j]
 def path(a,b, allowed):
  q=[(0,a)];dist={a:0};prev={}
  while q:
   u,v=heapq.heappop(q)
   if v==b:
    li=[]
    while v!=a:
     x,w,y=prev[v];li.insert(0,(x,v,w,y));v=x
    return li
   if u>dist[v]:continue
   for n,L,wid in E[v]:
    rw=ident[wid];name=rw['name']
    if name not in allowed and (name or not rw['highway'].endswith('_link')):continue
    nd=u+L
    if nd<dist.get(n,math.inf):dist[n]=nd;prev[n]=(v,wid,L);heapq.heappush(q,(nd,n))
 ref='Biscayne Boulevard';ns='Northeast 2nd Avenue'
 norths=['Northeast 6th Street','Northeast 4th Street','Northeast 3rd Street']
 souths=['Northeast 2nd Street','Northeast 5th Street','Northeast 1st Street','East Flagler Street']
 candidates=[]
 for hi in norths:
  for lo in souths:
   for se in sorted(names[ref]&names[lo]):
    for ne in sorted(names[ref]&names[hi]):
     if rawrefs[se][1]<rawrefs[ne][1]+40:continue
     for nw in sorted(names[ns]&names[hi]):
      for sw in sorted(names[ns]&names[lo]):
       s=[path(a,b,{nm}) for (a,b,nm) in [(se,ne,ref),(ne,nw,hi),(nw,sw,ns),(sw,se,lo)]]
       if not all(s):continue
       legs=sum(s,[]);meters=sum(l[-1]for l in legs)
       if not 650<=meters<=1850:continue
       if len(set(l[0]for l in legs))!=len(legs):continue
       # Favor the longer showcase over a single tiny block, bounded in the real playable district.
       score=abs(1280-meters)
       candidates.append((score,legs))
 if not candidates:raise ValueError('no legal directed grid loop')
 _,edges=min(candidates)
 meters=sum(e[-1]for e in edges);origin=nodes[edges[0][0]]
 def along(t):
  t%=meters
  for i,j,w,L in edges:
   if t<=L:
    a,b=nodes[i],nodes[j];f=t/L;x=a[0]+(b[0]-a[0])*f;z=a[1]+(b[1]-a[1])*f
    return (round(x,2),round(z,2),math.atan2(b[0]-a[0],b[1]-a[1]),w)
   t-=L
  raise ValueError('race interpolation failed')
 def rotate_data(l):
  return l
 spawn_offset=24
 x,z,y,w=along(spawn_offset)
 cp=[]
 segments=[];cum=0;prev=None
 for a,b,w0,L in edges:
  n=ident[w0]['name']
  if n!=prev:segments.append((cum,n));prev=n
  cum+=L
 # Mark points just after actual turns and every ~120m on longer segments; finish at spawn.
 t_unique={0.,meters}
 for i,(d,n) in enumerate(segments):
  e=segments[i+1][0] if i+1<len(segments) else meters
  for t in (d+14,):
   if e-t>12:t_unique.add(t)
  for j in range(1,math.floor((e-d)/115)+1):
   t=d+j*(e-d)/(math.floor((e-d)/115)+1)
   if min(e-t,t-d)>19:t_unique.add(t)
 stamps=sorted(((t-spawn_offset)%meters for t in t_unique if (t-spawn_offset)%meters>24),key=float)
 use=[]
 for t in stamps:
  if not use or t-use[-1]>=31:use.append(t)
 if use[-1]>meters-39:use.pop()
 use.append(meters)
 for idx,t in enumerate(use):
  a,b,yw,w=along(t+spawn_offset)
  label='Start / Finish · '+ident[w]['name'] if idx==len(use)-1 else ident[w]['name'] or 'Connecting lane'
  cp.append({'x':a,'z':b,'name':label,'yaw':round(yw,6),'width':ident[w]['width'],'distance':round(t,2)})
 pts=[(round(nodes[a][0],2),round(nodes[a][1],2)) for a,_,_,_ in edges]
 # Rotate route polyline so it starts and ends at the regular spawn point.
 cut=next(k for k in range(len(edges)) if sum(e[-1] for e in edges[:k+1])>=spawn_offset)
 pts=[(x,z)]+pts[cut+1:]+pts[:cut+1]+[(x,z)]
 meta={'metres':round(meters,2),'osmWays':sorted(set(w for _,_,w,_ in edges)),'directedNodeChain':[row[0] for row in edges]+[edges[-1][1]],'streetSequence':[n for _,n in segments],'checkpointCount':len(cp),'spawnDistanceFromIntersectionM':spawn_offset,'obeysOneWayTags':True,'surfaceRoadsOnly':True}
 return {'spawn':{'x':x,'z':z,'yaw':round(y,6)},'checkpoints':cp,'route':pts,'routeName':'Bayfront Circuit','routeLength':round(meters,2)},meta
def clip_contains(p,m=0):
 x,z=p;return west+m<x<east-m and north+m<z<south-m

def main():
 p=argparse.ArgumentParser();p.add_argument('osm',type=Path);p.add_argument('out',type=Path);p.add_argument('--river',type=Path);a=p.parse_args()
 map_data,meta=build(a.osm,a.river);dest=a.out
 dest.parent.mkdir(parents=True,exist_ok=True)
 dest.write_text(json.dumps(map_data,ensure_ascii=False,sort_keys=True,separators=(',',':'))+'\n')
 meta['outputSha256']=hashlib.sha256(dest.read_bytes()).hexdigest();meta['outputBytes']=dest.stat().st_size
 dest.with_suffix('.proof.json').write_text(json.dumps(meta,indent=2,ensure_ascii=False)+'\n')
 summary={k:v for k,v in meta.items()if k!='routeProof'};summary['route']={k:v for k,v in meta['routeProof'].items()if k!='directedNodeChain'}
 print(json.dumps(summary,indent=2))
if __name__=='__main__':main()
