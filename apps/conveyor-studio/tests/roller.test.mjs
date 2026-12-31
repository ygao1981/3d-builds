import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import {createMaterials,disposeMaterials,ModelCache} from "../src/scene/models.mjs";
import {instanceOverview} from "../src/scene/geometry.mjs";
import {EquipmentMotion} from "../src/scene/motion.mjs";
import {createNode} from "../shared/project.mjs";

test("辊筒旋转只更新实例，支腿按跨度重排，静态合批保持所有辊筒",()=>{
  const m=createMaterials(),cache=new ModelCache(m);
  const motion=new EquipmentMotion(new THREE.Scene());
  const nodes=[0.6,2.4,4.8].map((length,i)=>createNode("roller",{
    id:"run-"+i,params:{length,width:0.4+i*0.2,rollerPitch:0.1,rollerDiameter:0.06},
  }));
  const models=new Map(nodes.map(n=>[n.id,cache.acquire(n,"full")]));
  motion.setProject({nodes},models);
  motion.update({nodes:nodes.map(n=>({id:n.id,driveSeconds:Math.PI*0.03/(2*n.params.speed)}))});
  const pose=new THREE.Matrix4();
  let total=0;
  for(const node of nodes) {
    const g=models.get(node.id), {count,span,supports}=g.userData.assembly;
    assert.equal(count,Math.round(node.params.length/0.1));
    assert.ok(Math.abs(span*2+0.05-node.params.width)<1e-6);
    assert.ok((node.params.length-0.24)/(supports-1)<=1.6);
    const drum=g.getObjectByName("steel");
    assert.equal(drum.count,count);
    drum.getMatrixAt(0,pose);
    assert.ok(Math.abs(pose.elements[1]+1)<1e-6);
    assert.ok(Math.abs(pose.elements[12]+node.params.length/2-0.05)<1e-6);
    assert.ok(Math.abs(pose.elements[13]+0.03-node.params.height)<1e-6);
    assert.equal(g.getObjectByName("poly-v").count,count-1);
    let tris=0;
    g.traverse(o=>{if(o.geometry) tris+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3*(o.isInstancedMesh?o.count:1)});
    assert.ok(tris<12000+1100*count,"实际三角面预算 "+tris);
    total+=count;
  }
  const overview=instanceOverview([...models.values()]);
  assert.equal(overview.layer.children.filter(o=>o.material===m.sleeve).reduce((n,o)=>n+o.count,0),total);
  overview.dispose();
  motion.dispose();
  let released=0;
  for(const g of models.values()){
    g.getObjectByName("steel").addEventListener("dispose",()=>released++);
    cache.release(g);
  }
  assert.equal(released,3);
  assert.equal(cache.entries.size,0);
  disposeMaterials(m);
});
