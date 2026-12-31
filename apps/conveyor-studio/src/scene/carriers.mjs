import * as T from "three";
import {GeometryBatch} from "./geometry.mjs";
import {chamfer,section,column,instances} from "./roller.mjs";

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
  for(const s of [-1,1]){
    const x=s*end;
    for(const z of [-w/2-0.073,rear+w/2+0.073]){
      const height=top+drop;
      if(compact)b.box("anodized",x,height/2-drop,z,0.06,height,0.06);
      else column(b,x,z,0.038-drop,top);
      b.add("clamp",section(chamfer(0.118,0.14,0.012),0.038,"y"),[x,0.019-drop,z]);
      b.add("enamel",section(chamfer(0.112,0.095,0.009),l,"x"),[0,top-0.04,z]);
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
      instances(carrier,new T.CylinderGeometry(0.027,0.027,w-0.062,compact?8:20).rotateX(Math.PI/2),m.sleeve,
        "carrierRollers",Array.from({length:n},(_,j)=>[l*((j+0.5)/n-0.5),h-0.027,0]));
    }
    carrier.name=i?"return"+i:"carriage";
    const [y,z]=carrierLoop(i,stroke,w);
    carrier.position.set(0,y,z);
    g.add(carrier);
  }
  g.userData.cycle={stroke,width:w};
  return g;
}
