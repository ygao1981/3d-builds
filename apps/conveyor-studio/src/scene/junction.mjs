import * as T from "three";
import { GeometryBatch } from "./geometry.mjs";
import { frame } from "./line-parts.mjs";
import { section, chamfer, instances, pedestal } from "./roller.mjs";
import { portsFor } from "../../shared/project.mjs";

const sides=[-1,1];
const axial=(r,len,n=12)=>new T.CylinderGeometry(r,r,len,n).rotateX(Math.PI/2);

// The module includes the two tails. Clip branch rollers at the tangent
// edge of the through lane so there is no overlapping second deck.
export function junction(node,path,m,drop,compact,family){
  const {length:l,width:w,height:h,branchAngle}=node.params;
  const b=new GeometryBatch(), bank=new GeometryBatch();
  const outlet=portsFor(node).find(p=>p.id==="branch");
  const {x,z}=outlet.position, side=Math.sign(z), yaw=outlet.direction;
  const edge=w/2, reach=Math.hypot(x,z);
  const ux=x/reach,uz=z/reach;
  frame(b,path,w,drop,compact,{open:side,legs:false});
  const straight=[
    [-l/2,Math.min(0,x)-edge-0.05],
    [Math.max(0,x)+edge+0.05,l/2],
  ];
  for(const [a,c] of straight)if(c-a>0.05){
    b.add("enamel",section(chamfer(0.036,0.115,0.005),c-a,"x"),[(a+c)/2,h-0.066,side*(edge+0.019)]);
    b.add("anodized",section(chamfer(0.024,0.049,0.003),c-a,"x"),[(a+c)/2,h+0.017,side*(edge+0.014)]);
  }
  const pitch=family==="brca"?0.06:0.09,r=family==="brca"?0.025:0.029;
  const rows=Math.max(1,Math.floor(l/pitch));
  const swing=family==="rssa",pop=family==="dsyz";
  const wheels=[];
  for(let i=0;i<rows;i++){
    const u=l*((i+0.5)/rows-0.5);
    if(swing&&Math.abs(u)<0.46){
      const cols=Math.max(3,Math.floor(w/0.11));
      for(let j=0;j<cols;j++) wheels.push([u,h-0.038,w*((j+0.5)/cols-0.5)]);
    }else{
      b.cylinder("sleeve",u,h-r,0,r,w-0.005,0,compact?8:18);
      b.cylinder("clamp",u,h-r,0,0.009,w+0.048,0,8);
    }
    if(pop&&Math.abs(u+l/rows/2)<edge-0.015){
      const px=u+l/rows/2;
      bank.add("servo",section(chamfer(0.027,0.081,0.005),w-0.02,"z"),[px,h-0.057,0]);
      bank.add("rubber",section(chamfer(0.024,0.014,0.003),w-0.012,"z"),[px,h-0.016,0]);
      for(const s of sides)bank.cylinder("amber",px,h-0.028,s*(edge-0.027),0.018,0.028,Math.PI/2);
    }
  }
  const start=Math.max(0,(edge-edge*Math.abs(ux))/Math.abs(uz));
  const n=Math.max(1,Math.floor((reach-start)/pitch));
  for(let i=0;i<n;i++){
    const d=start+(reach-start)*(i+0.5)/n;
    const available=d*Math.abs(uz)-edge-0.004;
    const size=Math.min(w,edge+available/Math.max(0.0001,Math.abs(ux)));
    if(size<0.026)continue;
    const lateral=side*Math.sign(ux)*(w-size)/2;
    b.cylinder("sleeve",ux*d-uz*lateral,h-r,uz*d+ux*lateral,r,size-0.006,yaw,compact?8:18);
  }
  for(const s of sides){
    const q=s*(edge+0.017);
    const enter=Math.max(0,(edge+0.002-side*ux*q)/Math.abs(uz));
    const d=(enter+reach)/2;
    if(reach>enter){
      const mid=[ux*d-uz*q,h-0.069,uz*d+ux*q];
      b.add("enamel",section(chamfer(0.036,0.116,0.005),reach-enter,"x"),mid,[0,-yaw,0]);
      b.box("anodized",mid[0],h+0.008,mid[2],reach-enter,0.036,0.024,yaw);
      b.box("groove",mid[0],h-0.048,mid[2],reach-enter,0.019,0.038,yaw);
    }
  }
  b.box("clamp",0,h-0.129,0,l,0.061,w);
  b.box("enamel",0,h-0.158,0,Math.min(l-0.04,1.1),0.08,w+0.038);
  const supports=[[-l/2+0.1,0,0],[l/2-0.1,0,0],[x-ux*0.1,z-uz*0.1,yaw]];
  for(const [cx,cz,a] of supports){
    b.box("anodized",cx,h-0.141,cz,0.062,0.037,w+0.06,a);
    for(const s of sides){
      const u=cx-Math.sin(a)*s*edge,v=cz+Math.cos(a)*s*edge;
      const top=h+drop-0.158;
      if(compact)b.box("clamp",u,top/2-drop,v,0.054,top,0.054);
      else pedestal(b,u,v,top,drop);
    }
  }
  const g=b.finish(m);
  if(pop){
    const lift=bank.finish(m);
    lift.name="crossBelts";g.add(lift);
  }
  if(swing){
    const tyre=new T.LatheGeometry([[0.017,-0.029],[0.033,-0.029],[0.038,-0.022],[0.038,0.022],[0.033,0.029],[0.017,0.029]]
      .map(([x,y])=>new T.Vector2(x,y)),compact?8:20).rotateX(Math.PI/2);
    instances(g,tyre,m.rubber,"tyres",wheels);
    instances(g,axial(0.022,0.064),m.anodized,"wheelHubs",wheels);
    instances(g,axial(0.009,0.072,6),m.amber,"wheelPins",wheels);
    instances(g,new T.CylinderGeometry(0.042,0.039,0.023,12).translate(0,-0.05,0),m.servo,"pivots",wheels);
  }
  return g;
}
