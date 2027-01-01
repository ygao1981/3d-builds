import {chromium} from "playwright";
import {createStudioServer} from "../server/app.mjs";
import {mkdtemp,mkdir,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {createLine} from "../shared/layout.mjs";
import assert from "node:assert/strict";
await mkdir("test-results/installed",{recursive:true});
const temp=await mkdtemp("test-results/installed/isolated-");
const server=createStudioServer({dataDir:join(temp,"data"),port:0});
const url="http://127.0.0.1:"+(await server.listen()).port+"/";
const browser=await chromium.launch({headless:true,executablePath:process.env.STUDIO_BROWSER,args:["--use-angle=d3d11","--enable-gpu","--force_high_performance_gpu"]});
const out="test-results/installed/",errors=[];
const context=await browser.newContext({viewport:{width:1600,height:960},locale:"zh-CN"});
const page=await context.newPage();
page.setDefaultTimeout(20000);
page.on("pageerror",e=>{console.error(e.message);errors.push(e.message);});
page.on("console",m=>{if(m.type()==="error"){console.error(m.text());errors.push(m.text())}});
const by=n=>page.getByTestId(n),click=n=>by(n).click(),sleep=t=>page.waitForTimeout(t);
const cv=page.locator("canvas[data-scene=conveyor]");
async function loadLine(key){
  await page.goto(url+"?view=planner&template=empty");
  await click("open-series");
  await by("recipe-select").selectOption(key);
  const order=await page.locator(".modal-body .selected-product small").allTextContents();
  assert.equal(order.length,createLine(key).nodes.length);
  assert.equal(order.filter(label=>label==="主线进料").length,1);
  assert(order.every(label=>!label.includes("第 0 台")));
  await click("apply-line");
  if(await by("confirm-action").isVisible())await click("confirm-action");
  await by("lift-section").waitFor();
  await cv.waitFor();
  await sleep(400);
}
async function sim(){
  await click("open-simulation");await by("simulation-speed").selectOption("1");await cv.waitFor();
}
try{
const {spawn}=await import("node:child_process");
const {once}=await import("node:events");
const report={browser:browser.version(),lines:{}};
for(const key of ["duplexC","duplexZ"]){
 const p=createLine(key),c=key==="duplexC";
 const up=p.nodes[2].id,down=p.nodes.find(n=>n.params.liftMode<0).id;
 await loadLine(key);
 await sim();
 await click("lift-exterior");
 const rec=report.lines[key]={events:[],speed:await by("simulation-speed").inputValue()};
 assert.equal(rec.speed,"1");
 const cdp=await context.newCDPSession(page);
 const ff=spawn("ffmpeg",["-v","error","-y","-f","image2pipe","-framerate","25","-c:v","mjpeg","-i","pipe:0",
    "-an","-c:v","libx264","-threads","4","-preset","veryfast","-crf","15","-pix_fmt","yuv420p",
    "-movflags","+faststart",out+"studio"+key.at(-1)+".mp4"],{stdio:["pipe","ignore","inherit"],windowsHide:true});
 const done=once(ff,"close");
 let start,previous,frames=0,received=0,maxGap=0,last;
 const acknowledgements=[];
 let ackError;
 const frame=({sessionId,metadata,data})=>{
   acknowledgements.push(cdp.send("Page.screencastFrameAck",{sessionId}).catch(error=>{ackError=error;}));
   start??=metadata.timestamp;
   const until=Math.round((metadata.timestamp-start)*25);
   maxGap=Math.max(maxGap,metadata.timestamp-(last??metadata.timestamp));last=metadata.timestamp;
   while(frames<until&&previous){ff.stdin.write(previous);frames++;}
   previous=Buffer.from(data,"base64");
   received++;
 };
 cdp.on("Page.screencastFrame",frame);
 const at=t=>page.waitForFunction(t=>Number(document.querySelector('canvas[data-scene=conveyor]').dataset.simTime)>=t,t,{timeout:25000});
 const event=async action=>{
   await page.mouse.move(8,8);
   const info=await cv.evaluate(c=>({...c.dataset}));
   const status=await by("drive-status").allTextContents();
   rec.events.push({action,wall:frames/25,status,...info});
   console.log(key,action,frames/25,info.simTime,...status);
 };
 const focus=async where=>{await by("lift-focus").selectOption(where);await sleep(100);await event(where)};
 try{
   await cdp.send("Page.startScreencast",{format:"jpeg",quality:94,maxWidth:1600,maxHeight:960});
   await click("simulation-play");await event("start");
   await at(1.6);await click("expand-simulation");await sleep(250);await focus("all");
   await at(c?4:6);await focus(up);
   await at(c?6:9);await click("lift-section");await event("section");
   if(!c){
     await at(12);await focus("all");await at(17);await focus(up);
   }
   await at(c?8.5:20);await focus("lower:"+up);
   await at(c?13:25);await focus(up);
   await click("receiver-toggle");await event("downstream stop");
   await at(c?15.8:27.7);await focus("upper:"+up);
   await at(c?19:31);await event("held");
   assert.match(await by("drive-status").innerText(),/整链等待/);
   await at(c?22:35);await click("receiver-toggle");await sleep(250);await event("resume");
   assert.doesNotMatch(await by("drive-status").innerText(),/整链等待/);
   await at(c?26:39.5);await focus("all");
   if(!c){
     await at(42);await click("lift-exterior");await event("exterior");
     await at(47);await focus(down);await at(50);await click("lift-section");await event("section");
   }
   await at(c?29:54);await focus("upper:"+down);
   await at(c?34.6:61.2);await focus(down);
   await at(c?37:63.5);await focus("lower:"+down);
   await by("loop-trace").filter({hasText:"第 2 圈"}).waitFor({state:"attached",timeout:17000});
   await event("lap 1");await sleep(1550);await focus("all");
   await sleep(1650);await click("lift-exterior");await sleep(1700);
   await click("simulation-play");await event("finish");
   await sleep(600);await click("expand-simulation");await sleep(500);
 }finally{
   try{
     await cdp.send("Page.stopScreencast");cdp.off("Page.screencastFrame",frame);
     await Promise.all(acknowledgements);await cdp.detach();if(ackError)throw ackError;
   }finally{
     ff.stdin.end();assert.equal((await done)[0],0);
   }
 }
 Object.assign(rec,{frames,received,maxGap,duration:frames/25});
 await writeFile(out+"studio-recording.json",JSON.stringify(report,null,2));
 assert(received>500);
}
assert.deepEqual(errors,[]);
}finally{await browser.close();await server.close();console.log("isolated test data",temp)}
