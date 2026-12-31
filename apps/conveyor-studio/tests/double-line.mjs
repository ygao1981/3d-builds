import {createNode,createProject,connectNodes,validateProject} from "../shared/project.mjs";

// Two independent feeds. No invisible transfer or fictitious return between
// the two open ports. Lower loading and upper unloading have separate gaps.
export function doubleLine() {
  let p=createProject("empty");
  p.name="双层辊道与双提升机";
  p.id="double-level-review";
  Object.assign(p.simulation,{arrivalPerHour:1200,parcelWidth:0.44,parcelLength:0.54,gap:0.28,parcelWeight:18});
  function add(type,id,label,x,length,y=0) {
    const params={length,width:0.72,height:0.64,speed:0.65};
    if(type==="lift") Object.assign(params,{liftHeight:1.35,serviceSeconds:0.45});
    else Object.assign(params,{rollerPitch:0.1,rollerDiameter:0.06});
    p.nodes.push(createNode(type,{id,label,position:{x,y},params}));
  }
  add("roller","feed","左侧进料",-4.3,1.6);
  add("lift","west","西提升机",-2.9,1.2);
  add("roller","upper","上层出料",-0.45,3.7,1.35);
  add("roller","lower","下层进料",0.45,3.7);
  add("lift","east","东提升机",2.9,1.2);
  add("roller","out","右侧出料",4.3,1.6,1.35);
  for(const [a,b] of [["feed","west"],["west","upper"],["lower","east"],["east","out"]])
    p=connectNodes(p,a,b);
  p.connections.forEach((edge,i)=>edge.id="link-"+i);
  p.createdAt=p.updatedAt="2026-12-31T00:00:00.000Z";
  return validateProject(p);
}
