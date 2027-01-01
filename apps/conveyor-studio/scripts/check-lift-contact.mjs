// Headless geometric audit of the same full-detail meshes as ConveyorScene.
// Transform equipment triangles into the oriented carton frame, including slopes.
import * as T from "three";
import {assetDefinitions} from "../shared/assets.mjs";
import {createProject,portsFor} from "../shared/project.mjs";
import {createLine,liftLines,placeEquipment} from "../shared/layout.mjs";
import {displayFrame} from "../src/scene/playback.mjs";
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
const relative=new T.Matrix4();
function hits(mesh,box){
  const g=mesh.geometry;
  if(!g.boundingBox)g.computeBoundingBox();
  for(let i=0;i<(mesh.isInstancedMesh?mesh.count:1);i++){
    if(mesh.isInstancedMesh){
      mesh.getMatrixAt(i,matrix);
      matrix.premultiply(mesh.matrixWorld);
    }else matrix.copy(mesh.matrixWorld);
    matrix.premultiply(relative);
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
function fixture(asset){
  let p=createProject("empty");
  p.simulation.loadOnRollers=1;
  if(asset.family==="chain")p.simulation.parcelWidth=0.55;
  p=placeEquipment(p,{type:asset.type,assetId:asset.id,params:{width:0.8},id:"unit"}).project;
  for(const port of portsFor(p.nodes[0])){
    p=placeEquipment(p,{type:"roller",assetId:"studio.lrca",params:{rollerPitch:0.09,length:1.62},
      anchorId:"unit",portId:port.id,id:"run_"+port.id}).project;
  }
  if(asset.family==="mrca"||asset.family==="dsyz"){
    // Approach off-centre, as in a rail-guided scanning lane.
    p=placeEquipment(p,{type:"roller",assetId:"studio.srca",anchorId:"run_in",
      portId:"in",id:"approach"}).project;
    p=placeEquipment(p,{type:"roller",assetId:"studio.lrca",anchorId:"approach",
      portId:"in",id:"supply",params:{rollerPitch:0.09,length:1.62}}).project;
  }
  return p;
}
function check(key,asset){
  const p=asset?fixture(asset):createLine(key);
  if(sections)for(const node of p.nodes)node.params.speed=.32;
  const sim=createSimulation(p,{eventLimit:0});
  const materials=createMaterials(),cache=new ModelCache(materials),motion=new EquipmentMotion(new T.Scene());
  const models=new Map(p.nodes.map(n=>[n.id,cache.acquire(n,installed&&n.assetId==="studio.lsl"?"working":"full")]));
  const meshes=[],bounds=new Map(),owners=new Map();
  for(const n of p.nodes){
    const g=models.get(n.id);
    if(dense)g.driveUnit?.unit.detail(true);
    g.position.copy(n.position);g.rotation.y=-n.rotation;
    g.updateMatrixWorld(true);
    g.traverseVisible(m=>{
      if(!m.isMesh||m.userData.portId||m.name==="flow")return;
      meshes.push(m);
      if(installed){
        // Bound fixed equipment by module. A moving lift always retains
        // the entire stroke and all carrier positions in this broad phase.
        if(!bounds.has(g))bounds.set(g,new T.Box3().setFromObject(g).expandByScalar(.1));
        bounds.set(m,bounds.get(g));owners.set(m,n.id);
      }
    });
  }
  motion.setProject(p,models);
  const {parcelLength:l,parcelWidth:w}=p.simulation;
  let poses=0,balanced=0,frames=0,pivots=0;
  const failures={},paths=new Set();
  function report(type,t,b){
    failures[type]??={first:t.time,parcel:b.id,node:b.nodeId,distance:b.distance,count:0};
    failures[type].count++;
  }
  try{
    const slices=dense?3:1;
    let previous=null,current=sim.snapshot();
    for(let j=0;j<slices*(installed?2000:sections?940:asset?1200:520);j++){
      const i=j/slices;
      if(installed&&i===250)sim.setBlocked(p.nodes[3].id,true);
      if(installed&&i===(key==="duplexC"?440:790))sim.setBlocked(p.nodes[3].id,false);
      if(j%slices===0){
        previous=current;
        current=sim.step(.05);
      }
      const t=dense?displayFrame(previous,current,current.time+.05*(j%slices)/slices):current;
      frames++;
      motion.update(t);
      for(const g of models.values())g.updateMatrixWorld(true);
      if(installed&&current.metrics.laps>0&&(!dense||j%slices===slices-1))break;
      for(const box of t.parcels){
        if(installed&&box.id!=="parcel_1")continue;
        const drive=models.get(box.nodeId).driveUnit;
        const pos=drive&&!box.atPort?drive.cargo(box.distance,new T.Vector3()):box.position;
        const candidates=installed?meshes.filter(m=>bounds.get(m).distanceToPoint(pos)<.6):meshes;
        if(asset){
          const n=p.nodes.find(n=>n.id===box.nodeId);
          if(n.id==="unit")paths.add(box.entryPort+"-"+box.exitPort);
        }
        poses++;
        relative.makeRotationFromEuler(new T.Euler(0,-box.yaw,box.pitch??0))
          .setPosition(pos.x,pos.y,pos.z).invert();
        const volume=new T.Box3(new T.Vector3(-l/2+0.001,0.001,-w/2+0.001),
          new T.Vector3(l/2-0.001,Math.min(0.45,Math.max(0.16,w*0.65))-0.001,w/2-0.001));
        for(const m of candidates)if(hits(m,volume))report("intrusion:"+m.name+(installed?"@"+owners.get(m):""),t,box);
        let supported=true;
        for(const axis of ["x","z"])for(const sign of [-1,1]){
          const pad=volume.clone();
          pad.min.y=-0.0015;pad.max.y=0.0005;
          if(sign<0)pad.max[axis]=-0.012;
          else pad.min[axis]=0.012;
          if(candidates.some(m=>hits(m,pad)))continue;
          supported=false;
          const unit=p.nodes[0];
          const {rise,length,landing}=unit.params;
          if(axis==="x"&&rise&&box.nodeId===unit.id){
            const peak=rise>0?length/2-landing:landing-length/2;
            // Report a single-edge pivot separately. Require real contact
            // within 50 mm of centre at the actual high break on the belt.
            pad.min.x=-0.05;pad.max.x=0.05;
            if(Math.abs(box.position.x-unit.position.x-peak)<0.05 &&
              meshes.some(m=>["belt","grip"].includes(m.name)&&hits(m,pad))){pivots++;continue;}
          }
          report("unsupported:"+axis+sign,t,box);
        }
        if(supported)balanced++;
      }
    }
    if(asset&&paths.size!==portsFor(p.nodes[0]).length-1)throw Error("Incomplete routes: "+key);
    return {key,...(asset?{paths:[...paths],pivots}:{}),frames,poses,balanced,completed:sim.snapshot().metrics.laps??sim.snapshot().metrics.completed,failures};
  }finally{
    motion.dispose();
    for(const g of models.values())cache.release(g);
    cache.dispose();disposeMaterials(materials);
  }
}
const keys=process.argv.slice(2);
const results=[];
const installed=keys[0]==="--installed";
const catalog=keys[0]==="--catalog",sections=keys[0]==="--sections";
const dense=installed&&keys.includes("--dense");
const selected=keys.slice(1).filter(s=>s!=="--dense");
for(const key of installed?(selected.length?selected:["duplexC","duplexZ"]):sections?["lslUp2","lslUp1"]:catalog?(selected.length?selected:assetDefinitions.map(a=>a.family)):keys.length?keys:Object.keys(liftLines)){
  const item=check(key,catalog?assetDefinitions.find(a=>a.family===key):null);
  results.push(item);
  console.log(JSON.stringify(item));
}
if(!keys.length||catalog&&!selected.length){
  await mkdir("test-results/lift-ports",{recursive:true});
  await writeFile(catalog?"test-results/lift-ports/catalog.json":"test-results/lift-ports/contact.json",JSON.stringify(results,null,2)+"\n");
}
if(results.some(r=>Object.keys(r.failures).length||!r.completed))process.exitCode=1;
