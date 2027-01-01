import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import {createMaterials,disposeMaterials,ModelCache} from "../src/scene/models.mjs";
import {EquipmentMotion} from "../src/scene/motion.mjs";
import {createNode,inspectProject,portsFor} from "../shared/project.mjs";
import {createSimulation} from "../shared/simulation.mjs";
import {doubleLine} from "./double-line.mjs";

function near(a,b){ assert.ok(Math.abs(a-b)<1e-5,a+" vs "+b); }

test("双层线四处接驳、净空、落地和高差缓存隔离",()=>{
  const p=doubleLine(),m=createMaterials(),cache=new ModelCache(m);
  assert.deepEqual(inspectProject(p).filter(x=>x.severity==="error"||x.code==="EQUIPMENT_OVERLAP"),[]);
  for(const edge of p.connections){
    const at=(id,i)=>portsFor(p.nodes.find(n=>n.id===id))[i].position;
    const a=at(edge.from.nodeId,1),b=at(edge.to.nodeId,0);
    for(const k of ["x","y","z"]) near(a[k],b[k]);
  }
  const upper=p.nodes[2],lower=p.nodes[3];
  for(const quality of ["full","compact"]){
    const a=cache.acquire(upper,quality),b=cache.acquire(lower,quality);
    assert.notEqual(a.userData.cacheKey,b.userData.cacheKey);
    near(a.userData.machineBounds.min[1],-upper.position.y);
    near(b.userData.machineBounds.min[1],0);
    a.traverse(mesh=>{
      if(!mesh.geometry || mesh.isInstancedMesh) return;
      const v=mesh.geometry.attributes.position;
      const {index}=mesh.geometry;
      for(let i=0;i<(index??v).count;i+=3){
        const idx=[i,i+1,i+2].map(j=>index?index.getX(j):j);
        if(idx.some(j=>v.getY(j)+upper.position.y<1.15)){
          const z=idx.map(j=>v.getZ(j));
          assert.ok(Math.min(...z)>0.44||Math.max(...z)<-0.44);
        }
      }
    });
    cache.release(a);cache.release(b);
  }
  cache.dispose();disposeMaterials(m);
});

test("提升机随行辊、配重和主轴按同一快照运动，故障与回程不空转",()=>{
  const p=doubleLine(),m=createMaterials(),cache=new ModelCache(m);
  const models=new Map(p.nodes.map(n=>[n.id,cache.acquire(n,"full")]));
  const sim=createSimulation(p), motion=new EquipmentMotion(new THREE.Scene());
  motion.setProject(p,models);
  const west=models.get("west"),part=name=>west.getObjectByName(name);
  let raised=false,returned=false,last,blocked=false,transfers=0;
  for(let i=0;i<650;i++){
    const snap=sim.step(0.05);
    motion.update(snap);
    const state=snap.nodes.find(n=>n.id==="west"), y=state.liftOffset;
    near(part("carriage").position.y,y);
    near(part("counterweight").position.y,-y);
    near(part("hoist").rotation.z*west.userData.hoistRadius,y);
    near(part("idler").rotation.z,part("hoist").rotation.z);
    const box=snap.parcels.find(item=>item.nodeId==="west");
    if(box) near(box.position.y,p.nodes[1].params.height+y);
    if(y>0.1&&y<1.25&&last){
      near(last.deckTravel,state.deckTravel);
      if(box){
        near(box.position.x,p.nodes[1].position.x);
        if(!blocked){
          sim.setBlocked("west",true);
          const stopped=sim.step(0.8).nodes.find(n=>n.id==="west");
          near(stopped.liftOffset,y);near(stopped.deckTravel,state.deckTravel);
          sim.setBlocked("west",false);blocked=true;
        }
      }else returned=true;
    }
    if(y===1.35) raised=true;
    if(box&&last&&state.deckTravel>last.deckTravel) transfers++;
    last=state;
    const {offered,completed,waiting,wip}=snap.metrics;
    assert.equal(offered,completed+waiting+wip);
  }
  assert.ok(raised&&returned&&blocked&&transfers>10&&sim.snapshot().metrics.completed>2);
  motion.dispose();for(const g of models.values())cache.release(g);
  cache.dispose();disposeMaterials(m);
});

test("升降行程和宽度极值下辊面标高与两端口一致",()=>{
  const m=createMaterials(),cache=new ModelCache(m);
  for(const quality of ["full","compact"])for(const scale of [0,1]){
    const params=scale?{length:4.2,width:2,height:2.5,liftHeight:6}:{length:0.6,width:0.4,height:0.3,liftHeight:0.3};
    const n=createNode("lift",{params});
    const g=cache.acquire(n,quality),deck=g.getObjectByName("carriage");
    assert.equal(g.getObjectByName("deckRollers").count,Math.ceil(params.length/0.105));
    for(const [i,port] of portsFor(n).entries()){
      deck.position.y=i*params.liftHeight;
      g.updateMatrixWorld(true);
      near(new THREE.Box3().setFromObject(g.getObjectByName("deckRollers")).max.y,port.position.y);
    }
    cache.release(g);
  }
  cache.dispose();disposeMaterials(m);
});
