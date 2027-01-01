import test from "node:test";
import assert from "node:assert/strict";
import {Scene,Matrix4} from "three";
import {createProject,disconnectNode,inspectProject,portsFor,validateProject} from "../shared/project.mjs";
import {createLine,placeEquipment} from "../shared/layout.mjs";
import {createSimulation} from "../shared/simulation.mjs";
import {createMaterials,disposeMaterials,ModelCache} from "../src/scene/models.mjs";
import {EquipmentMotion} from "../src/scene/motion.mjs";

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+" vs "+b);
for(const assetId of ["studio.lsl","studio.lsw"]){
  for(const mode of assetId==="studio.lsl"?[1,2]:[1,2,3,4])for(const liftMode of [mode,-mode]){
    test(assetId+" route "+liftMode+" mates both levels and keeps carton orientation",()=>{
      let p=placeEquipment(createProject("empty"),{assetId,type:"lift",params:{liftMode,width:0.8}}).project;
      const lift=p.nodes[0], [a,b]=portsFor(lift);
      near(b.position.y-a.position.y,Math.sign(liftMode)*lift.params.liftHeight);
      near(Math.cos(b.direction),[0,1,-1,0,0][mode]);
      near(Math.sin(b.direction),[0,0,0,1,-1][mode]);
      for(const portId of ["in","out"])p=placeEquipment(p,{anchorId:lift.id,portId,type:"roller",assetId:"studio.lrca"}).project;
      const s=createSimulation(p,{eventLimit:0}),seen=new Set();
      const travel=s.snapshot().nodes.find(n=>n.id===lift.id).liftOffset;
      if(assetId==="studio.lsw")near(travel,liftMode<0?lift.params.liftHeight:0);
      let prev;
      for(let i=0;i<1100;i++){
        const t=s.step(0.05),box=t.parcels.find(c=>c.id==="parcel_1");
        if(!box)continue;
        seen.add(box.nodeId);
        near(Math.cos(box.yaw),1);
        const {x,y,z}=box.position;
        if(prev)assert(Math.hypot(x-prev.x,y-prev.y,z-prev.z)<0.1);
        prev=box.position;
        if(box.nodeId===lift.id&&assetId==="studio.lsw")near(y,lift.params.height+t.nodes.find(n=>n.id===lift.id).liftOffset);
      }
      assert.equal(seen.size,3);
      assert(s.snapshot().metrics.completed>0);
    });
  }
}

for(const key of ["duplex","duplexReverse"]){
  test(key+" full buffer, frozen drive, restart and FIFO beyond 100 hops",()=>{
    const p=createLine(key);
    p.simulation.loopSize=12;
    const s=createSimulation(p,{duration:3600,eventLimit:4000});
    const receiver=p.nodes[3].id;
    s.step(22);
    s.setBlocked(receiver,true);
    const held=s.step(60),later=s.step(5);
    assert.equal(held.nodes[2].liftPhase,"held");
    assert.equal(held.nodes[1].occupancy,held.nodes[1].capacity);
    assert(held.metrics.waiting>0);
    for(const field of ["chainTravel","deckTravel","liftOffset"])
      assert.equal(held.nodes[2][field],later.nodes[2][field]);
    s.setBlocked(receiver,false);
    const {metrics,parcels,events,warnings}=s.step(3513);
    assert.equal(metrics.entered,12);
    assert.equal(metrics.completed+metrics.waiting,0);
    assert.equal(metrics.wip,12);
    assert.equal(new Set(parcels.map(b=>b.id)).size,12);
    assert(parcels.every(b=>b.hops>100));
    assert.equal(warnings.length,0);
    const laps=events.filter(e=>e.type==="lap");
    assert.equal(metrics.laps,laps.length);
    laps.forEach((e,i)=>assert.equal(e.parcelId,"parcel_"+(i%12+1)));
    near(metrics.throughputPerHour,metrics.laps*3600/3600);
  });
  test(key+" articulated slats track each box, no overlapping loads during stoppage",()=>{
    const p=createLine(key),s=createSimulation(p,{eventLimit:0});
    const materials=createMaterials(),cache=new ModelCache(materials),motion=new EquipmentMotion(new Scene());
    const models=new Map(p.nodes.map(n=>[n.id,cache.acquire(n,"full")]));
    const n=p.nodes.find(n=>n.assetId==="studio.lsl"),carriers=models.get(n.id);
    let peak=0;
    try{
      motion.setProject(p,models);
      for(let i=0;i<3500;i++){
        if(i===900||i===1850)s.setBlocked(p.nodes[4].id,i===900);
        const t=s.step(0.05);
        motion.update(t);
        assert(t.nodes.every(o=>o.occupancy<=o.capacity));
        assert.equal(t.metrics.offered,t.metrics.waiting+t.parcels.length);
        const loaded=t.parcels.filter(b=>b.nodeId===n.id);
        peak=Math.max(peak,loaded.length);
        assert.equal(new Set(loaded.map(b=>b.carrierId)).size,loaded.length);
        for(const b of loaded){
          if(b.position.y>0.80001&&b.position.y<4.39999){
            const {slats}=carriers.userData.cycle,mat=new Matrix4();
            for(let j=0;j<slats;j++){
              carriers.getObjectByName("traySlats").getMatrixAt(slats*b.carrierId+j,mat);
              near(mat.elements[13],b.position.y);
              near(mat.elements[1],0);
            }
          }
        }
        for(const a of t.parcels)for(const b of t.parcels)
          if(a!==b&&Math.abs(a.position.y-b.position.y)<0.36)
            assert(Math.abs(a.position.x-b.position.x)>=0.7-1e-6);
      }
      assert(peak>=2);
    }finally{
      motion.dispose();
      for(const m of models.values())cache.release(m);
      cache.dispose();disposeMaterials(materials);
    }
  });
}
test("reject oversubscription, ordinary cycles, invalid modes and open loops, reconnect either end",()=>{
  const p=createLine("duplex");
  for(const count of [0,13]){
    p.simulation.loopSize=count;
    assert.throws(()=>createSimulation(p));
  }
  p.simulation.loopSize=8;
  for(const node of p.nodes){
    const gap=disconnectNode(p,node.id);
    gap.nodes=gap.nodes.filter(n=>n.id!==node.id);
    assert(inspectProject(gap).some(i=>i.code==="LOOP_OPEN"));
    assert.throws(()=>createSimulation(gap));
    for(const e of p.connections.filter(e=>e.from.nodeId===node.id||e.to.nodeId===node.id)){
      const peer=e.from.nodeId===node.id?e.to:e.from;
      const {project}=placeEquipment(gap,{...node,anchorId:peer.nodeId,portId:peer.portId});
      assert.equal(project.connections.length,6);
      assert.equal(createSimulation(project).step(180).metrics.laps,9);
    }
  }
  for(const mode of [0,3,-4,1.5]){
    p.nodes[2].params.liftMode=mode;
    assert.throws(()=>validateProject(p));
  }
});
