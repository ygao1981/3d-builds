import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {seriesById} from "../shared/series.mjs";
import {placeEquipment,createLine,recipes,resizeConnected,openPorts,resizeLineWidth,lineMembers,placementDefaults} from "../shared/layout.mjs";
import {inspectProject,validateProject,portsFor,createProject,createNode} from "../shared/project.mjs";
import {calculateQuote,projectToCpqRequest,reconcileCpqRequest} from "../shared/quote.mjs";
import {DEFAULT_CATALOG} from "../shared/catalog.mjs";
import {createSimulation} from "../shared/simulation.mjs";
import {createMaterials,createModel,disposeMaterials} from "../src/scene/models.mjs";
import {disposeGroupGeometry} from "../src/scene/geometry.mjs";
import {EquipmentMotion} from "../src/scene/motion.mjs";

function checkLine(p,sources=1){
  assert.deepEqual(inspectProject(p).filter(i=>i.severity!=="info").map(i=>i.code),
    sources===2?["DISCONNECTED_COMPONENTS"]:[]);
  assert.equal(p.connections.length,p.nodes.length-(p.simulation.loopSize?0:sources));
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
  checkLine(p,key==="parallel"?2:1);
  const sim=createSimulation(p,{duration:180});
  const id=p.nodes[1].id;
  sim.setBlocked(id,true);
  assert.equal(sim.step(25).nodes.find(n=>n.id===id).occupancy,0);
  sim.setBlocked(id,false);
  const {metrics:m}=sim.step(155);
  assert.ok((m.laps??m.completed)>0);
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
          if(g.userData.cycle && !g.userData.cycle.same && state.chainTravel>0){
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

test("one width change covers branches without touching an independent level or the original",()=>{
  for(const key of ["distribution","parallel","supply"]){
    const p=createLine(key),baseline=structuredClone(p),id=p.nodes[1].id;
    const line=lineMembers(p,id),updated=resizeLineWidth(p,id,0.7);
    assert.equal(line.size,key==="parallel"?3:p.nodes.length);
    checkLine(updated,key==="parallel"?2:1);
    assert.deepEqual(p,baseline);
    assert.deepEqual(updated.connections,p.connections);
    for(const [i,n] of updated.nodes.entries()){
      const before=p.nodes[i];
      assert.deepEqual(n.position,before.position);
      if(line.has(n.id))assert.equal(n.params.width,0.7);
      else assert.deepEqual(n,before);
    }
    const quote=calculateQuote(updated),request=projectToCpqRequest(updated,quote);
    assert.deepEqual(reconcileCpqRequest(request,DEFAULT_CATALOG).lines,quote.lines);
    assert.ok(createSimulation(updated).step(90).metrics.completed>0);
  }
});

test("line width rejects mechanical conflicts, restricted catalog and invalid numbers atomically",()=>{
  const p=createLine("continuous"),before=structuredClone(p),id=p.nodes[0].id;
  for(const w of [0.45,2.001,NaN,undefined,"0.7"])assert.throws(()=>resizeLineWidth(p,id,w));
  const custom=structuredClone(DEFAULT_CATALOG);
  custom.products.find(product=>product.type==="lift").bounds.width.min=0.75;
  assert.throws(()=>resizeLineWidth(p,id,0.7,custom),/LS-L/);
  assert.throws(()=>resizeLineWidth(p,"unavailable",0.7),/选择/);
  const branch=createLine("distribution");
  assert.throws(()=>resizeLineWidth(branch,branch.nodes[0].id,1.5),/斜接/);
  assert.deepEqual(p,before);
});

test("reverse placement accepts a lower lift stroke and presets compute both signed turns",()=>{
  const p=createLine("continuous"),n=p.nodes[2];
  p.nodes=[n];p.connections=[];n.position.y=1;
  const opt={type:"lift",assetId:"studio.lsl",anchorId:n.id,portId:"in"};
  assert.throws(()=>placeEquipment(p,opt),/标高/);
  const joined=placeEquipment(p,{...opt,params:{liftHeight:1}});
  checkLine(joined.project);
  assert.equal(joined.node.position.y,0);
  assert.equal(placementDefaults("curve","studio.trcb",0.7).length,1.18);
  for(const sign of [-1,1]){
    const c=placeEquipment(p,{type:"curve",assetId:"studio.trcb",anchorId:n.id,portId:"out",
      params:{turnAngle:sign*Math.PI/4}});
    checkLine(c.project);
    assert.equal(Math.sign(c.node.position.z),sign);
  }
});

test("skew rollers move a carton to the rail, preserve it through scanning, and centre it without a jump",()=>{
  let p=createProject("empty");
  for(const id of ["srca","scanner","mrca","lrca"]){
    p=placeEquipment(p,{id,anchorId:p.nodes.at(-1)?.id,assetId:"studio."+id,
      type:id==="scanner"?"scanner":"roller",params:{width:0.8}}).project;
  }
  const sim=createSimulation(p);
  let prev=0,scan=false,exit=false;
  for(let i=0;i<600;i++){
    const b=sim.step(0.05).parcels.find(x=>x.id==="parcel_1");
    if(!b)continue;
    const shift=b.position.z;
    assert(Math.abs(shift-prev)<0.004);
    if(b.nodeId==="scanner"){scan=true;assert(Math.abs(shift-0.213)<1e-7);}
    if(b.nodeId==="lrca"){exit=true;assert(Math.abs(shift)<1e-7);}
    prev=shift;
  }
  assert(scan&&exit);
});
test("supply handoff keeps rail offset until cross transfer with no pose discontinuity",()=>{
  const p=createLine("supply"),s=createSimulation(p);
  let branch=false,straight=false;
  const prev=new Map();
  for(let i=0;i<1800;i++)for(const b of s.step(0.05).parcels){
    const {x,z}=b.position,last=prev.get(b.id);
    if(last)assert(Math.hypot(x-last.x,z-last.z)<0.032);
    if(b.nodeId===p.nodes[5].id)straight=true;
    if(b.nodeId===p.nodes[6].id)branch=true;
    prev.set(b.id,{x,z});
  }
  assert(straight&&branch);
});
