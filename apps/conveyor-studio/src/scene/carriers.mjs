import * as T from "three";
import {GeometryBatch} from "./geometry.mjs";
import {motor} from "./lift.mjs";
import {chamfer,section,column,instances,drumGeometry} from "./roller.mjs";

// Closed carrier chain in YZ. Four stations spaced one stroke apart.
// An indexed planning cycle waits for both handoffs, with no empty descent
// through the loading lane. Return carriers travel behind the loading lane.
export function carrierLoop(value,stroke,width){
  const reach=width+0.18;
  const u=((value%4)+4)%4;
  if(u<=1)return [u*stroke,0];
  if(u<=2)return [stroke,(u-1)*reach];
  if(u<=3)return [(3-u)*stroke,reach];
  return [0,(4-u)*reach];
}
export function carriers({length:l,height:h,width:w,liftHeight:stroke},m,compact,drop){
  const b=new GeometryBatch(),deck=new GeometryBatch();
  const rear=w+0.18,top=h+stroke+0.63,end=l/2-0.06;
  const head=top-0.196,face=rear+w/2+0.073;
  // Header, drive train and side guard panels live outside both deck sweeps.
  for(const z of [-w/2-0.073,face]){
    b.add("enamel",section(chamfer(0.112,0.095,0.009),l,"x"),[0,top-0.04,z]);
    b.add("enamel",section(chamfer(0.068,0.098,0.009),l,"x"),[0,0.12-drop,z]);
    b.add("anodized",section(chamfer(0.053,0.045,0.005),l,"x"),[0,h+stroke/2,z]);
    if(!compact){
      const guardHeight=top+drop-0.31, mid=guardHeight/2+0.175-drop;
      for(const u of [-0.48,0,0.48])column(b,u*end,z,0.17-drop,top-0.09);
      const nx=Math.ceil(2*end/0.064),ny=Math.ceil(guardHeight/0.112);
      for(let i=1;i<nx;i++)b.box("groove",end*(2*i/nx-1),mid,z,0.003,guardHeight,0.003);
      for(let i=1;i<ny;i++)b.box("groove",0,0.175-drop+guardHeight*i/ny,z,2*end,0.003,0.003);
    }
  }
  b.cylinder("steel",0,head,rear/2,0.031,rear+w+0.17);
  b.add("servo",section(chamfer(0.083,0.087,0.009),end*2,"x"),[0,head,rear/2]);
  if(!compact)motor(b,face-0.248,head);
  for(const s of [-1,1]){
    const x=s*end;
    const center=rear/2;
    b.cylinder("steel",x,head,center,0.057,0.105,Math.PI/2,20);
    b.add("enamel",section(chamfer(0.068,0.112,0.012),rear+w+0.146,"z"),[x,head,center]);
    for(const z of [-w*0.43,w*0.43,rear-w*0.43,rear+w*0.43]){
      b.cylinder("clamp",x,head,z,0.056,0.053,Math.PI/2,20);
      b.box("groove",x,head-0.154,z,0.02,0.309,0.022);
    }
    for(const z of [-w/2-0.073,rear+w/2+0.073]){
      const height=top+drop;
      if(compact)b.box("anodized",x,height/2-drop,z,0.06,height,0.06);
      else column(b,x,z,0.038-drop,top);
      b.add("clamp",section(chamfer(0.118,0.14,0.012),0.038,"y"),[x,0.019-drop,z]);
      b.box("servo",x,height/2-drop,z+0.024,0.032,height-0.08,0.005);
    }
    b.add("anodized",section(chamfer(0.075,0.08,0.008),rear+w+0.16,"z"),[x,top-0.04,rear/2]);
    // Drive chains outside the swept box width at both carrier ends.
    for(const dz of [-w*0.43,w*0.43]){
      for(const z of [dz,rear+dz]){
        b.box("groove",x,h+stroke/2-0.079,z,0.024,stroke,0.029);
        for(const y of [h-0.079,h+stroke-0.079])
          b.cylinder("servo",x,y,z,0.055,0.045,Math.PI/2,compact?8:20);
      }
      for(const y of [h-0.079,h+stroke-0.079])
        b.box("clamp",x,y,rear/2+dz,0.028,0.026,rear);
    }
    for(const y of [h-0.144,h+stroke-0.144])
      b.add("enamel",section(chamfer(0.057,0.071,0.008),rear+w+0.15,"z"),[x,y,rear/2]);
    deck.add("anodized",section(chamfer(0.042,0.067,0.005),l,"x"),[0,h-0.055,s*(w/2-0.022)]);
  }
  const g=b.finish(m);
  for(let i=0;i<4;i++){
    const carrier=i?g.getObjectByName("carriage").clone(true):deck.finish(m);
    if(!i){
      const n=Math.ceil(l/0.087);
      const centers=Array.from({length:n},(_,j)=>[l*((j+0.5)/n-0.5),h-0.027,0]);
      const shape=compact?new T.CylinderGeometry(0.027,0.027,w-0.062,8).rotateX(Math.PI/2):drumGeometry(w/2-0.031,0.027);
      instances(carrier,shape,m.sleeve,"carrierRollers",centers);
      instances(carrier,new T.CylinderGeometry(0.008,0.008,w,8).rotateX(Math.PI/2),m.steel,"pins",centers);
      instances(carrier,new T.BoxGeometry(0.003,0.001,0.06).translate(0,0.027,w/3),m.clamp,"index",centers);
      g.userData.deck={count:n,pitch:l/n,radius:0.027,shaftY:h-0.027};
    }
    carrier.name=i?"return"+i:"carriage";
    const [y,z]=carrierLoop(i,stroke,w);
    carrier.position.set(0,y,z);
    g.add(carrier);
  }
  g.userData.cycle={stroke,width:w};
  return g;
}
