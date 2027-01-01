import test from "node:test";
import assert from "node:assert/strict";
import {Matrix4} from "three";
import {createLine} from "../shared/layout.mjs";
import {sectionDrive,wheelAngle,bridgePoint} from "../shared/section-drive.mjs";
import {createChainSection} from "../src/scene/chain-section.mjs";
const near=(x,y)=>assert(Math.abs(x-y)<1e-6,x+" vs "+y);

for(const id of ["lslUp2","lslUp1"]){
  const params=createLine(id).nodes[1].params;
  test(id+" fixed attachment links index the teeth on closed mirrored rows",()=>{
    const unit=createChainSection(params),g=unit.drive;
    const {root}=unit;
    try{
      for(const row of [g.A,g.B]){
        const w=row.hardware.find(w=>w.name==="lift");
        const v=row.hardware.find(w=>w.name==="feed");
        assert(Math.hypot(v.cx-w.cx,v.cy-w.cy)>w.R+v.R+.008);
      }
      const read=(name,index)=>{
        const part=root.getObjectByName(name),m=new Matrix4();
        part.getMatrixAt(index,m);
        return {x:m.elements[12],y:m.elements[13]+part.position.y,z:m.elements[14]};
      };
      for(let j=0;j<80;j++){
        const t=g.loop*j/79;
        unit.update(t,1);
        for(const [path,key] of [[g.A,"A"],[g.B,"B"]]){
          for(let i=0;i<g.count;i++){
            const s=t-i*g.pitch;
            const p=path.at(s),slot=(g.count-i)%g.count*g.links;
            for(let k=0;k<2;k++){
              const v=read(key+"-bushes",slot*2+k);
              const pin=read(key+"-clevis",2*i+k);
              near(p.x,v.x);near(p.y-.01,v.y);
              near(v.x,pin.x);near(v.y,pin.y);
              near(v.z,(k?1:-1)*(key==="A"?g.inner:g.outer));
              if(key==="B"){
                const cross=read("B-fork-crosspin",2*i+k);
                const point=bridgePoint(p,g.reach);
                near(cross.x,point.x);near(cross.y,point.y-.01);
              }
            }
          }
          for(const w of path.hardware){
            const wheel=root.getObjectByName(key+"-"+w.name);
            if(!wheel){assert(g.same&&key==="A"&&w.name==="nose");continue;}
            const link=Math.ceil((w.s-t)/g.p);
            const v=path.at(t+link*g.p);
            near(wheel.rotation.z,wheelAngle(w,t));
            const angle=wheel.rotation.z+link*w.sign*2*Math.PI/w.teeth;
            near(v.x,w.cx+Math.cos(angle)*w.R);
            near(v.y,w.cy+Math.sin(angle)*w.R);
          }
        }
      }
      unit.cut(true);assert(!root.getObjectByName("B-plates").visible);
      unit.cut(false);assert(root.getObjectByName("B-plates").visible);
    }finally{unit.dispose();}
  });

  test(id+" profile bends only one way and stays clear of adjacent mats",()=>{
    const g=sectionDrive(params);
    for(let k=0;k<1600;k++){
      const t=g.loop*k/1600;
      const mat=g.slats.map(path=>g.pose(path,t));
      for(let j=1;j<mat.length;j++){
        const delta=mat[j].a-mat[j-1].a;
        assert(Math.atan2(Math.sin(delta),Math.cos(delta))<=1e-8);
      }
      for(let i=1;i<g.count;i++)for(const path of g.slats){
        const b=g.pose(path,t-i*g.pitch);
        for(const a of mat)assert(Math.hypot(a.x-b.x,a.y-b.y)>.046);
      }
    }
  });
}
test("C reversal translates a vertical curtain on simultaneous 180 degree wraps",()=>{
  const g=sectionDrive(createLine("lslUp2").nodes[1].params);
  near(g.A.turn,g.B.turn);
  for(let j=0;j<=240;j++){
    const s=g.A.turn+Math.PI*g.q*j/240;
    const a=g.A.at(s),b=g.B.at(s);
    near(a.x,b.x);near(a.y-b.y,2*g.half);
    for(const path of g.slats){
      const v=g.pose(path,s);
      near(v.x,a.x);near(Math.sin(v.a),1);near(Math.cos(v.a),0);
    }
  }
  assert.throws(()=>sectionDrive(createLine("lslDown2").nodes[1].params),RangeError);
});
