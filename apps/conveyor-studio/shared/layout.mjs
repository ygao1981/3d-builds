import { getProduct, DEFAULT_CATALOG } from "./catalog.mjs";
import { createNode, createProject, validateProject, connectNodes, compatiblePorts, inspectProject, portsFor } from "./project.mjs";
import {liftPorts,liftOptions} from "./lift.mjs";
import { seriesFor } from "./series.mjs";

export function openPorts(project,node) {
  if (!node) return [];
  return portsFor(node).filter(p=>!project.connections.some(edge=>{
    const end=p.kind==="output"?edge.from:edge.to;
    return end.nodeId===node.id && end.portId===p.id;
  }));
}

function align(node,ownId,target) {
  const own=()=>portsFor(node).find(p=>p.id===ownId);
  const bearing=node.rotation+target.direction+Math.PI-own().direction;
  node.rotation=Math.atan2(Math.sin(bearing),Math.cos(bearing));
  const at=own().position;
  for(const axis of ["x","y","z"]){
    node.position[axis]+=target.position[axis]-at[axis];
    if(Math.abs(node.position[axis])<1e-9)node.position[axis]=0;
  }
  if(node.position.y<0)throw new Error("对接后底座将低于地面，请降低设备入口高度或调整前段标高。");
}

// Walk both directions. A branch is part of the same mechanical line,
// but a second conveyor on another level may have no connection at all.
export function lineMembers(project,nodeId){
  const neighbors=new Map(project.nodes.map(n=>[n.id,[]]));
  if(!neighbors.has(nodeId))throw new Error("请先选择要调整的设备。");
  for(const {from,to} of project.connections){
    neighbors.get(from.nodeId).push(to.nodeId);
    neighbors.get(to.nodeId).push(from.nodeId);
  }
  const members=new Set([nodeId]);
  for(const id of members)for(const next of neighbors.get(id))members.add(next);
  return members;
}

export function resizeLineWidth(input,nodeId,width,catalog=DEFAULT_CATALOG){
  const p=validateProject(input);
  const members=lineMembers(p,nodeId);
  for(const node of p.nodes){
    if(!members.has(node.id))continue;
    const {min,max}=getProduct(node.type,catalog).bounds.width;
    if(!Number.isFinite(width)||width<min||width>max)
      throw new Error("“"+node.label+"”的有效宽度需在 "+min+" 至 "+max+" 米之间。");
    node.params.width=width;
    try{
      // Validate the resulting assembly, including pitch and oblique branches.
      createNode(node.type,{assetId:node.assetId,params:node.params});
    }catch(error){throw new Error("“"+node.label+"”"+error.message,{cause:error});}
  }
  const conflict=inspectProject(p,catalog).find(i=>i.severity==="error"&&i.nodeIds.some(id=>members.has(id)));
  if(conflict)throw new Error(conflict.message);
  return p;
}

export function placementDefaults(type,assetId,width,catalog=DEFAULT_CATALOG){
  const preset=seriesFor({assetId});
  const params=preset?{...getProduct(type).defaults,...preset.params}:{...getProduct(type,catalog).defaults};
  if(width!==undefined)params.width=width;
  else if(type==="lift"&&preset)params.width=0.8;
  if(assetId==="studio.trcb")params.length=Number((0.83+params.width/2).toFixed(9));
  return params;
}

// Explicit port selection supports growing a branch backwards from a merge.
// Never disconnect a valid link to satisfy a new one.
export function placeEquipment(input, {type,assetId,params={},anchorId,portId,label,id}, catalog=DEFAULT_CATALOG) {
  const p=validateProject(input);
  const product=getProduct(type,catalog);
  const preset=seriesFor({assetId});
  if(assetId&&!preset&&assetId!=="studio."+type&&assetId!=="studio.chain")
    throw new Error("未知机型，请从设备目录重新选择。");
  const anchor=p.nodes.find(n=>n.id===anchorId);
  const free=openPorts(p,anchor);
  const target=portId?free.find(v=>v.id===portId):free.find(v=>v.kind==="output");
  if((anchorId&&!anchor)||(portId&&!target))throw new Error("所选接口已占用或不存在，请选择空闲接口。");
  const before=target?.kind==="input";
  const config={...placementDefaults(type,assetId,params.width??target?.width,catalog),...params};
  if(target){
    const rise=type==="lift"?(before?liftPorts(config).outlet:liftPorts(config).inlet)-config.height:
      before?(config.rise??0):0;
    const local=target.position.y-rise;
    config.height=params.height??Math.min(config.height,local);
    if(config.height<0.3-1e-9)throw new Error("此端口标高不足，请从低层向高层布置，或选用其他工艺。");
  }
  const z=Math.max(-2,...p.nodes.flatMap(n=>portsFor(n).map(port=>port.position.z+port.width/2)));
  const node=createNode(type,{
    ...(id?{id}:{}),...(assetId||product.assetId?{assetId:assetId??product.assetId}:{}),
    label:label??(preset?.name??product.name)+" "+(p.nodes.filter(n=>n.type===type).length+1),
    params:config,position:{z:target||!p.nodes.length?0:z+config.width/2+1},
  });
  if(target)align(node,before?"out":"in",target);
  p.nodes.push(node);
  let next=!target?validateProject(p):before?
    connectNodes(p,node.id,anchor.id,"out",target.id):connectNodes(p,anchor.id,node.id,target.id,"in");
  // A replacement can fill a gap between two existing, aligned ends.
  // Only close a unique exact match. Never move an existing conveyor.
  if(target && portsFor(node).length===2){
    const freeEnd=openPorts(next,node)[0];
    const matches=next.nodes.filter(n=>n.id!==node.id&&n.id!==anchor.id).flatMap(n=>
      openPorts(next,n).filter(end=>end.kind!==freeEnd.kind&&
        (before?compatiblePorts(end,freeEnd):compatiblePorts(freeEnd,end))&&
        ["x","y","z"].every(a=>Math.abs(end.position[a]-freeEnd.position[a])<1e-6))
        .map(end=>({id:n.id,port:end.id})));
    if(matches.length===1){
      const other=matches[0];
      next=before?connectNodes(next,other.id,node.id,other.port,"in"):connectNodes(next,node.id,other.id,"out",other.port);
    }
  }
  const problems=inspectProject(next,catalog).filter(i=>i.nodeIds.includes(node.id));
  const overlap=problems.find(i=>i.code==="EQUIPMENT_OVERLAP");
  if(overlap)throw new Error(overlap.message+" 请换接口或调整上游方向。");
  return {project:next,node:next.nodes.at(-1),snapped:!!target,problems};
}

// Preserve the selected inlet. Follow links in both directions so the
// second feeder of a merge follows a moved junction. Reject impossible loops.
export function resizeConnected(input,nodeId,params){
  const p=validateProject(input),nodes=new Map(p.nodes.map(n=>[n.id,n]));
  const node=nodes.get(nodeId);
  if(!node)throw new Error("设备不存在。");
  const incoming=p.connections.find(e=>e.to.nodeId===nodeId&&e.to.portId==="in")??
    p.connections.find(e=>e.to.nodeId===nodeId);
  const port=(end)=>portsFor(nodes.get(end.nodeId)).find(v=>v.id===end.portId);
  node.params=createNode(node.type,{assetId:node.assetId,params:{...node.params,...params}}).params;
  if(incoming)align(node,incoming.to.portId,port(incoming.from));
  const queue=[nodeId],seen=new Set(queue);
  for(const id of queue)for(const link of p.connections){
    const ends=[link.from,link.to];
    if(ends[1].nodeId===id)ends.reverse();
    const [fixed,mobile]=ends;
    if(fixed.nodeId!==id||seen.has(mobile.nodeId))continue;
    const adjacent=nodes.get(mobile.nodeId);
    align(adjacent,mobile.portId,port(fixed));
    seen.add(mobile.nodeId);
    queue.push(mobile.nodeId);
  }
  const errors=inspectProject(p).filter(i=>i.nodeIds.some(id=>seen.has(id))&&
    ["PORT_GAP","HEIGHT_MISMATCH","WIDTH_MISMATCH","DIRECTION_MISMATCH","EQUIPMENT_OVERLAP"].includes(i.code));
  if(errors.length)throw new Error(errors[0].message+" 请先断开受影响的接口。");
  return validateProject(p);
}

// One half is repeated with opposite elevation and heading. Z outlets
// turn around beyond each tower. Offset the lanes so upper supports clear the lower return.
function continuousHalf(mode){
  const roller=length=>["lrca",undefined,undefined,{length,speed:.65,rollerPitch:.09}];
  const bend=sign=>["trcb",undefined,undefined,{turnAngle:sign*Math.PI/2}];
  const straight=Math.abs(mode)===1;
  return [roller(straight?1.62:2.16),roller(straight?1.62:2.16),
    ["lsl",undefined,undefined,{liftHeight:2.4,liftMode:mode,speed:.5}],
    ...(straight?[roller(1.26),bend(1),bend(1),roller(3.6)]:[])];
}
export const recipes={
  duplexC:{name:"双层循环 · C 型同侧一升一降",arrival:1800,steps:[...continuousHalf(2),...continuousHalf(-2)]},
  duplexZ:{name:"双层循环 · Z 型贯通一升一降",arrival:1800,steps:[...continuousHalf(1),...continuousHalf(-1)]},
  distribution:{name:"双路供件与摆轮分拣",steps:[
    ["lrca"],["brca"],["lrca",1,"branch"],["mrca",1],["scanner"],["rssa"],["buffer"],["trcb",5,"branch",{turnAngle:-Math.PI/4}],["lrca"]]},
  dock:{name:"斜坡输送与伸缩装车",steps:[["belt"],["sbcb"],["lrca"],["telescopic"]]},
  supply:{name:"分离、靠边与直角移载",steps:[["belt"],["singulator"],["srca"],["scanner"],["dsyz"],["lrca"],["lrca",4,"branch"]]},
  shuttle:{name:"往复式跨层接驳",steps:[["lrca"],["lsw"],["lrca"]]},
  continuous:{name:"连续式托板跨层",arrival:1800,steps:[["lrca"],["lsl",0,"out",{liftHeight:3.6,speed:0.5}],["lrca"]]},
  duplex:{name:"双层循环 · 连续上升与往复下降",arrival:1800,steps:[
    ["lrca"],["lrca"],["lsl",1,"out",{liftHeight:3.6,speed:0.55,liftMode:2}],
    ["lrca"],["lrca"],["lsw",4,"out",{length:1.44,liftHeight:3.6,speed:0.65,serviceSeconds:0.4,liftMode:-2}]]},
  duplexReverse:{name:"双层循环 · 往复上升与连续下降",arrival:1800,steps:[
    ["lrca"],["lrca"],["lsw",1,"out",{length:1.44,liftHeight:3.6,speed:0.65,serviceSeconds:0.4,liftMode:2}],
    ["lrca"],["lrca"],["lsl",4,"out",{liftHeight:3.6,speed:0.55,liftMode:-2}]]},
  parallel:{name:"双层辊道 · 两路独立供料",arrival:3000,steps:[
    ["lrca"],["lsw",0,"out",{length:1.44,liftHeight:3.6,speed:0.65,serviceSeconds:0.45}],
    ["lrca",1,"out",{length:3.6}],["lrca",null,null,{length:3.6}],
    ["lsl",3,"out",{liftHeight:3.6,speed:0.5}],["lrca"]]},
};
// Keep the existing sample keys stable. Direction examples use normal
// equipment placement and can be edited, exported or quoted like any line.
export const liftLines={};
for(const code of ["lsl","lsw"]){
  const continuous=code==="lsl",liftHeight=continuous?2.4:1.8;
  const roller={width:0.8,length:1.62,height:0.8,rollerPitch:0.09,speed:0.6};
  for(const {value:liftMode,label} of liftOptions("studio."+code)){
    const key=code+(liftMode>0?"Up":"Down")+Math.abs(liftMode);
    liftLines[key]={
      name:(continuous?"连续式":"往复式")+label,
      arrival:continuous?1800:360,feedLevel:liftMode<0?liftHeight:0,
      steps:[["lrca",null,null,roller],
        [code,0,"out",{liftMode,liftHeight,speed:0.6,serviceSeconds:continuous?0:0.45}],
        ["lrca",1,"out",roller]]
    };
  }
}
Object.assign(recipes,liftLines);

export function createLine(key,options={}){
  if(!Object.hasOwn(recipes,key))throw new Error("未知工艺方案。");
  if(key==="duplex"&&options.reverseLifts)key="duplexReverse";
  const recipe=recipes[key];
  let p=createProject("empty");
  p.name=recipe.name;
  if(Object.hasOwn(liftLines,key))p.simulation.loadOnRollers=1;
  if(recipe.arrival)p.simulation.arrivalPerHour=recipe.arrival;
  p.floor={width:36,depth:20};
  for(const [code,index,portId,params] of recipe.steps){
    const assetId="studio."+code;
    const choice=seriesFor({assetId});
    const anchor=index===null?undefined:p.nodes[index??p.nodes.length-1];
    p=placeEquipment(p,{id:key+"_"+String(p.nodes.length+1).padStart(2,"0"),type:choice?.type??code,...(choice?{assetId}:{}),anchorId:anchor?.id,portId,
      params}).project;
    if(p.nodes.length===1&&recipe.feedLevel)p.nodes[0].position.y=recipe.feedLevel;
    if(key==="parallel" && index===null){
      // Independent lower feed starts inside the upper outfeed portals.
      const upper=p.nodes[2],lower=p.nodes[3];
      lower.position={x:upper.position.x+0.96,y:0,z:upper.position.z};
    }
  }
  if(key.startsWith("duplex")){
    if(p.connections.length!==p.nodes.length)throw new Error("双层循环接口未对齐。");
    p.simulation.loopSize=8;
  }
  const bounds=p.nodes.flatMap(portsFor);
  for(const axis of ["x","z"]){
    const values=bounds.map(v=>v.position[axis]);
    const center=(Math.min(...values)+Math.max(...values))/2;
    for(const n of p.nodes)n.position[axis]-=center;
  }
  return validateProject(p);
}
