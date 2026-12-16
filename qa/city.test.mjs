import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from 'three';
import {buildCity} from '../src/city.js';
import {validateMap} from '../src/map.js';
const map=validateMap(JSON.parse(fs.readFileSync(new URL('../public/data/downtown-miami.json',import.meta.url))));
const R=new T.Scene();
function hits({x,z},{x:X,z:Z,hx,hz,yaw},padding=.39){
  const xx=x-X,zz=z-Z,c=Math.cos(yaw),s=Math.sin(yaw);
  return Math.abs(xx*c-zz*s)<hx+padding && Math.abs(xx*s+zz*c)<hz+padding;
}
test('real Downtown map assembly, resource budget, collider corridor, disposal',()=>{
  const {counts,colliders,root,update,dispose}=buildCity({scene:R,map});
  assert.equal(counts.roads,map.roads.length);
  assert.equal(counts.water,map.water.length);
  assert.equal(counts.buildings,map.buildings.length);
  assert.ok(counts.triangles<650000,JSON.stringify(counts));
  assert.ok(counts.meshes<300,JSON.stringify(counts));
  assert.ok(counts.props.palms>90&&counts.props.lamps>20&&counts.props.signals>5);
  assert.equal(colliders.length,counts.colliders);
  const segments=map.route.slice(1).map(([x,z],i)=>[map.route[i],[x,z]]);
  for(const q of segments){
    const [[x,z],[X,Z]]=q,n=Math.ceil(Math.hypot(X-x,Z-z)/1.5);
    for(let j=0;j<=n;j++){
      const a={x:x+(X-x)*j/n,z:z+(Z-z)*j/n};
      assert.ok(!colliders.some(c=>hits(a,c)),`Collider intersects race center at ${JSON.stringify(a)}`);
    }
  }
  assert.ok(colliders.every(c=>[c.x,c.z,c.hx,c.hz,c.yaw].every(Number.isFinite)&&c.hx>0&&c.hz>0&&c.hz<.5));
  assert.ok(!colliders.some(c=>hits(map.spawn,c,1.25)),'spawn clearance');
  const camera=new T.PerspectiveCamera();camera.position.set(map.spawn.x,2,map.spawn.z);update(camera);
  assert.equal(root.parent,R);assert.ok(root.children.every(m=>m.geometry.boundingSphere.radius>0&&m.geometry.index.count%3===0));
  const mesh=root.children[0],material=mesh.material;
  let freed=0;for(const resource of [mesh.geometry,material])resource.addEventListener('dispose',()=>freed++);
  dispose();
  assert.equal(freed,2);assert.equal(root.parent,null);assert.equal(root.children.length,0);
  console.log(counts);
});
test('synthetic fixture creates a true footprint with courtyard cuts',()=>{
  const {root,colliders,dispose}=buildCity({scene:R,map:{
    bounds:{minX:-10,maxX:80,minZ:-30,maxZ:80},
    roads:[{points:[[-10,-3],[50,-3]],width:6}],
    buildings:[{id:'synthetic',points:[[0,3],[16,3],[16,21],[0,21]],holes:[[[6,8],[6,15],[11,15],[11,8]]],height:8}],
    water:[{points:[[24,11],[30,11],[30,30],[24,30]]}]
  }});
  function hitAt(x,z){
    const ray=new T.Raycaster(new T.Vector3(x,25,z),new T.Vector3(0,-1,0),0,18);
    return ray.intersectObject(root,true).length>0;
  }
  assert.ok(hitAt(1,5),'outside the yard intersects roof');
  assert.ok(!hitAt(7,12),'courtyard stays open to the sky');
  assert.ok(colliders.length>0&&!colliders.some(c=>hits({x:4,z:-3},c)));
  dispose();
});
