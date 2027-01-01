import * as T from "three";
import {RoomEnvironment} from "three/addons/environments/RoomEnvironment.js";
import {createSimulation} from "../shared/simulation.mjs";
import {createChainSection} from "../src/scene/chain-section.mjs";
import {ParcelLayer} from "../src/scene/engine.mjs";

export function section(canvas,project,_,preview){
  const renderer=new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});
  const ctx=canvas.getContext("2d",{alpha:false}),W=canvas.width,H=canvas.height,V=H-152;
  renderer.setSize(W,V);
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.01,18);
  const env=new RoomEnvironment(),pm=new T.PMREMGenerator(renderer),texture=pm.fromScene(env,.04);
  scene.environment=texture.texture;scene.environmentIntensity=.64;
  const light=new T.DirectionalLight(0xfff6e8,1.55);light.position.set(-3,6,4);scene.add(light);
  const fill=new T.DirectionalLight(0xceefff,1.15);fill.position.set(3,1,-2);scene.add(fill);
  const lift=project.nodes[1],params=lift.params,unit=createChainSection(params),boxes=new ParcelLayer(scene);
  scene.add(unit.root);
  const {A,B,same,r,stroke:h,loop,half:d,pitch}=unit.drive;
  const sim=createSimulation(project);
  let snap=sim.step(12),start=snap.events.find(e=>e.nodeId===lift.id&&e.type==="transferred").time-.5;
  sim.reset();snap=sim.step(start+.5);
  const tracked=snap.nodes[1].trackedCarrier;
  const source=[];
  sim.reset();snap=sim.step(start);
  for(let i=0;i<Math.ceil((loop+1.65)/.016)+10;i++){
    if(i)snap=sim.step(.05);
    source.push(snap);
  }
  const phase=i=>source[i].nodes[1].chainTravel-params.length/2+r;
  const seek=t=>source.findIndex((_,i)=>phase(i)-tracked*pitch>=t);
  const clips=[
    [0,"入口展板","从底部绕上来，逐片接住纸箱。"],
    [seek(.12),"两端同步提升","青色内链牵引 A 端，橙色外链牵引 B 端。"],
    [seek(1.15),"连接件随行","槽形件跨过内链，两侧同步牵引。"],
    [seek(A.top-.37),"出口交接",same?"同侧出料，B 端先绕向下方。":"异侧出料，A 端先绕向下方。"],
    ...(same?[
      [seek(A.turn-.45),"双轮折返","上轮引导 A，下轮引导 B。两端同时绕过半圆。"],
      [seek(A.turn+.41),"上行越顶","空帘上行，A 端率先转入顶部。"],
      [seek(A.crown+.63),"顶部回转","板条逐片过顶，转入背侧下降通道。"]
    ]:[[seek(B.drop-.36),"出口下卷","货箱移上辊道，空帘直接沿出口侧下降。"]]),
    [seek(B.drop+.08),"空板回程","空板竖直下行，另一块托板继续送货。"],
    [seek(A.bottom-.24),"绕底回转","A 端绕过底轮，向入口移动。"],
    [seek(loop-.78),"再次接货","同一块金色托板再次展开，接住下一件货物。"]
  ];
  const timeline=source.map((_,i)=>({i,shot:clips.findLastIndex(c=>i>=c[0])}));
  const extra=same?[
    [A.turn,"上轮 · 内链","剖去外链，可见 A 端沿内链绕上轮。"],
    [A.turn,"下轮 · 外链","橙色 B 端绕下轮，连接件从内链外侧跨过。"],
    [B.top+.15,"俯视 · 出口","B 端过出口时，观察跨接件、内链和导轨。"],
    [A.turn+Math.PI*unit.drive.q/2,"同步折返","左侧剖去外链看上轮，右侧保留两组链看下轮。"]
  ]:[[A.top+.14,"出口 · 内链","剖去外链，观察 A 端绕轮下卷。"],
     [B.drop-.06,"出口 · 外链","B 端沿外链转向，跨接件绕过内链。"]];
  for(const [t,...words] of extra){
    const shot=clips.length;
    clips.push([seek(t),...words]);
    for(let i=seek(t)-32;i<=seek(t)+32;i++)timeline.push({i,shot,replay:true});
  }
  const pairs=[["A","#58eeee",unit.drive.inner+.012],["B","#ff9260",unit.drive.outer+.014]];
  function mark(k,pt,sign,ox=0,width=W){
    const [name,color,z]=pairs[k];
    const p=new T.Vector3(pt.x,pt.y-.01,z*sign).project(camera);
    const u=ox+(1+p.x)*width/2,v=72+(1-p.y)*V/2;
    const ex=u+(k?-66:66),ey=v-51;
    if(ex<ox+24||ex>ox+width-24||ey<96||ey>H-105)return;
    ctx.strokeStyle=color;ctx.lineWidth=2;
    ctx.beginPath();ctx.moveTo(u,v);ctx.lineTo(ex,ey);ctx.stroke();
    for(const [x,y,r] of [[u,v,5],[ex,ey,19]]){
      ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);ctx.fillStyle="#071823";ctx.fill();ctx.stroke();
    }
    text(name,ex-8,ey+1,23,color,800);
  }
  const phasesSeen=[],frames=timeline.length;
  const bg=ctx.createLinearGradient(0,0,W,H);bg.addColorStop(0,"#132b40");bg.addColorStop(.54,"#233f54");bg.addColorStop(1,"#0c1a29");
  function text(s,x,y,size,col="#eff8ff",weight=500){
    ctx.fillStyle=col;ctx.font=weight+" "+size+"px Microsoft YaHei, sans-serif";ctx.textBaseline="middle";ctx.fillText(s,x,y);
  }
  function draw(index){
    const {i,shot,replay}=timeline[index],[mid,title,note]=clips[shot];
    const changed=phasesSeen.at(-1)?.title!==title;
    if(changed)phasesSeen.push({title,seconds:index/20});
    const sample=replay?Math.abs(i-mid)%16===0:changed||i===Math.floor((mid+(clips[shot+1]?.[0]??source.length))/2);
    if(preview&&!sample)return false;
    const t=phase(i),s=t-tracked*pitch,frame=source[i];
    unit.update(t,tracked);
    const parcels=frame.parcels.map(item=>{
      let x=item.position.x-lift.position.x,y=item.position.y-params.height;
      if(item.nodeId===lift.id){
        const u=item.distance-params.length/2+r;
        ({x,y}=unit.drive.cargoAt(u));
      }
      return {...item,position:{x,y,z:0}};
    });
    boxes.update({parcels},project);
    const a=A.at(s),b=B.at(s),mx=(a.x+b.x)/2,my=(a.y+b.y)/2;
    const shotMap={
      "入口展板":[-.25,.01,0,1.25,-.63,.43,1],
      "两端同步提升":[0,my+.12,0,1.66,.64,.25,1],
      "连接件随行":[b.x,b.y,.4,.43,-.62,.44,1],
      "出口交接":[(same?-1:1)*.23,h-.06,0,1.23,same?.61:-.61,.39,1],
      "双轮折返":[-.51,h-.56,.28,1.35,-.54,.2,1],
      "上行越顶":[mx,my,.07,1.39,-.74,.38,1],
      "顶部回转":[0,h+unit.drive.roof-.15,0,1.32,.68,.56,1],
      "出口下卷":[.38,h-.38,.09,1.27,.63,.24,1],
      "空板回程":[.22,my,0,1.87,.72,.28,-1],
      "绕底回转":[.08,-.03,0,1.1,.68,-.33,1],
      "再次接货":[-.26,.06,0,1.33,.57,.41,-1],
      "上轮 · 内链":[-.52,h-r-unit.drive.lead,.444,.313,-.36,.45,1],
      "下轮 · 外链":[-.532,h-r-unit.drive.lead-2*d,.46,.30,-.42,-.31,1],
      "俯视 · 出口":[-.46,h-.06,.464,.32,.35,1,.68],
      "出口 · 内链":[d+r,h-r,.44,.32,-.58,.44,1],
      "出口 · 外链":[d+r,h-r,.456,.29,.48,.61,1]
    };
    ctx.fillStyle=bg;ctx.fillRect(0,0,W,H);
    const split=title==="同步折返";
    for(let side=0;side<=(split?1:0);side++){
    const sub=split?(side?"下轮 · 外链":"上轮 · 内链"):title;
    const [x,y,z,F,dx,dy,dz]=shotMap[sub],target=new T.Vector3(x,y,z);
    camera.position.set(dx,dy,dz).normalize().multiplyScalar(5).add(target);
    camera.lookAt(target);
    camera.left=-F*W/(2*V);camera.right=-camera.left;camera.top=F/2;camera.bottom=-F/2;
    camera.updateProjectionMatrix();
    unit.cut(sub.endsWith("内链"));
    renderer.render(scene,camera);
    if(split){
      ctx.drawImage(renderer.domElement,W/4,0,W/2,V,side*W/2,72,W/2,V);
      mark(side,side?b:a,1,side*W/2,W/2);
    }else{
      ctx.drawImage(renderer.domElement,0,72);
      if(!replay||sub.endsWith("内链"))mark(0,a,Math.sign(dz));
      if(!sub.endsWith("内链"))mark(1,b,Math.sign(dz));
    }
    }
    if(split){ctx.fillStyle="#071823";ctx.fillRect(W/2-2,72,4,V);}
    ctx.fillStyle="#091826";ctx.fillRect(0,0,W,72);ctx.fillRect(0,H-80,W,80);
    text((same?"C 型   同侧":"Z 型   贯通")+"   /   连续式提升机",40,37,29,"#ffffff",700);
    text("A   内链",W-736,37,24,"#58eeee",700);text("B   外链",W-580,37,24,"#ff9260",700);
    text("跟踪托板",W-425,37,24,"#ffc451",700);text("1×     0.32 m/s",W-222,37,24);
    text(title,40,H-40,29,"#ffd17c",700);text(note,292,H-39,24);
    text(replay?"同速回放":"三维剖面",W-342,H-39,22,"#a8c2d3");text((index/20).toFixed(2)+" s",W-159,H-39,23);
    ctx.fillStyle="#fbb84f";ctx.fillRect(0,H-4,W*(index+1)/frames,4);
    return sample;
  }
  return {draw,frames,phasesSeen,nominal:loop/params.speed,tracked,finish(){
    const end=source.at(-1);
    if(!end.parcels.some(v=>v.nodeId===lift.id&&v.carrierId===tracked&&v.id!=="parcel_1"))throw Error("return");
    unit.dispose();boxes.dispose();texture.dispose();env.dispose();pm.dispose();renderer.dispose();
    return end.metrics.completed;
  }};
}
