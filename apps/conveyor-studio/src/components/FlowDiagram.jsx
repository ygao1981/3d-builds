import {useEffect,useRef} from "react";
import {pathFor} from "../../shared/project.mjs";
import {hasSectionSpace} from "../../shared/lift.mjs";
import {sectionDrive,installedPhase} from "../../shared/section-drive.mjs";

// Independent Canvas 2D projection. The WebGL scene is unmounted while
// this view is selected; machines and the clock stay in the parent.
function projection(project){
  const plan=new Map();
  const points=[];
  const projectPoint=({x,y,z})=>[x-.48*z,.18*x+.56*z-y];
  for(const n of project.nodes){
    const p=n.params;
    const lines=[pathFor(n)];
    if(n.type==="merge")lines.push(pathFor(n,"out","branch"));
    if(n.type==="diverter")lines.push(pathFor(n,"branch"));
    const paths=lines.map(line=>line.map(projectPoint));
    const down=p.liftMode<0,mirror=p.liftMode===-1;
    const local=({x,y})=>projectPoint({
      x:n.position.x+Math.cos(n.rotation)*(mirror?-x:x),
      y:n.position.y+p.height+y,
      z:n.position.z+Math.sin(n.rotation)*(mirror?-x:x)
    });
    let drive,rails;
    if(n.assetId==="studio.lsl"&&hasSectionSpace(p)){
      drive=sectionDrive({...p,liftMode:Math.abs(p.liftMode??1)});
      rails=[drive.A,drive.B].map(row=>Array.from({length:361},(_,i)=>local(row.at(i*drive.loop/360))));
      points.push(...rails.flat());
    }
    points.push(...paths.flat());
    plan.set(n.id,{n,paths,local,drive,rails,down});
  }
  const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
  const minX=Math.min(...xs,0),maxX=Math.max(...xs,0);
  const minY=Math.min(...ys,0),maxY=Math.max(...ys,0);
  return function draw(canvas,frame){
    const ctx=canvas.getContext("2d"),w=canvas.width,h=canvas.height;
    const zoom=Math.max(1,Math.min((w-36)/(maxX-minX+1.35),(h-76)/(maxY-minY+1.15)));
    ctx.resetTransform();ctx.fillStyle="#f0f5fa";ctx.fillRect(0,0,w,h);
    ctx.translate(w/2-(maxX+minX)*zoom/2,h/2+7-(minY+maxY)*zoom/2);
    ctx.scale(zoom,zoom);
    ctx.lineJoin="round";ctx.lineCap="round";
    function stroke(line,width,color){
      ctx.beginPath();ctx.moveTo(...line[0]);
      for(let i=1;i<line.length;i++)ctx.lineTo(...line[i]);
      ctx.lineWidth=Math.max(1/zoom,width);ctx.strokeStyle=color;ctx.stroke();
    }
    const states=new Map(frame?.nodes.map(s=>[s.id,s]));
    for(const [id,{paths,n,drive,local,rails,down}] of plan){
      const state=states.get(id),blocked=state?.blocked||state?.chainStopped;
      const color=blocked?"#ba471e":"#28557b";
      if(!drive){
        for(const path of paths){
          stroke(path,.235,color);
          stroke(path,.155,blocked?"#ffd2b2":"#c3d6e5");
          ctx.setLineDash([.025,.095]);stroke(path,.125,blocked?"#ed8158":"#7597ad");ctx.setLineDash([]);
        }
        continue;
      }
      for(const end of [0,1]){
        const path=paths[0],a=path[end?3:0],b=path[end?2:1];
        stroke([a,[(a[0]+b[0])/2,(a[1]+b[1])/2]],.115,color);
      }
      stroke(rails[0],.023,blocked?color:"#13859c");
      stroke(rails[1],.023,blocked?color:"#d67333");
      const phase=installedPhase(n.params,drive,state?.chainTravel??0);
      for(let i=0;i<drive.count;i++){
        const tracked=(down?(drive.count-i)%drive.count:i)===state?.trackedCarrier;
        const slats=drive.slats.map(row=>local(drive.pose(row,phase-drive.pitch*i)));
        stroke(slats,.055,blocked?color:tracked?"#efa710":"#345f84");
      }
    }
    for(const box of frame?.parcels??[]){
      const {drive,n,local}=plan.get(box.nodeId);
      const [x,y]=drive&&!box.atPort?
        local(drive.cargoAt(installedPhase(n.params,drive,box.distance))):projectPoint(box.position);
      const a=Math.max(5/zoom,project.simulation.parcelLength*.8),b=a*.68;
      ctx.beginPath();ctx.roundRect(x-a/2,y-b,a,b,.032);
      ctx.fillStyle=box.id==="parcel_1"?"#009eba":"#d49755";ctx.fill();
      ctx.strokeStyle="#ffffff";ctx.lineWidth=1/zoom;ctx.stroke();
      ctx.fillStyle="#fff9";ctx.fillRect(x-a*.29,y-b*.83,a*.58,b*.13);
    }
    canvas.dataset.simTime=String(frame?.time??0);
    canvas.dataset.parcelCount=String(frame?.parcels.length??0);
  };
}

export default function FlowDiagram({project,snapshot,motionFrame,running}){
  const ref=useRef(null),latest=useRef(null);
  latest.current=snapshot;
  useEffect(()=>{
    const canvas=ref.current,draw=projection(project);
    let handle,shown,dirty=true,last=-Infinity;
    const observer=new ResizeObserver(()=>{
      canvas.width=canvas.clientWidth;canvas.height=canvas.clientHeight;dirty=true;
    });
    observer.observe(canvas);
    function tick(now){
      const frame=(running&&motionFrame.current)||latest.current;
      if(dirty||(frame!==shown&&now-last>=15)){
        draw(canvas,frame);shown=frame;last=now;dirty=false;
      }
      handle=requestAnimationFrame(tick);
    }
    handle=requestAnimationFrame(tick);
    return ()=>{cancelAnimationFrame(handle);observer.disconnect();};
  },[project,motionFrame,running]);
  return <canvas ref={ref} data-testid="flow-diagram" aria-label="轻量运行图，橙红色表示停机或等待"
    style={{display:"block",width:"100%",height:"100%"}}/>;
}
