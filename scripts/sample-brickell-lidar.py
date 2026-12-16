"""Public NOAA 2021 COPC sample measurements around Brickell Avenue, one or two tiles."""
from pathlib import Path
from urllib.parse import quote
from xml.etree import ElementTree as E
import json,math,hashlib
import numpy as np
import laspy
from pyproj import Transformer
r=E.parse('brickell.osm').getroot()
nodes={n.get('id'):(float(n.get('lon')),float(n.get('lat')))for n in r.findall('node')}
ways={a.get('id'):[n.get('ref')for n in a.findall('nd')]for a in r.findall('way')}
idsN='86302448 293375992 992945511 992945514 42599476 42601224'.split()
idsS='213240950 587326342 128504278 992945513 992945512 42599444 132683100'.split()
tr=Transformer.from_crs(4326,6346,always_xy=True)
runs={}
base='https://noaa-nos-coastal-lidar-pds.s3.us-east-1.amazonaws.com/laz/geoid18/10338'
v=[];tiles=[]
for f in sorted(Path('.').glob('*.copc.laz')):
 try:z=laspy.read(f)
 except Exception as e:print(f,e);continue
 a=np.c_[np.asarray(z.x),np.asarray(z.y),np.asarray(z.z),np.asarray(z.classification)]
 k=(581146<a[:,0])&(a[:,0]<581285)&(2850105<a[:,1])&(a[:,1]<2850630)
 v.append(a[k]);tiles.append({'file':f.name,'sha256':hashlib.sha256(f.read_bytes()).hexdigest(),'pointCount':len(z.points),'url':base+'/'+f.name})
 print(f.name,'tile',len(z.points),'roi',k.sum())
assert v,'No clean NOAA tiles'
a=np.concatenate(v,axis=0)
def points(ids):
 out=[]
 for i in ids:
  ns=ways[i]
  if out:assert out[-1]==ns[0],(i,out[-1],ns[0])
  out.extend(ns if not out else ns[1:])
 z=np.array([nodes[i]for i in out]);ix=np.argsort(z[:,1]);return z[ix].T
for k,ids in [('northbound',idsN),('southbound',idsS)]:
 lo,la=points(ids);rows=[]
 for lat in np.arange(25.76820,25.77133,.000055):
  lon=np.interp(lat,la,lo);x,y=tr.transform(lon,lat)
  # Two metre disc keeps clear of footpaths, medians, railings, street furniture and opposite carriageway.
  mask=((a[:,0]-x)**2+(a[:,1]-y)**2<=2.6**2)
  vals={}
  for c in (2,17):
   g=a[mask&(a[:,3]==c),2]
   vals[str(c)]={'n':int(len(g)),'median':round(float(np.median(g)),3),'p10':round(float(np.quantile(g,.10)),3),'p90':round(float(np.quantile(g,.90)),3)}if len(g)>=4 else {'n':int(len(g))}
  rows.append({'lat':round(float(lat),8),'lon':round(float(lon),8),'classifications':vals})
 runs[k]=rows
 print(k)
 for row in rows[::3]: print(row['lat'], [(c,v['n'],v.get('median'))for c,v in row['classifications'].items()])
result={'dataset':'NOAA OCM 2021 Miami-Dade County ITD LiDAR point cloud, ID 10338', 'sourceMetadata':'https://www.fisheries.noaa.gov/inport/item/76028','withinMetres':2.6,'horizontal':'EPSG:6346','vertical':'NAVD88 GEOID18 metres','tiles':tiles,'carriageways':runs}
Path('noaa-deck-profiles.json').write_text(json.dumps(result,indent=2)+'\n')
