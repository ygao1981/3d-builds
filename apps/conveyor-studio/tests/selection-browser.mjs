import assert from "node:assert/strict";
import {writeFile} from "node:fs/promises";
import {spawn} from "node:child_process";
import {once} from "node:events";
import {recipes} from "../shared/layout.mjs";
import {seriesById} from "../shared/series.mjs";
import {inspectProject} from "../shared/project.mjs";
import {runSimulation} from "../shared/simulation.mjs";
import {reconcileCpqRequest} from "../shared/quote.mjs";
import {DEFAULT_CATALOG} from "../shared/catalog.mjs";

export async function reviewSelection({page,base,basePath,output,download,report}){
  const by=id=>page.getByTestId(id);
  const click=id=>by(id).click();
  const snap=async key=>{
    await page.waitForTimeout(400);
    await page.screenshot({path:output+"/"+key+".png"});
  };
  const rootKey="lisen-conveyor-studio:draft:v1"+(basePath==="/"?"":":"+basePath);
  const draftKey=rootKey+":template:empty";
  const draft=async count=>{
    await page.waitForFunction(([key,n])=>JSON.parse(localStorage.getItem(key))?.project.nodes.length===n,[draftKey,count]);
    return page.evaluate(key=>JSON.parse(localStorage.getItem(key)).project,draftKey);
  };
  report.cases={};
  page.setDefaultTimeout(12000);
  for(const [template,add,id] of [["sorting","roller","lrca"],["starter","belt","belt"],["sorting","diverter","dsyz"],["pallet","lift","lsw"]]){
    await page.goto(base+"?view=planner&template="+template+"&add="+add);
    assert.equal(await by("series-choice").inputValue(),"studio."+id);
    await by("placement-summary").waitFor();
    await click("place-series");
    const storage=rootKey+":template:"+template;
    await page.waitForFunction(([key,asset])=>JSON.parse(localStorage.getItem(key))?.project.nodes.at(-1)?.assetId===asset,[storage,"studio."+id]);
    const placed=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).project,storage);
    assert.equal(placed.connections.length,placed.nodes.length-1);
    await page.reload();
    await page.waitForFunction(n=>document.querySelector('canvas[data-scene="conveyor"]')?.dataset.nodeCount===String(n),placed.nodes.length);
    assert.equal(await by("series-choice").count(),0);
    assert.equal(await page.evaluate(k=>localStorage.getItem(k),rootKey),null);
  }
  report.entries=4;
  await page.goto(base+"?view=catalog&template=empty");
  await by("catalog-search").waitFor();
  assert.equal(await page.locator('[data-testid^="series-card-"]').count(),Object.keys(seriesById).length);
  await by("catalog-search").fill("BRCA");
  await by("series-card-brca").getByRole("button",{name:"选型与接驳"}).click();
  await by("line-width").selectOption("0.7");
  await click("place-series");
  assert.equal((await draft(1)).nodes[0].params.width,0.7);
  await click("open-series");
  await by("series-port").selectOption("2");
  assert.match(await by("series-port").locator("option:checked").textContent(),/支路入口/);
  await snap("branch");
  await click("place-series");
  const two=await draft(2);
  assert.equal(two.connections[0].to.portId,"branch");
  assert.equal(two.nodes[1].params.width,0.7);
  await click("open-series");
  const main=await by("series-port").locator("option").allTextContents();
  await by("series-port").selectOption(String(main.findIndex(s=>s.includes("主出口"))-1));
  await by("series-choice").selectOption("studio.rssa");
  await click("place-series");
  await draft(3);
  for(const [key,value,expected] of [["length",3.6,3.6],["branchAngle",30,Math.PI/6]]){
    await by("param-"+key).fill(String(value));
    await by("param-"+key).press("Tab");
    await page.waitForFunction(([k,field,v])=>Math.abs(JSON.parse(localStorage.getItem(k)).project.nodes[2].params[field]-v)<1e-6,[draftKey,key,expected]);
    assert.equal((await draft(3)).connections.length,2);
  }
  await snap("custom");
  report.manual=true;
  await click("edit-line-width");
  await by("connected-width").fill("0.8");
  await click("apply-line-width");
  const widths=async w=>page.waitForFunction(([k,w])=>{
    const project=JSON.parse(localStorage.getItem(k)).project;
    return project.connections.length===2&&project.nodes.every(n=>n.params.width===w);
  },[draftKey,w]);
  await widths(0.8);
  await click("undo");await widths(0.7);
  await click("redo");await widths(0.8);
  await click("open-series");
  await by("series-choice").selectOption("studio.trcb");
  const preview=by("series-preview");
  const pixels=async()=>{
    await preview.waitFor();
    return preview.evaluate(c=>c.toDataURL());
  };
  const originalTurn=await pixels();
  assert.ok(originalTurn.length>10000);
  await by("place-turnAngle").selectOption("-45");
  assert.notEqual(await pixels(),originalTurn);
  await preview.click();
  await preview.waitFor();
  await snap("turn-plan");
  await preview.click();
  await preview.waitFor();
  await by("place-length").fill("");
  assert(await by("place-series").isDisabled());
  await by("series-choice").selectOption("studio.lsl");
  await by("series-port").selectOption("-1");
  await by("place-height").fill("0.65");
  for(const [asset,modes] of [["studio.lsw",[1,-1,2,-2,3,-3,4,-4]],["studio.lsl",[1,-1,2,-2]]]){
    await by("series-choice").selectOption(asset);
    assert.equal(await by("place-liftMode").locator("option").count(),modes.length);
    for(const mode of modes){
      await by("place-liftMode").selectOption(String(mode));
      await preview.waitFor();
      assert(await by("place-series").isEnabled());
      const values=(await by("placement-summary").innerText()).match(/[0-9.]+/g).slice(-2).map(Number);
      assert.equal(values[0]>values[1],mode<0);
    }
  }
  await by("place-liftMode").selectOption("1");
  await by("place-height").fill("0.65");
  const defaultLift=await pixels();
  await by("place-liftHeight").fill("6.5");
  assert(await by("place-series").isDisabled());
  assert.match(await by("placement-error").innerText(),/提升高度/);
  await by("place-liftHeight").fill("3.6");
  assert.match(await by("placement-carriers").innerText(),/6 块托板/);
  assert.notEqual(await pixels(),defaultLift);
  report.parametricPreview=true;
  await by("placement-summary").scrollIntoViewIfNeeded();
  await snap("configure-lift");
  await click("place-series");
  const planned=await draft(4);
  assert.equal(planned.nodes[3].params.height,0.65);
  assert.equal(planned.nodes[3].params.liftHeight,3.6);
  assert.match(await by("tray-layout").innerText(),/6 块托板/);
  report.widthUndo=true;
  report.configuredLift=true;
  for(const [key,r] of Object.entries(recipes)){
    await click("open-series");
    await by("recipe-select").selectOption(key);
    await click("apply-line");
    if(await by("confirm-action").isVisible())await click("confirm-action");
    await page.waitForFunction(([k,name])=>JSON.parse(localStorage.getItem(k)).project.name===name,[draftKey,r.name]);
    const p=await draft(r.steps.length);
    assert.deepEqual(inspectProject(p).filter(i=>i.severity!=="info").map(i=>i.code),
      key==="parallel"?["DISCONNECTED_COMPONENTS"]:[]);
    await page.waitForFunction(n=>document.querySelector('canvas[data-scene="conveyor"]')?.dataset.nodeCount===String(n),p.nodes.length);
    if(key==="duplex"){
      await page.getByRole("button",{name:/方案设备/}).click();
      await click("select-node-1");
      await click("delete-selected");
      const gap=await draft(5);
      assert.deepEqual(gap.nodes,p.nodes.filter((_,i)=>i!==1));
      assert.equal(gap.connections.length,4);
      assert(inspectProject(gap).some(i=>i.code==="LOOP_OPEN"));
      await snap("gap");
      await click("undo");
      assert.deepEqual((await draft(6)).connections,p.connections);
      await click("redo");
      await draft(5);
      await click("select-node-0");
      await page.getByRole("button",{name:"标准设备"}).click();
      await click("open-series");
      await click("place-series");
      const fixed=await draft(6);
      assert.equal(fixed.connections.length,6);
      assert(!inspectProject(fixed).some(i=>i.severity==="error"));
      await click("undo");await draft(5);
      await click("undo");await draft(6);
      report.deleteAndRepair=true;
    }
    await snap(key);
    await writeFile(output+"/"+key+".json",JSON.stringify(p,null,2));
    report.gpu??=await page.locator('canvas[data-scene="conveyor"]').first().evaluate(c=>{
      const gl=c.getContext("webgl2"),ext=gl.getExtension("WEBGL_debug_renderer_info");
      return ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):"unknown";
    });
    await click("open-simulation");
    await by("simulation-speed").selectOption("5");
    if(p.simulation.loopSize){
      const select=id=>page.locator("#blocked-device").selectOption(id);
      const detailed=key==="duplexC"||key==="duplexZ";
      if(detailed){
        const canvas=page.locator('canvas[data-scene="conveyor"]');
        await click("expand-simulation");
        for(const mode of ["section","exterior","section"]){
          await click("lift-"+mode);
          await page.waitForFunction(m=>document.querySelector('canvas[data-scene="conveyor"]')?.dataset.liftView===m,mode);
        }
        await by("lift-focus").selectOption("upper:"+p.nodes[2].id);
        assert.equal(await canvas.count(),1);
        await page.keyboard.press("Escape");
      }
      await click("simulation-play");
      await select(p.nodes[3].id);await click("simulation-block");
      await select(p.nodes[2].id);
      await by("lift-status").filter({hasText:"等待出料"}).waitFor();
      if(detailed){
        assert.match(await by("drive-status").innerText(),/整链等待/);
        assert.equal(await by("receiver-toggle").getAttribute("aria-pressed"),"true");
      }
      await snap(key+"-held");
      await select(p.nodes[3].id);await click("simulation-block");
      await select(p.nodes.find(n=>n.params.liftMode<0).id);
      await by("loop-trace").filter({hasText:"第 2 圈"}).waitFor({timeout:22000});
      await snap(key+"-restart");
      await click("simulation-reset");
    }
    if(key==="continuous"){
      const select=id=>page.locator("#blocked-device").selectOption(id);
      await click("simulation-play");
      await select(p.nodes[2].id);
      await click("simulation-block");
      await select(p.nodes[1].id);
      await by("lift-status").filter({hasText:"整链等待"}).waitFor();
      await click("simulation-play");
      assert.match(await by("lift-status").innerText(),/已停机/);
      await by("lift-status").scrollIntoViewIfNeeded();
      await snap("discharge-hold");
      await select(p.nodes[2].id);
      await click("simulation-block");
      await select(p.nodes[1].id);
      await click("simulation-play");
      await by("lift-status").filter({hasText:"连续输送"}).waitFor();
      await click("simulation-reset");
      report.dischargeRecovery=true;
    }
    if(key==="distribution"&&process.argv.includes("--video"))await record(page,report,output);
    await click("simulation-finish");
    const {metrics:m}=runSimulation(p);
    await page.waitForFunction(n=>Number(document.querySelector('[data-testid="metric-completed"]')?.textContent.replace(/[^\d]/g,""))===n,m.laps??m.completed);
    await click("nav-quote");
    const request=JSON.parse(await download(()=>click("export-cpq"),key+".json"));
    const checked=reconcileCpqRequest(request,DEFAULT_CATALOG);
    assert.equal(checked.budget.totalMinor,null);
    assert.deepEqual(request.devices.map(d=>d.assetId),p.nodes.map(n=>n.assetId));
    report.cases[key]={nodes:p.nodes.length,links:p.connections.length,metrics:m,pending:checked.budget.pendingCount};
    console.log(key,m.laps??m.completed);
    await click("nav-planner");
  }
  await click("open-series");
  for(const width of [390,320]){
    await page.setViewportSize({width,height:820});
    await by("series-choice").selectOption("studio.lsl");
    await preview.waitFor();
    await snap("picker-"+width);
    await by("place-series").click({trial:true});
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1&&
      document.querySelector(".modal-body").scrollWidth<=document.querySelector(".modal-body").clientWidth+1));
  }
  assert.deepEqual(report.errors,[]);
}

async function record(page,report,output){
  const play=page.getByTestId("simulation-play");
  const cdp=await page.context().newCDPSession(page);
  const ff=spawn("ffmpeg",["-v","error","-y","-f","image2pipe","-framerate","25","-c:v","mjpeg","-i","pipe:0",
    "-an","-c:v","libx264","-threads","4","-preset","veryfast","-crf","16","-pix_fmt","yuv420p",
    "-movflags","+faststart",output+"/distribution.mp4"],{stdio:["pipe","ignore","inherit"],windowsHide:true});
  const done=once(ff,"close");
  let start,previous,frames=0,received=0;
  const acknowledgements=[];
  let ackError;
  const frame=({sessionId,metadata,data})=>{
    acknowledgements.push(cdp.send("Page.screencastFrameAck",{sessionId}).catch(error=>{ackError=error;}));
    start??=metadata.timestamp;
    const until=Math.round((metadata.timestamp-start)*25);
    while(frames<until&&previous){ff.stdin.write(previous);frames++;}
    previous=Buffer.from(data,"base64");
    received++;
  };
  cdp.on("Page.screencastFrame",frame);
  try{
    await cdp.send("Page.startScreencast",{format:"jpeg",quality:93,maxWidth:1536,maxHeight:960});
    await play.click();
    await page.mouse.move(5,5);
    await page.waitForTimeout(12500);
    await play.click();
  }finally{
    try{
      await cdp.send("Page.stopScreencast");
      cdp.off("Page.screencastFrame",frame);
      await Promise.all(acknowledgements);
      await cdp.detach();
      if(ackError)throw ackError;
    }finally{
      ff.stdin.end();assert.equal((await done)[0],0);
    }
  }
  report.record={frames,received};
  assert(frames>250&&received>35);
}
