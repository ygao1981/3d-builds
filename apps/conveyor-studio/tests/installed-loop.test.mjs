import test from "node:test";
import assert from "node:assert/strict";
import {Matrix4,Vector3,Scene} from "three";
import {createLine} from "../shared/layout.mjs";
import {inspectProject,portsFor} from "../shared/project.mjs";
import {createSimulation} from "../shared/simulation.mjs";
import {hasSectionSpace} from "../shared/lift.mjs";
import {ModelCache,createMaterials,disposeMaterials} from "../src/scene/models.mjs";
import {EquipmentMotion} from "../src/scene/motion.mjs";

for(const key of ["duplexC","duplexZ"]){
  const p=createLine(key);
  for(const n of p.nodes.filter(n=>n.params.liftMode)){
    test(n.id+" — receiver stop holds the common chain and every tray, then all eight return in order",()=>{
      assert.equal(p.connections.length,p.nodes.length);
      assert.deepEqual(inspectProject(p).filter(i=>i.severity!=="info"),[]);
      const sim=createSimulation(p,{eventLimit:5000});
      const out=p.connections.find(c=>c.from.nodeId===n.id).to.nodeId;
      const drive=t=>t.nodes.find(s=>s.id===n.id);
      const loads=t=>t.parcels.filter(b=>b.nodeId===n.id);
      let t=sim.step(0);
      while(!loads(t).length&&t.time<70)t=sim.step(.1);
      assert.equal(loads(t)[0].id,"parcel_1");
      sim.setBlocked(out,true);
      const stop=sim.step(10),wait=sim.step(2);
      assert.equal(drive(stop).liftPhase,"held");
      assert(drive(stop).backPressure&&drive(stop).chainStopped);
      assert.equal(drive(stop).chainTravel,drive(wait).chainTravel);
      assert(drive(stop).occupancy>1);
      assert.deepEqual(loads(stop),loads(wait));
      assert.equal(new Set(loads(wait).map(b=>b.carrierId)).size,loads(wait).length);
      sim.setBlocked(out,false);
      assert(drive(sim.step(.1)).chainTravel>drive(wait).chainTravel);
      t=sim.step(88);
      const ids=Array.from({length:8},(_,i)=>"parcel_"+(i+1));
      assert.deepEqual(t.events.filter(e=>e.type==="lap").slice(0,8).map(e=>e.parcelId),ids);
      assert.deepEqual(t.parcels.map(b=>b.id).sort(),ids);
      assert.equal(t.metrics.completed,0);
      assert.equal(t.metrics.entered,8);
    });
    test(n.id+" — both handoffs and the highlighted tray match the installed world-space model",()=>{
      const m=createMaterials(),cache=new ModelCache(m),motion=new EquipmentMotion(new Scene());
      const model=cache.acquire(n,"working"),{driveUnit:rig}=model;
      try{
        model.rotation.y=-n.rotation;
        model.position.copy(n.position);model.updateMatrixWorld(true);
        motion.setProject({...p,nodes:[n]},new Map([[n.id,model]]));
        const {drive:g,root}=rig.unit;
        const length=n.params.length;
        for(const port of portsFor(n)){
          const distance=port.id==="in"?0:length+g.stroke;
          assert(rig.cargo(distance,new Vector3()).distanceTo(port.position)<1e-6);
        }
        const sim=createSimulation(p),deck=root.getObjectByName("deck");
        const matrix=new Matrix4();
        let checked=0;
        for(let i=0;i<700;i++){
          const t=sim.step(.1),b=t.parcels.find(b=>b.nodeId===n.id&&b.id==="parcel_1");
          if(!b||b.distance<length/2+.1||b.distance>length/2+g.stroke-.1)continue;
          motion.update(t);
          const index=n.params.liftMode<0?(g.count-b.carrierId)%g.count:b.carrierId;
          const center=new Vector3();
          for(let j=0;j<g.slats.length;j++){
            deck.getMatrixAt(index*g.slats.length+j,matrix);
            center.add(new Vector3().setFromMatrixPosition(matrix));
          }
          center.divideScalar(g.slats.length);center.y+=.01;
          assert(deck.localToWorld(center).distanceTo(rig.cargo(b.distance,new Vector3()))<1e-6);
          checked++;
        }
        assert(checked>40);
        const plate=root.getObjectByName("A-plates");
        const low=plate.geometry;
        rig.unit.detail(true);assert.notEqual(plate.geometry,low);
        rig.unit.detail(false);assert.equal(plate.geometry,low);
      }finally{
        motion.dispose();cache.release(model);cache.dispose();disposeMaterials(m);
      }
    });
  }
}
test("a short C draft explicitly reports insufficient transfer space",()=>{
  const p=createLine("lslUp2");
  p.nodes[1].params.length=.6;
  assert(!hasSectionSpace(p.nodes[1].params));
  assert(inspectProject(p).some(i=>i.code==="APRON_CLEARANCE"));
});
