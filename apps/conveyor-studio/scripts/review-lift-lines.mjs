// Record the mounted WebGL canvas, using only the public editor controls.
// Set STUDIO_REVIEW_URL to a local build. No server writes or user profiles.
import {chromium} from "playwright";
import {mkdir,writeFile} from "node:fs/promises";
import assert from "node:assert/strict";
import {recipes} from "../shared/layout.mjs";

const url=new URL(process.env.STUDIO_REVIEW_URL??"http://127.0.0.1:4173/");
assert.equal(url.hostname,"127.0.0.1");
const out=process.argv.includes("--loop")?"test-results/loop":"test-results/lift-v3";
await mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true,executablePath:process.env.STUDIO_BROWSER,
  args:["--use-angle=d3d11","--enable-gpu","--force_high_performance_gpu"]});
const preview=process.argv.includes("--preview");
const targets=process.argv.slice(2).filter(name=>Object.hasOwn(recipes,name));
try{
  for(const key of targets.length?targets:["continuous","shuttle","duplex"]){
    const page=await browser.newPage({viewport:{width:1610,height:1080},deviceScaleFactor:1.75,locale:"zh-CN"});
    const by=id=>page.getByTestId(id);
    const errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    await page.goto(url+"?view=planner&template=empty");
    await by("open-series").click();
    await by("recipe-select").selectOption(key);
    await by("apply-line").click();
    await by("nav-simulation").click();
    const loop=recipes[key].steps.some(step=>step[3]?.liftMode<0);
    const speed=key==="continuous"?2:5;
    await by("simulation-speed").selectOption(String(speed));
    const canvas=page.locator("canvas[data-scene]");
    await page.waitForFunction(()=>Number(document.querySelector("canvas[data-scene]")?.dataset.drawCalls)>0);
    const {x,y,width,height}=await canvas.boundingBox();
    // Orbit using the stock controls, exactly as a customer can.
    const cx=x+width/2,cy=y+height/2;
    await page.mouse.move(cx,cy);
    await page.mouse.down();
    await page.mouse.move(cx+(loop?43:key==='shuttle'?-10:21),cy-4,{steps:8});
    await page.mouse.up();
    await page.mouse.wheel(0,loop?-345:key==="shuttle"?-330:-490);
    await page.waitForTimeout(340);
    await page.mouse.move(cx,cy);
    await page.mouse.down({button:"right"});
    await page.mouse.move(cx-26,cy+(key==="shuttle"?8:34),{steps:8});
    await page.mouse.up({button:"right"});
    await page.mouse.move(8,8);
    await page.waitForTimeout(750);
    const view=await canvas.evaluate(c=>{
      const gl=c.getContext("webgl2"),e=gl.getExtension("WEBGL_debug_renderer_info");
      return {width:c.width,height:c.height,gpu:e?gl.getParameter(e.UNMASKED_RENDERER_WEBGL):"unknown"};
    });
    const report={key,speed,view,browser:browser.version(),errors,phases:[]};
    if(!preview)await canvas.evaluate(c=>{
      const stream=c.captureStream(30),chunks=[];
      const recorder=new MediaRecorder(stream,{mimeType:"video/webm;codecs=vp8",videoBitsPerSecond:14000000});
      recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
      window.finishCapture=()=>new Promise((resolve,reject)=>{
        recorder.onerror=e=>reject(e.error);
        recorder.onstop=()=>{
          stream.getTracks().forEach(t=>t.stop());
          const file=new FileReader();
          file.onload=()=>resolve(file.result.split(",")[1]);
          file.onerror=()=>reject(file.error);
          file.readAsDataURL(new Blob(chunks,{type:"video/webm"}));
        };
        recorder.stop();
      });
      window.recordStart=performance.now();
      recorder.start(500);
    });
    await by("simulation-play").click();
    const until=sec=>page.waitForFunction(t=>{
      const [m,s]=document.querySelector(".time-progress strong").textContent.split(":").map(Number);
      return 60*m+s>=t;
    },sec,{timeout:40000});
    async function mark(phase){
      const info=await page.evaluate(()=>({
        elapsed:(performance.now()-window.recordStart)/1000,
        clock:document.querySelector(".time-progress strong").textContent,
        rows:[...document.querySelectorAll(".utilization-row .load-value")].map(r=>r.textContent.trim()),
        [document.querySelector('[data-testid="loop-trace"]')?"laps":"completed"]:parseInt(document.querySelector('[data-testid="metric-completed"]').textContent,10)
      }));
      report.phases.push({phase,...info});
      await page.screenshot({path:out+"/"+key+"-"+phase+".png"});
    }
    await until(loop?20:key==="continuous"?21:12);
    await canvas.screenshot({path:out+"/"+key+"-canvas.png"});
    if(!preview){
      await mark("running");
      if(loop){
        const select=i=>page.locator("#blocked-device").selectOption(key+"_0"+i);
        await select(4);
        await by("simulation-block").click();
        await select(3);
        await by("lift-status").filter({hasText:"等待出料"}).waitFor();
        await mark("held");
        await page.waitForTimeout(2500);
        await select(4);
        await by("simulation-block").click();
        await select(6);
        await mark("restart");
        await by("loop-trace").filter({hasText:"第 2 圈"}).waitFor();
        await mark("returned");
      }
      if(key==="continuous"){
        await page.locator("#blocked-device").selectOption("continuous_03");
        await by("simulation-block").click();
        await mark("blocked");
        await until(31);
        await mark("held");
        await by("simulation-block").click();
        await mark("restart");
      }
      await until(loop?97:key==="continuous"?53:key==="shuttle"?67:95);
      await by("simulation-play").click();
      await mark("end");
      const data=await page.evaluate(()=>window.finishCapture());
      await writeFile(out+"/"+key+".webm",Buffer.from(data,"base64"));
      const metric=loop?"laps":"completed";
      assert(report.phases.at(-1)[metric]>report.phases[0][metric]);
      assert.deepEqual(errors,[]);
      await writeFile(out+"/"+key+"-record.json",JSON.stringify(report,null,2)+"\n");
    }
    console.log(key,view,report.phases.map(p=>[p.phase,p.clock,p.laps??p.completed,p.rows]));
    await page.close();
  }
}finally{await browser.close();}
