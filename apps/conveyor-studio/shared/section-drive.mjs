// Detailed pitch-line study for upward LS-L cutaways, in metres.
// The plate's front end A is on the inboard chain, trailing B on the outboard.
// Each chain has an even number of links per carrier. Wheel pitch circles use
// arc pitch: this is a planning motion, not a rigid multibody chain solver.
import {chainLayout} from "./lift.mjs";
const pi=Math.PI;
export function sectionDrive(params){
  if(![1,2].includes(params.liftMode))throw RangeError("上升剖面仅支持 Z 型和 C 型");
  const c=chainLayout(params),{half:d,stroke:h,same,loop,lead}=c;
  const links=2*Math.round(c.pitch/.038),p=c.pitch/links;
  const r=(same?16:10)*p/(2*pi),q=same?12*p/(2*pi):0;
  // Separate the opposed tooth tips at the B inlet S bend.
  const run=same?.046:.035;
  const b=same?c.base:(loop-2*run-2*h-4*d-(3*pi-4)*r)/2;
  const roof=same?(loop-2*run-2*h-8*d-2*b-2*lead-4*pi*r-(pi+2)*q)/2:0;
  if(b<2*r+.014||same&&roof<.32)throw RangeError("剖面导轮净空不足");
  const rear=d+2*r,front=-rear-2*q;
  const inner=params.width/2+.055,outer=inner+.046;
  const reach=.024;
  function guide(dx){
    const parts=[],wheels=[];
    let x=dx-r,y=0,a=0,s=0;
    function line(n){
      if(n< -1e-8)throw RangeError("轮间直段长度不足");
      if(n<1e-9)return;
      parts.push({x,y,a,s,n});
      x+=n*Math.cos(a);y+=n*Math.sin(a);s+=n;
    }
    function arc(name,turn,R=r){
      const sign=Math.sign(turn),delta=turn*pi/2,n=Math.abs(delta)*R;
      const cx=x-sign*R*Math.sin(a),cy=y+sign*R*Math.cos(a),angle=a-sign*pi/2;
      const part={name,s,n,cx,cy,R,angle,a,sign,teeth:Math.round(2*pi*R/p)};
      parts.push(part);wheels.push(part);
      x=cx+R*Math.cos(angle+delta);y=cy+R*Math.sin(angle+delta);
      a+=delta;s+=n;
    }
    arc("lift",1);line(h-2*r);
    const top=s;
    arc("exit",same?1:-1);
    const flat=s;
    line(same?d+dx:d-dx);
    arc("nose",same?1:-1);
    let turn,crown,drop;
    if(same){
      line(lead+d-dx);
      turn=s;
      arc("reverse",-2,q);
      line(h+roof-y);
      crown=s;
      arc("crown",-1);
      line(2*d+2*r+2*q);
      arc("rear",-1);
    }
    drop=s;
    line(y+b-r);
    const bottom=s;
    arc("baseR",-1);line(2*d+2*r+run);arc("baseL",-1);
    line(b-2*r);arc("feed",-1);line(d+dx+run);
    if(Math.abs(s-loop)+Math.abs(x-dx+r)+Math.abs(y)>1e-7)throw Error("开链 "+(s-loop));
    // A 180 degree wrap uses one wheel, not two coincident quarter wheels.
    const hardware=wheels.filter(w=>w.name!=="nose"||Math.abs(w.s-flat)>1e-8);
    function at(travel){
      const t=((travel%loop)+loop)%loop;
      const u=parts.find(v=>t<v.s+v.n)??parts.at(-1),l=t-u.s;
      if(!u.R)return {x:u.x+l*Math.cos(u.a),y:u.y+l*Math.sin(u.a),a:u.a};
      const theta=u.sign*l/u.R;
      return {x:u.cx+u.R*Math.cos(u.angle+theta),y:u.cy+u.R*Math.sin(u.angle+theta),a:u.a+theta};
    }
    return {at,parts,hardware,top,flat,turn,crown,drop,bottom};
  }
  const A=guide(d),B=guide(-d);
  const slats=Array.from({length:c.slats},(_,i)=>guide(2*d*(i+.5)/c.slats-d));
  // Tangent at the chain pin is different from the plate orientation on
  // the translating quarter turns and the simultaneous C reversal.
  function pose(route,t){
    t=((t%loop)+loop)%loop;
    const v=route.at(t);
    if(t<route.flat)v.a=0;
    else if(same&&t>=route.turn&&t<route.crown)v.a=pi/2;
    else if(same&&t>=route.flat&&t<route.turn)v.a+=pi;
    return v;
  }
  const center=guide(0);
  function cargoAt(s){
    if(s<0)return {x:s-r,y:0};
    if(s<=A.flat)return center.at(s);
    // Rejoin the straight conveyor datum after the rounded transition.
    const progress=s-A.flat;
    return {x:(same?-1:1)*(r+progress+(A.flat-h-2*r)*Math.min(1,progress/.64)),y:h};
  }
  return {...c,A,B,pose,cargoAt,slats,p,links,r,q,b,roof,inner,outer,reach,rear,front,run};
}
// Absolute chain and parcel travel share the lower landing datum.
export function installedPhase({liftMode,length,liftHeight},drive,t){
  return (liftMode<0?liftHeight+length/2-t:t-length/2)+drive.r;
}
export function bridgePoint(v,reach){
  return {x:v.x-reach*Math.sin(v.a),y:v.y+reach*Math.cos(v.a)};
}
export function wheelAngle(w,t){
  return w.angle+w.sign*(t-w.s)/w.R;
}
