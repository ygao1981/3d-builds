import * as THREE from "three";
import { GeometryBatch } from "./geometry.mjs";
import { section, chamfer, column, instances, drumGeometry } from "./roller.mjs";

// Planning assembly, metres. Local X is travel, Y is vertical, Z is the
// shaft axis. All moving groups are built at the loading stop.
const sides = [-1, 1];
const radius = 0.078;
const axial = (r, depth, n) =>
  new THREE.CylinderGeometry(r,r,depth,n).rotateX(Math.PI/2);

function platform(group, materials, { length, width, height:h }, compact, side, shuttle) {
  const b = new GeometryBatch();
  const edge = width/2, r = 0.032;
  const count = Math.ceil(length/0.105), pitch = length/count;
  const centers = Array.from({length:count},(_,i)=>[(i-(count-1)/2)*pitch,h-r,0]);
  const pins = [];
  for (const s of sides) {
    if(s===side){
      b.add("enamel",section(chamfer(0.036,0.071,0.006),length-0.012,"x"),[0,h-0.101,s*(edge-0.036)]);
      for(const [x,y] of centers)pins.push([x,y,s*(edge-0.054)]);
      continue;
    }
    b.add("enamel",section(chamfer(0.036,0.128,0.006),shuttle?length-0.012:length,"x"),[0,h-0.068,s*(edge+0.018)]);
    b.add("anodized",section(chamfer(0.016,0.052,0.003),length-0.01,"x"),[0,h+0.022,s*(edge+0.01)]);
    b.box("groove",0,h+0.021,s*(edge+0.018),length-0.012,0.007,0.002);
    b.box("amber",0,h-0.107,s*(edge+0.036),length-0.01,0.009,0.002);
    for(const [x,y] of centers) pins.push([x,y,s*(edge+0.011)]);
    // Load-spreading saddle with a pair of linear shoes and belt clamp.
    const saddle=[[-0.215,0.022],[-0.192,0.048],[0.192,0.048],[0.215,0.022],
      [0.215,-0.089],[0.172,-0.155],[-0.172,-0.155],[-0.215,-0.089]];
    b.add("servo",section(saddle,0.049,"z"),[0,h,s*(edge+0.061)]);
    for(const t of sides){
      b.add("clamp",section(chamfer(0.073,0.138,0.009),0.044,"z"),[t*0.19,h-0.045,s*(edge+0.105)]);
    }
    b.add("amber",section(chamfer(0.029,0.103,0.004),0.098,"z"),[radius,h-0.048,s*(edge+0.134)]);
  }
  for(const t of sides)
    b.add("anodized",section(chamfer(0.065,0.041,0.004),width-(side?0.055:0),"z"),[t*length*0.32,h-0.102,-side*0.0275]);
  if(side)for(const t of sides){
    // Two forks tied to the guide shoes, under the roller cassette.
    b.add("servo",section(chamfer(0.07,0.063,0.007),width+0.06,"z"),[t*0.19,h-0.161,-side*0.06]);
  }
  const deck=b.finish(materials);
  deck.name="carriage";
  const span=edge-0.012-(side?0.034:0);
  const offset=-side*0.034;
  const cassette=new THREE.Group();
  cassette.name="cassette";deck.add(cassette);
  const drums=compact?axial(r,2*span,10):drumGeometry(span,r);
  instances(cassette,drums.translate(0,0,offset),materials.sleeve,"deckRollers",centers);
  instances(cassette,axial(0.004,0.002,6).translate(0,r*0.76,span+offset),materials.amber,"index",centers);
  instances(cassette,axial(0.008,0.052,6),materials.steel,"spindles",pins);
  if(side){
    const belts=new GeometryBatch(),marks=[];
    const run=width-0.056;
    for(const [x] of centers){
      const mid=x+pitch/2;
      if(Math.abs(mid)>0.205)continue;
      belts.add("rubber",section(chamfer(0.024,0.012,0.002),run,"z"),[mid,h-0.006,0]);
      belts.box("clamp",mid,h-0.029,0,0.021,0.033,run-0.034);
      for(const t of sides)belts.cylinder("amber",mid,h-0.016,t*(run/2-0.015),0.015,0.023,Math.PI/2,16);
      for(let j=0;j<6;j++)marks.push([mid,h-0.0004,run*(j/6-0.5)]);
    }
    const cross=belts.finish(materials);
    cross.name="sideBelts";cross.position.y=-0.008;
    instances(cross,new THREE.BoxGeometry(0.018,0.001,0.008),materials.amber,"beltMarks",marks);
    cross.userData={marks,run,side};
    deck.add(cross);
  }
  group.add(deck);
  group.userData.deck={count,pitch,radius:r,shaftY:h-r};
}

export function motor(b,edge,y,offset=0) {
  const z=edge+0.248;
  const start=new Map(Array.from(b.parts,([key,list])=>[key,list.length]));
  // Inline reduction housing, locating flanges and finned servo case.
  b.add("servo",section(chamfer(0.228,0.225,0.032),0.124,"z"),[0,y,z+0.061]);
  b.cylinder("groove",0,y,z+0.126,0.092,0.014,0,20);
  b.cylinder("anodized",0,y,z+0.137,0.082,0.012,0,24);
  const fins=[];
  for(let i=0;i<24;i++) for(const [angle,r] of [[0,0.068],[0.04,0.079],[0.13,0.079],[0.17,0.068]]) {
    const a=i*Math.PI/12+angle;
    fins.push([Math.cos(a)*r,Math.sin(a)*r]);
  }
  b.add("servo",section(fins,0.171,"z"),[0,y,z+0.228]);
  b.cylinder("clamp",0,y,z+0.334,0.075,0.045,0,24);
  b.cylinder("groove",0,y,z+0.358,0.054,0.005,0,24);
  for(let i=-3;i<=3;i++) b.box("clamp",0,y+i*0.012,z+0.361,0.092-0.004*i*i,0.004,0.003);
  b.add("servo",section(chamfer(0.09,0.05,0.008),0.103,"z"),[0,y+0.092,z+0.225]);
  b.cylinder("groove",0,y+0.09,z+0.284,0.014,0.022);
  const cable=[[0,0.09,0.29],[0.05,0.092,0.34],[0.16,0.052,0.32],[0.196,0,0.15],[0.196,-0.08,0]]
    .map(([x,h,d])=>new THREE.Vector3(x,y+h,z+d));
  b.add("rubber",new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cable),24,0.007,7,false));
  if(offset)for(const [key,parts] of b.parts)
    for(const part of parts.slice(start.get(key)??0))part.translate(offset,0,0);
}

export function createLiftAssembly(params,materials,compact,shuttle=false,drop=0) {
  const {height:h,width,length,liftHeight:stroke}=params;
  const side=Math.abs(params.liftMode)===3?1:Math.abs(params.liftMode)===4?-1:0;
  // Side transfer uses a cantilever on the opposite side. A pair of
  // full-height posts across the outlet would foul the receiving conveyor.
  const masts=side?[-side]:sides;
  const edge=width/2, high=h+stroke, top=high+0.78, head=top-0.145, tail=0.113;
  const frame=new GeometryBatch(), weights=new GeometryBatch();
  const bolts=[],vents=[];
  const face=edge+0.248;
  for (const s of masts) {
    const z=s*(edge+0.15);
    frame.add("clamp",section(chamfer(0.59,0.274,0.023),0.026,"y"),[0,0.043,z]);
    frame.add("porcelain",section(chamfer(0.535,0.21,0.016),0.286,"y"),[0,head,s*(edge+0.143)]);
    frame.add("groove",section(chamfer(0.53,0.207,0.014),0.008,"y"),[0,top-0.004,s*(edge+0.143)]);
    frame.add("porcelain",section(chamfer(0.53,0.018,0.006),0.207,"y"),[0,0.159,s*(edge+0.239)]);
    for(const t of sides) {
      const x=t*0.19;
      for(const f of sides) {
        const foot=[t*0.245,0.015,z+f*0.085];
        frame.add("rubber",new THREE.CylinderGeometry(0.032,0.037,0.03,compact?6:16),foot);
        if(!compact) frame.add("steel",new THREE.CylinderGeometry(0.015,0.015,0.012,6),[foot[0],0.062,foot[2]]);
      }
      if(compact) frame.box("anodized",x,top/2,z,0.05,top-0.1,0.05);
      else column(frame,x,z,0.056,top-0.012);
      const mid=(top-0.03)/2, span=top-0.563;
      frame.add("steel",section(chamfer(0.029,0.016,0.003),top-0.394,"y"),[x,top/2-0.095,s*(edge+0.119)]);
      // Folded doors wrap around outer corners, leaving inspection slots.
      const lip=[[0.105,0.248],[0.248,0.248],[0.266,0.23],[0.266,0.066],
        [0.254,0.054],[0.234,0.054],[0.234,0.06],[0.252,0.06],[0.26,0.068],
        [0.26,0.227],[0.245,0.242],[0.111,0.242],[0.111,0.217],[0.105,0.217]];
      frame.add("porcelain",section(lip.map(([u,v])=>[u*t,-s*v]),span,"y"),[0,mid,s*edge]);
      frame.box("groove",t*0.099,mid,s*(edge+0.218),0.012,span,0.016);
      frame.box("enamel",t*0.247,mid,s*(edge+0.249),0.009,span,0.002);
      frame.box("rubber",t*radius,(head+tail)/2,z,0.009,head-tail,0.052);
      if(!compact){
        const rows=1+Math.ceil(span/0.75);
        for(let i=0;i<rows;i++) bolts.push([t*0.131,0.31+i*(span-0.086)/(rows-1),s*(face+0.002)]);
        for(let i=0;i<7;i++) vents.push([t*0.183,0.106+0.014*i,s*(face+0.001)]);
        for (const y of [h,high]) {
          frame.add("clamp",section(chamfer(0.041,0.071,0.004),0.028,"z"),[t*0.193,y,s*(face+0.014)]);
          frame.box("lens",t*0.193,y+0.015,s*(face+0.029),0.021,0.012,0.003);
        }
      }
    }
    weights.add("clamp",section(chamfer(0.065,0.156,0.009),0.073,"z"),[-radius,high-0.03,z]);
    weights.box("amber",-radius,high-0.03,s*(edge+0.188),0.054,0.021,0.005);
    frame.cylinder("clamp",0,head,s*(face+0.003),0.094,0.009,0,compact?8:24);
  }
  if(!side){
    frame.add("porcelain",section(chamfer(0.315,0.075,0.013),width+0.085,"z"),[0,top-0.044,0]);
    frame.add("groove",section(chamfer(0.314,0.015,0.005),width+0.085,"z"),[0,top-0.088,0]);
  }
  const drive=new GeometryBatch();
  if(!compact) motor(drive,edge,head);
  else drive.cylinder("servo",0,head,face+0.18,0.086,0.36,0,10);
  if(shuttle){
    // Landing brackets, buffers and a travelling position flag. Keep the
    // entry and exit faces clear for the overhanging ends of the load.
    for(const s of sides){
      const z=s*(edge+0.158);
      if(s!==side)for(const t of sides){
        const x=t*0.199;
        if(drop>0){
          column(frame,x,z,-drop+0.03,0.022);
          frame.add("clamp",section(chamfer(0.135,0.151,0.015),0.03,"y"),[x,-drop+0.015,z]);
        }
        for(const y of [h,high]){
          frame.add("enamel",section(chamfer(0.156,0.121,0.018),0.034,"z"),[x,y-0.027,s*(face+0.019)]);
          for(const dx of sides)frame.cylinder("steel",x+0.053*dx,y-0.027,s*(face+0.04),0.009,0.013,0,6);
        }
      }
      for(const x of [-length/2+0.096,length/2-0.096]){
        frame.add("servo",section(chamfer(0.151,0.127,0.016),0.066,"y"),[x,0.033-drop,s*(edge-0.067)]);
        frame.add("steel",new THREE.CylinderGeometry(0.026,0.03,h+drop-0.214,12),[x,(h-0.08-drop)/2,s*(edge-0.067)]);
        frame.add("rubber",new THREE.CylinderGeometry(0.037,0.04,0.024,16),[x,h-0.138,s*(edge-0.067)]);
      }
    }
  }
  const group=frame.finish(materials);
  const gearbox=drive.finish(materials);
  if(side>0)gearbox.rotation.y=Math.PI;
  group.add(gearbox);
  if(shuttle){
    for(const [name,y] of [["lowStop",h],["highStop",high]]){
      const marker=new GeometryBatch();
      for(const s of masts)for(const t of sides)
        marker.cylinder("light",t*0.199,y-0.027,s*(face+0.041),0.021,0.015,0,16);
      const indicator=marker.finish(materials);
      indicator.name=name;
      indicator.visible=name===(params.liftMode<0?"highStop":"lowStop");
      group.add(indicator);
    }
  }
  if(!compact){
    instances(group,axial(0.009,0.007,6),materials.clamp,"fasteners",bolts);
    instances(group,section(chamfer(0.103,0.007,0.003),0.003,"z"),materials.groove,"vents",vents);
  }
  for(const y of [head,tail]){
    const shaft=new GeometryBatch();
    if(y===head&&!side) shaft.cylinder("steel",0,0,0,0.033,width+0.48,0,compact?8:20);
    for(const s of masts) {
      const z=s*(edge+0.15);
      shaft.cylinder("clamp",0,0,z,radius,0.06,0,compact?8:24);
      shaft.cylinder("anodized",0,0,z,0.027,0.161);
      shaft.box("amber",0,radius*0.59,z+s*0.031,0.012,0.051,0.004);
    }
    const hub=shaft.finish(materials);
    hub.position.y=y;
    hub.name=y===head?"hoist":"idler";
    group.add(hub);
  }
  group.userData.hoistRadius=radius;
  const counter=weights.finish(materials);
  counter.name="counterweight";
  group.add(counter);
  platform(group,materials,params,compact,side,shuttle);
  if(params.liftMode<0){
    group.getObjectByName("carriage").position.y=stroke;
    counter.position.y=-stroke;
  }
  if(shuttle){
    const flag=new GeometryBatch();
    for(const s of masts){
      const z=s*(edge+0.303);
      flag.add("amber",section(chamfer(0.126,0.119,0.016),0.016,"z"),[0,h-0.05,z]);
      flag.box("clamp",0,h-0.05,s*(edge+0.176),0.034,0.021,0.246);
      flag.cylinder("steel",0,h-0.05,z+s*0.014,0.024,0.013,0,12);
    }
    const marker=flag.finish(materials);
    group.getObjectByName("carriage").add(marker);
  }
  return group;
}
