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
      const {createAssetPreview}=await import("/src/scene/asset-preview.mjs");
      const canvas=document.createElement("canvas"),images=[];
      const preview=createAssetPreview(canvas,width,height,true);
      for(const {id} of assets){
        preview.render(id);
        const url=canvas.toDataURL("image/webp",0.95);
        if(!url.startsWith("data:image/webp;base64,")||url.length<1200) throw new Error(id+" 预览生成失败");
        images.push(url.split(",")[1]);
      }
      preview.dispose();
      return images;
    },reference);
    const compare=process.argv.includes("--render-check");
    if(!compare)await mkdir(dir,{recursive:true});
    for (const [i,item] of assets.entries()){
      const content=Buffer.from(frames[i],"base64");
      item.sha256=digest(content);
      if(!compare)await writeFile(new URL(item.file,dir),content);
    }
    if(compare){
      if(JSON.stringify(JSON.parse(await readFile(indexFile,"utf8")))!==JSON.stringify(reference))
        throw new Error("本机重绘结果与目录图不一致，请核对浏览器、显卡、模型和视角。");
    }else await writeFile(indexFile,JSON.stringify(reference,null,2)+"\n");
  }finally{await browser?.close();await vite.close()}
}
console.log(assets.length+" 项目录图，模型清单 "+reference.sourceDigest);
