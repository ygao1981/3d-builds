import {createProject,inspectProject,validateProject,pathFor,pathLength} from "../shared/project.mjs";
import {placeEquipment} from "../shared/layout.mjs";
import {writeFile} from "node:fs/promises";

if(!process.argv[2])throw Error("请指定样线 JSON 输出路径。");
let project=createProject("empty");
project.name="多排折返输送线 · 178 台";
project.floor={width:40,depth:30};
Object.assign(project.simulation,{duration:600,arrivalPerHour:4800});
function append(type,assetId,params){
  const id="line_"+(project.nodes.length+1);
  project=placeEquipment(project,{id,type,assetId,params:{...params,width:.8,speed:1.4},
    anchorId:project.nodes.at(-1)?.id}).project;
}
for(let row=0;row<10;row++){
  for(let i=0;i<16;i++){
    if(i%4===2)append("belt","studio.belt",{length:1.8});
    else append("roller","studio.lrca",{length:1.8,rollerPitch:.09});
  }
  if(row<9)for(let j=0;j<2;j++)
    append("curve","studio.trcb",{turnAngle:(row%2?-1:1)*Math.PI/2});
}
for(const axis of ["x","z"]){
  const coords=project.nodes.map(n=>n.position[axis]);
  const center=(Math.max(...coords)+Math.min(...coords))/2;
  for(const n of project.nodes)n.position[axis]-=center;
}
project=validateProject(project);
const issues=inspectProject(project);
console.log(project.nodes.length,project.connections.length,project.nodes.reduce((s,n)=>s+pathLength(pathFor(n)),0),issues.length,issues.slice(0,2));
if(issues.some(i=>i.severity==="error")||project.connections.length!==177)throw Error("样线接口检查失败");
await writeFile(process.argv[2],JSON.stringify(project,null,2)+"\n",{flag:"wx"});
