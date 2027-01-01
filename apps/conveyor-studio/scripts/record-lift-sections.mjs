// node scripts/record-lift-sections.mjs [--3d] [--preview]
// Common 50 ms clock and parcel IDs. The 3D study rounds the lift transitions.
import {chromium} from "playwright";
import {createServer} from "vite";
import {mkdir,writeFile} from "node:fs/promises";
import {spawnSync} from "node:child_process";
import {createLine} from "../shared/layout.mjs";
import {ModelCache,createMaterials,disposeMaterials} from "../src/scene/models.mjs";

const spatial=process.argv.includes("--3d");
const out=spatial?"test-results/drive":"test-results/section",preview=process.argv.includes("--preview");
await mkdir(out,{recursive:true});
const app=await createServer({configFile:false,server:{host:"127.0.0.1",port:0,hmr:false}});
const materials=createMaterials(),cache=new ModelCache(materials);
let browser;
try{
  await app.listen();
  browser=await chromium.launch({headless:true,args:["--use-angle=d3d11","--enable-gpu","--force_high_performance_gpu"],executablePath:process.env.STUDIO_BROWSER});
  const page=await browser.newPage({locale:"zh-CN"});
  await page.route("**/sections.html",r=>r.fulfill({contentType:"text/html",body:'<!doctype html><canvas width="1920" height="1080"></canvas>'}));
  await page.goto("http://127.0.0.1:"+app.httpServer.address().port+"/sections.html");
  for(const type of ["C","Z"]){
    if(process.argv.includes("--only-C")&&type!=="C")continue;
    const project=createLine(type==="C"?"lslUp2":"lslUp1");
    for(const n of project.nodes)n.params.speed=.32;
    const g=cache.acquire(project.nodes[1],"full");
    const cycle=g.userData.cycle;
    cache.release(g);
    const file=out+"/LS-L-"+type;
    const {info,photos,data}=await page.evaluate(async({project,cycle,preview,spatial})=>{
      const {section}=spatial?await import("/scripts/drive-film.mjs"):await import("/scripts/lift-section.mjs");
      const canvas=document.querySelector("canvas");
      if(spatial){canvas.width=1600;canvas.height=900;}
      const {draw,frames,phasesSeen,nominal,tracked,finish}=section(canvas,project,cycle,preview);
      const chunks=[],photos=[];
      let problem,encoder;
      if(!preview){
        encoder=new VideoEncoder({output:c=>{
          const a=new Uint8Array(c.byteLength);c.copyTo(a);chunks.push(a);
        },error:e=>problem=e.message});
        encoder.configure({codec:"avc1.420028",width:canvas.width,height:canvas.height,framerate:20,bitrate:9500000,
          avc:{format:"annexb"},latencyMode:"realtime",hardwareAcceleration:"prefer-software"});
      }
      for(let i=0;i<frames;i++){
        const changed=draw(i);
        if(preview){
          if(changed||!spatial&&(i===244||i===300||i===286||i===261))photos.push([i,canvas.toDataURL("image/jpeg",.93).split(",")[1]]);
          continue;
        }
        const frame=new VideoFrame(canvas,{timestamp:i*50000,duration:50000});
        encoder.encode(frame,{keyFrame:i%40===0});frame.close();
        if(encoder.encodeQueueSize>6)await encoder.flush();
      }
      const info={frames,fps:20,nominal,tracked,phasesSeen,completed:finish()};
      if(preview)return {info,photos};
      await encoder.flush();encoder.close();
      if(problem||chunks.length!==frames)throw Error(problem??("encoded "+chunks.length));
      const data=await new Promise((resolve,reject)=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(reader.result.split(",")[1]);reader.onerror=()=>reject(reader.error);
        reader.readAsDataURL(new Blob(chunks));
      });
      return {info,data};
    },{project,cycle,preview,spatial});
    if(preview){
      for(const [i,pic] of photos)await writeFile(file+"-"+i+".jpg",Buffer.from(pic,"base64"));
    }else{
      const ff=spawnSync("ffmpeg",["-v","error","-y","-r","20","-f","h264","-i","pipe:0","-c","copy",
        "-movflags","+faststart",file+".mp4"],{input:Buffer.from(data,"base64"),windowsHide:true});
      if(ff.status!==0)throw ff.error??Error(ff.stderr.toString());
      await writeFile(file+".json",JSON.stringify(info,null,2)+"\n");
    }
    console.log(type,info);
  }
}finally{
  cache.dispose();disposeMaterials(materials);
  await browser?.close();await app.close();
}
