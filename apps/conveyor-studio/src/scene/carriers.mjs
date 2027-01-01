import * as T from "three";
import {chainLayout,slatPose,transferApron} from "../../shared/lift.mjs";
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
  const bars=["traySlats","pins","wear","traceEnds","links","rivets"].map(key=>group.getObjectByName(key));
  if(group.userData.tracked!==tracked){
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
  for(let i=0;i<count;i++)for(let j=0;j<slats;j++){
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
  const angle=(cycle.same&&!cycle.down?1:-1)*travel/radius;
  group.getObjectByName("headShaft").rotation.z=angle;
  group.getObjectByName("tailShaft").rotation.z=(cycle.same&&cycle.down?1:-1)*travel/radius;
}

export function carriers(params,m,compact,drop){
  const {length:l,height:h,width:w,liftHeight:stroke}=params;
  const cycle=chainLayout(params);
  const face=cycle.same||cycle.down?-1:1, inlet=cycle.same?-1:-face;
  const {half:d,radius:r,base,count,slats}=cycle;
  const b=new GeometryBatch(),shaft=new GeometryBatch();
  const head=h+stroke, top=head+(cycle.same?cycle.roof+r+0.19:0.67), bottom=0.036-drop;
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
        b.add("porcelain",section(chamfer(0.182,0.184,0.017),0.075,"z"),[(y===head?face:inlet)*d,y-0.063,z]);
        b.cylinder("clamp",(y===head?face:inlet)*d,y-r,z+s*0.045,0.039,0.022,0,18);
        for(const dx of sides)for(const dy of sides)
          b.cylinder("steel",(y===head?face:inlet)*d+dx*0.067,y-0.062+dy*0.064,z+s*0.041,0.008,0.01,0,6);
      }
    }
    // Fixed receiving and discharge sections stop short of the folding run.
    const y=s===face?head:h;
    const {span:apron,rows}=transferApron(params,cycle,y===head);
    const dir=y===head?face:inlet;
    const x=dir*(l/2-apron/2);
    for(let i=0;i<rows;i++)centers.push([x+(i+0.5-rows/2)*apron/rows,y-0.026,0]);
    for(const side of sides){
      const rail=side*(w/2+0.014);
      b.add("enamel",section(chamfer(0.041,0.115,0.005),apron,"x"),[x,y-0.066,rail]);
      b.add("anodized",section(chamfer(0.016,0.059,0.003),apron,"x"),[x,y+0.025,rail]);
      const eye=x+dir*apron*0.3;
      b.box("clamp",eye,y+0.022,rail,0.037,0.142,0.038);
      b.cylinder("amber",eye,y+0.062,rail,0.013,0.055);
      b.cylinder("lens",eye,y+0.062,rail,0.008,0.059);
    }
    // Side guides and visible crown idlers, clear of the working width.
    const plane=s*(w/2+0.041);
    const crown=head+cycle.roof;
    for(const y of [h,h-base,head,...(cycle.same?[crown+r]:[])]){
      b.box("groove",0,y-0.011,plane,2*d,0.022,0.006);
    }
    const rear=cycle.same?1:face;
    const y0=h-base+r,y1=cycle.same?crown:head-r;
    b.box("groove",rear*(d+r),(y0+y1)/2,plane,0.021,y1-y0,0.008);
    if(cycle.same){
      const q=cycle.turnRadius, start=head-r-cycle.lead-2*d;
      b.box("groove",-d-r,(head-r+start)/2,plane,0.016,head-r-start,0.008);
      b.box("groove",-d-r-2*q,(crown+start)/2,plane,0.016,crown-start,0.008);
      for(const y of [start,start+2*d]){
        b.cylinder("servo",-d-r-q,y,plane,q-0.003,0.012,0,20);
        b.cylinder("steel",-d-r-q,y,z,0.012,0.103);
      }
      b.box("groove",-d-q,crown+r-0.011,plane,2*q,0.022,0.006);
      for(const x of [-d-2*q,d]){
        b.add("enamel",section(chamfer(0.108,0.13,0.014),0.058,"z"),[x,crown,z]);
        b.box("clamp",x,crown+0.09,z,0.052,0.094,0.035);
        b.cylinder("servo",x,crown,plane,r-0.012,0.012,0,20);
        b.cylinder("steel",x,crown,z,0.014,0.103);
      }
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
  // Split drive stubs keep the lifting span clear of a through shaft.
  for(const side of sides)shaft.cylinder("steel",0,0,side*edge,0.015,0.116);
  const wheel=shaft.finish(m);
  wheel.position.set(face*d,head-r,0);
  wheel.name="headShaft";g.add(wheel);
  const tail=wheel.clone();tail.name="tailShaft";
  tail.position.set(inlet*d,h-r,0);g.add(tail);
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
  // Side link plates and paired fasteners follow each moving bar.
  const link=new GeometryBatch();
  const offset=-0.012;
  for(const side of sides){
    link.add("groove",section(chamfer(pitch*0.7,0.019,0.004),0.013,"z"),[0,offset,side*(w/2+0.012)]);
    for(const t of [-1,1]){
      const fastener=new T.CylinderGeometry(0.004,0.004,0.003,8);
      link.add("clamp",fastener,[0,offset+t*0.0105,side*(w/2-0.043)]);
    }
  }
  const details=link.finish(m);
  for(const part of details.children)instances(g,part.geometry,part.material,part.name==="groove"?"links":"rivets",slots);
  const wear=instances(g,section(crown(pitch*0.105,0.002),w-0.05,"z"),m.steel,"wear",slots);
  for(let i=0;i<count;i++)wear.setColorAt(i*slats,new T.Color(0xff9921));
  instances(g,compact?axial(0.026,w,10):drumGeometry(w/2-0.008,0.026),m.sleeve,"transferRollers",centers);
  g.userData.cycle={...cycle,height:h,span:l,rollerCenters:centers};
  positionTrays(g,0);
  for(const name of ["traySlats","pins","wear","traceEnds","links","rivets"]){
    const mesh=g.getObjectByName(name);
    mesh.computeBoundingBox();mesh.computeBoundingSphere();
  }
  return g;
}
