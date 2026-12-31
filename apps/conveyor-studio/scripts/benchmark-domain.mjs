import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import * as project from "../shared/project.mjs";
import * as simulation from "../shared/simulation.mjs";

const baseline = "8e8199a7a95dc4b24a3a864db9808e8f79e78447";
// Import the four pinned ES modules entirely in memory.
const urls = new Map();
for (const file of ["catalog","assets","project","simulation"]) {
  let source = execFileSync("git",["show",baseline + ":apps/conveyor-studio/shared/"+file+".mjs"],{encoding:"utf8"});
  for (const [key,url] of urls) source = source.replaceAll('"./'+key+'.mjs"', '"'+url+'"');
  urls.set(file, "data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
}
const old = await import(urls.get("project"));
const previous = await import(urls.get("simulation"));
const p = project.createProject("empty");
p.floor = {width:200,depth:200};
p.nodes = Array.from({length:200},(_,i)=> project.createNode("curve",{
  id:"n"+i,position:{x:(i%20)*4,z:Math.floor(i/20)*4},
}));
Object.assign(p.simulation,{arrivalPerHour:4,duration:900});
const run = (api) => {
  const snapshot = api.runSimulation(p,{eventLimit:0});
  for (const node of snapshot.nodes) delete node.driveSeconds;
  return snapshot;
};
// Signed arc evaluation changes floating point pose at the last few bits.
// Compare only world pose within 1e-12 m/rad. All other fields stay exact.
function compare(actual, expected) {
  if (!actual.parcels) return assert.deepEqual(actual, expected);
  const copy = structuredClone(actual);
  assert.equal(copy.parcels.length, expected.parcels.length);
  copy.parcels.forEach((parcel,i) => {
    const ref = expected.parcels[i];
    for (const [a,b,key] of [[parcel,ref,"yaw"], ...["x","y","z"].map(k=>[parcel.position,ref.position,k])]) {
      assert.ok(Math.abs(a[key]-b[key]) <= 1e-12, "pose " + key);
      a[key]=b[key];
    }
  });
  assert.deepEqual(copy, expected);
}
for (const [task, before, after] of [
  ["inspect",()=>old.inspectProject(p),()=>project.inspectProject(p)],
  ["sparse",()=>run(previous),()=>run(simulation)],
]) {
  const results = { task, baseline, before:[], after:[] };
  const reference = before();
  compare(after(),reference);
  for(let i=0;i<6;i++)
    for (const [key,fn] of (i%2 ? [["after",after],["before",before]] : [["before",before],["after",after]])) {
      const start = performance.now();
      const result = fn();
      results[key].push(Number((performance.now()-start).toFixed(2)));
      compare(result,reference);
    }
  console.log(JSON.stringify(results));
}
const single = project.createProject("empty");
single.nodes = [project.createNode("belt",{params:{length:1,speed:0.7}})];
single.simulation.arrivalPerHour=360;
const actual = simulation.runSimulation(single,{duration:12}).events.at(-1).time;
const analytic = 10 + 1 / 0.7;
assert.ok(actual >= analytic && actual - analytic < simulation.FIXED_STEP);
console.log(JSON.stringify({analytic,actual}));
