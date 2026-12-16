"""Keep only geospatial inputs and relevant tags; erase editor account and other unrelated metadata."""
from sys import argv
from xml.etree import ElementTree as E
from pathlib import Path
import gzip,hashlib
TAGS='name highway area building building:levels building:min_level roof:shape height min_height width lanes access motor_vehicle junction oneway layer indoor bridge tunnel natural water waterway type restriction restriction:motorcar except leisure landuse vehicle motorcar bridge:name bridge:movable'.split()
KEEP={'osm':{'version','generator','copyright','attribution','license'},'bounds':{'minlon','minlat','maxlon','maxlat'},'node':{'id','lat','lon'},'way':{'id'},'relation':{'id'},'nd':{'ref'},'member':{'ref','type','role'},'tag':{'k','v'}}
def sanitize(f,o):
 root=E.parse(f).getroot()
 for parent in root.iter():
  parent.attrib={k:v for k,v in parent.attrib.items() if k in KEEP.get(parent.tag,())}
  for child in list(parent):
   if child.tag not in KEEP or (child.tag=='tag' and (parent.tag=='node' or child.get('k') not in TAGS)):
    parent.remove(child)
 b=E.tostring(root,encoding='utf-8',xml_declaration=True)
 zip_data=gzip.compress(b,9,mtime=0)
 o.write_bytes(zip_data)
 return dict(xmlSha256=hashlib.sha256(b).hexdigest(),gzipSha256=hashlib.sha256(zip_data).hexdigest(),gzipBytes=len(zip_data))
if __name__=='__main__':
 a,o=map(Path,argv[1:])
 print(sanitize(a,o))
