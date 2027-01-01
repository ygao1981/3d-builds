// Cross-pin clearance on the actual generated cutaway, millimetre reporting.
// The B bridge traverses the entire thickness of row A. Projecting the A
// solids onto XY is conservative for this particular axial cylinder.
import * as T from "three";
import assert from "node:assert/strict";
import {createLine} from "../shared/layout.mjs";
import {bridgePoint,wheelAngle} from "../shared/section-drive.mjs";
import {createChainSection} from "../src/scene/chain-section.mjs";
import {writeFile,mkdir} from "node:fs/promises";

function footprint(geometry){
  const pos=geometry.attributes.position,index=geometry.index;
  const xy=i=>new T.Vector3().fromBufferAttribute(pos,index?index.getX(i):i).setZ(0);
  const tris=[];
  for(let i=0;i<(index??pos).count;i+=3){
    const tri=new T.Triangle(xy(i),xy(i+1),xy(i+2));
    if(tri.getArea()>1e-14)tris.push(tri);
  }
  const v=new T.Vector3(),f=new T.Vector3();
  return (x,y,a=0)=>{
    const c=Math.cos(a),s=Math.sin(a);
    v.set(x*c+y*s,-x*s+y*c,0);
    let d=Infinity;
    for(const tri of tris)d=Math.min(d,tri.closestPointToPoint(v,f).distanceToSquared(v));
    return Math.sqrt(d);
  };
}
const round=x=>Number((1000*x).toFixed(3));
function audit(type){
  const unit=createChainSection(createLine(type==="C"?"lslUp2":"lslUp1").nodes[1].params);
  const {root,drive:g}=unit,{A,B,p,loop,same,inner}=g;
  const geometry=name=>root.getObjectByName(name).geometry;
  const radius=name=>geometry(name).parameters.radiusTop;
  const pin=radius("B-fork-crosspin"),roller=radius("A-bushes");
  const min={},where={},calls={};
  function record(key,value,s){
    if(!(key in min)||value<min[key]){min[key]=value;where[key]=round(s);}
    calls[key]=(calls[key]??0)+1;
  }
  for(const row of [A,B]){
    const wheels=row.hardware.filter(w=>!same||row!==A||w.name!=="nose");
    for(const [i,w] of wheels.entries())for(const v of wheels.slice(i+1)){
      const gap=Math.hypot(v.cx-w.cx,v.cy-w.cy)-w.R-v.R-.008;
      record("wheelTipEnvelopes",gap,w.s);
    }
  }
  const centre=new T.Matrix4(),bar=new T.Matrix4();
  const cross=root.getObjectByName("B-fork-crosspin");
  const solid=new Map();
  for(const [key,path] of [["A",A],["B",B]])for(const w of path.hardware){
    const part=root.getObjectByName(key+"-"+w.name);
    if(!part)continue;
    const face=footprint(part.getObjectByName("steel").geometry);
    solid.set(w,face);
    // One pitch of travel on both tangents and the wrapped sector.
    const wrap=w.name==="exit"&&path.hardware.every(o=>o.name!=="nose")?2*w.n:w.n;
    for(let t=w.s-p;t<=w.s+wrap+p;t+=.00025){
      const u=path.at(t);
      record("rollerToTeeth",face(u.x-w.cx,u.y-w.cy,wheelAngle(w,t))-roller,t);
    }
  }
  const shoe=root.children.find(c=>c.getObjectByName("bright")&&c.name==="");
  const shoeFace=same?footprint(shoe.getObjectByName("bright").geometry):null;
  const nose=A.hardware.find(w=>w.name==="nose");
  const arcPoints=Array.from({length:Math.ceil(loop/.001)},(_,j)=>A.at(j*loop/Math.ceil(loop/.001)));
  const samples=Math.ceil(loop/.0005);
  for(let i=0;i<samples;i++){
    const t=loop*i/samples;
    const v=B.at(t),j=bridgePoint(v,g.reach);
    let nearest=Infinity;
    for(const a of arcPoints){
      const x=a.x-j.x,y=a.y-j.y;
      nearest=Math.min(nearest,x*x+y*y);
    }
    // Plate radius <6.2 mm, pitch-chord sagitta <1.6 mm. Subtract half
    // the route sampling interval and the moving cylinder radius as well.
    record("crosspinToInnerChain",Math.sqrt(nearest)-.008-.0005-pin,t);
    for(const w of A.hardware){
      const x=j.x-w.cx,y=j.y-w.cy;
      if(w===nose&&same){
        if(Math.hypot(x,y)<w.R+.035){
          record("crosspinToShoe",shoeFace(j.x,j.y)-pin,t);
          record("solidWheelControl",Math.hypot(x,y)-w.R,t);
        }
      }else{
        record("crosspinToWheelEnvelope",Math.hypot(x,y)-w.R-.004-pin,t);
        if(Math.hypot(x,y)<w.R+.036)
          record("crosspinToTeeth",solid.get(w)(x,y,wheelAngle(w,t))-pin,t);
        record("outerChainToInnerStub",Math.hypot(v.x-w.cx,v.y-w.cy)-.008-.006,t);
      }
    }
    for(let k=0;k<g.count;k++){
      const a=A.at(t-k*g.pitch);
      record("crosspinToAPin",Math.hypot(a.x-j.x,a.y-j.y)-pin-.006,t);
    }
    if(i%200===0||same&&Math.abs(t-A.turn)<.16){
      unit.update(t,0);
      cross.getMatrixAt(1,centre);
      assert(Math.hypot(centre.elements[12]-j.x,centre.elements[13]-j.y)<1e-6);
      assert(Math.abs(centre.elements[14]-inner)<.002);
      // Reject a direct coaxial B pin across the inner row: compare to
      // the actual moving rollers, not just the shared guide centreline.
      const row=root.getObjectByName("A-bushes");
      for(let l=1;l<row.count;l+=2){
        row.getMatrixAt(l,bar);
        record("straightPinControl",Math.hypot(v.x-bar.elements[12],v.y-bar.elements[13])-roller-pin,t);
      }
    }
  }
  // Use both generated extrusion profiles including the wear strip. A flat
  // rectangular edge can breach the box even when the axle height is exact.
  const vertices=new Map();
  for(const name of ["deck","wear"]){
    const attr=geometry(name).attributes.position;
    for(let i=0;i<attr.count;i++){
      const x=attr.getX(i),y=attr.getY(i);
      vertices.set(x+"/"+y,[x,y]);
    }
  }
  const bars=[...vertices.values()];
  const rolls=root.getObjectByName("drums");
  unit.update(0,0);
  const axes=[];
  for(let j=0;j<rolls.count;j++){
    rolls.getMatrixAt(j,bar);
    if(Math.abs(bar.elements[12])<.8)axes.push([bar.elements[12],bar.elements[13]]);
  }
  let maxPenetration=0,unsupported=0;
  for(let i=0;i<=4400;i++){
    const t=i*.001-1+g.r,box=g.cargoAt(t);
    let before=false,after=false;
    function support(x,y){
      if(Math.abs(x-box.x)>.25||Math.abs(y-box.y)>.0005)return;
      if(x<box.x-.012)before=true;
      if(x>box.x+.012)after=true;
    }
    for(const [x,y] of axes)support(x,y+.026);
    for(const route of g.slats){
      const v=g.pose(route,t),c=Math.cos(v.a),s=Math.sin(v.a);
      for(const [u,w] of bars){
        const x=v.x+c*u-s*w,y=v.y-.01+s*u+c*w;
        if(Math.abs(x-box.x)<.25&&y<box.y+.2275){
          maxPenetration=Math.max(maxPenetration,y-box.y);
          support(x,y);
        }
      }
    }
    if(Math.abs(box.x)<.7&&(!before||!after))unsupported++;
  }
  assert.equal(unsupported,0,"missing support "+type+" "+unsupported);
  assert(maxPenetration<1e-6,"box penetration "+maxPenetration);
  unit.dispose();
  const mm=Object.fromEntries(Object.entries(min).map(([k,v])=>[k,round(v)]));
  const result={type,samples,unsupported,penetrationMm:round(maxPenetration),linksPerChain:g.count*g.links,mm,phaseMm:where,calls};
  console.log(JSON.stringify(result));
  return result;
}
const results=["C","Z"].map(audit);
await mkdir("test-results/drive",{recursive:true});
await writeFile("test-results/drive/clearance.json",JSON.stringify(results,null,2)+"\n");
for(const {mm} of results)for(const [key,value] of Object.entries(mm))
  assert(key.endsWith("Control")?value<0:value>0,key+" "+value);
