import test from "node:test";
import assert from "node:assert/strict";
import {PerspectiveCamera,Matrix4,Frustum,Sphere} from "three";
import {createLine} from "../shared/layout.mjs";
import {createSimulation} from "../shared/simulation.mjs";
import {createChainSection} from "../src/scene/chain-section.mjs";
import {displayFrame} from "../src/scene/playback.mjs";
import {installedPhase} from "../shared/section-drive.mjs";

for(const key of ["duplexC","duplexZ"]){
  test(key+" — 60 Hz display preserves chain, load, landing and stop synchronisation",()=>{
    const p=createLine(key),s=createSimulation(p),n=p.nodes[2];
    const unit=createChainSection(n.params,{installed:true});
    const checked=new Set();
    try{
      const g=unit.drive;
      let prev=s.snapshot(),now=prev,frames=0,stops=0;
      for(let i=0;i<4500;i++){
        if(i===900)s.setBlocked(p.nodes[3].id,true);
        if(i===2160)s.setBlocked(p.nodes[3].id,false);
        const next=s.step(1/60);
        if(next.time!==now.time)prev=now;
        now=next;
        const frame=displayFrame(prev,now,s.elapsed);
        if(frame===now)continue;
        const state=frame.nodes[2],a=prev.nodes[2],b=now.nodes[2];
        assert(state.chainTravel>=a.chainTravel&&state.chainTravel<=b.chainTravel);
        if(a.liftPhase==="held"&&b.liftPhase==="held"){
          assert.equal(state.chainTravel,a.chainTravel);
          stops++;
        }
        if(state.chainTravel>a.chainTravel&&state.chainTravel<b.chainTravel)frames++;
        for(const box of frame.parcels){
          const j=p.nodes.findIndex(node=>node.id===box.nodeId),node=p.nodes[j];
          if(node.assetId!=="studio.lsl"||box.atPort)continue;
          const t=frame.nodes[j].chainTravel-box.carrierId*g.pitch;
          const delta=(installedPhase(node.params,g,t)-installedPhase(node.params,g,box.distance))/g.loop;
          assert(Math.abs(delta-Math.round(delta))<1e-7);
          checked.add(node.id);
        }
      }
      assert.equal(checked.size,2);assert(stops>300&&frames>1600);
      assert.deepEqual(s.snapshot(),now);
      assert.equal(displayFrame(prev,s.reset(),0).time,0);
      assert.equal(displayFrame(now,now,s.elapsed),now);
    }finally{unit.dispose();}
  });
  test(key+" — indexing preserves all faces, and culling keeps visible links and mirror draws",()=>{
    const params=createLine(key).nodes[2].params;
    const source=createChainSection(params),live=createChainSection(params,{installed:true});
    const camera=new PerspectiveCamera(42,1.25,.05,100);
    const plate=live.root.getObjectByName("A-plates");
    const count=plate.count,m=new Matrix4();
    try{
      live.detail(true);
      const original=source.root.getObjectByName("A-plates").geometry;
      const rebuilt=plate.geometry.toNonIndexed();
      for(const [key,a] of Object.entries(original.attributes)){
        assert(plate.geometry.attributes[key].count<a.count);
        assert.deepEqual(rebuilt.attributes[key].array,a.array);
      }
      rebuilt.dispose();
      for(const sign of [-1,1]){
        camera.position.set(sign*.55,2.8,sign*1.34);
        camera.lookAt(0,2.4,0);camera.updateMatrixWorld();
        const volume=new Frustum().setFromProjectionMatrix(
          new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
        live.root.updateMatrixWorld(true);live.detail(true,camera);
        plate.onBeforeRender(null,null,camera);
        assert(plate.count>0&&plate.count<count);
        plate.geometry.computeBoundingSphere();
        for(let i=plate.count;i<count;i++){
          plate.getMatrixAt(i,m);m.premultiply(plate.matrixWorld);
          const s=new Sphere().copy(plate.geometry.boundingSphere).applyMatrix4(m);
          assert(!volume.intersectsSphere(s));
        }
        plate.onAfterRender();plate.onBeforeRender(null,null,new PerspectiveCamera());
        assert.equal(plate.count,count);
      }
    }finally{source.dispose();live.dispose();}
  });
}
