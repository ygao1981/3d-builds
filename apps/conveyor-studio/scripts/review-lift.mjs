// Actual application with isolated browser storage. Instrumentation keeps a
// reference to the mounted editor, never substitutes a camera or renderer.
import {chromium} from "playwright";
import {createServer} from "vite";
import react from "@vitejs/plugin-react";
import {execFileSync,spawn} from "node:child_process";
import {once} from "node:events";
import {mkdir,writeFile} from "node:fs/promises";
import {resolve} from "node:path";
import assert from "node:assert/strict";
import {doubleLine} from "../tests/double-line.mjs";
import {DEFAULT_CATALOG} from "../shared/catalog.mjs";

const baseline="fb56002d9efc962a965ad2286fbd925499529eb6";
const output=resolve("test-results/lift");
const project=doubleLine();
const video=process.argv.includes("--video");
const compare=process.argv.includes("--compare");
const viewport={width:1920,height:1080};
const metricsOnly=process.argv.includes("--metrics");
if(metricsOnly&&(video||compare))throw Error("请分开执行性能与录像采集");
await mkdir(output,{recursive:true});
await writeFile(output+"/double-line.json",JSON.stringify(project,null,2)+"\n");
const revisions=["src/scene/engine.mjs","src/scene/motion.mjs","src/scene/models.mjs",
  "src/scene/roller.mjs","src/scene/assets.mjs","shared/simulation.mjs"];
const browser=await chromium.launch({executablePath:process.env.STUDIO_BROWSER,headless:true,
  args:process.platform==="win32"?["--use-angle=d3d11","--enable-gpu","--force_high_performance_gpu"]:[]});
const report={baseline,browser:browser.version(),viewport};
try {
 for(const stage of ["before","after"]){
  const vite=await createServer({configFile:false,plugins:[{
    name:"mounted-scene",enforce:"pre",
    load(id){
      const name=revisions.find(path=>id.endsWith("/"+path));
      if(name&&stage==="before")return execFileSync("git",["show",baseline+":apps/conveyor-studio/"+name],{encoding:"utf8"});
    },
    transform(code,id){
      if(id.endsWith("/src/scene/engine.mjs"))return code+"\nconst originalUpdate=ConveyorScene.prototype.update; ConveyorScene.prototype.update=function(options){window.mounted=this;window.lastOptions=options;return originalUpdate.call(this,options)};";
    },
  },react()],server:{host:"127.0.0.1",port:0,hmr:false}});
  const errors=[];
  const record=video&&stage==="after";
  const page=await browser.newPage({viewport,locale:"zh-CN"});
  try {
    await vite.listen();
    page.on("pageerror",e=>errors.push(e.message));
    page.on("console",m=>{if(m.type()==="error")console.error(m.text().slice(0,180))});
    await page.route("**/api/session",r=>r.fulfill({json:{authenticated:false}}));
    await page.route("**/api/catalog",r=>r.fulfill({json:{catalog:DEFAULT_CATALOG}}));
    await page.addInitScript(project=>localStorage.setItem("lisen-conveyor-studio:draft:v1",
      JSON.stringify({savedAt:project.updatedAt,project})),project);
    await page.goto("http://127.0.0.1:"+vite.httpServer.address().port+"/",{waitUntil:"networkidle"});
    const ready=()=>page.waitForFunction(()=>window.mounted?.canvas.dataset.nodeCount==="6"&&+window.mounted.canvas.dataset.drawCalls>0,null,{timeout:12000});
    await ready();
    const pose=async(key,time)=>{
      return page.evaluate(async({key,time})=>{
        const v=window.mounted;
        const {createSimulation}=await import("/shared/simulation.mjs");
        const simulation=createSimulation(v.project).step(time);
        const opts=window.lastOptions;
        if(time)v.update({...opts,simulation});
        const close=key==="detail",line=key==="line";
        v.controls.target.set(close?-2.9:(line?0.36:0.3),1.34,0);
        v.camera.position.set(...(close?[-0.32,2.42,4.35]:(line?[1.65,3.42,6.65]:[2.8,4.65,11.25])));
        v.controls.update();
        v.invalidate();
        await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
        const gl=v.renderer.getContext();
        return {gpu:gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL),
          size:[v.width,v.height],camera:v.camera.position.toArray(),target:v.controls.target.toArray(),
          metrics:simulation.metrics,offsets:simulation.nodes.map(n=>n.liftOffset??0),
          calls:v.renderer.info.render.calls,triangles:v.renderer.info.render.triangles};
      },{key,time});
    };
    const shot=name=>metricsOnly?null:page.screenshot({path:output+"/"+stage+"-"+name+".png"});
    await pose("editor",0);await shot("editor");
    await page.getByTestId("nav-simulation").click();
    await page.getByTestId("simulation-page").waitFor();
    await ready();
    await page.getByTestId("simulation-speed").selectOption("2");
    await pose("line",0);
    if(record){
      const cdp=await page.context().newCDPSession(page);
      const ff=spawn("ffmpeg",["-v","error","-y","-f","image2pipe","-framerate","25","-c:v","mjpeg","-i","pipe:0",
        "-an","-c:v","libx264","-threads","4","-preset","veryfast","-crf","16","-pix_fmt","yuv420p",
        "-movflags","+faststart",output+"/live.mp4"],{stdio:["pipe","ignore","inherit"],windowsHide:true});
      const done=once(ff,"close");
      let start,previous,frames=0,received=0;
      cdp.on("Page.screencastFrame",({sessionId,metadata,data})=>{
        cdp.send("Page.screencastFrameAck",{sessionId});
        start??=metadata.timestamp;
        const until=Math.round((metadata.timestamp-start)*25);
        while(frames<until&&previous){ff.stdin.write(previous);frames++;}
        previous=Buffer.from(data,"base64");
        received++;
      });
      try{
        await cdp.send("Page.startScreencast",{format:"jpeg",quality:95,maxWidth:viewport.width,maxHeight:viewport.height});
        await page.getByTestId("simulation-play").click();
        await page.mouse.move(5,5);
        await page.waitForFunction(()=>window.mounted.snapshot?.time>=24,null,{timeout:35000});
        await page.getByTestId("simulation-play").click();
        report.live=await page.evaluate(()=>({time:window.mounted.snapshot.time,metrics:window.mounted.snapshot.metrics}));
        assert(frames>=275 && received>50);
      }finally{
        await cdp.send("Page.stopScreencast");
        await cdp.detach();
        ff.stdin.end();assert.equal((await done)[0],0);
      }
      Object.assign(report.live,{frames,received});
      console.log("live",report.live);
    }
    const canvas=page.locator("canvas[data-scene=conveyor]");
    if(compare){
      const {width,height}=await canvas.boundingBox();
      const ff=spawn("ffmpeg",["-v","error","-y","-f","image2pipe","-framerate","20","-c:v","mjpeg","-i","pipe:0",
        "-vf","pad=ceil(iw/2)*2:ceil(ih/2)*2","-an","-c:v","libx264","-threads","3","-crf","15","-pix_fmt","yuv420p",
        output+"/"+stage+".mp4"],{stdio:["pipe","ignore","inherit"],windowsHide:true});
      const done=once(ff,"close");
      try{
        await page.evaluate(async()=>{
          const {createSimulation}=await import("/shared/simulation.mjs");
          window.run=createSimulation(window.mounted.project);
          window.run.step(4);
        });
        const clip=await canvas.boundingBox();
        assert(width>0&&height>0);
        const frames=[];
        for(let i=0;i<220;i++){
          frames.push(await page.evaluate(async i=>{
            const v=window.mounted;
            const snap=window.run.step(0.1);
            v.update({...window.lastOptions,simulation:snap});
            const a=i/219;
            const pan=Math.sin(a*Math.PI*2);
            v.controls.target.set(0.36*pan,1.34,0);
            v.camera.position.set(1.65*pan,3.42+0.8*Math.cos(a*Math.PI*2),6.65);
            v.controls.update();
            await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
            return [snap.time,snap.metrics.completed,...snap.nodes.map(n=>n.liftOffset??0)];
          },i));
          const jpg=await page.screenshot({type:"jpeg",quality:96,clip});
          if(!ff.stdin.write(jpg))await once(ff.stdin,"drain");
        }
        if(stage==="before") report.keys=frames;
        else {assert.deepEqual(frames,report.keys);delete report.keys;report.matchedFrames=frames.length;}
      }finally{ff.stdin.end();assert.equal((await done)[0],0)}
    }
    const stats=await pose("line",15);
    await shot("simulation");
    if(!metricsOnly) await canvas.screenshot({path:output+"/"+stage+"-line.png"});
    await pose("detail",8);
    if(!metricsOnly) await canvas.screenshot({path:output+"/"+stage+"-detail.png"});
    await pose("line",15);
    stats.frames=await page.evaluate(async()=>{
      const v=window.mounted,opts=window.lastOptions;
      const {createSimulation}=await import("/shared/simulation.mjs");
      const sim=createSimulation(v.project);sim.step(6);
      const times=[];
      let prev;
      for(let i=0;i<112;i++){
        v.update({...opts,simulation:sim.step(0.05)});
        const now=await new Promise(r=>requestAnimationFrame(r));
        if(i>=12) times.push(now-prev);
        prev=now;
      }
      if(v.contextLost)throw Error("WebGL context lost");
      times.sort((a,b)=>a-b);
      const readback=[],gl=v.renderer.getContext(),pixel=new Uint8Array(4);
      for(let i=0;i<24;i++){
        const start=performance.now();
        v.update({...opts,simulation:sim.step(0.05)});
        v.renderer.info.reset();
        v.renderer.render(v.scene,v.camera);
        gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
        if(gl.getError()!==gl.NO_ERROR) throw Error("WebGL readback");
        if(i>=4)readback.push(performance.now()-start);
      }
      readback.sort((a,b)=>a-b);
      return {samples:times.length,median:times[49],p95:times[94],max:times.at(-1),
        readbackSamples:readback.length,readbackMedian:readback[9],readbackP95:readback[18]};
    });
    assert.deepEqual(errors,[]);
    console.log(stage,stats);
    report[stage]=stats;
  }finally{
    await page.close();
    await vite.close();

  }
 }
 for(const field of ["size","camera","target","metrics","offsets"])
   assert.deepEqual(report.before[field],report.after[field]);
 await writeFile(output+(metricsOnly?"/metrics.json":"/results.json"),JSON.stringify(report,null,2)+"\n");
}finally{await browser.close()}
