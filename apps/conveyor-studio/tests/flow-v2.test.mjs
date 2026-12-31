import test from "node:test";
import assert from "node:assert/strict";
import { createNode, connectNodes, createProject, inspectProject, samplePath, pathFor } from "../shared/project.mjs";
import { createSimulation, runSimulation } from "../shared/simulation.mjs";

test("前件离开相邻段后仍须满足中心间距", () => {
  let p = createProject("empty");
  p.nodes = Array.from({length: 6}, (_, i) => createNode("belt", {
    id: "n"+i, position: { x: i*0.6 }, params: {length:0.6, speed: i < 3 ? 2 : 0.3},
  }));
  for (let i=1;i<6;i++) p = connectNodes(p,"n"+(i-1),"n"+i);
  Object.assign(p.simulation, {arrivalPerHour: 18000, gap: 1});
  const sim = createSimulation(p);
  for (let i=0;i<600;i++) {
    const {parcels,metrics} = sim.step(0.05);
    parcels.sort((a,b) => a.position.x-b.position.x);
    for (let k=1;k<parcels.length;k++)
      assert.ok(parcels[k].position.x - parcels[k-1].position.x >= 1.5 - 1e-7, "跨段间距不足");
    assert.equal(metrics.offered,metrics.waiting+parcels.length+metrics.completed);
  }
  assert.ok(sim.snapshot().metrics.completed >= 2);
});

test("垂直升降、停机保持、空载返回互锁", () => {
  const p=createProject("empty");
  const node=createNode("lift", {rotation: 1, params:{speed:1, liftHeight:2, serviceSeconds:0}});
  p.nodes=[node];
  p.simulation.arrivalPerHour=3600;
  const pose=samplePath(pathFor(node),1.5);
  assert.ok(Math.hypot(pose.x,pose.z)<1e-9);
  assert.equal(pose.y,node.params.height+0.5);
  assert.ok(Math.abs(pose.yaw-1)<1e-9);
  const sim=createSimulation(p);
  sim.step(2.5);
  const stopped=sim.setBlocked(node.id,true);
  const after=sim.step(2);
  assert.equal(stopped.nodes[0].liftOffset,0.5);
  assert.equal(after.nodes[0].driveSeconds,stopped.nodes[0].driveSeconds);
  assert.deepEqual(after.parcels,stopped.parcels);
  sim.setBlocked(node.id,false);
  const returning=sim.step(3.5);
  assert.equal(returning.nodes[0].liftOffset,1);
  assert.equal(returning.metrics.entered,1);
  assert.equal(sim.step(1).metrics.entered,2);
  node.params.length=0.6;
  p.simulation.parcelLength=0.7;
  assert.ok(inspectProject(p).some(i=>i.code==="PARCEL_TOO_LONG"));
});

test("稀疏到货跳时与逐步完全一致，保留非整步终点与到货边界", () => {
  const p=createProject("sorting");
  Object.assign(p.simulation,{duration:66.023,arrivalPerHour:111});
  const sim=createSimulation(p);
  for(let i=0;i<1321;i++) sim.step(0.05);
  assert.deepEqual(sim.snapshot(),runSimulation(p));
  assert.equal(sim.snapshot().metrics.offered,2);
});

test("吸附不覆盖第三台设备，弯道检查箱体外角", async () => {
  const {snapNode} = await import("../shared/project.mjs");
  const p = createProject("empty");
  p.nodes = [
    createNode("belt"),
    createNode("roller", {position:{x:3}, params:{width:1}}),
    createNode("belt", {position:{x:3.2}}),
  ];
  assert.equal(snapNode(p,p.nodes[2].id).snapped,false);
  p.nodes[1].position.y=1;
  assert.equal(snapNode(p,p.nodes[2].id).snapped,true);
  p.nodes=[createNode("curve",{params:{width:0.6, length:1}})];
  Object.assign(p.simulation,{parcelWidth:0.55,parcelLength:1.3});
  assert.ok(inspectProject(p).some(i=>i.code==="CURVE_CLEARANCE"));
});

test("双向弯道世界端口、坡段高差及箱体跨折点支撑", async () => {
  const {portsFor} = await import("../shared/project.mjs");
  for (const deg of [-90,-60,-45,-30,30,45,60,90]) {
    const turnAngle=deg*Math.PI/180;
    const node=createNode("curve",{rotation:0.2, params:{turnAngle}});
    const path=pathFor(node), exit=portsFor(node)[1];
    assert.ok(Math.abs(exit.direction-turnAngle-0.2)<1e-8);
    for(const key of ["x","y","z"]) assert.ok(Math.abs(path.at(-1)[key]-exit.position[key])<1e-8);
  }
  for (const rise of [0.6,-0.4]) {
    const p=createProject("empty");
    const belt=createNode("belt",{params:{rise,landing:0.5,length:4,speed:1}});
    p.nodes=[belt];
    p.simulation.arrivalPerHour=360;
    assert.ok(Math.abs(portsFor(belt)[1].position.y-0.8-rise)<1e-8);
    const sim=createSimulation(p);
    sim.step(10);
    let inclined=false;
    for(let i=0;i<90;i++) {
      const parcel=sim.step(0.05).parcels[0];
      if(!parcel) break;
      if(Math.abs(parcel.pitch)>0.05) inclined=true;
      for(let k=-10;k<=10;k++) {
        const x=parcel.position.x+k*0.025*Math.cos(parcel.pitch);
        const y=parcel.position.y+k*0.025*Math.sin(parcel.pitch);
        const surface=0.8+rise*Math.min(1,Math.max(0,(x+1.5)/3));
        assert.ok(y>=surface-1e-7,"穿入输送面");
      }
    }
    assert.ok(inclined);
  }
  assert.throws(()=>createNode("belt",{params:{rise:2,landing:1}}));
  assert.throws(()=>createNode("curve",{params:{turnAngle:0}}));
});
