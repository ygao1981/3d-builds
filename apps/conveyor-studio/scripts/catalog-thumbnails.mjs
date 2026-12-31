// Offline catalogue photography. Only original procedural assets are allowed.
// CPU thumbnails in assets.mjs remain the deterministic portable model check.
import {createHash} from "node:crypto";
import {mkdir,readFile,writeFile} from "node:fs/promises";
import {createServer} from "vite";
import {chromium} from "playwright";
import {buildDirectory} from "./assets.mjs";

const dir=new URL("../public/studio-assets/",import.meta.url);
const digest=data=>createHash("sha256").update(data).digest("hex");
const catalog=(await buildDirectory()).get("catalog.json");
const assets=JSON.parse(catalog).assets.map(({id,versions})=>{
  const full=versions.find(v=>v.quality==="full");
  if(full.license!=="MIT"||!/^studio\.[a-z]+$/.test(id)) throw new Error("请复核模型许可和编号");
  return {id,version:full.version,file:id+".webp",recipe:full.sha256};
});
const indexFile=new URL("index.json",dir);
const reference={schemaVersion:1,sourceDigest:digest(catalog),width:768,height:480,assets};
if(process.argv.includes("--check")){
  for(const item of assets) item.sha256=digest(await readFile(new URL(item.file,dir)));
  if(JSON.stringify(JSON.parse(await readFile(indexFile,"utf8")))!==JSON.stringify(reference))
    throw new Error("目录缩略图或几何配方已变化，请核对并重建");
}else{
  const vite=await createServer({configFile:false,server:{host:"127.0.0.1",port:0,hmr:false},
    optimizeDeps:{include:["three","three/addons/environments/RoomEnvironment.js","three/addons/utils/BufferGeometryUtils.js"]}});
  let browser;
  try{
    await vite.listen();
    browser=await chromium.launch({executablePath:process.env.STUDIO_BROWSER || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH});
    const page=await browser.newPage();
    await page.route("**/catalog-camera",r=>r.fulfill({contentType:"text/html",body:"<!doctype html><body></body>"}));
    await page.goto("http://127.0.0.1:"+vite.httpServer.address().port+"/catalog-camera");
    const frames=await page.evaluate(async ({width,height,assets})=>{
      const T=await import("/node_modules/three/build/three.module.js");
      const {RoomEnvironment}=await import("/node_modules/three/examples/jsm/environments/RoomEnvironment.js");
      const {loadAsset}=await import("/src/scene/assets.mjs");
      const {createMaterials,disposeMaterials}=await import("/src/scene/models.mjs");
      const {disposeGroupGeometry}=await import("/src/scene/geometry.mjs");
      const renderer=new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});
      renderer.setSize(width,height);
      renderer.toneMapping=T.ACESFilmicToneMapping;
      renderer.toneMappingExposure=1.02;
      const scene=new T.Scene(),room=new RoomEnvironment(),pmrem=new T.PMREMGenerator(renderer);
      const env=pmrem.fromScene(room,0.025,0.1,80,{size:128});
      scene.environment=env.texture;
      scene.environmentIntensity=0.64;
      const key=new T.DirectionalLight(0xfff4e6,3);
      key.position.set(-3,7,4);
      const rim=new T.DirectionalLight(0xc0e4ff,1.3);
      rim.position.set(4,3,-4);
      scene.add(key,rim,new T.HemisphereLight(0xffffff,0x94a2b0,0.35));
      const camera=new T.OrthographicCamera(-1,1,1,-1,0.05,80);
      camera.position.set(-8,7,13);
      camera.lookAt(0,0,0);
      camera.updateMatrixWorld(true);
      const material=createMaterials(),images=[];
      for(const {id} of assets){
        const {group}=loadAsset(id,material);
        scene.add(group);
        group.traverse(part=>{if(["ports","flow","highlight"].includes(part.name))part.visible=false});
        group.updateMatrixWorld(true);
        const box=new T.Box3();
        group.traverseVisible(o=>{
          if(o.isMesh) box.union(new T.Box3().setFromObject(o,true).applyMatrix4(camera.matrixWorldInverse));
        });
        const c=box.getCenter(new T.Vector3()),v=box.getSize(new T.Vector3());
        // The smallest catalogue cards allow the 240:150 viewport to extend
        // to 120% of their width. Keep the whole machine in the central 80%.
        const r=Math.max(v.x,v.y*width/height)*0.625;
        Object.assign(camera,{left:c.x-r,right:c.x+r,top:c.y+r*height/width,bottom:c.y-r*height/width});
        camera.updateProjectionMatrix();
        renderer.render(scene,camera);
        const url=renderer.domElement.toDataURL("image/webp",0.95);
        if(!url.startsWith("data:image/webp;base64,")||url.length<1200) throw new Error(id+" 预览生成失败");
        images.push(url.split(",")[1]);
        group.removeFromParent();
        disposeGroupGeometry(group);
      }
      disposeMaterials(material);room.dispose();env.dispose();pmrem.dispose();renderer.dispose();
      return images;
    },reference);
    await mkdir(dir,{recursive:true});
    for (const [i,item] of assets.entries()){
      const content=Buffer.from(frames[i],"base64");
      item.sha256=digest(content);
      await writeFile(new URL(item.file,dir),content);
    }
    await writeFile(indexFile,JSON.stringify(reference,null,2)+"\n");
  }finally{await browser?.close();await vite.close()}
}
console.log(assets.length+" 项目录图，模型清单 "+reference.sourceDigest);
