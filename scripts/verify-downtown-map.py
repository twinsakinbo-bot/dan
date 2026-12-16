#!/usr/bin/env python3
"""Source-grounded offline acceptance, not a game or driving performance test."""
import sys, json, gzip, math, hashlib, collections
from pathlib import Path
from xml.etree import ElementTree as ET
from osgeo import ogr
D=Path(sys.argv[1]) if len(sys.argv)>1 else Path('public/data')
map_path=D/'downtown-miami.json';p=json.loads((D/'downtown-miami.proof.json').read_text())
b=map_path.read_bytes();assert hashlib.sha256(b).hexdigest()==p['outputSha256']
m=json.loads(b)
R=ET.fromstring(gzip.decompress((D/'source/downtown-miami.osm.gz').read_bytes()))
node={a.get('id'):(float(a.get('lon')),float(a.get('lat'))) for a in R.findall('node')}
way={}
def tag(e):return {x.get('k'):x.get('v')for x in e.findall('tag')}
for w in R.findall('way'):
 way[w.get('id')]=([a.get('ref') for a in w.findall('nd')],tag(w))
X0,Y0=m['origin']['lon'],m['origin']['lat']; sx=111320*math.cos(math.radians(Y0));sz=110758.9
xyz=lambda p:((p[0]-X0)*sx,(Y0-p[1])*sz)
proof=p['routeProof'];path=proof['directedNodeChain'];route_ids=set(proof['osmWays'])
closed=path[0]==path[-1] and len(set(path[:-1]))==len(path)-1
assert closed
restricted=[]
chains=[]
for a,c in zip(path,path[1:]):
 opts=[]
 for wid in sorted(route_ids):
  ids,t=way[wid];bridge=t.get('bridge')not in (None,'no');tunnel=t.get('tunnel') not in (None,'no','building_passage');oneway=t.get('oneway')
  assert not bridge and not tunnel and float(t.get('layer','0'))==0
  assert t.get('access')not in ('private','no') and t.get('motor_vehicle')!='no' and t.get('vehicle')!='no'
  assert t['highway'] in ('primary','secondary','tertiary')
  if oneway=='-1':ids=ids[::-1]
  match=any((a,c)==(x,y) or (oneway not in ('yes','1','true','-1') and (c,a)==(x,y)) for x,y in zip(ids,ids[1:]))
  if match:opts.append(wid)
 assert len(opts)==1,(a,c,opts)
 chains.append(opts[0])
restrictions=[]
for r in R.findall('relation'):
 t=tag(r);mode=t.get('restriction','')
 if t.get('type')!='restriction' or not mode:continue
 mem={x.get('role'):x.get('ref') for x in r.findall('member')}
 if mem.get('via') not in path:continue
 i=path.index(mem['via']);prev=chains[i-1];curr=chains[i%len(chains)]
 if mem.get('from')!=prev:continue
 assert not (mode.startswith('no_') and curr==mem.get('to')) and not (mode.startswith('only_') and curr!=mem.get('to')),(r.get('id'),mode)
 restrictions.append(r.get('id'))
route=m['route'];sp=(m['spawn']['x'],m['spawn']['z']);checks=m['checkpoints']
assert tuple(route[0])==sp==tuple(route[-1])==(checks[-1]['x'],checks[-1]['z'])
dist=sum(math.dist(a,b) for a,b in zip(route,route[1:]))
assert abs(dist-m['routeLength'])<.15,(dist,m['routeLength'])
dist_genuine=sum(math.dist(xyz(node[a]),xyz(node[c])) for a,c in zip(path,path[1:]))
assert abs(dist_genuine-dist)<.15
def distance(p,a,b):
 dx=b[0]-a[0];dy=b[1]-a[1];q=dx*dx+dy*dy
 f=max(0,min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/q))if q else 0
 return math.dist(p,(a[0]+f*dx,a[1]+f*dy))
devi=[]
for c in checks:
 pos=c['x'],c['z']
 devi.append(min(distance(pos,a,b)for a,b in zip(route,route[1:])))
assert max(devi)<.03
assert all(a['distance']<b['distance']for a,b in zip(checks,checks[1:]))
for r in m['roads']:
 assert r['name']==way[r['osmWay']][1].get('name','')
 if not r.get('raceRoute'):continue
 assert r['osmWay'] in route_ids
 outer=[xyz(node[q])for q in way[r['osmWay']][0]]
 assert all(min(distance(pos,a,b)for a,b in zip(outer,outer[1:]))<.19 for pos in r['points'])
def ring(seq):
 g=ogr.Geometry(ogr.wkbLinearRing)
 for a,z in seq:g.AddPoint_2D(a,z)
 g.CloseRings();return g
def poly(o):
 g=ogr.Geometry(ogr.wkbPolygon);g.AddGeometry(ring(o['points']))
 for hh in o['holes']:g.AddGeometry(ring(hh))
 if not g.IsValid():g=g.MakeValid()
 return g
g=ogr.Geometry(ogr.wkbLineString)
for a,z in route:g.AddPoint_2D(a,z)
water_intersection=sum(g.Intersection(poly(w)).Length()for w in m['water'])
assert water_intersection<.01
building_intersections=[]
for q in m['buildings']:
 if q.get('minHeight',0)>3:continue
 t=g.Intersection(poly(q)).Length()
 if t>.02:building_intersections.append({'id':q['id'],'name':q['name'],'metres':round(t,3)})
assert not building_intersections,building_intersections
print(json.dumps({
 'passed':True,'roadFeatures':len(m['roads']),'buildingFootprints':len(m['buildings']),
 'waterPolygons':len(m['water']),'directedSourceEdgeCount':len(chains),'mappedOsmTurnRestrictionsChecked':restrictions,
 'courseLengthM':round(dist,2),'checkpointCenterlineMaxDeviationM':round(max(devi),5),
 'waterIntersectionM':water_intersection,'buildingCollisionWithRoute':building_intersections,
 'note':'Source map snapshot and digital plan check, not real-world driving advice, street conditions or in-game physics.'
},indent=2))
