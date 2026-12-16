#!/usr/bin/env python3
"""Reproducible v0.2 union map, camera grade metadata and directed Brickell connector proof."""
import argparse,collections,gzip,hashlib,heapq,importlib.util,json,math,re,tempfile
from pathlib import Path
from xml.etree import ElementTree as E
from osgeo import ogr
load=importlib.util.spec_from_file_location('downtown',Path(__file__).with_name('build-downtown-map.py'))
B=importlib.util.module_from_spec(load);load.loader.exec_module(B)
P=Path(__file__).resolve().parents[1]
pub=P/'public/data'
BASE_RAW=pub/'source/downtown-v02-options.osm.gz'
EXTRA_RAW=pub/'source/brickell-miami.osm.gz'
RIV=pub/'source/miami-river.osm.gz'
PROFILE=pub/'source/brickell-approved-profile.json'
OUT=pub/'miami-v02.json'
IN_OLD=pub/'downtown-miami.json'
EXT=(-80.1955,25.7585,-80.1815,25.7719)
EXT_W,EXT_S=B.XY(*EXT[:2]);EXT_E,EXT_N=B.XY(*EXT[2:])
foot_south=B.polygon([(EXT_W,B.south),(EXT_E,B.south),(EXT_E,EXT_S),(EXT_W,EXT_S)])
full_coverage=B.clip.Union(foot_south)
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def db(p):
 d=p.read_bytes();return E.fromstring(gzip.decompress(d) if d[:2]==b'\x1f\x8b' else d)
def merge(a,b):
 root=E.Element('osm',attrib=a.attrib);root.append(a.find('bounds'))
 for k in ('node','way','relation'):
  z={e.get('id'):e for e in b.findall(k)}
  z.update((e.get('id'),e)for e in a.findall(k))
  root.extend(z.values())
 return root
def tags(w):return B.tags(w)
def refs(w):return [x.get('ref')for x in w.findall('nd')]
def setbox(g):
 B.clip=g;B.south=EXT_S
 assert B.clip.IsValid()
def nds(root):
 return {a.get('id'):B.XY(float(a.get('lon')),float(a.get('lat'))) for a in root.findall('node')}
def project(p):
 return [(round(a,2),round(z,2))for a,z in p]
def y_at(p,samples):
 x,z=p
 j=0
 if z<=samples[0][0] or z>=samples[-1][0]:return 0.
 for (a,y0),(b,y1) in zip(samples,samples[1:]):
  if a<=z<=b:return round(y0+(z-a)/(b-a)*(y1-y0),4)
 return 0.
def y_per_road(r,samples):
 pp=[];me=[]
 for a,b in zip(r['points'],r['points'][1:]):
  zs=[z for z,_ in samples if min(a[1],b[1])+.007<z<max(a[1],b[1])-.007]
  if a[1]>b[1]:zs=zs[::-1]
  pts=[a]+[[round(a[0]+(b[0]-a[0])*(z-a[1])/(b[1]-a[1]),2),round(z,2)] for z in zs]
  for p in pts:
   if not pp or p!=pp[-1]:pp.append(p)
 pp.append(r['points'][-1])
 for p in pp:me.append(y_at(p,samples))
 return {**r,'points':pp,'elevations':me,'bridgeName':'Brickell Avenue Bridge','driveable': True,'hasTestedGrade':True,'district':'River Crossing'}
def intersects_water(line,water):
 for w in water:
  if line.Intersection(B.polygon(w['points'],w.get('holes',[]))).Length()>.15:return True
 return False
def trimmed(poly,g):
 if not poly.IsValid():poly=poly.MakeValid()
 if not poly.Intersects(g):return []
 anded=poly.Intersection(g).SimplifyPreserveTopology(.37);out=[]
 for p in B.leaves(anded,'POLYGON'):
   if p.GetArea()<6:continue
   ring=B.simple_rings(p)
   if len(ring[0])>=3:out.append((ring[0],[q for q in ring[1:] if len(q)>=3]))
 return out
def restrict(root):
 out=collections.defaultdict(list)
 for r in root.findall('relation'):
  t=tags(r);kind=t.get('restriction:motorcar') or t.get('restriction')
  if not t.get('type','').startswith('restriction') or not kind:continue
  if any(x in (t.get('except') or '').split(';')for x in ('motorcar','motor_vehicle')):continue
  m={p.get('role'):(p.get('type'),p.get('ref'))for p in r.findall('member')}
  if not all(x in m for x in ('from','to','via')):continue
  (k,v)=m['via']
  if k=='node':out[(v,m['from'][1])].append((kind,m['to'][1],r.get('id')))
 return out
def directed_route(graph,nodes,rr,start,end,span_ids, require_bridge=True):
 # State includes prior way for via-node turn restrictions. Labelled paths may not use a second crossing.
 Q=[(0,str(start),'',False)];score={(str(start),'',False):0};prev={}
 while Q:
  dist,n,w,used=heapq.heappop(Q)
  if dist!=score[(n,w,used)]:continue
  if n==end and (used or not require_bridge):
   seq=[];state=(n,w,used)
   while state in prev:
    parent,row=prev[state];seq.insert(0,(parent[0],state[0],row));state=parent
   return seq,dist
  for k,v,l in graph[n]:
   if any((kind.startswith('only_') and v!=req) or (kind.startswith('no_') and v==req)
          for kind,req,tid in (rr.get((n,w),[])if v!=w else [])):continue
   z=(k,v,used or v in span_ids);sc=dist+l
   if sc<score.get(z,math.inf):score[z]=sc;prev[z]=((n,w,used),v);heapq.heappush(Q,(sc,*z))
 return None
def index_graph(root,profile_ids,span_ids,water):
 pts=nds(root);d=collections.defaultdict(list);rev=collections.defaultdict(list);accepted=set()
 tile_extent=B.clip
 for way in root.findall('way'):
  w=way.get('id');ids=refs(way);t=tags(way)
  if len(ids)<2 or any(q not in pts for q in ids) or t.get('highway') not in B.RCLASS or t.get('area')=='yes':continue
  if any(t.get(k) in ('private','customers','no','destination') for k in ('access','vehicle','motor_vehicle','motorcar')) or t.get('indoor')=='yes':continue
  if w not in profile_ids:
   if t.get('layer')not in (None,'0') or t.get('tunnel')not in (None,'no') or t.get('bridge')not in (None,'no'):continue
  k=t.get('oneway');one=(k in ('yes','true','1','-1') or t.get('junction')=='roundabout')
  if k=='-1':ids=ids[::-1]
  for a,c in zip(ids,ids[1:]):
   if a==c:continue
   pa,pc=pts[a],pts[c]
   if not all(tile_extent.Intersects(ogr.CreateGeometryFromWkt('POINT (%s %s)' % uv))for uv in (pa,pc)):continue
   if w not in span_ids and w not in profile_ids and intersects_water(B.mkline([pa,pc]),water):continue
   m=math.dist(pa,pc);d[a].append((c,w,m));rev[c].append((a,w,m));accepted.add(w)
   if not one:d[c].append((a,w,m));rev[a].append((c,w,m))
 return d,rev,pts,accepted
def reachable(graph,seed):
 seen={seed};queue=collections.deque([seed])
 while queue:
  n=queue.popleft()
  for v,_,_ in graph[n]:
   if v not in seen:seen.add(v);queue.append(v)
 return seen
def parks(root):
 pts=nds(root);out=[]
 allowed={'park','playground','garden','recreation_ground'}
 for w in root.findall('way'):
  t=tags(w);ids=refs(w)
  if len(ids)<4 or ids[0]!=ids[-1] or t.get('leisure',t.get('landuse'))not in allowed or any(n not in pts for n in ids):continue
  poly=B.polygon([pts[n]for n in ids])
  for i,(p,hh) in enumerate(trimmed(poly,full_coverage)):
   if len(p)<3:continue
   out.append({'id':f'osm/way/{w.get("id")}#{i}','name':t.get('name',''),'points':p,'holes':hh})
 return out
def main():
 args=argparse.ArgumentParser()
 args.add_argument('--out',type=Path,default=OUT)
 a=args.parse_args()
 original=json.loads(IN_OLD.read_text());baseline_bytes=sha(IN_OLD)
 assert original['version']==1 and len(original['checkpoints'])==13
 merged=merge(db(BASE_RAW),db(EXTRA_RAW))
 profile=json.loads(PROFILE.read_text());profile_ids=set(profile['roads']);span_ids=set(profile['spanWayIds'])
 by_road=profile['roads']
 input_proof=json.loads((pub/'source'/'brickell-acquisition.json').read_text())
 assert profile['profileClass'] in ('Measured LiDAR + normalized game approach elevations','Measured LiDAR anchored to smooth game transitions')
 assert span_ids and span_ids.issubset(profile_ids)
 for way,samples in by_road.items():
  assert len(samples)>=2 and samples[0][0]<samples[-1][0]
 setbox(full_coverage)
 with tempfile.TemporaryDirectory() as tt:
  mp=Path(tt)/'merged.osm';E.ElementTree(merged).write(mp,encoding='utf-8')
  candidate,meta=B.build(mp,RIV)
 D,R,pts,d_ids=index_graph(merged,profile_ids,span_ids,candidate['water'])
 byrestriction=restrict(merged)
 proof0=json.loads((pub/'downtown-miami.proof.json').read_text())
 start=proof0['routeProof']['directedNodeChain'][0]
 # Real public junction on mainland Brickell; nearest allowed node to Brickell Ave at SE 12th Street.
 goto=B.XY(-80.19126,25.76220)
 reachable_both=reachable(D,start)&reachable(R,start)
 southern=[n for n in reachable_both if pts[n][1]>B.XY(-80.19126,25.76650)[1] and len(D[n])>=2]
 assert southern, 'No connected public southern roads'
 end=min(southern,key=lambda n:math.dist(pts[n],goto))
 def proof(a,b):
  s0=directed_route(D,pts,byrestriction,a,b,span_ids)
  assert s0,'No legal directed bridge route '+a+' '+b
  route,length=s0
  assert len(set(q[0]for q in route))==len(route), 'Repeated node in chosen connector'
  return {'sourceNodes':[q[0]for q in route]+[route[-1][1]],'roadWayIds':[q[2]for q in route],'distanceM':round(length,2),'points':project([pts[q[0]]for q in route]+[pts[route[-1][1]]]),'bridgeWayIds':sorted({q[2]for q in route}&span_ids)}
 outbound=proof(start,end);inbound=proof(end,start)
 assert set(outbound['bridgeWayIds']).isdisjoint(inbound['bridgeWayIds'])
 accepted={w for n in reachable_both for v,w,_ in D[n] if v in reachable_both}
 # Preserve original road surface away from the measured grade and river closure exclusions.
 base_roads=[]
 old_zone=set(r['osmWay']for r in original['roads'])
 for r in original['roads']:
  if r['osmWay'] in profile_ids:continue
  # No rendering of another unprofiled crossing as an apparently drivable flat deck.
  if intersects_water(B.mkline(r['points']),candidate['water']):
   if r.get('raceRoute'):raise RuntimeError('Incomplete original cert')
   continue
  base_roads.append(r)
 extras=[];profile_roads=[]
 for r in candidate['roads']:
  w=r['osmWay']
  if w in profile_ids:
   assert w in accepted
   sr=y_per_road(r,by_road[w]);assert any(y>0 for y in sr['elevations'])
   profile_roads.append(sr)
   continue
  if w not in accepted:continue
  # Only the additional south coverage. Existing clipped building and pavement stays stable.
  g=B.mkline(r['points']).Intersection(foot_south)
  for k,o in enumerate(B.leaves(g,'LINESTRING')):
   if o.Length()<1.5 or intersects_water(o,candidate['water']):continue
   rr=B.coords(o)
   if len(rr)<2:continue
   extras.append({**r,'id':r['id']+'/brickell/'+str(k),'points':rr,'district':'Brickell','driveable':True})
 assert extras and profile_roads
 checkroads={r['osmWay']for r in extras+profile_roads+base_roads}
 assert set(outbound['roadWayIds']+inbound['roadWayIds'])<=checkroads
 existing={r['id'].split('#')[0].split('/')[0]+'/'+r['id'].split('/')[1]+'/'+r['id'].split('/')[2].split('#')[0] for r in original['buildings']}
 buildings=[]
 for r in candidate['buildings']:
  parts=r['id'].split('/');sid='/'.join(parts[:2]+[parts[2].split('#')[0]])
  if sid in existing:continue
  p=B.polygon(r['points'],r.get('holes',[]))
  for k,(ring,hh) in enumerate(trimmed(p,foot_south)):
   buildings.append({**r,'id':r['id']+'/brickell/'+str(k),'points':ring,'holes':hh,'district':'Brickell'})
 selected={r['osmWay'] for r in extras}
 source_names={r['name'] for r in original['roads'] if r['name']}
 new_names=sorted({r['name']for r in extras if r['name'] not in source_names and r['name']})
 road_link={'id':'brickell-connector','name':'Brickell Avenue Crossing','start':outbound['points'][0],'brickellJunction':outbound['points'][-1],'outbound':outbound,'return':inbound}
 parts=[B.simple_rings(p)[0] for p in B.leaves(full_coverage,'POLYGON')]
 out={**original,'regionName':'Downtown Miami + Brickell','roads':base_roads+profile_roads+extras,'buildings':original['buildings']+buildings,'water':candidate['water'],'parks':parks(merged),
      'bounds':{**original['bounds'],'maxZ':round(EXT_S,2)},'coveragePolygons':parts,'districts':[{'name':'Downtown','coverage':'v0.1 Bayfront District'},{'name':'Brickell','fromZ':original['bounds']['maxZ'],'tileLonLatBbox':EXT}],
      'expansion':{'name':'Brickell','version':'0.2-candidate','coveredLatitude25_7585to25_7719':True,'roadRowsSouth':len(extras),'routableWayIdsSouth':len(selected),'newSourceRoadIds':len(selected-old_zone),'newNamedStreets':new_names,'newBuildingFootprints':len(buildings),'onlyValidatedNorthSouthCrossing':'Brickell Avenue Bridge'},
      'bridgeProfiles':[profile['metadata']], 'connector':road_link}
 out['source']={**original['source'],'brickell':input_proof,'baselineMapSha256':baseline_bytes,'bridgeGrade':'See bridgeProfiles and source/brickell-approved-profile.json'}
 assert all(original[z]==out[z]for z in ('spawn','checkpoints','route','routeName','routeLength'))
 assert parts and math.isfinite(EXT_S)
 a.out.write_text(json.dumps(out,ensure_ascii=False,separators=(',',':'),sort_keys=True)+'\n')
 md={'version':'0.2-candidate','outputSha256':sha(a.out),'outputBytes':a.out.stat().st_size,'baselineMapSha256':baseline_bytes,'preservedRace':{z:out[z]for z in ('spawn','checkpoints','routeName','routeLength')},
    'coveragePolygon':parts,'expansion':out['expansion'],'roadsTotal':len(out['roads']),'buildingTotal':len(out['buildings']),'waterTotal':len(out['water']),'parksTotal':len(out['parks']),
    'profileRoads':len(profile_roads),'routeProof':road_link,'bridgeProfileEvidence':profile['metadata']}
 a.out.with_suffix('.proof.json').write_text(json.dumps(md,indent=2,ensure_ascii=False)+'\n')
 print(json.dumps({k:md[k]for k in ('outputSha256','outputBytes','expansion','roadsTotal','buildingTotal','waterTotal','parksTotal','profileRoads')},indent=2))
 print('Bridge round trip',outbound['distanceM'],inbound['distanceM'],'junction source node',end,outbound['points'][-1])
if __name__=='__main__':main()
