// Adapt the local feed datum to a studio node. Downward flow traverses
// the same closed guides backwards. Only Z also exchanges the two faces.
import * as T from "three";
import {installedPhase} from "../../shared/section-drive.mjs";
import {createChainSection} from "./chain-section.mjs";
import {GeometryBatch} from "./geometry.mjs";
import {motor} from "./lift.mjs";
import {column,chamfer,section} from "./roller.mjs";

export function installedLift(params,m,drop){
  const {length,width,height,liftHeight:h,liftMode=1}=params;
  const down=liftMode<0,mirror=liftMode===-1;
  const unit=createChainSection({...params,liftMode:Math.abs(liftMode)},{installed:true});
  const {drive:g}=unit;
  const node=new T.Group(),body=new T.Group();
  node.add(body);body.position.y=height;
  if(mirror)body.rotation.y=Math.PI;
  body.add(unit.root);
  const b=new GeometryBatch(),legs=new GeometryBatch();
  const end=g.rear+2*g.q+.088,edge=g.outer+.066;
  const top=h+(g.same?g.roof+g.r+.09:.39),base=-g.b-.14,ground=-height-drop;
  for(const sign of [-1,1]){
    const z=sign*edge;
    for(const x of [-end,end]){
      column(b,x,z,base,top);
      b.box("groove",x, (base+top)/2,z+sign*.028,.016,top-base,.004);
      column(legs,x,z,ground+.035,base);
      legs.add("clamp",section(chamfer(.133,.125,.012),.025,"y"),[x,ground+.014,z]);
      for(const side of [-1,1])legs.cylinder("steel",x+.044*side,ground+.018,z,.008,.014,0,6);
    }
    for(const y of [base,h-.138,-.14,top]){
      b.add("enamel",section(chamfer(.071,.092,.009),2*end,"x"),[0,y,z]);
      b.box("steel",0,y+.035,z+sign*.036,2*end,.004,.003);
      for(const x of [-end,end])for(const dy of [-.025,.025])b.cylinder("steel",x,y+dy,z+sign*.041,.007,.01,0,6);
    }
    b.box("porcelain",0,top-.105,z,2*end,.13,.05);
    b.box("servo",0,top-.16,z+sign*.026,2*end,.011,.003);
    b.box("glass",0,(top+base)/2,z,2*end,top-base,.003);
    for(let x=-end+.054;x<end;x+=.052)b.box("clamp",x,(base+top)/2,z,.002,top-base,.002);
    for(let y=base+.065;y<top;y+=.072)b.box("clamp",0,y,z,.002+2*end,.002,.002);
    b.box("enamel",sign*end,top,0,.082,.092,2*edge);
    b.box("clamp",sign*end,base,0,.078,.062,2*edge);
    for(const [y,dir] of [[0,-1],[h,g.same?-1:1]]){
      const eye=dir*(length/2-.08),rail=sign*(width/2+.021);
      b.box("clamp",eye,y+.015,rail,.044,.14,.034);
      b.cylinder("amber",eye,y+.057,rail,.016,.047);
      b.cylinder("lens",eye,y+.057,rail,.009,.051);
    }
  }
  // Couple the outboard reduction housing to the common rear wheel centre.
  const hub=g.A.hardware.find(w=>w.name===(g.same?"rear":"exit"));
  const x=hub.cx,y=hub.cy-.01;
  b.cylinder("steel",x,y,edge+.021,.012,.062,0,24);
  b.cylinder("clamp",x,y,edge+.03,.048,.036,0,32);
  b.cylinder("anodized",x,y,edge+.048,.085,.008,0,32);
  b.add("enamel",section(chamfer(end-x+.126,.183,.014),.012,"z"),[(end+x)/2,y,edge+.006]);
  for(const u of [-1,1])for(const v of [-1,1])
    b.cylinder("steel",x+u*.044,y+v*.051,edge+.04,.007,.008,0,6);
  motor(b,edge-.196,y,x);
  const housing=b.finish(m);
  housing.name="lift-housing";
  body.add(housing,legs.finish(m));
  // Keep the machine pickable without raycasting thousands of moving links.
  unit.root.traverse(o=>{if(o.isMesh)o.raycast=()=>{};});
  const proxy=new T.Mesh(new T.BoxGeometry(2*end,top-base,2*edge),m.glass);
  proxy.position.y=(top+base)/2;proxy.visible=false;
  body.add(proxy);
  const phase=t=>installedPhase(params,g,t);
  let previous,tag;
  node.driveUnit={
    unit,housing,body,
    move(travel,tracked){
      if(travel===previous&&tag===tracked)return;
      previous=travel;tag=tracked;
      unit.update(phase(travel),down&&tracked!=null?(g.count-tracked)%g.count:tracked);
    },
    cargo(distance,target){
      const v=g.cargoAt(phase(distance));
      target.set(mirror?-v.x:v.x,height+v.y,0);
      return target.applyQuaternion(node.quaternion).add(node.position);
    }
  };
  node.driveUnit.move(0,null);
  unit.detail(false);
  return node;
}
