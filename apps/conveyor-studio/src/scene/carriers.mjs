import * as T from "three";
import {chainLayout,slatPose,tablePose} from "../../shared/lift.mjs";
import {GeometryBatch} from "./geometry.mjs";
import {motor} from "./lift.mjs";
import {chamfer,section,column,instances,drumGeometry} from "./roller.mjs";

const sides=[-1,1];
const axial=(r,length,n)=>new T.CylinderGeometry(r,r,length,n).rotateX(Math.PI/2);
const matrix=new T.Matrix4();

// One transform per articulated bar, shared by its wear strip and axle.
// The displacement comes from the simulation, never the render clock.
export function positionTrays(group,travel,tracked=null){
  const cycle=group.userData.cycle;
  const {count,slats,half,height,span,radius,rollerCenters}=cycle;
  if(cycle.same){
    for(let i=0;i<count;i++){
      const {x,y,roll}=tablePose(cycle,travel,i);
      const table=group.getObjectByName("table"+i);
      table.position.set(x,height+y,0);
      table.getObjectByName("traceBand").visible=i===tracked;
      const rollers=table.getObjectByName("tableRollers");
      for(let j=0;j<slats;j++){
        matrix.makeRotationZ(-roll/cycle.drumRadius+j*1.7).setPosition(half*(2*(j+0.5)/slats-1),-cycle.drumRadius,0);
        rollers.setMatrixAt(j,matrix);
      }
      rollers.instanceMatrix.needsUpdate=true;
    }
  }
  const bars=cycle.same?[]:["traySlats","pins","wear","traceEnds"].map(key=>group.getObjectByName(key));
  if(!cycle.same&&group.userData.tracked!==tracked){
    const slat=bars[0],strip=bars[2];
    for(let i=0;i<slat.count;i++)slat.setColorAt(i,new T.Color(Math.floor(i/slats)===tracked?"#03c9e9":"#ffffff"));
    slat.instanceColor.needsUpdate=true;
    const tags=bars[3];
    for(let i=0;i<tags.count;i++)tags.setColorAt(i,new T.Color(Math.floor(i/slats)===tracked?"#00ecff":"#687580"));
    tags.instanceColor.needsUpdate=true;
    for(let i=0;i<strip.count;i++)
      strip.setColorAt(i,new T.Color(Math.floor(i/slats)===tracked?"#00ebff":i%slats?"#ffffff":"#ff9921"));
    strip.instanceColor.needsUpdate=true;
    group.userData.tracked=tracked;
  }
  if(!cycle.same)for(let i=0;i<count;i++)for(let j=0;j<slats;j++){
    const dx=2*half*((j+0.5)/slats-0.5);
    const {x,y,angle}=slatPose(cycle,travel-span/2,i,dx);
    matrix.makeRotationZ(angle).setPosition(x,height+y,0);
    for(const mesh of bars)mesh.setMatrixAt(i*slats+j,matrix);
  }
  const rollers=group.getObjectByName("transferRollers");
  rollerCenters.forEach(([x,y,z],i)=>{
    const reverse=cycle.same&&(cycle.down?y<height:y>height);
    matrix.makeRotationZ((reverse?1:-1)*travel/0.026+i*1.7).setPosition(x,y,z);
    rollers.setMatrixAt(i,matrix);
  });
  for(const mesh of [...bars,rollers]){
    mesh.instanceMatrix.needsUpdate=true;
    mesh.frustumCulled=false;
  }
  const angle=(cycle.same&&cycle.down?1:-1)*travel/radius;
  group.getObjectByName("headShaft").rotation.z=angle;
  if(cycle.same)group.getObjectByName("tailShaft").rotation.z=angle;
}

export function carriers(params,m,compact,drop){
  const {length:l,height:h,width:w,liftHeight:stroke}=params;
  const cycle=chainLayout(params);
  if(cycle.same)return parallelCarriers(params,cycle,m,compact,drop);
  const face=cycle.down?-1:1;
  const {half:d,radius:r,base,count,slats}=cycle;
  const b=new GeometryBatch(),shaft=new GeometryBatch();
  const head=h+stroke, top=head+0.67, bottom=0.036-drop;
  const end=d+r+0.087, edge=w/2+0.079;
  const centers=[];
  const pitch=2*d/slats;
  for(const s of sides){
    const z=s*edge;
    // Guard panels parallel to X leave both end portals unobstructed.
    for(const sign of sides){
      const x=sign*end;
      if(compact)b.box("anodized",x,(top+bottom)/2,z,0.054,top-bottom,0.054);
      else column(b,x,z,bottom,top);
      b.add("clamp",section(chamfer(0.137,0.148,0.015),0.036,"y"),[x,bottom-0.018,z]);
      b.box("servo",x,(top+bottom)/2,z+s*0.025,0.034,top-bottom,0.006);
      if(!compact)for(const dx of sides)b.cylinder("steel",x+dx*0.048,bottom,z,0.009,0.017,0,6);
      // Vertical chain guides on the two faces, outside the useful width.
      b.add("clamp",section(chamfer(0.042,0.05,0.006),head-h+base,"y"),
        [sign*d,(head+h-base)/2,s*(edge-0.049)]);
      b.box("groove",sign*d,(head+h-base)/2,s*(edge-0.02),0.014,stroke+base,0.011);
    }
    for(const y of [bottom+0.07,h-0.129,head-0.129,top-0.05]){
      b.add("enamel",section(chamfer(0.065,0.1,0.008),end*2,"x"),[0,y,z]);
      b.box("anodized",0,y+0.041,z+s*0.032,2*end,0.007,0.004);
    }
    b.add("enamel",section(chamfer(0.08,0.107,0.009),2*edge,"z"),[s*end,top-0.047,0]);
    b.add("clamp",section(chamfer(0.074,0.071,0.006),2*edge,"z"),[s*end,bottom+0.071,0]);
    if(!compact){
      const ny=Math.ceil((top-bottom)/0.13),nx=Math.ceil(2*end/0.074);
      for(let i=1;i<nx;i++)b.box("clamp",end*(2*i/nx-1),(top+bottom)/2,z,0.0026,top-bottom-0.1,0.0026);
      for(let i=1;i<ny;i++)b.box("clamp",0,bottom+(top-bottom)*i/ny,z,end*2,0.0026,0.0026);
      for(const y of [h,head]){
        b.add("porcelain",section(chamfer(0.182,0.184,0.017),0.075,"z"),[face*d,y-0.063,z]);
        b.cylinder("clamp",face*d,y-r,z+s*0.045,0.039,0.022,0,18);
        for(const dx of sides)for(const dy of sides)
          b.cylinder("steel",face*d+dx*0.067,y-0.062+dy*0.064,z+s*0.041,0.008,0.01,0,6);
      }
    }
    // Fixed receiving and discharge sections stop short of the folding run.
    const apron=l/2-d-r-0.015, y=s===face?head:h;
    const rows=Math.max(1,Math.floor(apron/0.066));
    const x=s*(l/2-apron/2);
    for(let i=0;i<rows;i++)centers.push([x+(i+0.5-rows/2)*apron/rows,y-0.026,0]);
    for(const side of sides){
      const rail=side*(w/2+0.014);
      b.add("enamel",section(chamfer(0.041,0.115,0.005),apron,"x"),[x,y-0.066,rail]);
      b.add("anodized",section(chamfer(0.016,0.059,0.003),apron,"x"),[x,y+0.025,rail]);
      const eye=x+s*apron*0.3;
      b.box("clamp",eye,y+0.022,rail,0.037,0.142,0.038);
      b.cylinder("amber",eye,y+0.062,rail,0.013,0.055);
      b.cylinder("lens",eye,y+0.062,rail,0.008,0.059);
    }
    for(const x of [-d,d]){
      b.cylinder("servo",x,h-base+r,s*(edge-0.045),r,0.05,0,20);
      b.cylinder("steel",x,h-base+r,z,0.018,0.102);
    }
    shaft.cylinder("clamp",0,0,s*(edge-0.043),r,0.038,0,20);
    shaft.box("amber",0,0.024,s*(edge-0.021),0.008,0.04,0.007);
  }
  if(!compact){
    // Reduction gear on the outboard shaft, clear of the product path.
    motor(b,edge-0.2,head-r,face*d);
  }
  const g=b.finish(m);
  shaft.cylinder("steel",0,0,0,0.015,2*edge+0.09);
  const wheel=shaft.finish(m);
  wheel.position.set(face*d,head-r,0);
  wheel.name="headShaft";g.add(wheel);
  const slots=Array.from({length:slats*count},()=>[0,0,0]);
  // The slat centre follows the transfer wheel. A flat square edge
  // sweeps above the tangent on the bend. Keep the entire face inside
  // the wheel radius and taper the underside for neighbouring slats.
  const crown=(half,depth)=>{
    const angle=Math.asin(half/r);
    const points=[];
    for(let i=0;i<=10;i++){
      const a=angle*(1-i/5);
      points.push([r*Math.sin(a),r*(Math.cos(a)-1)]);
    }
    const foot=half*(1-depth/r);
    return [...points,[-foot,-depth],[foot,-depth]];
  };
  instances(g,section(crown(pitch*0.45,0.022),w-0.022,"z").translate(0,-0.0004,0),m.anodized,"traySlats",slots);
  instances(g,axial(0.009,w+0.074,10).translate(0,-0.013,0),m.porcelain,"traceEnds",slots);
  instances(g,axial(0.007,w+0.069,compact?6:12).translate(0,-0.014,0),m.clamp,"pins",slots);
  const wear=instances(g,section(crown(pitch*0.105,0.002),w-0.05,"z"),m.steel,"wear",slots);
  for(let i=0;i<count;i++)wear.setColorAt(i*slats,new T.Color(0xff9921));
  instances(g,compact?axial(0.026,w,10):drumGeometry(w/2-0.008,0.026),m.sleeve,"transferRollers",centers);
  g.userData.cycle={...cycle,height:h,span:l,rollerCenters:centers};
  positionTrays(g,0);
  for(const name of ["traySlats","pins","wear","traceEnds"]){
    const mesh=g.getObjectByName(name);
    mesh.computeBoundingBox();mesh.computeBoundingSphere();
  }
  return g;
}

// Same-side planning assembly. Parallel-guide decks and their powered
// rollers share a master phase; both transfer aprons face local -X.
function parallelCarriers({length,width:w,height:h},cycle,m,compact,drop){
  const {half:d,radius:r,stroke,slats,count}=cycle;
  const high=h+stroke,top=high+r+0.22,bottom=0.035-drop;
  const front=-d-0.014,rear=2*r+d+0.012,edge=w/2+0.096;
  const frame=new GeometryBatch(),wheel=new GeometryBatch(),centers=[];
  for(const s of sides){
    const z=s*edge;
    for(const x of [front,rear]){
      column(frame,x,z,bottom,top);
      frame.add("clamp",section(chamfer(0.114,0.15,0.013),0.035,"y"),[x,bottom/2-drop/2,z]);
      for(const k of sides)frame.cylinder("steel",x+0.041*k,bottom,z,0.009,0.026,0,6);
    }
    for(const y of [bottom+0.06,h-0.1,high-0.1,top-0.05]){
      frame.add("enamel",section(chamfer(0.055,0.082,0.007),rear-front,"x"),[r,y,z]);
      frame.box("anodized",r,y+0.032,z+0.028*s,rear-front,0.005,0.003);
    }
    for(const x of [0,2*r]){
      frame.box("clamp",x,h+stroke/2,s*(edge-0.036),0.043,stroke,0.026);
      frame.box("rubber",x,h+stroke/2,s*(edge-0.053),0.021,stroke,0.012);
    }
    for(const y of [h,high]){
      const sign=y===h?-1:1;
      const track=new T.TorusGeometry(r,0.013,6,42,Math.PI);
      if(sign<0)track.rotateZ(Math.PI);
      frame.add("rubber",track,[r,y,s*(edge-0.053)]);
      frame.cylinder("clamp",r,y,z,0.063,0.127,0,24);
      for(let j=0;j<6;j++){
        const spoke=new T.BoxGeometry(r*0.93,0.022,0.025).translate(r/2,0,0).rotateZ(j*Math.PI/3);
        if(sign>0)wheel.add("steel",spoke,[0,0,s*(edge-0.05)]);
      }
    }
    if(!compact){
      for(let x=front+0.08;x<rear;x+=0.08)frame.box("clamp",x,(bottom+top)/2,z,0.002,top-bottom,0.002);
      for(let y=bottom+0.14;y<top;y+=0.14)frame.box("clamp",r,y,z,rear-front,0.002,0.002);
    }
    const y=s===1?high:h,span=length/2-d-0.014,n=Math.floor(span/0.064);
    for(let i=0;i<n;i++)centers.push([-length/2+span*(i+0.5)/n,y-0.026,0]);
    for(const k of sides){
      const rail=k*(w/2+0.02),x=(front-length/2)/2;
      frame.add("enamel",section(chamfer(0.04,0.121,0.006),span,"x"),[x,y-0.064,rail]);
      frame.box("anodized",x,y+0.026,rail,span,0.056,0.016);
      frame.box("clamp",x,y+0.04,rail,0.038,0.12,0.041);
      frame.cylinder("lens",x,y+0.076,rail,0.012,0.047);
    }
    frame.add("enamel",section(chamfer(0.064,0.08,0.007),2*edge,"z"),[s>0?front:rear,top-0.04,0]);
  }
  motor(frame,edge-0.19,high,r);
  const g=frame.finish(m),hub=wheel.finish(m);
  hub.name="headShaft";hub.position.set(r,high,0);g.add(hub);
  const idler=hub.clone();idler.name="tailShaft";idler.position.y=h;g.add(idler);
  instances(g,drumGeometry(w/2-0.008,0.026),m.sleeve,"transferRollers",centers);
  const drumRadius=Math.min(0.028,d/slats-0.003);
  for(let i=0;i<count;i++){
    const b=new GeometryBatch();
    for(const s of sides){
      b.add("enamel",section(chamfer(0.035,0.085,0.006),2*d,"x"),[0,-0.045,s*(w/2+0.009)]);
      b.box("amber",0,-0.028,s*(w/2+0.027),2*d,0.012,0.003);
      b.cylinder("steel",0,-0.044,s*(w/2+0.037),0.03,0.065,0,12);
    }
    const table=b.finish(m);
    table.name="table"+i;
    const band=new GeometryBatch();
    for(const s of sides)band.box("traceBand",0,-0.055,s*(w/2+0.028),2*d,0.035,0.003);
    const marker=band.finish(m);marker.name="traceBand";marker.visible=false;table.add(marker);
    instances(table,drumGeometry(w/2-0.01,drumRadius),m.sleeve,"tableRollers",
      Array.from({length:slats},(_,j)=>[d*(2*(j+0.5)/slats-1),-drumRadius,0]));
    g.add(table);
  }
  g.userData.cycle={...cycle,height:h,span:length,rollerCenters:centers,drumRadius};
  positionTrays(g,0);
  return g;
}
