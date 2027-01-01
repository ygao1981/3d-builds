// A normal-speed recording of the production scene and fixed-step engine.
// Each frame advances exactly 50 ms. No UI timers, inferred frames or speed-up.
import {chromium} from "playwright";
import {createServer} from "vite";
import {spawnSync} from "node:child_process";
import {mkdir,writeFile} from "node:fs/promises";
import assert from "node:assert/strict";
import {liftLines,createLine} from "../shared/layout.mjs";

const out="test-results/lift-ports";
await mkdir(out,{recursive:true});
const only=process.argv.slice(2).filter(k=>Object.hasOwn(liftLines,k));
const preview=process.argv.includes("--preview");
const app=await createServer({configFile:false,server:{host:"127.0.0.1",port:0,hmr:false}});
await app.listen();
let browser;
try{
  browser=await chromium.launch({headless:true,executablePath:process.env.STUDIO_BROWSER,
    args:["--use-angle=d3d11","--enable-gpu","--force_high_performance_gpu"]});
  const page=await browser.newPage({viewport:{width:1280,height:720},locale:"zh-CN"});
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.route("**/record.html",r=>r.fulfill({contentType:"text/html",
    body:'<!doctype html><style>body{margin:0}#scene{width:1280px;height:720px}</style><div id="scene"></div>'}));
  await page.goto("http://127.0.0.1:"+app.httpServer.address().port+"/record.html");
  await page.evaluate(async()=>{
    const {ConveyorScene}=await import("/src/scene/engine.mjs");
    window.paths=await import("/shared/lift.mjs");
    window.simulate=(await import("/shared/simulation.mjs")).createSimulation;
    window.stage=new ConveyorScene(document.querySelector("#scene"));
    cancelAnimationFrame(window.stage.frame);
  });
  for(const key of only.length?only:Object.keys(liftLines)){
    const project=createLine(key);
    const {data,info,photos}=await page.evaluate(async({project,preview})=>{
      const stage=window.stage,sim=window.simulate(project);
      const lift=project.nodes[1],p=lift.params,chain=lift.assetId==="studio.lsl";
      const mode=Math.abs(p.liftMode),down=p.liftMode<0,side=mode===3?1:mode===4?-1:0;
      const gl=stage.renderer.getContext(),ext=gl.getExtension("WEBGL_debug_renderer_info");
      const screen=document.createElement("canvas");
      screen.width=1280;screen.height=720;
      const ctx=screen.getContext("2d",{alpha:false});
      const start=chain?3:10.7,frames=chain?360:280;
      const info={name:project.name,start,frames,fps:20,gpu:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):null,phases:[]};
      const chunks=[],photos=[];
      let encoder,problem;
      if(!preview){
        encoder=new VideoEncoder({output:chunk=>{
          const bytes=new Uint8Array(chunk.byteLength);chunk.copyTo(bytes);chunks.push(bytes);
        },error:e=>{problem=e.message;}});
        encoder.configure({codec:"avc1.42001f",width:1280,height:720,framerate:20,bitrate:7000000,
          avc:{format:"annexb"},latencyMode:"realtime",hardwareAcceleration:"prefer-software"});
      }
      let lastPhase="",firstCarrier=null,pickup=null,returned=false;
      const interval=chain?[1,3,5.5,8.6,11,13.5,16.9]:[0.8,3.8,6.2,7.7,8.6,10.4,12.7];
      let t=sim.step(start),focus;
      for(let i=0;i<frames;i++){
        if(i)t=sim.step(0.05);
        const state=t.nodes.find(n=>n.id===lift.id);
        const box=t.parcels.find(b=>b.id==="parcel_1");
        let phase="",y=p.height+(down?p.liftHeight:0),tx=0,tz=0;
        if(box?.nodeId===project.nodes[0].id){
          phase="进料辊道送箱";tx=-0.85;
        }else if(box?.nodeId===lift.id){
          y=box.position.y;
          firstCarrier??=box.carrierId;
          if(chain)pickup??=state.chainTravel-box.distance;
          if(box.distance<p.length/2-1e-6)phase=chain?"托板接货":"轿厢接货";
          else if(state.liftPhase==="positioning")phase="箱体定位";
          else if(box.distance<p.length/2+p.liftHeight-1e-6)phase=down?"载货下降":"载货上升";
          else if(state.liftPhase==="engaging")phase="移载带接货，辊筒让位";
          else phase=["","贯通出料","反向出料","向右移载","向左移载"][mode];
          tx=(box.position.x-lift.position.x)*0.65;tz=(box.position.z-lift.position.z)*0.65;
        }else if(chain){
          const cycle=stage.models.get(lift.id).userData.cycle;
          const carrier=firstCarrier;
          const travel=state.chainTravel-pickup;
          returned=travel>=cycle.loop;
          phase=returned?"标记托板回到进料段":mode===2?"空托板沿后侧回程":"空托板折返";
          const pose=cycle.same?window.paths.tablePose(cycle,state.chainTravel,carrier):
            window.paths.slatPose(cycle,state.chainTravel-p.length/2,carrier,0);
          y=p.height+pose.y;
          tx=pose.x;
        }else{
          y=p.height+state.liftOffset;
          phase=({tail:"等待箱尾离开",retracting:"移载带复位",returning:down?"轿厢空载上升":"轿厢空载下降",
            ready:"回到进料层",loading:"接收下一箱"})[state.liftPhase]??"下一循环";
          if(state.liftPhase==="ready"||state.liftPhase==="loading")returned=true;
        }
        if(lastPhase!==phase){info.phases.push([i/20,phase]);lastPhase=phase;}
        if(!focus)focus=[tx,y,tz];
        focus=focus.map((v,j)=>v+0.22*([tx,y,tz][j]-v));
        [tx,y,tz]=focus;
        if(preview&&!interval.includes(i/20))continue;
        stage.update({project,simulation:t,renderMode:"simulation",editable:false,showLabels:false});
        const camera=stage.camera;
        const h=p.height+p.liftHeight/2;
        const centerY=h+0.77*(y-h)+0.06;
        const reverseView=mode===1&&!chain&&(phase==="贯通出料"||phase==="等待箱尾离开");
        const folding=chain&&mode===1&&phase==="空托板折返";
        const centerX=lift.position.x+(mode===2?-0.26:0)+tx*0.33;
        const centerZ=lift.position.z+tz*0.4+side*0.25;
        camera.fov=folding?28:31;camera.updateProjectionMatrix();
        camera.position.set(centerX+(side?-3.2:folding?(down?-2.45:2.45):chain?(mode===2?-1.45:-1.15):reverseView?3.55:-3.55),centerY+(side?2.25:1.18),centerZ+(side?side*3.65:folding?3.5:chain?4.3:3.05));
        camera.lookAt(centerX,centerY,centerZ);
        stage.renderer.info.reset();
        stage.renderer.render(stage.scene,camera);
        ctx.drawImage(stage.canvas,0,0);
        ctx.fillStyle="rgba(10,32,52,0.91)";ctx.fillRect(24,22,410,66);
        ctx.fillStyle="#10cce2";ctx.fillRect(24,22,5,66);
        ctx.fillStyle="white";ctx.font="bold 24px Microsoft YaHei";
        ctx.fillText((chain?"LS-L":"LS-W")+"    "+project.name,46,64);
        ctx.fillStyle="rgba(10,32,52,0.92)";ctx.fillRect(1068,22,188,48);
        ctx.font="bold 20px Microsoft YaHei";ctx.fillStyle="white";
        ctx.fillText("1×    "+t.time.toFixed(2)+" s",1101,53);
        ctx.font="bold 23px Microsoft YaHei";
        const width=ctx.measureText(phase).width+54;
        ctx.fillStyle="rgba(10,32,52,0.9)";ctx.fillRect(640-width/2,636,width,54);
        ctx.fillStyle="white";ctx.fillText(phase,667-width/2,671);
        if(preview){photos.push(screen.toDataURL("image/jpeg",0.92).split(",")[1]);continue;}
        const frame=new VideoFrame(screen,{timestamp:i*50000,duration:50000});
        encoder.encode(frame,{keyFrame:i%40===0});frame.close();
        if(encoder.encodeQueueSize>5)await encoder.flush();
      }
      info.returned=returned;info.completed=t.metrics.completed;
      if(preview)return {photos,info};
      await encoder.flush();encoder.close();
      if(problem||chunks.length!==frames)throw Error(problem??("encoded "+chunks.length));
      const data=await new Promise(resolve=>{
        const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(",")[1]);
        reader.readAsDataURL(new Blob(chunks));
      });
      return {info,data};
    },{project,preview});
    if(preview){
      for(const [i,pic] of photos.entries())await writeFile(out+"/"+key+"-"+i+".jpg",Buffer.from(pic,"base64"));
    }else{
      assert(info.completed&&info.returned);
      const ff=spawnSync("ffmpeg",["-v","error","-y","-r","20","-f","h264","-i","pipe:0","-c","copy",
        "-movflags","+faststart",out+"/"+key+".mp4"],{input:Buffer.from(data,"base64"),windowsHide:true});
      assert.equal(ff.status,0,String(ff.stderr));
      await writeFile(out+"/"+key+".json",JSON.stringify({...info,browser:browser.version()},null,2));
      await writeFile(out+"/"+key+".project.json",JSON.stringify(project,null,2));
    }
    console.log(key,info.completed,info.returned,info.phases);
    assert.deepEqual(errors,[]);
  }
}finally{await browser?.close();await app.close()}
