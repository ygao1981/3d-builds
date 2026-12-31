import { chromium } from "playwright";
import { createServer } from "vite";
import { basename, resolve } from "node:path";
import { mkdir, writeFile, readFile } from "node:fs/promises";

const vite = await createServer({
  configFile: false, server: { host:"127.0.0.1", port:0, hmr:false, open:false },
  optimizeDeps:{include:["three","three/addons/utils/BufferGeometryUtils.js"]},
});
let browser;
try {
  await vite.listen();
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    args:["--use-angle=swiftshader","--enable-unsafe-swiftshader"],
  });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.route("**/test-scene", route => route.fulfill({
    contentType:"text/html", body:"<!doctype html><body></body>",
  }));
  await page.goto("http://127.0.0.1:" + vite.httpServer.address().port + "/test-scene");
  let displays = [];
  if (process.env.SIMREADY_ROOT) {
    const manifest = JSON.parse(await readFile("../../works/2026-10-21-airport-baggage/src/src/simready-assets.json","utf8"));
    const index = {schemaVersion:1, source:manifest.source, models:[]};
    for (const model of manifest.models) {
      const file = basename(model.file);
      index.models.push({...model,file,attribution:manifest.source.creator+" / "+manifest.source.converter});
      await page.route("**/simready/"+file, route => route.fulfill({
        contentType:"model/gltf-binary",path:resolve(process.env.SIMREADY_ROOT,model.file),
      }));
    }
    displays = await page.evaluate(async (index) => {
      const {loadDisplayGlb} = await import("/src/scene/display-glb.mjs");
      const ids = [];
      for (const item of index.models) {
        const result = await loadDisplayGlb(index,item.id);
        ids.push(result.descriptor.id);
        result.dispose();
      }
      index.models[0].sha256 = "0".repeat(64);
      try {
        await loadDisplayGlb(index,ids[0]);
        throw new Error("invalid fingerprint accepted");
      } catch (e) {
        if (!e.message.includes("指纹")) throw e;
      }
      return ids;
    },index);
  }
  const result = await page.evaluate(async () => {
    const { loadAsset } = await import("/src/scene/assets.mjs");
    const { createMaterials, disposeMaterials, ModelCache } = await import("/src/scene/models.mjs");
    const { instanceOverview, disposeGroupGeometry } = await import("/src/scene/geometry.mjs");
    const { EquipmentMotion } = await import("/src/scene/motion.mjs");
    const { assetDefinitions } = await import("/shared/assets.mjs");
    const { createProject,createNode,portsFor } = await import("/shared/project.mjs");
    const { createSimulation } = await import("/shared/simulation.mjs");
    const THREE = await import("/node_modules/three/build/three.module.js");
    const assert = (ok, message) => { if (!ok) throw new Error(message); };
    const renderer = new THREE.WebGLRenderer({preserveDrawingBuffer:true});
    renderer.setSize(800,480);
    document.body.append(renderer.domElement);
    const materials = createMaterials();
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xeef3f7);
    scene.add(new THREE.HemisphereLight(0xffffff,0x909090,2));
    const light = new THREE.DirectionalLight(0xffffff,2.4);
    light.position.set(-4,10,5);
    scene.add(light);
    const camera = new THREE.OrthographicCamera(-46,46,27.6,-27.6,0.1,300);
    camera.position.set(0,80,30);
    camera.lookAt(0,0,0);
    let dimensions = 0;
    for (const [index,{id}] of assetDefinitions.entries()) {
      for (const quality of ["full","compact"]) {
        const {group,node,descriptor} = loadAsset(id,materials,{quality, params:index<10?{length:3.7,width:1}:{}});
        group.updateMatrixWorld(true);
        const box = new THREE.Box3();
        group.traverseVisible(o => { if (o.isMesh && !o.userData.portId) box.expandByObject(o); });
        assert(Math.abs(box.min.x - descriptor.bounds.min[0])<1e-6, id+" bounds");
        assert(descriptor.editorBounds.min[0] <= box.min.x,id+" handle");
        if(index>=10){
          assert(box.min.y>=-1e-5&&box.max.y>=node.params.height,id+" surface");
          assert(box.max.x>box.min.x&&box.max.z>box.min.z,id+" extents");
        }else if (node.type==="curve")
          assert(box.max.x>2.35 && box.min.x< -1.85, id+" radius");
        else
          assert(Math.abs(box.min.x + 1.85)<0.001 && Math.abs(box.max.x - 1.85)<0.001,id+" length");
        assert(Math.abs(box.max.y - descriptor.bounds.max[1])<1e-6,id+" height");
        for (const port of portsFor(node)) {
          const v = group.getObjectByName("port-"+port.id).getWorldPosition(new THREE.Vector3());
          assert(Math.hypot(v.x-port.position.x,v.y-port.position.y-0.018,v.z-port.position.z)<1e-6,id+" port");
        }
        dimensions++;
        disposeGroupGeometry(group);
      }
    }
    const probe = (group,name,x,z=0) => {
      group.updateMatrixWorld(true);
      const ray = new THREE.Raycaster(new THREE.Vector3(x,5,z),new THREE.Vector3(0,-1,0));
      return ray.intersectObject(group.getObjectByName(name))[0]?.point.y;
    };
    const roller=loadAsset("studio.roller",materials,{params:{length:2.4,rollerPitch:0.1,rollerDiameter:0.064}});
    for(let i=0;i<24;i++) {
      const x=-1.15+i*0.1;
      assert(Math.abs(probe(roller.group,"steel",x)-0.8)<1e-5,"roller crown "+i);
      if(i<23) assert(!(probe(roller.group,"steel",x+0.05)>0.76),"roller gap");
    }
    disposeGroupGeometry(roller.group);
    for(const rise of [-0.4,0.6]) {
      const {group}=loadAsset("studio.belt",materials,{params:{length:4,landing:0.5,rise}});
      for(const [x,t] of [[-1.8,0],[0,0.5],[1.8,1]])
        assert(Math.abs(probe(group,"belt",x,0.1)-0.8-rise*t)<1e-5,"belt surface");
      disposeGroupGeometry(group);
    }
    for(const turnAngle of [-Math.PI/4,Math.PI/4]) {
      const {group,descriptor}=loadAsset("studio.curve",materials,{params:{length:2,turnAngle}});
      const exit = descriptor.ports[1];
      const v = group.getObjectByName("port-"+exit.id).getWorldPosition(new THREE.Vector3());
      assert(Math.abs(v.x-Math.sin(Math.abs(turnAngle)))<1e-6 &&
        Math.abs(v.z-Math.sign(turnAngle)*(1-Math.cos(turnAngle)))<1e-6,"signed arc exit");
      disposeGroupGeometry(group);
    }
    const p = createProject("pallet");
    const cache = new ModelCache(materials);
    const models = new Map(p.nodes.map(n=>[n.id,cache.acquire(n,"full")]));
    const motion = new EquipmentMotion(scene);
    motion.setProject(p,models);
    const sim = createSimulation(p);
    const lift = p.nodes[1];
    const waiting = sim.step(46);
    motion.update(waiting);
    assert(models.get(lift.id).getObjectByName("carriage").position.y===0,"loading pause");
    const snap = sim.step(4);
    motion.update(snap);
    const load = snap.parcels.find(x=>x.nodeId===lift.id);
    const deck = models.get(lift.id).getObjectByName("carriage");
    assert(deck.position.y>0 && Math.abs(load.position.y-lift.params.height-deck.position.y)<1e-7,"carriage");
    const drums=models.get(p.nodes[0].id).getObjectByName("steel");
    assert(drums.isInstancedMesh,"roller array");
    const start = drums.instanceMatrix.array.slice(0,16);
    sim.setBlocked(p.nodes[0].id,true);
    motion.update(sim.step(3));
    assert(start.every((v,i)=>v===drums.instanceMatrix.array[i]),"stop");
    sim.setBlocked(p.nodes[0].id,false);
    motion.update(sim.step(0.2));
    assert(start.some((v,i)=>v!==drums.instanceMatrix.array[i]),"restart");
    motion.dispose();
    for (const g of models.values()) cache.release(g);
    const groups = [];
    for(let i=0;i<200;i++) {
      const spec = assetDefinitions[i%10];
      const group=cache.acquire(createNode(spec.type,{assetId:spec.id}),"compact");
      group.position.set((i%20-9.5)*4.45,0,(Math.floor(i/20)-4.5)*5);
      group.getObjectByName("ports").visible=false;
      groups.push(group);
      scene.add(group);
    }
    const overview = instanceOverview(groups);
    scene.add(overview.layer);
    const gl = renderer.getContext();
    const sample = (instanced) => {
      for(const g of groups) g.visible=!instanced;
      overview.layer.visible=instanced;
      const t = performance.now();
      renderer.render(scene,camera);
      const pixels = new Uint8Array(800*480*4);
      gl.readPixels(0,0,800,480,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      const ms = performance.now()-t;
      assert(gl.getError()===gl.NO_ERROR,"WebGL");
      const {calls,triangles} = renderer.info.render;
      return {calls,triangles,ms,pixels};
    };
    sample(true);sample(false);
    const timings = [[],[]];
    let original,batched,changed;
    for(let i=0;i<5;i++) {
      const pair = i%2 ? [sample(true),sample(false)].reverse() : [sample(false),sample(true)];
      [original,batched]=pair;
      assert(original.triangles===batched.triangles && original.triangles>10000,"triangle parity");
      assert(batched.calls<original.calls,"draw calls");
      changed=original.pixels.reduce((sum,v,k)=>sum+(Math.abs(v-batched.pixels[k])>8),0);
      assert(changed<original.pixels.length*0.01,"overview mismatch "+changed);
      pair.forEach((r,j)=>timings[j].push(+r.ms.toFixed(2)));
    }
    const prototypes=cache.entries.size;
    overview.dispose();
    groups.forEach(g=>cache.release(g));
    assert(cache.entries.size===0,"release");
    disposeMaterials(materials);
    renderer.dispose();
    const {ConveyorScene}=await import("/src/scene/engine.mjs");
    const host=document.createElement("div");
    host.style.cssText="width:800px;height:480px;position:relative";
    document.body.append(host);
    const editor=new ConveyorScene(host);
    const options={project:p,simulation:snap,selectedId:p.nodes[0].id};
    const checkMode=(renderMode,ports,boxes,editable)=>{
      editor.update({...options,renderMode});
      const g=editor.models.get(p.nodes[0].id);
      assert(g.getObjectByName("ports").visible===ports,"mode ports");
      assert(g.getObjectByName("highlight").visible===ports,"mode selection");
      assert(editor.parcels.group.visible===boxes && editor.editable===editable,"mode layer");
    };
    checkMode("product",false,false,false);
    checkMode("simulation",false,true,false);
    checkMode("engineering",true,false,true);
    checkMode(undefined,true,true,true);
    const glEditor=editor.renderer.getContext();
    const mirror=()=>editor.ground.children.find(p=>p.isReflector);
    const supportsMirror=!!glEditor.getExtension("EXT_color_buffer_float");
    if(supportsMirror) assert(mirror()?.visible,"small light scene reflection");
    const draw=()=>{
      editor.renderer.render(editor.scene,editor.camera);
      assert(editor.ground.visible && glEditor.getError()===glEditor.NO_ERROR,"draw and restore");
    };
    draw();
    let released=0;
    mirror()?.getRenderTarget().addEventListener("dispose",()=>released++);
    editor.update({...options,viewMode:"2d"});
    assert(!mirror()?.visible,"no plan reflection");
    editor.update({...options,sceneTheme:"blueprint"});
    assert(!mirror()&&released===Number(supportsMirror),"release on theme");
    draw();
    const many={...p,nodes:Array.from({length:13},(_,i)=>createNode("roller",{id:"portal"+i,position:{x:4*i}})),connections:[]};
    editor.update({project:many});
    assert(!mirror()?.visible,"no large mirror pass");
    editor.update(options);
    draw();
    assert(editor.models.get(lift.id).getObjectByName("counterweight").position.y===-snap.nodes.find(n=>n.id===lift.id).liftOffset,"hoist travel");
    editor.dispose();
    host.remove();
    return {modes:3,dimensions,parameterChecks:["roller pitch","slope decks","signed arc exits"],prototypes,calls:[original.calls,batched.calls],triangles:original.triangles,changed,timings};
  });
  if (errors.length) throw new Error(errors.join("\n"));
  result.browser = browser.version();
  result.displays = displays;
  console.log(result);
  await mkdir("test-results",{recursive:true});
  await writeFile("test-results/assets-webgl.json", JSON.stringify(result,null,2));
  await page.locator("canvas").screenshot({path:"test-results/assets-webgl.png"});
} finally {
  await browser?.close();
  await vite.close();
}
