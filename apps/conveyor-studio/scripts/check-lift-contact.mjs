// Headless geometric audit of the same full-detail meshes as ConveyorScene.
// These twelve fixtures keep cartons axis aligned, including side transfers.
import * as T from "three";
import {createLine,liftLines} from "../shared/layout.mjs";
import {createSimulation} from "../shared/simulation.mjs";
import {createMaterials,disposeMaterials,ModelCache} from "../src/scene/models.mjs";
import {EquipmentMotion} from "../src/scene/motion.mjs";
import {mkdir,writeFile} from "node:fs/promises";

const geometryData=new WeakMap();
function triangles(geometry){
  if(geometryData.has(geometry))return geometryData.get(geometry);
  const {index,attributes:{position}}=geometry;
  const point=i=>new T.Vector3().fromBufferAttribute(position,index?index.getX(i):i);
  const list=[];
  for(let i=0;i<(index??position).count;i+=3){
    const a=point(i),b=point(i+1),c=point(i+2);
    list.push({tri:new T.Triangle(a,b,c),bounds:new T.Box3().setFromPoints([a,b,c])});
  }
  geometryData.set(geometry,list);
  return list;
}
const matrix=new T.Matrix4(),inverse=new T.Matrix4(),local=new T.Box3(),tri=new T.Triangle();
function hits(mesh,box){
  const g=mesh.geometry;
  if(!g.boundingBox)g.computeBoundingBox();
  for(let i=0;i<(mesh.isInstancedMesh?mesh.count:1);i++){
    if(mesh.isInstancedMesh){
      mesh.getMatrixAt(i,matrix);
      matrix.premultiply(mesh.matrixWorld);
    }else matrix.copy(mesh.matrixWorld);
    local.copy(box).applyMatrix4(inverse.copy(matrix).invert());
    if(!local.intersectsBox(g.boundingBox))continue;
    for(const t of triangles(g)){
      if(!local.intersectsBox(t.bounds))continue;
      tri.copy(t.tri);
      tri.a.applyMatrix4(matrix);tri.b.applyMatrix4(matrix);tri.c.applyMatrix4(matrix);
      if(box.intersectsTriangle(tri))return true;
    }
  }
  return false;
}
function check(key){
  const p=createLine(key),[,lift]=p.nodes;
  const sim=createSimulation(p,{eventLimit:0});
  const materials=createMaterials(),cache=new ModelCache(materials),motion=new EquipmentMotion(new T.Scene());
  const models=new Map(p.nodes.map(n=>[n.id,cache.acquire(n,"full")]));
  const meshes=[];
  for(const n of p.nodes){
    const g=models.get(n.id);
    g.position.copy(n.position);g.rotation.y=-n.rotation;
    g.traverseVisible(m=>{if(m.isMesh&&!m.userData.portId&&m.name!=="flow")meshes.push(m);});
  }
  motion.setProject(p,models);
  const {parcelLength:l,parcelWidth:w}=p.simulation;
  let poses=0,balanced=0,frames=0;
  const failures={};
  function report(type,t,b){
    failures[type]??={first:t.time,parcel:b.id,node:b.nodeId,distance:b.distance,count:0};
    failures[type].count++;
  }
  try{
    for(let i=0;i<520;i++){
      const t=sim.step(0.05);
      frames++;
      motion.update(t);
      for(const g of models.values())g.updateMatrixWorld(true);
      for(const box of t.parcels){
        poses++;
        const {x,y,z}=box.position;
        if(Math.abs(Math.sin(box.yaw))>1e-6)throw Error("Unexpected carton rotation");
        const volume=new T.Box3(new T.Vector3(x-l/2+0.001,y+0.001,z-w/2+0.001),
          new T.Vector3(x+l/2-0.001,y+w*0.65-0.001,z+w/2-0.001));
        for(const m of meshes)if(hits(m,volume))report("intrusion:"+m.name,t,box);
        balanced++;
        for(const axis of ["x","z"])for(const sign of [-1,1]){
          const pad=volume.clone();
          pad.min.y=y-0.0015;pad.max.y=y+0.0005;
          if(sign<0)pad.max[axis]=box.position[axis]-0.012;
          else pad.min[axis]=box.position[axis]+0.012;
          if(!meshes.some(m=>hits(m,pad)))report("unsupported:"+axis+sign,t,box);
        }
      }
    }
    return {key,frames,poses,balanced,completed:sim.snapshot().metrics.completed,failures};
  }finally{
    motion.dispose();
    for(const g of models.values())cache.release(g);
    cache.dispose();disposeMaterials(materials);
  }
}
const keys=process.argv.slice(2);
const results=[];
for(const key of keys.length?keys:Object.keys(liftLines)){
  const item=check(key);
  results.push(item);
  console.log(JSON.stringify(item));
}
if(!keys.length){
  await mkdir("test-results/lift-ports",{recursive:true});
  await writeFile("test-results/lift-ports/contact.json",JSON.stringify(results,null,2)+"\n");
}
if(results.some(r=>Object.keys(r.failures).length||!r.completed))process.exitCode=1;
