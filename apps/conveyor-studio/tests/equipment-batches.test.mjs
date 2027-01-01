import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { batchEquipment } from "../src/scene/equipment-batches.mjs";
import { GeometryBatch, arrowGeometry } from "../src/scene/geometry.mjs";
import { createMaterials, ModelCache, disposeMaterials } from "../src/scene/models.mjs";
import { EquipmentMotion } from "../src/scene/motion.mjs";
import { createLine, recipes } from "../shared/layout.mjs";
import { createNode, pathSampler, samplePath, pathFor, pathLength } from "../shared/project.mjs";

test("mixed indexed and plain primitives retain every triangle, normal and UV", () => {
  const b = new GeometryBatch(), m = createMaterials();
  const parts = [new T.BoxGeometry(), new T.CylinderGeometry(), arrowGeometry(0,0,0,0)];
  const expected = parts.map(g => g.index ? g.toNonIndexed() : g.clone());
  for (const g of parts) b.add("steel", g);
  const result = b.finish(m).children[0].geometry;
  const expanded = result.toNonIndexed();
  for (const key of ["position","uv","normal"]) {
    assert.deepEqual(expanded.attributes[key].array,
      Float32Array.from(expected.flatMap(g => Array.from(g.attributes[key].array))));
  }
  assert.ok(result.attributes.position.count < expanded.attributes.position.count);
  for (const g of [...expected, result, expanded]) g.dispose();
  disposeMaterials(m);
});

test("editor batches follow drag, hide ports, preserve picking, shadows and shared resources", () => {
  const scene = new T.Scene(), m = createMaterials(), cache = new ModelCache(m);
  const nodes = ["a","b","c"].map(id => createNode("roller",{id}));
  const models = new Map(nodes.map(n => [n.id, cache.acquire(n,"compact")]));
  const [a,b,c] = models.values();
  a.position.x = -1;
  b.position.x = 1;
  c.position.x = 200;
  scene.add(a,b,c);
  const camera = new T.PerspectiveCamera(50,1,.1,40);
  camera.position.set(0,4,8);
  camera.lookAt(0,0,0);
  camera.updateMatrixWorld();
  scene.updateMatrixWorld();
  const layer = batchEquipment({nodes},models,scene);
  const steel = a.getObjectByName("steel");
  const instances = scene.children.find(o=>o.isInstancedMesh && o.geometry === steel.geometry);
  const inlet = scene.children.find(o=>o.isInstancedMesh && o.material === m.input);
  let released=0, freed=0;
  instances.addEventListener("dispose",()=>released++);
  steel.geometry.addEventListener("dispose",()=>freed++);
  layer.prepare(camera,false,true);
  assert.equal(instances.count,2);
  assert.equal(inlet.count,2);
  assert.equal(steel.visible,false);
  layer.restore();
  assert.equal(steel.visible,true);
  assert.ok(new T.Raycaster(new T.Vector3(-1,5,0),new T.Vector3(0,-1,0)).intersectObject(a).length);
  const version=instances.instanceMatrix.version;
  layer.prepare(camera,false,false);
  assert.equal(instances.instanceMatrix.version,version);
  layer.restore();
  b.position.x = 2;
  b.updateMatrix();
  b.getObjectByName("ports").visible=false;
  scene.updateMatrixWorld();
  layer.prepare(camera,true,true);
  assert.equal(instances.count,3);
  assert.equal(inlet.count,2);
  const mat=new T.Matrix4();
  instances.getMatrixAt(1,mat);
  assert.equal(mat.elements[12],2);
  layer.restore();
  layer.dispose();
  assert.equal(released,1);
  assert.equal(freed,0);
  for (const model of models.values()) cache.release(model);
  assert.equal(freed,1);
  disposeMaterials(m);
});

test("compiled routes preserve joint tangents, grades and end clamps for every recipe", () => {
  const paths = Object.keys(recipes).flatMap(key => createLine(key).nodes.map(n => pathFor(n)));
  paths.push([{x:0,y:0,z:0},{x:0,y:0,z:0},{x:1,y:1,z:2},{x:1,y:3,z:2}]);
  for (const points of paths) {
    const sample = pathSampler(points);
    for (let i = 0; i < points.length; i++) {
      const at = pathLength(points.slice(0,i+1));
      for (const d of [at-1e-8,at,at+1e-8,at/2])
        assert.deepEqual(sample(d),samplePath(points,d));
    }
    assert.throws(() => sample(NaN));
  }
});

test("roller marks turn about each axle and follow only the dragged machine, including cancel", () => {
  const nodes = ["a","b"].map((id,i) => createNode("roller",{id,rotation:i*1.2,position:{z:i*2}}));
  const motion = new EquipmentMotion(new T.Scene());
  motion.setProject({nodes},new Map());
  const seconds=.531;
  motion.update({time:seconds});
  const buffer=motion.mesh.instanceMatrix.array;
  const before=buffer.slice();
  const drag={id:"a",position:new T.Vector3()};
  for (const x of [1.1, 2.2, 0]) {
    motion.previewDrag(drag, new T.Vector3(x,0,-x));
    motion.entries.forEach((entry,i)=>{
      const angle=seconds*entry.speed/entry.radius;
      const advance=Math.sin(angle)*(entry.radius+.0005);
      const shift=entry.id==="a"?x:0;
      assert.ok(Math.abs(buffer[i*16+12]-entry.x-Math.cos(entry.yaw)*advance-shift)<1e-6);
      assert.ok(Math.abs(buffer[i*16+14]-entry.z-Math.sin(entry.yaw)*advance+shift)<1e-6);
    });
  }
  assert.deepEqual(buffer,before);
  motion.dispose();
});
