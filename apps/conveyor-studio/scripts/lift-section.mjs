// Orthographic technical cutaway. SI coordinates, +Y up. The two colours
// trace projected attachment points, not the inner and outer chain plates.
import {slatPose} from "../shared/lift.mjs";
import {createSimulation} from "../shared/simulation.mjs";

const gold="#ffc45b",aqua="#48edef",coral="#ff8378",white="#ebf5fb",gray="#a1baca";
const pi=Math.PI;
export function section(canvas,project,cycle){
  const ctx=canvas.getContext("2d",{alpha:false});
  const {same,stroke:h,half:d,base:b,radius:r,turnRadius:q,lead,roof,loop,pitch,slats,count,rollerCenters}=cycle;
  const [,lift]=project.nodes,{height,speed,length}=lift.params;
  const sim=createSimulation(project);
  let state=sim.snapshot();
  while(!state.nodes[1].occupancy&&state.time<30)state=sim.step(.05);
  const tracked=state.parcels.find(p=>p.nodeId===lift.id).carrierId;
  const offset=state.nodes[1].chainTravel;
  const start=state.time-.5;
  sim.reset();state=sim.step(start);
  const frames=Math.ceil((loop+length/2+.55)/speed*20)+10;
  const nominal=loop/speed,arc=r*pi/2,fold=h+2*d+arc;
  const turn=fold+lead,up=turn+pi*q;
  const crown=up+lead+r+roof,back=crown+2*arc+2*d+2*q+2*d;
  // At the bottom A leads B by a full mat, including when crossing frame zero.
  const floor=loop-(4*d+3*arc+b-2*r);
  const phases=[
    [-Infinity,"底部展板","A 端从底部绕上来，板条依次铺平。","入口辊道把纸箱送到展开的托板上。"],
    [0,"水平提升","两端同步上行，托板保持水平。","货箱随板上升，空板在右侧下行。"],
    [h,"出料交接",same?"B 端先向左下卷，箱底转交出口辊道。":"A 端先向右下卷，箱底转交出口辊道。",
      same?"进出在同侧，出料时两端的先后互换。":"进出在异侧，A 端始终在前。"],
    ...(same?[
      [fold-.16,"错位折返","B 端在下，A 端在上，两端分别绕轮。","整帘先下后上，主链持续向前运行。"],
      [up+.13,"向上收帘","A 端领行，空帘沿出口内侧上行。","回升通道与下卷路径错开，避开出料辊。"],
      [crown,"越顶回程","A 端先绕过顶轮，板条逐根越顶。","空帘越过提升通道，转到右侧向下。"],
      [back,"背侧下行","A 端在下，空帘沿右侧下降。","回程与载货段分开，下一块板正在接力。"]
    ]:[[fold,"出口侧下行","A 端在下，B 端跟随，空帘直接下行。","本方案在出口侧回程，无需越顶。"]]),
    [floor,"底部回转","A 端先绕过底轮，空板从右向左走。","板条绕过左侧导轮，重新朝入口展开。"],
    [loop-2*d,"再次接货","金色托板已回到入口，A 端再次领行。","跟踪的是同一块托板，两端标记保持不变。"],
    [loop,"完成一圈","同一块托板再次托起下一件货物。","一圈约 "+nominal.toFixed(1)+" 秒，多块托板等距接力。"]
  ];
  const guides=[d,-d].map(dx=>{
    const path=new Path2D();
    for(let i=0;i<=2400;i++){
      const p=slatPose(cycle,loop*i/2400,0,dx);
      path.lineTo(p.x,p.y);
    }
    path.closePath();return path;
  });
  function rect(x,y,w,h,c){ctx.fillStyle=c;ctx.fillRect(x,y,w,h)}
  function ramp(x,y,w,h,...colors){
    const g=ctx.createLinearGradient(x,y,x+w,y+h);
    colors.forEach((c,i)=>g.addColorStop(i/(colors.length-1),c));return g;
  }
  function line(x,y,u,v,w,c){
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.lineWidth=w;ctx.strokeStyle=c;ctx.stroke();
  }
  function disk(x,y,r,c){
    ctx.beginPath();ctx.arc(x,y,r,0,2*pi);ctx.fillStyle=c;ctx.fill();
  }
  function label(t,x,y,size,c=white,bold=500,align="left"){
    ctx.font=bold+" "+size+"px 'Microsoft YaHei', sans-serif";ctx.fillStyle=c;
    ctx.textAlign=align;ctx.textBaseline="middle";ctx.fillText(t,x,y);
  }
  function wheel(x,y,R,spin,tint){
    ctx.save();ctx.translate(x,y);ctx.scale(R,R);ctx.rotate(spin);
    disk(0,0,.95,"#253c50");disk(0,0,.86,tint);disk(0,0,.75,"#334d62");
    for(let i=0;i<12;i++){
      ctx.rotate(pi/6);rect(-.082,.82,.164,.15,tint);
      if(i%2===0)disk(0,.54,.139,"#0c1a28");
    }
    disk(0,0,.34,"#9bb0bf");disk(0,0,.20,"#283549");rect(-.05,.22,.1,.47,white);ctx.restore();
  }
  function roller(x,y,t,sign,radius=.026){
    ctx.save();ctx.translate(x,y);ctx.scale(radius,radius);
    disk(0,0,1,ramp(0,1,0,-2,"#edf7ff","#738fa6","#375366"));disk(0,0,.71,"#243a4e");
    disk(0,0,.50,"#7990a2");disk(0,0,.19,"#c9d9df");
    ctx.rotate(-sign*t/radius+x*2);rect(-.07,.50,.14,.44,white);ctx.restore();
  }
  function box(item){
    const w=project.simulation.parcelLength,H=project.simulation.parcelWidth*.65;
    ctx.save();ctx.translate(item.position.x-lift.position.x-w/2,item.position.y-height);
    rect(0,0,w,H,ramp(0,0,0,H,"#a77242","#d39b5e","#e4b982"));
    rect(0,H-.009,w,.009,"#f0cd98");rect(w/2-.026,0,.052,H,"#f9d39799");
    rect(.03,.055,.123,.100,"#f6f1e4");
    for(let i=0;i<14;i++)rect(.041+.007*i,.068,.002+i%3*.001,.036,"#2e3442");
    rect(.042,.12,.067,.013,"#71818b");
    ctx.scale(1,-1);label(item.id.split("_").at(-1).padStart(2,"0"),w-.035,-.081,.065,"#493829",700,"right");ctx.restore();
  }
  const apron=same?-1:1,rail=d+r+.111,high=h+(same?roof+r+.15:.37);
  function machine(t,factor,tag){
    const steel=ramp(0,0,0,-.025,"#405b73","#aebfcb","#52697b");
    rect(-rail,-b-.09,rail*2,high+b+.09,"#2a4c642e");
    for(let x=-rail;x<rail;x+=.077)line(x,-b-.09,x,high,.002,"#89b9d422");
    for(let y=-b-.09;y<high;y+=.077)line(-rail,y,rail,y,.002,"#89b9d422");
    for(const side of [-1,1]){
      const x=rail*side;
      rect(x-.032,-b-.1,.064,high+b+.1,ramp(x-.032,0,.064,0,"#273d52","#688498","#193348","#476175"));
      rect(x-.075,-b-.115,.15,.025,"#8398a6");
      rect(side*d-.014,-r,.028,h+r,"#20394e");
    }
    for(const y of [-b-.063,-.126,h-.126,high-.047]){
      rect(-rail-.03,y-.028,rail*2+.06,.056,"#284559");
      rect(-rail-.03,y+.023,rail*2+.06,.004,"#738997");
      for(const x of [-rail,rail])disk(x,y,.011,"#a6bac4");
    }
    for(const [y,side] of [[0,-1],[h,apron]]){
      const stop=d+r+.015+(y?2*q:0);
      rect(side*stop,y-.088,side*(2.62-stop),.065,"#36556b");
      rect(side*stop,y-.087,side*(2.62-stop),.009,"#91acbb");
      for(let j=0;j<18;j++){
        const x=side*(1.045+j*.09);
        roller(x,y-.025,t,y?side:1,.025);
        disk(x,y-.066,.005,"#92aabf");
      }
    }
    for(const [x,y] of rollerCenters)roller(x,y-height,t,y<height?1:apron);
    const standard="#91aabd";
    wheel(-d,-r,r,-t/r,standard);wheel(apron*d,h-r,r,-apron*t/r,standard);
    for(const x of [-d,d])wheel(x,-b+r,r,-t/r,standard);
    if(same){
      wheel(-d-2*q,h+roof,r,-t/r,standard);wheel(d,h+roof,r,-t/r,standard);
      wheel(-d-r-q,h-r-lead,q,-t/q,aqua);
      wheel(-d-r-q,h-r-lead-2*d,q,-t/q,coral);
    }
    ctx.save();ctx.globalAlpha=.67;
    for(const [j,color] of [aqua,coral].entries()){
      ctx.strokeStyle=color;ctx.lineWidth=j?.006:.011;
      ctx.setLineDash([.022,.024]);ctx.lineDashOffset=-t-j*.023;ctx.stroke(guides[j]);
    }
    ctx.restore();
    const step=2*d/slats;
    for(let id=0;id<count;id++){
      const active=id===tracked;
      const material=active?gold:"#b7cfdf";
      const s=t-length/2;
      let prev;
      const poses=[];
      for(let j=0;j<slats;j++){
        const p=slatPose(cycle,s,id,(j+.5)*step-d);
        poses.push(p);
        if(prev)line(prev.x,prev.y,p.x,p.y,.012,active?"#9b661f":"#5b768e");
        prev=p;
      }
      for(const {x,y,angle} of poses){
        ctx.save();ctx.translate(x,y);ctx.rotate(angle);
        const w=step*.46;
        ctx.beginPath();ctx.moveTo(-w,0);ctx.lineTo(w,0);ctx.lineTo(w*.65,-.026);ctx.lineTo(-w*.65,-.026);
        ctx.closePath();ctx.fillStyle=active?"#c28530":steel;ctx.fill();
        rect(-w,-.009,w*2,.009,material);
        disk(0,-.015,.007,"#192e3f");disk(0,-.015,.0035,material);ctx.restore();
      }
    }
    for(const item of state.parcels)box(item);
    for(const [j,point] of tag.entries()){
      const c=j?coral:aqua;
      const size=factor>300?15:13;
      ctx.save();ctx.translate(point.x,point.y);ctx.scale(1/factor,-1/factor);
      if(factor>300){
        const delta=j?-51:51;
        line(0,0,delta,0,2,c);disk(0,0,7,"#0a1624");disk(0,0,5,c);ctx.translate(delta,0);
      }
      disk(0,0,size+3,"#091322");disk(0,0,size,c);
      label(j?"B":"A",0,1,size*1.31,"#051a2a",800,"center");ctx.restore();
    }
  }
  const phasesSeen=[];
  function draw(i){
    if(i)state=sim.step(.05);
    const t=state.nodes[1].chainTravel,s=t-offset-length/2;
    const tag=[d,-d].map(x=>slatPose(cycle,t-length/2,tracked,x));
    const phase=phases.findLastIndex(([at])=>at<=s+1e-8);
    const [,title,one,two]=phases[phase];
    const changed=phasesSeen.at(-1)?.title!==title;
    if(changed)phasesSeen.push({title,time:i/20});
    const cx=same?614:539,Y=876,K=219;
    const mx=(tag[0].x+tag[1].x)/2,my=(tag[0].y+tag[1].y)/2;
    rect(0,0,1920,1080,"#091520");
    rect(0,0,1080,1080,ramp(0,0,1020,940,"#132738","#0c1b29","#132939"));
    for(let x=18;x<1080;x+=34)line(x,122,x,985,1,"#badcfe0b");
    for(let y=140;y<985;y+=34)line(0,y,1080,y,1,"#badcfe0b");
    function view(x,y,w,H,X,Y,K){
      ctx.save();ctx.beginPath();ctx.rect(x,y,w,H);ctx.clip();
      ctx.translate(X,Y);ctx.scale(K,-K);machine(t,K,tag);ctx.restore();
    }
    view(18,122,1044,861,cx,Y,K);
    rect(54,47,7,45,gold);label((same?"C 型   同侧进出":"Z 型   异侧进出")+"    /    连续式提升机",83,71,38,white,700);
    label("透明侧剖",1022,73,24,gray,500,"right");
    line(54,120,1024,120,1,"#395367");
    label("进料   ⟶",cx-300,Y+69,27,aqua,700,"center");
    label(same?"⟵   出料":"出料   ⟶",cx+apron*300,Y-h*K+70,27,aqua,700,"center");
    const dimX=same?962:223;
    line(dimX,Y-h*K+110,dimX,Y-114,2,"#6e8ca1");
    for(const z of [Y-h*K+110,Y-114])line(dimX-9,z,dimX+9,z,2,gray);
    rect(dimX-70,Y-h*K/2-30,140,60,"#102232");label("行程 2.4 m",dimX,Y-h*K/2,22,gray,500,"center");
    const dirX=cx+191;
    label("空板",dirX,Y-h*K/2-23,22,gray,500,"center");
    label("↓",dirX,Y-h*K/2+26,37,gray,400,"center");
    if(same){
      label("越顶   ⟶",cx-386,Y-(h+roof)*K,22,gray,500,"center");
      label("↑   收帘",cx-374,Y-(h-.85)*K,22,gray,500,"center");
    }
    const zoom=455;
    const follow=my+Math.max(0,.124-.16*Math.abs(tag[0].y-tag[1].y));
    const W=740,H=514,left=1130,top=135;
    const focusX=cx+mx*K,focusY=Y-follow*K;
    ctx.strokeStyle="#f9c261a0";ctx.lineWidth=2;
    const ww=W*K/zoom,hh=H*K/zoom;
    for(const x of [-1,1])for(const y of [-1,1]){
      const u=focusX+x*ww/2,v=focusY+y*hh/2;
      line(u,v,u-15*x,v,2,gold);line(u,v,u,v-15*y,2,gold);
    }
    label("同步近景",left,73,30,white,650);
    label("1×  正常速度     /     0.32 m/s",1870,73,24,aqua,600,"right");
    rect(left-1,top-1,W+2,H+2,"#3c586c");rect(left,top,W,H,"#102536");
    view(left,top,W,H,left+W/2-mx*zoom,top+H/2+follow*zoom,zoom);
    label(String(phase+1).padStart(2,"0"),left,718,36,gold,700);
    label(title,left+76,718,38,white,700);
    label((i/20).toFixed(2)+" s",1870,718,24,gray,500,"right");
    label(one,left,792,26,white);label(two,left,842,26,gray);
    line(left,912,1870,912,5,"#254055");line(left,912,left+W*i/(frames-1),912,5,gold);
    disk(left+W*i/(frames-1),912,7,gold);
    label("虚线跟踪两端连接点，侧视下部分轨迹重合。",left,967,22,gray);
    label("绕链按公开资料重建，轮位和尺寸为示意。",left,1014,22,gray);
    line(54,983,1024,983,1,"#385364");
    for(const [k,x,c] of [["A",78,aqua],["B",340,coral]]){
      disk(x,1027,16,c);label(k,x,1028,20,"#091520",800,"center");
      label(k==="A"?"入料前端":"入料后端",x+31,1028,23,white);
    }
    for(let i=0;i<4;i++)rect(592+i*14,1021,12,11,gold);
    label("跟踪托板",663,1028,23,white);
    label("共 "+count+" 块",1021,1028,22,gray,500,"right");
    return changed;
  }
  return {draw,frames,phasesSeen,nominal,tracked,finish(){
    if(!state.parcels.some(p=>p.nodeId===lift.id&&p.carrierId===tracked&&p.id!=="parcel_1"))
      throw Error("No second load on the original mat");
    return state.metrics.completed;
  }};
}
