import { FIXED_STEP } from "../../shared/simulation.mjs";

// Render one confirmed tick behind the clock. Never advance physics, predict
// a transfer or blend across a skipped step, restart or discontinuity.
const travelFields=["chainTravel","driveSeconds","liftOffset","deckTravel","sideTravel","sidePhase","crossLift"];
export function displayFrame(previous,current,elapsed){
  if(!previous||current.finished||Math.abs(current.time-previous.time-FIXED_STEP)>1e-8)
    return current;
  const f=Math.max(0,Math.min(1,(elapsed-current.time)/FIXED_STEP));
  const mix=(a,b)=>a+(b-a)*f;
  const nodes=current.nodes.map((node,i)=>{
    const last=previous.nodes[i];
    if(node.id!==last?.id)return node;
    const result={...node};
    for(const field of travelFields)if(node[field]!=null&&last[field]!=null)
      result[field]=mix(last[field],node[field]);
    return result;
  });
  const byId=new Map(previous.parcels.map(b=>[b.id,b]));
  const parcels=current.parcels.map(box=>{
    const from=byId.get(box.id);
    if(!from)return box;
    const a=from.position,b=box.position;
    const angle=box.yaw-from.yaw;
    const result={...box,position:{x:mix(a.x,b.x),y:mix(a.y,b.y),z:mix(a.z,b.z)},
      yaw:from.yaw+f*Math.atan2(Math.sin(angle),Math.cos(angle)),pitch:mix(from.pitch??0,box.pitch??0)};
    // Inside an installed lift, sample the actual rounded track at this
    // distance. Across a port the incoming and outgoing distances reset.
    if(from.nodeId===box.nodeId)result.distance=mix(from.distance,box.distance);
    else result.atPort=true;
    return result;
  });
  return {time:mix(previous.time,current.time),nodes,parcels};
}
