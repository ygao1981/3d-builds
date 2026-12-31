import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {seriesById} from "../shared/series.mjs";
import {placeEquipment,createLine,recipes,resizeConnected,openPorts} from "../shared/layout.mjs";
import {inspectProject,validateProject,portsFor,createNode} from "../shared/project.mjs";
import {calculateQuote,projectToCpqRequest,reconcileCpqRequest} from "../shared/quote.mjs";
import {DEFAULT_CATALOG} from "../shared/catalog.mjs";
import {createSimulation} from "../shared/simulation.mjs";
import {createMaterials,createModel,disposeMaterials} from "../src/scene/models.mjs";
import {disposeGroupGeometry} from "../src/scene/geometry.mjs";
import {EquipmentMotion} from "../src/scene/motion.mjs";

function checkLine(p,sources=1){
  assert.deepEqual(inspectProject(p).filter(i=>i.severity!=="info").map(i=>i.code),
    sources===2?["DISCONNECTED_COMPONENTS"]:[]);
  assert.equal(p.connections.length,p.nodes.length-sources);
  const port=end=>portsFor(p.nodes.find(n=>n.id===end.nodeId)).find(o=>o.id===end.portId);
  for(const e of p.connections){
    const a=port(e.from),b=port(e.to);
    assert.equal(a.width,b.width);
    for(const axis of ["x","y","z"])assert.ok(Math.abs(a.position[axis]-b.position[axis])<1e-7);
    assert.ok(Math.abs(Math.cos(a.direction-b.direction)+1)<1e-8);
  }
}
for(const key of Object.keys(recipes))test(key+" preserves connections, loads and pending prices",()=>{
  const p=validateProject(JSON.parse(JSON.stringify(createLine(key))));
  checkLine(p,key==="duplex"?2:1);
  const sim=createSimulation(p,{duration:180});
  const id=p.nodes[1].id;
  sim.setBlocked(id,true);
  assert.equal(sim.step(25).nodes.find(n=>n.id===id).occupancy,0);
  sim.setBlocked(id,false);
  const {metrics:m}=sim.step(155);
  assert.ok(m.completed>0);
  assert.equal(m.offered,m.completed+m.wip+m.waiting);
  const q=calculateQuote(p);
  assert.ok(q.pendingCount>0);
  assert.equal(q.totalMinor,null);
  const result=reconcileCpqRequest(projectToCpqRequest(p,q),DEFAULT_CATALOG);
  assert.deepEqual(result.lines,q.lines);
});
test("backfeed merge, adjust the whole branch without losing links or stealing ports",()=>{
  const p=createLine("distribution"),merge=p.nodes[1];
  assert.deepEqual(openPorts(p,merge),[]);
  assert.throws(()=>placeEquipment(p,{anchorId:merge.id,portId:"branch",type:"roller"}),/占用/);
  const longer=resizeConnected(p,merge.id,{length:3.6,branchAngle:-Math.PI/6});
  checkLine(longer);
  assert.notDeepEqual(longer.nodes[2].position,p.nodes[2].position);
  assert.throws(()=>resizeConnected(p,merge.id,{branchAngle:0}));
  assert.throws(()=>resizeConnected(p,merge.id,{width:1.1}));
  assert.throws(()=>createNode("roller",{assetId:"studio.srca",params:{rollerPitch:0.06,rollerDiameter:0.057}}));
  assert.throws(()=>createNode("belt",{assetId:"studio.srca"}));
  const dock=createLine("dock");
  checkLine(resizeConnected(dock,dock.nodes[1].id,{rise:0.65}));
  const heavy=createLine("continuous");
  heavy.simulation.parcelWeight=80;
  assert.ok(inspectProject(heavy).some(x=>x.code==="SERIES_WEIGHT"));
});
test("line load, speed, pitch and signed curve choices gate simulation",()=>{
  const dock=createLine("dock");
  dock.simulation.parcelWeight=36;
  assert.ok(inspectProject(dock).some(i=>i.code==="BELT_LINE_LOAD"));
  assert.throws(()=>createSimulation(dock),/每米载荷/);
  dock.simulation.gap=0.22;
  assert.doesNotThrow(()=>createSimulation(dock));
  const p=createLine("distribution");
  p.nodes[0].params.rollerPitch=0.1;
  p.nodes[7].params.turnAngle=-Math.PI/8;
  p.nodes[5].params.speed=1.2;
  const codes=inspectProject(p).map(i=>i.code);
  for(const c of ["CURVE_ANGLE","SERIES_PITCH","SERIES_SPEED"])assert.ok(codes.includes(c));
});
test("all series load, motion follows a real snapshot, cross transfers retain box heading",()=>{
  const seen=new Set(), materials=createMaterials(),motion=new EquipmentMotion(new T.Scene());
  let lifted=false,transferred=false,steered=false,returning=false;
  try{
    for(const key of Object.keys(recipes)){
      const p=createLine(key),sim=createSimulation(p);
      const models=new Map(p.nodes.map(n=>[n.id,createModel(n,materials)]));
      motion.setProject(p,models);
      for(const n of p.nodes)if(n.assetId)seen.add(n.assetId);
      for(let i=0;i<850;i++){
        const s=sim.step(0.1);
        motion.update(s);
        for(const state of s.nodes){
          const g=models.get(state.id);
          if(state.crossLift>0.01){
            assert.equal(g.getObjectByName("crossBelts").position.y,state.crossLift);
            lifted=true;
          }
          if(state.steer)steered=true;
          if(g.userData.cycle && state.chainTravel>0){
            const bars=g.getObjectByName("traySlats"),pose=new T.Matrix4();
            for(let j=0;j<bars.count;j++){
              bars.getMatrixAt(j,pose);
              if(pose.elements[1]<-0.999 && pose.elements[12]>0) returning=true;
            }
          }
        }
        if(key==="supply")for(const box of s.parcels)if(box.nodeId===p.nodes.at(-1).id){
          assert.ok(Math.abs(Math.sin(box.yaw))<1e-7);
          transferred=true;
        }
      }
      for(const g of models.values())disposeGroupGeometry(g);
    }
    assert.deepEqual(seen,new Set(Object.keys(seriesById)));
    assert.deepEqual({lifted,transferred,steered,returning},{lifted:true,transferred:true,steered:true,returning:true});
  }finally{motion.dispose();disposeMaterials(materials);}
});
