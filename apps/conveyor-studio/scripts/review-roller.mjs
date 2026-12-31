import {chromium} from "playwright";
import {createServer} from "vite";
import {execFileSync,spawn} from "node:child_process";
import {mkdir,writeFile,readFile} from "node:fs/promises";
import {resolve,basename} from "node:path";
import {once} from "node:events";
import assert from "node:assert/strict";
const baseline="649627d0c69adb2a1320dc93c786b3a1f8076b33";
const output=resolve("test-results/roller");
const manifest=JSON.parse(await readFile("../../works/2026-10-21-airport-baggage/src/src/simready-assets.json","utf8"));
const record=manifest.models.find(m=>m.id==="conveyor_belt_a05");
const file=basename(record.file);
const index={schemaVersion:1,source:manifest.source,models:[{...record,file,attribution:"NVIDIA SimReady / CodePawl"}]};
if(!process.env.SIMREADY_ROOT) throw new Error("请指定本地 SIMREADY_ROOT");
const original=new Map();
for(const [alias,name] of [["baseline","models"],["motion","motion"]])
  original.set("/src/scene/v2-"+alias+".mjs",execFileSync("git",["show",baseline+":apps/conveyor-studio/src/scene/"+name+".mjs"],{encoding:"utf8"}));
const vite=await createServer({configFile:false,server:{host:"127.0.0.1",port:0,hmr:false},
  plugins:[{name:"baseline",resolveId(id){if(original.has(id))return resolve("."+id).replaceAll("\\","/")},
    load(id){for(const [key,data] of original) if(id.endsWith(key))return data;}}],
  optimizeDeps:{include:["three","three/addons/libs/meshopt_decoder.module.js","three/addons/environments/RoomEnvironment.js","three/addons/utils/BufferGeometryUtils.js","three/addons/loaders/GLTFLoader.js","three/addons/controls/OrbitControls.js"]}});
let browser;
try{
  await mkdir(output,{recursive:true});
  await vite.listen();
  browser=await chromium.launch({executablePath:process.env.STUDIO_BROWSER,headless:true,
    args:process.platform==="win32"?["--use-angle=d3d11","--enable-gpu","--force_high_performance_gpu"]:[]});
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  const errors=[];
  page.on("pageerror",e=>{console.error(e.message);errors.push(e.message)});
  page.on("console",m=>{if(m.type()==="error")console.error(m.text().slice(0,140))});
  await page.route("**/simready/"+file,r=>r.fulfill({contentType:"model/gltf-binary",path:resolve(process.env.SIMREADY_ROOT,record.file)}));
  await page.route("**/roller-lab",r=>r.fulfill({contentType:"text/html",body:'<!doctype html><body><script type="module" src="/tests/roller-view.mjs"></script>'}));
  await page.goto("http://127.0.0.1:"+vite.httpServer.address().port+"/roller-lab");
  await page.waitForFunction(()=>window.review!==undefined,null,{timeout:12000});
  const call=(fn,...args)=>page.evaluate(([fn,...args])=>window.review[fn](...args),[fn,...args]);
  const shot=name=>page.screenshot({path:output+"/"+name+".png"});
  const info=await call("init",index);
  console.log(info);
  const report={baseline,source:index,browser:browser.version(),...info,measurements:{}};
  const kinds=["before","A","B","C"];
  for(const k of kinds) {
    const stats=await call("show",k);
    console.log(k,stats);
    report.measurements[k]={...stats,ms:[]};
    await shot(k);
    await call("detail");
    await shot(k+"-detail");
  }
  for(let i=0;i<6;i++){
    for(const k of i%2?[...kinds].reverse():kinds) {
      await call("show",k);
      report.measurements[k].ms.push(await call("sample"));
    }
  }
  for(const k of ["A","B","C"]){
    await call("show",k);
    await call("mode","simulation");
    report.measurements[k].state=await call("frame",0,4.5);
    await shot(k+"-run");
  }
  report.resized=await call("show","A",1,{length:2.7,width:0.7,height:0.85,rollerPitch:0.09,rollerDiameter:0.05});
  assert.equal(report.resized.parts.count,30);
  await shot("resized");
  if (process.env.STUDIO_TRIAL) {
    const trial=JSON.parse(await readFile(process.env.STUDIO_TRIAL,"utf8"));
    const {parts}=await call("show","A",1,trial.nodes[0].params);
    console.log("local planning trial", parts);
    await shot("private-trial");
  }
  const cases=["before","A"];
  for(const k of cases){
    const line=await call("show",k,3);
    assert.equal(line.links,2);
    await call("mode","engineering");
    await shot(k+"-engineering");
    await call("mode","simulation");
    const state=await call("frame",0,13);
    await shot(k+"-line");
    assert.equal(state.entered,state.completed+state.wip);
    report[k+"Line"]={...line,state};
    if(process.argv.includes("--video")){
      const ff=spawn("ffmpeg",["-v","error","-y","-f","image2pipe","-framerate","24","-c:v","mjpeg","-i","pipe:0","-an","-c:v","libx264","-threads","4","-crf","16","-pix_fmt","yuv420p","-movflags","+faststart",output+"/"+k+"-line.mp4"],{stdio:["pipe","ignore","inherit"],windowsHide:true});
      const done=once(ff,"close");
      try{
        for(let i=0;i<192;i++){
          const snapshot=await call("frame",i/24,1/24);
          assert.equal(snapshot.entered,snapshot.completed+snapshot.wip);
          const data=await page.screenshot({type:"jpeg",quality:96});
          if(!ff.stdin.write(data)) await once(ff.stdin,"drain");
          report[k+"Line"].last=snapshot;
        }
      }finally{ff.stdin.end();assert.equal((await done)[0],0)}
    }
  }
  assert.deepEqual(report.beforeLine.state,report.ALine.state);
  assert.deepEqual(report.beforeLine.last,report.ALine.last);
  await call("dispose");
  assert.deepEqual(errors,[]);
  await writeFile(output+"/results.json",JSON.stringify(report,null,2)+"\n");
}finally{
  await browser?.close();
  await vite.close();
}
