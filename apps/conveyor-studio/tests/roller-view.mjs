import * as T from "three";
import {RoomEnvironment} from "three/addons/environments/RoomEnvironment.js";
import {createNode,createProject,connectNodes,inspectProject} from "../shared/project.mjs";
import {createSimulation} from "../shared/simulation.mjs";
import {loadDisplayGlb} from "../src/scene/display-glb.mjs";
import {createModel,createMaterials,disposeMaterials} from "../src/scene/models.mjs";
import {EquipmentMotion} from "../src/scene/motion.mjs";
import {disposeGroupGeometry} from "../src/scene/geometry.mjs";
import {ParcelLayer} from "../src/scene/engine.mjs";
import {applyRenderMode} from "../src/scene/render-mode.mjs";
import * as old from "/src/scene/v2-baseline.mjs";
import {EquipmentMotion as OldMotion} from "/src/scene/v2-motion.mjs";

const renderer = new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
renderer.setSize(1440,900);
renderer.toneMapping=T.ACESFilmicToneMapping;
renderer.toneMappingExposure=0.94;
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=T.PCFShadowMap;
document.body.style.margin="0";
document.body.append(renderer.domElement);
const scene=new T.Scene(), camera=new T.OrthographicCamera(-1,1,1,-1,0.05,70);
const pmrem=new T.PMREMGenerator(renderer);
const room=new RoomEnvironment();
const environment=pmrem.fromScene(room,0.025,0.1,80,{size:128});
scene.environment=environment.texture;
scene.environmentIntensity=0.63;
room.dispose();
pmrem.dispose();
const sun=new T.DirectionalLight(0xfff4e3,3.15);
sun.position.set(-3.1,7,3.5);
sun.castShadow=true;
sun.shadow.mapSize.set(2048,2048);
sun.shadow.bias=-0.00008;
sun.shadow.normalBias=0.001;
sun.shadow.radius=3;
Object.assign(sun.shadow.camera,{left:-4.4,right:4.4,top:4.4,bottom:-4.4,near:0.2,far:22});
sun.shadow.camera.updateProjectionMatrix();
const fill=new T.DirectionalLight(0xd1eaff,0.68);
fill.position.set(3,4,-4);
scene.add(sun,sun.target,fill,new T.HemisphereLight(0xffffff,0xaab5c2,0.29));
const floor=new T.Mesh(new T.PlaneGeometry(80,80),new T.MeshStandardMaterial({
  color:0x667485,roughness:0.5,metalness:0.28,
}));
floor.receiveShadow=true;
floor.rotation.x=-Math.PI/2;
scene.add(floor);
const grid=new T.GridHelper(30,120,0x57758b,0x8795aa);
grid.position.y=0.001;
scene.add(grid);
const gl=renderer.getContext();
const gpu=gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
const v=()=>new T.Vector3();
const bounds=o=>new T.Box3().setFromObject(o,true);
const cam=(w,x,y,z,focus=[0,0.49,0])=>{
  camera.position.set(x,y,z).add(new T.Vector3(...focus));
  camera.lookAt(...focus);
  Object.assign(camera,{left:-w/2,right:w/2,top:w/3.2,bottom:-w/3.2});
  camera.updateProjectionMatrix();
};
const draw=()=>renderer.render(scene,camera);
const mat=createMaterials(), prior=old.createMaterials();
const packs=new ParcelLayer(scene);
const models=new Map();
let motion,sim,project,display,source,params,route;
function clear() {
  motion?.dispose();
  for(const m of models.values()){
    m.removeFromParent();
    if (m!==display.group) disposeGroupGeometry(m);
  }
  models.clear();
  packs.update(null,null);
}
function mode(name){
  applyRenderMode(name,{models,grid,parcels:packs,motion});
  draw();
}
async function init(index) {
  const t=performance.now();
  display=await loadDisplayGlb(index,"conveyor_belt_a05");
  const loadMs=performance.now()-t;
  const g=display.group;
  g.traverse(o=>{if(o.isMesh) o.castShadow=o.receiveShadow=true});
  const rollers=[];
  g.traverse(o=>{if (o.isMesh && /^sm_roller/.test(o.name)) rollers.push(o)});
  if(rollers.length!==29) throw new Error("unexpected donor roller count "+rollers.length);
  g.rotation.y=Math.PI/2;
  g.updateMatrixWorld(true);
  source=rollers[0];
  const box=bounds(source), size=box.getSize(v());
  const pitch=Math.abs(rollers[0].parent.position.z-rollers.at(-1).parent.position.z)/28;
  const center=box.getCenter(v()).lerp(bounds(rollers.at(-1)).getCenter(v()),0.5);
  const all=bounds(g);
  g.position.set(-center.x,-all.min.y,-center.z);
  g.updateMatrixWorld(true);
  params={length:pitch*29, width:size.z+0.05, height:box.max.y-all.min.y,rollerPitch:pitch,rollerDiameter:size.y};
  return {gpu,params,loadMs,donorBounds:bounds(g),sourceRoller:size,
    joint:source.parent.userData.joints?.[0]?.type,renderer:renderer.capabilities.isWebGL2};
}
function hybrid(group) {
  // Use the original roller in metre units. Bake its glTF world transform
  // once and centre the spindle. Never stretch a complete supplier model.
  const steel=group.getObjectByName("steel");
  const from=source.geometry;
  const geo=new T.BufferGeometry();
  for(const key of ["normal","position","uv"]) {
    const a=from.attributes[key];
    if(!a) continue;
    const array=[];
    for(let i=0;i<a.count;i++) for(let j=0;j<a.itemSize;j++) array.push(a.getComponent(i,j));
    geo.setAttribute(key,new T.Float32BufferAttribute(array,a.itemSize));
  }
  if(from.index) geo.setIndex(from.index.clone());
  geo.applyMatrix4(source.matrixWorld);
  geo.center();
  geo.computeBoundingBox();
  const size=geo.boundingBox.getSize(v());
  if(Math.abs(size.z-2*group.userData.assembly.span)>0.0002 ||
      Math.abs(size.y-2*group.userData.assembly.radius)>0.0002) throw new Error("辊筒尺寸与当前装配不匹配");
  steel.geometry.dispose();
  steel.geometry=geo;
  // Refinish the donor's aluminium instead of dropping its vertex colour
  // attribute into a material that needs it. Keep the original end grooves.
  steel.material=mat.steel;
  steel.computeBoundingSphere();
}
function show(kind,n=1,override={}) {
  clear();
  route=kind;
  project=createProject("empty");
  Object.assign(project.simulation,{arrivalPerHour:1200,duration:90,parcelLength:0.42,parcelWidth:0.28});
  const spec={...params,...override};
  const t=performance.now();
  for(let i=0;i<n;i++){
    const node=createNode("roller",{id:"unit"+i,params:spec,position:{x:spec.length*(i-(n-1)/2)}});
    project.nodes.push(node);
    if(i) project=connectNodes(project,"unit"+(i-1),node.id);
    const g=kind==="B"?display.group:kind==="before"?old.createModel(node,prior):createModel(node,mat);
    if(kind==="C") hybrid(g);
    if(kind!=="B") g.position.copy(node.position);
    models.set(node.id,g);
    scene.add(g);
  }
  const assemblyMs=performance.now()-t;
  const issues=inspectProject(project).filter(i=>i.severity==="error");
  if (issues.length) throw new Error(JSON.stringify(issues));
  motion=kind==="before"?new OldMotion(scene):new EquipmentMotion(scene);
  if (kind!=="B") motion.setProject(project,models);
  sim=createSimulation(project);
  const w=spec.length*n;
  cam(n===1?Math.max(3.12,0.98*w+spec.width):w+0.7,-4,3.2,6);
  mode("product");
  let bytes=0;
  const buffers=new Set();
  for(const g of models.values()) g.traverse(o=>{
    if (!o.geometry) return;
    for(const a of [...Object.values(o.geometry.attributes),o.geometry.index,o.instanceMatrix]) {
      if(a && !buffers.has(a.array.buffer)){bytes+=a.array.buffer.byteLength;buffers.add(a.array.buffer)}
    }
  });
  const {triangles,calls}=renderer.info.render;
  return {assemblyMs,bytes,triangles,calls,parts:models.get("unit0").userData.assembly,links:project.connections.length};
}
function tick(dt) {
  const state=sim.step(dt);
  if(route==="B"){
    display.group.traverse(o=>{
      if(o.userData.joints?.[0]?.type==="revolute")
        o.rotation.x=state.nodes[0].driveSeconds*project.nodes[0].params.speed/(params.rollerDiameter/2);
    });
  } else motion.update(state);
  packs.update(state,project);
  for(const part of packs.group.children) {
    part.castShadow=true;
    // Preserve the original V2 parcel clearance for the before recording.
    part.position.y=route==="before"?0.012:0;
  }
  return state;
}
function frame(t,dt) {
  const state=tick(dt);
  const n=project.nodes.length;
  const focus=[0,n===1?0.47:0.45,0];
  cam(n===1?3.12:project.nodes[0].params.length*n+0.7,-4+1.4*Math.sin(t*0.45),3.2,6,focus);
  draw();
  if (route==="A" && state.parcels.length) {
    const pose=new T.Matrix4();
    state.parcels.forEach((p,i)=>{
      packs.body.getMatrixAt(i,pose);
      if(Math.abs(pose.elements[13]-pose.elements[5]/2-project.nodes[0].params.height)>1e-6)
        throw new Error("货物底面偏离辊顶");
    });
  }
  return {time:state.time,...state.metrics};
}
function sample(){
  draw();
  const px=new Uint8Array(4);
  const t=performance.now();
  for(let i=0;i<12;i++){
    camera.position.x+=0.0001;
    draw();
    gl.readPixels(720,450,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px);
  }
  if(gl.getError()!==gl.NO_ERROR) throw new Error("WebGL failure");
  return (performance.now()-t)/12;
}
function detail(){
  cam(1.05,-2.7,2.6,5,[-0.18,0.716,0.36]);draw();
}
function dispose(){
  clear();display.dispose();packs.dispose();
  disposeMaterials(mat);disposeMaterials(prior);
  for(const o of [floor,grid]){o.geometry.dispose();o.material.dispose()}
  environment.dispose();sun.shadow.dispose();renderer.dispose();
}
window.review={init,show,mode,frame,sample,detail,dispose};
