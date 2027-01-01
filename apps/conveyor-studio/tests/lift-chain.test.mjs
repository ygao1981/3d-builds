import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {seriesProblems} from "../shared/series.mjs";
import {createLine} from "../shared/layout.mjs";
import {createSimulation} from "../shared/simulation.mjs";
import {chainLayout,slatPose} from "../shared/lift.mjs";
import {createMaterials,disposeMaterials,ModelCache} from "../src/scene/models.mjs";
import {EquipmentMotion} from "../src/scene/motion.mjs";

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,a+" vs "+b);
const parcels=(s,id)=>s.parcels.filter(p=>p.nodeId===id);
const state=(s,id)=>s.nodes.find(n=>n.id===id);
function check(s){
  const {offered,completed,waiting,wip,entered}=s.metrics;
  assert.equal(offered,entered+waiting);
  assert.equal(entered,completed+wip);
  assert.equal(wip,new Set(s.parcels.map(b=>b.id)).size);
  for(const n of s.nodes)assert.ok(n.occupancy<=n.capacity);
}

test("LS-L every loaded mat matches its actual instanced slats through several circuits",()=>{
  const p=createLine("continuous"),n=p.nodes[1], id=n.id;
  const materials=createMaterials(),cache=new ModelCache(materials),motion=new EquipmentMotion(new T.Scene());
  const models=new Map(p.nodes.map(n=>[n.id,cache.acquire(n,"full")]));
  const g=models.get(id),bars=g.getObjectByName("traySlats"),cycle=g.userData.cycle;
  const sim=createSimulation(p),seen=new Map(),matrix=new T.Matrix4();
  let peak=0;
  try{
    motion.setProject(p,models);
    for(let i=0;i<2000;i++){
      const s=sim.step(0.05);
      check(s);motion.update(s);
      assert.equal(state(s,id).chainStopped,false,"unexpected hold at "+s.time);
      const on=parcels(s,id);
      assert.equal(new Set(on.map(b=>b.carrierId)).size,on.length);
      let rising=0;
      for(const box of on){
        if(seen.has(box.id))assert.equal(box.carrierId,seen.get(box.id));
        seen.set(box.id,box.carrierId);
        const dy=box.position.y-n.params.height;
        if(dy<1e-6||dy>n.params.liftHeight-1e-6)continue;
        rising++;
        near(box.position.x,n.position.x);
        for(let j=0;j<cycle.slats;j++){
          bars.getMatrixAt(box.carrierId*cycle.slats+j,matrix);
          near(matrix.elements[13],box.position.y);
          near(matrix.elements[1],0);
          near(matrix.elements[12],cycle.half*(2*(j+0.5)/cycle.slats-1));
        }
      }
      peak=Math.max(peak,rising);
    }
    assert(peak>=3);
    assert(seen.size>cycle.count*3);
  }finally{
    motion.dispose();
    for(const g of models.values())cache.release(g);
    cache.dispose();disposeMaterials(materials);
  }
});

test("LS-L blocked receiver holds the complete chain, accumulates upstream, resumes FIFO",()=>{
  const p=createLine("continuous"),sim=createSimulation(p,{eventLimit:2000});
  const [feed,lift,out]=p.nodes.map(n=>n.id);
  sim.step(8);sim.setBlocked(out,true);
  const a=sim.step(20),b=sim.step(12);
  check(a);check(b);
  assert(state(a,lift).backPressure);
  assert(parcels(a,lift).length>=3);
  assert.equal(state(a,lift).chainTravel,state(b,lift).chainTravel);
  assert.deepEqual(parcels(a,lift),parcels(b,lift));
  assert.equal(state(b,feed).occupancy,state(b,feed).capacity);
  assert(b.metrics.waiting>a.metrics.waiting);
  near(parcels(a,lift)[0].position.x,p.nodes[1].position.x);
  sim.setBlocked(out,false);
  const c=sim.step(65);
  check(c);
  const ids=c.events.filter(e=>e.type==="completed").map(e=>e.parcelId);
  assert(ids.length>12);
  assert.deepEqual(ids,ids.map((_,i)=>"parcel_"+(i+1)));
  const d=sim.setBlocked(lift,true),e=sim.step(6);
  assert.deepEqual(parcels(d,lift),parcels(e,lift));
  assert.equal(state(d,lift).chainTravel,state(e,lift).chainTravel);
  sim.setBlocked(lift,false);
  check(sim.step(30));
});

test("LS-L full without a fault, starvation, reset, reproducible timing and bad cargo",()=>{
  const p=createLine("continuous"), [feed,lift]=p.nodes.map(n=>n.id);
  p.nodes[2].params.speed=0.08;
  const sim=createSimulation(p);
  sim.setBlocked(feed,true);
  const idle=sim.step(25);
  assert.equal(idle.metrics.entered,0);
  assert(state(idle,lift).chainTravel>10);
  sim.reset();
  const split=Array.from({length:180},()=>sim.step(0.5)).at(-1);
  check(split);
  assert(state(split,lift).blockedSeconds>10);
  assert(split.metrics.completed>0);
  assert.deepEqual(split,createSimulation(p).step(90));
  p.simulation.parcelLength=0.95;
  assert.throws(()=>createSimulation(p),/托板/);
});

test("LS-W holds on arrival, waits for trailing edge, pauses empty return and restarts",()=>{
  const p=createLine("shuttle"),[feed,lift,out]=p.nodes.map(n=>n.id);
  const sim=createSimulation(p),stroke=p.nodes[1].params.liftHeight;
  sim.setBlocked(out,true);
  const a=sim.step(25),b=sim.step(10);
  near(state(a,lift).liftOffset,stroke);
  near(state(a,lift).deckTravel,state(b,lift).deckTravel);
  assert.deepEqual(parcels(a,lift),parcels(b,lift));
  assert.equal(state(b,feed).occupancy,state(b,feed).capacity);
  sim.setBlocked(out,false);
  let paused=false;
  for(let i=0;i<900;i++){
    const s=sim.step(0.05),n=state(s,lift);
    check(s);
    assert(n.occupancy<=1);
    const tail=parcels(s,out).at(-1);
    if(tail&&tail.distance<p.simulation.parcelLength/2)near(n.liftOffset,stroke);
    if(!paused&&!n.occupancy&&n.liftOffset>0.4&&n.liftOffset<1.5){
      sim.setBlocked(lift,true);
      near(state(sim.step(3),lift).liftOffset,n.liftOffset);
      sim.setBlocked(lift,false);
      paused=true;
    }
  }
  assert(paused && sim.snapshot().metrics.completed>=2);
});

test("independent upper and lower feeds are isolated during fault and recovery",()=>{
  const p=createLine("parallel"),sim=createSimulation(p,{eventLimit:2000});
  sim.setBlocked("parallel_06",true);
  const s=sim.step(70);
  check(s);
  assert(state(s,"parallel_05").backPressure);
  const exits=s=>s.events.filter(e=>e.type==="completed").map(e=>e.nodeId);
  assert(exits(s).length>=2 && exits(s).every(id=>id==="parallel_03"));
  sim.setBlocked("parallel_06",false);
  const t=sim.step(55);
  check(t);
  assert(exits(t).filter(id=>id==="parallel_06").length>=6);
});

test("articulated returns have no pose jumps at sprockets or wraparound",()=>{
  for(const liftHeight of [0.8,2.4,3.6,6]){
    const c=chainLayout({length:2,liftHeight});
    for(const dx of [-0.37,0,0.37]){
      const step=c.loop/2000;
      let last=slatPose(c,0,0,dx);
      for(let i=1;i<=2000;i++){
        const now=slatPose(c,i*step,0,dx);
        assert(Math.hypot(last.x-now.x,last.y-now.y)<=step+1e-7);
        assert(Math.cos(last.angle-now.angle)>0.97);
        last=now;
      }
      near(last.y,0);near(last.x,dx);
    }
  }
});

test("lift feedback distinguishes a receiver hold, a drive fault, discharge and unloaded return",()=>{
  for(const key of ["shuttle","continuous"]){
    const p=createLine(key),[,lift,out]=p.nodes,sim=createSimulation(p);
    sim.setBlocked(out.id,true);
    assert.equal(state(sim.step(28),lift.id).liftPhase,"held");
    assert.equal(state(sim.setBlocked(lift.id,true),lift.id).liftPhase,"stopped");
    sim.setBlocked(lift.id,false);
    sim.setBlocked(out.id,false);
    const phases=new Set();
    for(let i=0;i<580;i++)phases.add(state(sim.step(0.05),lift.id).liftPhase);
    for(const stage of key==="continuous"?["conveying"]:["tail","returning","loading","lifting","positioning","unloading"])
      assert.ok(phases.has(stage),stage);
  }
});

test("same-side empty mat folds down, rises vertically, crosses the crown and returns behind the load",()=>{
  const c=chainLayout({length:2,liftHeight:2.4,liftMode:2});
  const {stroke:h,half:d,radius:r,roof}=c;
  const pose=(s,x=0)=>slatPose(c,s,0,x);
  const q=c.turnRadius, start=h+2*d+r*Math.PI/2+c.lead;
  const end=start+Math.PI*q;
  for(const x of [-d,0,d]){
    const pin=pose((start+end)/2,x);
    near(pin.x,-d-r-q);
    near(pin.y,h-r-c.lead+x-d-q);
    near(Math.sin(pin.angle),1);
    near(pose(start,x).x,-d-r);
    near(pose(end,x).x,-d-r-2*q);
    assert(pose(start-0.08,x).y>pin.y&&pose(end+0.08,x).y>pin.y);
    for(let i=0;i<=100;i++){
      const s=start+(end-start)*i/100;
      const a=pose(s,x),b=pose(s+1e-6,x);
      near(Math.hypot(b.x-a.x,b.y-a.y)/1e-6,1);
      near(pose(s,d).y-pose(s,-d).y,2*d);
      near(pose(s,d).x,pose(s,-d).x);
    }
    near(pose(c.loop,x).x,x);
  }
  const top=end+c.lead+2*d+r+roof+r*Math.PI/2+2*q;
  near(pose(top).y,h+roof+r);
  near(pose(top).x,0);
  near(pose(top+d+0.6).x,d+r);
  const reverse={...c,down:true};
  for(let i=0;i<400;i++){
    const s=i*c.loop/400;
    assert.deepEqual(slatPose(reverse,s,0,0.19),pose(h-s,0.19));
  }
});

test("C and Z physical bars clear adjacent carriers and retain pin spacing on both runs",()=>{
  for(const liftMode of [1,-1,2,-2]){
    const c=chainLayout({length:2,liftHeight:2.4,liftMode});
    const spacing=2*c.half/c.slats;
    // Each bar fits within 32 mm of the nominal surface centre.
    const mat=(s,id)=>Array.from({length:c.slats},(_,j)=>slatPose(c,s,id,(j+0.5)*spacing-c.half));
    let prev=mat(0,0);
    for(let i=1;i<=2000;i++){
      const s=c.loop*i/2000;
      const pins=mat(s,0);
      const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
      for(let j=0;j<pins.length;j++){
        assert(dist(pins[j],prev[j])<=1.34*c.loop/2000);
        if(j){
          assert(Math.abs(dist(pins[j],pins[j-1])-spacing)<0.002);
          const bend=pins[j].angle-pins[j-1].angle;
          assert(Math.atan2(Math.sin(bend),Math.cos(bend))<=1e-9,"reverse fold at "+s);
        }
      }
      for(let k=1;k<c.count;k++){
        const other=mat(s,k);
        for(const a of pins)for(const b of other)assert(dist(a,b)>0.064);
      }
      prev=pins;
    }
  }
});

test("C return reserves height below the lower turn and support across the upper apron",()=>{
  for(const key of ["lslUp2","lslDown2"]){
    const p=createLine(key),lift=p.nodes[1];
    const codes=()=>seriesProblems(lift,p.simulation).map(i=>i.code);
    assert.deepEqual(codes(),[]);
    lift.params.liftHeight=1.05;
    assert(codes().includes("RETURN_HEIGHT"));
    lift.params.liftHeight=2.4;
    p.simulation.parcelLength=.4;
    assert.deepEqual(codes(),[]);
    p.simulation.parcelLength=.35;
    assert(codes().includes("TRAY_GAP"));
  }
});

test("Z mat leaves A first and descends directly, C mat leaves B first",()=>{
  for(const liftMode of [1,2]){
    const c=chainLayout({length:2,liftHeight:2.4,liftMode});
    const {stroke:h,half:d,radius:r}=c;
    const pair=s=>[d,-d].map(dx=>slatPose(c,s,0,dx));
    const [a,b]=pair(h+d);
    const first=c.same?b:a,last=c.same?a:b;
    near(first.x,(c.same?-1:1)*(d+r));
    assert(first.y<h);
    near(last.y,h);
    near(last.x,0);
    if(!c.same){
      const [low,high]=pair(h+2*d+r*Math.PI/2+.3);
      near(low.x,d+r);near(high.x,d+r);
      near(high.y-low.y,2*d);
      for(let i=0;i<1000;i++)for(const p of pair(c.loop*i/1000))assert(p.y<=h);
    }
  }
});
