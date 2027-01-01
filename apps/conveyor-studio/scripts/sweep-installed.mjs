import {Matrix4} from "three";
import {createChainSection} from "../src/scene/chain-section.mjs";
import {createLine} from "../shared/layout.mjs";
import assert from "node:assert/strict";

// Convex support envelope of each actual manufactured-profile extrusion,
// including the crowned tread. Ignore holes; allow no interpenetration.
function hull(points){
  function half(points){
    const h=[];
    for(const p of points){
      while(h.length>=2){
        const [a,b]=h.slice(-2);
        if((b.x-a.x)*(p.y-a.y)>(b.y-a.y)*(p.x-a.x))break;
        h.pop();
      }
      h.push(p);
    }
    return h.slice(0,-1);
  }
  points.sort((a,b)=>a.x-b.x||a.y-b.y);
  return [...half(points),...half(points.reverse())];
}
function gap(a,b){
  let best=-Infinity;
  for(const [poly,other] of [[a,b],[b,a]]){
    let prev=poly.at(-1);
    for(const p of poly){
      const x=p.y-prev.y,y=prev.x-p.x;
      let min=Infinity;
      for(const v of other)min=Math.min(min,(v.x-p.x)*x+(v.y-p.y)*y);
      best=Math.max(best,min/Math.hypot(x,y));
      prev=p;
    }
  }
  return best;
}
function rollerClearance(poly,x,y){
  let d=Infinity;
  let a=poly.at(-1);
  for(const b of poly){
    const dx=b.x-a.x,dy=b.y-a.y;
    const f=Math.max(0,Math.min(1,((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy)));
    d=Math.min(d,Math.hypot(a.x+f*dx-x,a.y+f*dy-y));
    a=b;
  }
  return d-.026;
}
function audit(key){
  const unit=createChainSection(createLine(key).nodes[2].params,{installed:true});
  const {root,drive:g}=unit;
  const profile=hull(["wear","deck"].flatMap(name=>{
    const a=root.getObjectByName(name).geometry.attributes.position;
    return Array.from({length:a.count},(_,i)=>({x:a.getX(i),y:a.getY(i)}));
  }));
  const rolls=root.getObjectByName("drums"),matrix=new Matrix4();
  const axes=Array.from({length:rolls.count},(_,i)=>{
    rolls.getMatrixAt(i,matrix);
    return [matrix.elements[12],matrix.elements[13]];
  });
  const min={},at={};
  function record(name,value,t){
    if(!(name in min)||min[name]>value){min[name]=value;at[name]=t;}
  }
  const steps=Math.ceil(g.loop/.0005);
  for(let j=0;j<steps;j++){
    const t=g.loop*j/steps;
    const bars=g.slats.map(route=>{
      const {x,y,a}=g.pose(route,t),c=Math.cos(a),s=Math.sin(a);
      const poly=profile.map(v=>({x:x+v.x*c-v.y*s,y:y-.01+v.x*s+v.y*c}));
      for(const [u,w] of axes)if(Math.abs(x-u)<.08&&Math.abs(y-w)<.08)
        record("roller",rollerClearance(poly,u,w),t);
      return {x,y,poly};
    });
    for(const [i,b] of bars.entries())for(let k=0;k<i;k++){
      const a=bars[k];
      if(Math.abs(a.x-b.x)<.06&&Math.abs(a.y-b.y)<.06)record("slats",gap(a.poly,b.poly),t);
    }
    for(let k=1;k<g.count;k++)for(const route of g.slats){
      const v=g.pose(route,t-k*g.pitch);
      for(const b of bars)record("otherTray",Math.sqrt((v.x-b.x)**2+(v.y-b.y)**2)-.048,t);
    }
  }
  unit.dispose();
  console.log(JSON.stringify({key,steps,min,at}));
  return Object.values(min).every(v=>v>0);
}
assert(["duplexC","duplexZ"].map(audit).every(Boolean));
