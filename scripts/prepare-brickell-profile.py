"""Generate measured deck shape, normalized to smooth, flat prototype joins. Pure Python."""
from pathlib import Path
import json,math,hashlib
from xml.etree import ElementTree as E
import gzip
P=Path(__file__).resolve().parents[1]/'public/data/source'
id_source=P/'brickell-miami.osm.gz'
raw=E.fromstring(gzip.decompress(id_source.read_bytes()))
ZH=lambda lat:round((25.7759-lat)*110758.9,2)
route={'northbound':['293375992','992945511','992945514','42599476','42601224'],
       'southbound':['213240950','587326342','128504278','992945513','992945512','42599444']}
dat=json.loads((P/'brickell-lidar-2021-samples.json').read_text())
nd={x.get('id'):float(x.get('lat'))for x in raw.findall('node')}
ways={x.get('id'):[a.get('ref')for a in x.findall('nd')]for x in raw.findall('way')}
profile={};range0=[];counts={}
for k,chain in route.items():
 pts=ways[chain[0]]+sum([ways[l][1:]for l in chain[1:]],[])
 z0,z1=min(ZH(nd[a])for a in pts),max(ZH(nd[a])for a in pts)
 # Collect narrow roadway discs. Class 17 supersedes class 2 wherever an actual deck classification exists.
 heights=[]
 for row in dat['carriageways'][k]:
  a=row['classifications'];v=a['17']if a['17'].get('median')is not None else a['2']
  if 'median' not in v:continue
  y=v['median'];z=(25.7759-row['lat'])*110758.9
  if z0-12<=z<=z1+3:heights.append((z,y))
 heights.sort()
 # Tie to observed intersection heights where possible; south join is a short extrapolation
 # through an unmeasured 40–55 m transition. Taper both end derivatives to keep wheels planted.
 assert len(heights)>27
 def interp(x):
  if x<=heights[0][0]:return heights[0][1]
  if x>=heights[-1][0]:return heights[-1][1]
  for (a,b),(c,d) in zip(heights,heights[1:]):
   if a<=x<=c:return b+(d-b)*(x-a)/(c-a)
 n_base=interp(z0)
 s_edge,y_edge=heights[-1]
 deriv=(heights[-1][1]-heights[-5][1])/(heights[-1][0]-heights[-5][0])
 s_base=y_edge+deriv*(z1-s_edge)*.61
 assert 1.6<s_base<4.2 and 2.8<n_base<5.2,(s_base,n_base)
 def normalized(z):
  if z<=z0 or z>=z1:return 0.
  q=(z-z0)/(z1-z0);base=n_base+(s_base-n_base)*q
  if z<=s_edge:rawz=interp(z)
  else:
   # Use a C1 Hermite transition from the final surveyed sample, without inventing deck elevations.
   u=(z-s_edge)/(z1-s_edge)
   y0=y_edge-(n_base+(s_base-n_base)*((s_edge-z0)/(z1-z0)))
   tangent=(deriv-(s_base-n_base)/(z1-z0))*(z1-s_edge)
   return max(0,(2*u**3-3*u*u+1)*y0+(u**3-2*u*u+u)*tangent)
  yr=rawz-base
  when=min(1.,(z-z0)/18)
  # Ease first 18 metres of approach render/collision interpolation.
  return max(0,yr*when*when*(3-2*when))
 Zs=sorted({z0,z1,*[round(z0+i*(z1-z0)/math.ceil((z1-z0)/5),2)for i in range(1,math.ceil((z1-z0)/5))]})
 samples=[[z,round(normalized(z),4)]for z in Zs]
 for w in chain:profile[w]=samples
 # Large slope at a classification seam / flat road join is clipped down, never lifted into a synthetic bump.
 for _ in range(2):
  for i in range(1,len(samples)):
   z,y=samples[i];zp,yp=samples[i-1];samples[i][1]=min(y,round(yp+.079*(z-zp),4))
  for i in range(len(samples)-2,-1,-1):
   z,y=samples[i];zp,yp=samples[i+1];samples[i][1]=min(y,round(yp+.079*(zp-z),4))
 maxgrade=max(abs(by-ay)/(bz-az)for (az,ay),(bz,by) in zip(samples,samples[1:]))
 assert maxgrade<=.092, maxgrade
 range0.append({'carriageway':k,'axisZStart':z0,'axisZEnd':z1,'northJoinNavd88M':round(n_base,3),'southJoinNavd88EstimatedM':round(s_base,3),'lastMeasuredSouthZ':round(s_edge,2),
                'southUnmeasuredTransitionM':round(z1-s_edge,2),'maximumGameGradePercent':round(100*maxgrade,2),'maximumGameDeckAboveFlatDatumM':max(y for _,y in samples)})
 counts[k]=len(heights)
span=['42599476','128504278','992945511','992945512','992945513','992945514']
f={
 'profileClass':'Measured LiDAR anchored to smooth game transitions',
 'spanWayIds':span, 'roads':profile,
 'metadata':{'name':'Brickell Avenue Bridge','kind':'Closed bascule bridge',
   'identitySource':'https://www.fdotmiamidade.com/news/article/sr-90us-41brickell-avenue-bridge-across-the-miami-river-notice-of-temporary-change-to-the-drawbridge-operating-schedule',
   'elevationSource':dat['sourceMetadata'], 'pointCloudDate': '2021-04-10',
   'measurements':'Median class 17 deck and nearby class 2 grade, WGS84 centre lines converted to EPSG:6346; metre NAVD88/GEOID18. Built from 2.6 m discs.',
   'pointCloudSamplesPath':'data/source/brickell-lidar-2021-samples.json',
   'interpolation':'Piecewise linear runtime offsets interpolating measured deck, normalized from NAVD88 to local flat game floor. Refitted end joins and south ~50 m are estimates, and steep classification/transition seams are capped at 7.9% for game control. Not a road survey or navigation measurement.',
   'approachStats':range0,'usableMeasurementDiscs':counts,'osmSpanWayIds':span
  }
}
(P/'brickell-approved-profile.json').write_text(json.dumps(f,indent=2)+'\n')
print(json.dumps(f['metadata'],indent=2))
