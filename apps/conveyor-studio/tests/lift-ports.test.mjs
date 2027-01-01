import test from "node:test";
import assert from "node:assert/strict";
import {Box3,Scene} from "three";
import {createLine,liftLines} from "../shared/layout.mjs";
import {createSimulation} from "../shared/simulation.mjs";
import {createMaterials,disposeMaterials,ModelCache} from "../src/scene/models.mjs";
import {EquipmentMotion} from "../src/scene/motion.mjs";
import {chainLayout,slatPose,tablePose} from "../shared/lift.mjs";

function envelope(group){
  group.updateWorldMatrix(true,true);
  const box=new Box3();
  group.traverseVisible(m=>{
    if(!m.isMesh||m.userData.portId||m.name==="flow")return;
    const target=m.isInstancedMesh?m:m.geometry;
    target.computeBoundingBox();
    box.union(target.boundingBox.clone().applyMatrix4(m.matrixWorld));
  });
  return box;
}

test("all eight shuttle fixtures leave mechanical clearance on both sides of the moving carriage",()=>{
  const mats=createMaterials(),cache=new ModelCache(mats);
  try{
    for(const key of Object.keys(liftLines).filter(k=>k.startsWith("lsw"))){
      const p=createLine(key);
      const groups=p.nodes.map(n=>{
        const g=cache.acquire(n,"full");
        g.position.copy(n.position);g.rotation.y=-n.rotation;
        return g;
      });
      const [feed,m,out]=groups;
      const deck=envelope(m.getObjectByName("carriage"));
      assert(deck.min.x-envelope(feed).max.x>0.004,key);
      const target=envelope(out);
      const mode=Math.abs(p.nodes[1].params.liftMode);
      const gap=[0,target.min.x-deck.max.x,deck.min.x-target.max.x,target.min.z-deck.max.z,deck.min.z-target.max.z][mode];
      assert(gap>(mode>=3?0.017:0.004),key+" gap "+gap);
      for(const g of groups)cache.release(g);
    }
  }finally{cache.dispose();disposeMaterials(mats);}
});

test("L transfer switches support before moving and retracts only after the trailing edge clears",()=>{
  for(const key of ["lswUp3","lswUp4","lswDown3","lswDown4"]){
    const p=createLine(key),n=p.nodes[1],s=createSimulation(p);
    const mats=createMaterials(),cache=new ModelCache(mats),motion=new EquipmentMotion(new Scene());
    const models=new Map(p.nodes.map(node=>[node.id,cache.acquire(node,"full")]));
    const carriage=models.get(n.id).getObjectByName("carriage");
    const roller=carriage.getObjectByName("cassette"),belts=carriage.getObjectByName("sideBelts");
    const state=t=>t.nodes.find(v=>v.id===n.id);
    let fault=false,tail=false,reset=false,advanced=false;
    try{
      motion.setProject(p,models);
      for(let i=0;i<450;i++){
        const t=s.step(0.05),u=state(t);
        motion.update(t);
        assert.equal(Math.abs(Math.max(roller.position.y,belts.position.y)),0);
        if(!fault&&u.liftPhase==="engaging"&&u.sidePhase>0){
          s.setBlocked(n.id,true);
          const frozen=state(s.step(1));
          assert.equal(frozen.sidePhase,u.sidePhase);
          assert.equal(frozen.sideTravel,u.sideTravel);
          s.setBlocked(n.id,false);fault=true;
        }
        if(u.liftPhase==="unloading"&&u.sideTravel>0){
          assert.equal(u.sidePhase,1);
          assert(roller.position.y<0);advanced=true;
        }
        if(u.liftPhase==="tail"){
          const out=t.parcels.find(b=>b.nodeId===p.nodes[2].id);
          assert(out.distance<p.simulation.parcelWidth/2);
          assert.equal(u.sidePhase,1);tail=true;
        }
        if(u.liftPhase==="returning"){
          assert.equal(u.sidePhase,0);
          assert(Math.abs(u.sideTravel-(n.params.width+p.simulation.parcelWidth)/2)<1e-6);
          reset=true;
        }
      }
      assert(fault&&tail&&reset&&advanced);
    }finally{
      motion.dispose();
      for(const m of models.values())cache.release(m);
      cache.dispose();disposeMaterials(mats);
    }
  }
});
test("marked carrier returns to its exact pickup pose after one loop in either direction",()=>{
  for(const key of ["lslUp1","lslDown1","lslUp2","lslDown2"]){
    const p=createLine(key),n=p.nodes[1],s=createSimulation(p),cycle=chainLayout(n.params);
    const t=s.step(26),u=t.nodes.find(o=>o.id===n.id),id=u.trackedCarrier;
    assert(Number.isInteger(id));
    assert.equal(u.blockedSeconds,0);
    const pose=distance=>cycle.same?tablePose(cycle,distance,id):slatPose(cycle,distance-n.params.length/2,id,0);
    const pickup=id*cycle.pitch+n.params.length/2;
    const a=pose(pickup),b=pose(pickup+cycle.loop);
    assert(Math.abs(a.x-b.x)<1e-8&&Math.abs(a.y-b.y)<1e-8);
    assert(u.chainTravel>pickup+cycle.loop);
    assert(t.metrics.completed>=3);
  }
});
test("whole-box handling keeps real source/sink rollers supporting the entire box",()=>{
  assert.equal(Object.keys(liftLines).length,12);
  for(const key of Object.keys(liftLines)){
    const p=createLine(key),[feed,,out]=p.nodes;
    const s=createSimulation(p,{eventLimit:0});
    for(let i=0;i<520;i++){
      for(const b of s.step(0.05).parcels){
        const n=b.nodeId===feed.id?feed:b.nodeId===out.id?out:null;
        if(!n)continue;
        const at=(b.position.x-n.position.x)*Math.cos(n.rotation)+(b.position.z-n.position.z)*Math.sin(n.rotation);
        // At a connected end the adjacent machine shares the support.
        assert((n===feed?-at:at)+p.simulation.parcelLength/2<=n.params.length/2+1e-6);
      }
    }
    p.simulation.loadOnRollers=2;
    assert.throws(()=>createSimulation(p));
  }
});
