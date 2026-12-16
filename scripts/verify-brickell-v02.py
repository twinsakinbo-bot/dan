"""Audit exact v0.2 runtime map and independently validate corresponding source edges."""
import importlib.util,collections,hashlib,json,gzip,math,struct,sys
from pathlib import Path
from osgeo import ogr
s=importlib.util.spec_from_file_location('build',Path(__file__).with_name('build-brickell-v02.py'))
M=importlib.util.module_from_spec(s);s.loader.exec_module(M)
B=M.B
raw=M.OUT.read_bytes();v=json.loads(raw)
baseline=json.loads(M.IN_OLD.read_text())
proof=json.loads(M.OUT.with_suffix('.proof.json').read_text())
assert hashlib.sha256(raw).hexdigest()==proof['outputSha256']
assert all(baseline[k]==v[k]for k in ('origin','spawn','checkpoints','route','routeName','routeLength'))
assert len(v['checkpoints'])==13 and v['routeLength']==1311.59
assert v['bounds']['minX']==baseline['bounds']['minX'] and v['bounds']['minZ']==baseline['bounds']['minZ']
assert abs(v['bounds']['maxZ']-1927.21)<.03
for p in M.pub.glob('source/*.osm.gz'):
 t=gzip.decompress(p.read_bytes())
 assert not any(q in t for q in (b' uid=',b' user=',b' changeset=',b' timestamp='))
root=M.merge(M.db(M.BASE_RAW),M.db(M.EXTRA_RAW));nodes=M.nds(root)
ways={w.get('id'):(M.refs(w),M.tags(w))for w in root.findall('way')}
restriction=M.restrict(root)
profiles={r['osmWay']:r for r in v['roads']if r.get('elevations')}
bridge_ids=set(v['bridgeProfiles'][0]['osmSpanWayIds'])
assert len(profiles)==11 and set(proof['routeProof']['outbound']['bridgeWayIds']).isdisjoint(proof['routeProof']['return']['bridgeWayIds'])
assert bridge_ids<=profiles.keys()
grouped=collections.defaultdict(list)
for r in v['roads']:
 assert r['osmWay'] in ways
 grouped[r['osmWay']].append(r)
north={'293375992','992945511','992945514','42599476','42601224'}
south=set(profiles)-north
good=0; grades=[]
for p in (v['connector']['outbound'],v['connector']['return']):
 assert len(p['points'])==len(p['sourceNodes'])==len(p['roadWayIds'])+1
 used=set()
 length=0.
 for idx,(a,z,w) in enumerate(zip(p['sourceNodes'],p['sourceNodes'][1:],p['roadWayIds'])):
  t0,t=ways[w]
  assert t.get('highway') in B.RCLASS and t.get('area')!='yes'
  assert all(t.get(key)not in ('private','no','customers','destination')for key in ('access','vehicle','motor_vehicle','motorcar'))
  if t.get('oneway')=='-1':t0=t0[::-1]
  assert (a,z)in zip(t0,t0[1:]) or (t.get('oneway')not in ('yes','1','true','-1') and (z,a)in zip(t0,t0[1:]))
  a0=nodes[a];z0=nodes[z]
  assert math.dist(a0,p['points'][idx])<.009 and math.dist(z0,p['points'][idx+1])<.009
  length+=math.dist(a0,z0)
  for test in range(5):
   q=tuple(a0[j]+(z0[j]-a0[j])*test*.25 for j in range(2))
   d=ogr.CreateGeometryFromWkt('POINT (%s %s)' % q)
   assert min(B.mkline(r['points']).Distance(d)for r in grouped[w])<.37,(w,q)
  if idx:
   prev=p['roadWayIds'][idx-1]
   for kind,to,key in restriction.get((a,prev),[]) if w!=prev else []:
    assert not (kind.startswith('only_')and w!=to) and not (kind.startswith('no_') and w==to)
  good+=1
  if w in profiles:used.add(w)
 assert abs(length-p['distanceM'])<.01
 assert (used<=north and p is v['connector']['return']) or (used<=south and p is v['connector']['outbound'])
 assert set(p['bridgeWayIds'])==used&bridge_ids
for lane in (north,south):
 paths=[profiles[x]for x in lane]
 for r in paths:
  ys=r['elevations'];pts=r['points']
  assert len(ys)==len(pts) and min(ys)>=0 and max(ys)<=6.3 and r['driveable']
  for a,z,y0,y1 in zip(pts,pts[1:],ys,ys[1:]):
   assert .003<math.dist(a,z)
   slope=abs(y1-y0)/math.dist(a,z)
   assert slope<=.081,(r['id'],slope)
   grades.append(slope)
 # Follow one-way endpoints. Horizontal coordinate and elevation lips must match between contiguous ways.
 starts={tuple(r['points'][0]):r for r in paths}
 ends={tuple(r['points'][-1]):r for r in paths}
 assert len(set(starts)-set(ends))==1 and len(set(ends)-set(starts))==1
 for q in set(starts)&set(ends):assert abs(starts[q]['elevations'][0]-ends[q]['elevations'][-1])<1e-8
 assert starts[next(iter(set(starts)-set(ends)))]['elevations'][0]==ends[next(iter(set(ends)-set(starts)))]['elevations'][-1]==0
for r in v['roads']:
 wet=M.intersects_water(B.mkline(r['points']),v['water'])
 if wet:
  assert r['osmWay'] in profiles and r['driveable'],r['osmWay']
  # Confirm the mesh carries appreciable height at actual open-water intersections.
  for a,b,y0,y1 in zip(r['points'],r['points'][1:],r['elevations'],r['elevations'][1:]):
   if M.intersects_water(B.mkline([a,b]),v['water']):assert min(y0,y1)>1.25
landmarks=json.loads((M.pub/'brickell-landmarks.json').read_text())
assert len(landmarks)==3 and all(any(q['id']==row['buildingId'] for q in v['buildings'])for row in landmarks)
sum0={'pass':True,'oldCourseExact':True,'source':M.OUT.name,'sha256':proof['outputSha256'],'directedEdgesChecked':good,
      'slopeMaximumPercent':round(100*max(grades),3),'allGradeEndpointsMatched':True,'newRoadWayIds':v['expansion']['newSourceRoadIds'],
      'newNamedRoads':len(v['expansion']['newNamedStreets']),'newBuildings':v['expansion']['newBuildingFootprints'],
      'connectorDistanceM':{k:v['connector'][k]['distanceM']for k in ('outbound','return')},'landmarks':len(landmarks),
      'note':'Exact map topology, coordinate and local elevation QA; game/browser/performance measured separately.'}
print(json.dumps(sum0,indent=2))
