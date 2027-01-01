// Signed route codes preserve old projects (missing = +1). The input
// always faces local -X. Height denotes the lower conveyor surface.
export function liftPorts({length,width,height,liftHeight,liftMode=1}){
  const down=liftMode<0,mode=Math.abs(liftMode);
  const side=mode===3?1:mode===4?-1:0;
  return {down,side,same:mode===2,
    inlet:height+(down?liftHeight:0),outlet:height+(down?0:liftHeight),
    x:side?0:mode===2?-length/2:length/2,z:side*width/2,
    angle:side?side*Math.PI/2:mode===2?Math.PI:0};
}
export function liftOptions(asset){
  const shapes=asset==="studio.lsw"?["Z 型贯通","C 型同侧","L 型右出","L 型左出"]:["Z 型贯通","C 型同侧"];
  return [1,-1].flatMap(sign=>shapes.map((name,index)=>({
    value:sign*(index+1),label:(sign>0?"上升":"下降")+" · "+name
  })));
}

// SI planning geometry. One pitch separates consecutive trays on one drive.
// A flexible mat unfolds from below, rises flat, folds over the discharge
// sprocket and returns vertically. Travel is measured along the guide.
export function chainLayout({length, liftHeight:stroke,liftMode=1}) {
  const same=Math.abs(liftMode)===2;
  const radius=same?0.064:0.052, base=0.214;
  const half=Math.min(0.62,length*0.205);
  // Same-side case: the empty curtain rises past the discharge end,
  // then crosses overhead before descending clear of the loaded run.
  // Offset sprockets turn both ends of the hanging curtain together.
  // Trade crown height for the extra arc, straight lead and traverse,
  // preserving the project cycle, pitch and pickup schedule.
  const turnRadius=same?0.036:0,lead=same?0.09:0;
  const turnAllowance=2*lead+(Math.PI+2)*turnRadius;
  const roof=same?0.73-turnAllowance/2:0;
  const returnRun=same
    ? stroke+2*base+6*half+2*roof+turnAllowance+(3*Math.PI-2)*radius
    : stroke+2*base+2*half+(2*Math.PI-4)*radius;
  const loop=stroke+2*half+returnRun;
  const minimum=same?4*half+0.55+(Math.PI/2+2)*radius:2*half+0.55;
  const count=Math.max(1,Math.floor(loop/minimum)),pitch=loop/count;
  return {stroke,half,radius,base,roof,turnRadius,lead,returnRun,loop,count,pitch,same,down:liftMode<0,
    capacity:Math.ceil((stroke+length)/pitch),slats:Math.ceil(2*half/0.048)};
}

// Short C machines need space outside the second pair of reversing wheels.
// Keep invalid drafts editable with the planning model and flag the shortfall.
export function hasSectionSpace(params) {
  const c=chainLayout(params);
  if(!c.same)return true;
  const pitch=c.pitch/(2*Math.round(c.pitch/.038));
  return params.length/2 >= c.half+28*pitch/Math.PI+.043+.027;
}

// Transfer rollers stop before the empty curtain. Use the actual first
// roller centre for the box support check, including the rounded row count.
export function transferApron({length},{half,radius,turnRadius},upper){
  const edge=radius+0.015+(upper?2*turnRadius:0);
  const span=length/2-half-edge;
  const rows=Math.max(1,Math.floor(span/0.066));
  return {span,rows,gap:edge+span/(2*rows)};
}

// C layout. Roll the leading edge down first. Once the last pin has
// cleared the nose, pull the vertical curtain by the opposite end.
// The crown traverse is inferred, not a manufacturer chain diagram.
function sameSidePose({stroke:h,half:d,radius:r,base:b,roof,turnRadius:q,lead,loop},s,dx){
  s=((s+d+dx)%loop+loop)%loop-d-dx;
  if(s<=h+d+dx)
    return {x:dx+Math.min(s,0)-Math.max(s-h,0),y:Math.max(0,Math.min(h,s)),angle:0};
  const arc=r*Math.PI/2;
  let u=s-h-d-dx;
  if(u<arc)return {x:-d-r*Math.sin(u/r),y:h-r+r*Math.cos(u/r),angle:u/r};
  const t=s-h-2*d-arc-lead;
  const y=h-r-lead+dx-d;
  if(t<0)return {x:-d-r,y:y-t,angle:Math.PI/2};
  if(t<Math.PI*q){
    const a=t/q;
    return {x:-d-r-q+q*Math.cos(a),y:y-q*Math.sin(a),angle:Math.PI/2};
  }
  const left=-d-2*q;
  u=t-Math.PI*q+dx-d-lead;
  if(u<roof+r)return {x:left-r,y:h-r+u,angle:Math.PI/2};
  u-=roof+r;
  if(u<arc)return {x:left-r*Math.cos(u/r),y:h+roof+r*Math.sin(u/r),angle:Math.PI/2-u/r};
  u-=arc;
  if(u<d-left)return {x:left+u,y:h+roof+r,angle:0};
  u-=d-left;
  if(u<arc)return {x:d+r*Math.sin(u/r),y:h+roof+r*Math.cos(u/r),angle:-u/r};
  u-=arc;
  if(u<h+roof+b-r)return {x:d+r,y:h+roof-u,angle:-Math.PI/2};
  u-=h+roof+b-r;
  return bottomPose(u,d,r,b);
}

function bottomPose(u,d,r,b){
  const arc=Math.PI*r/2;
  if(u<arc)return {x:d+r*Math.cos(u/r),y:-b+r-r*Math.sin(u/r),angle:-Math.PI/2-u/r};
  u-=arc;
  if(u<2*d)return {x:d-u,y:-b,angle:-Math.PI};
  u-=2*d;
  if(u<arc)return {x:-d-r*Math.sin(u/r),y:-b+r-r*Math.cos(u/r),angle:-Math.PI-u/r};
  u-=arc;
  if(u<b-2*r)return {x:-d-r,y:-b+r+u,angle:Math.PI/2};
  u-=b-2*r;
  return {x:-d-r*Math.cos(u/r),y:-r+r*Math.sin(u/r),angle:Math.PI/2-u/r};
}

// A bar's offset in its mat is invariant. All bars on the rising run move
// together. At each bend the individual bars follow the guide in sequence.
export function slatPose(layout,travel,carrier,dx) {
  if(layout.same){
    const s=travel-carrier*layout.pitch;
    return sameSidePose(layout,layout.down?layout.stroke-s:s,dx);
  }
  if(layout.down){
    // Reverse the chain and reflect the two transfer aprons about local X=0.
    const pose=slatPose({...layout,down:false},layout.stroke-travel,-carrier,-dx);
    return {x:-pose.x,y:pose.y,angle:-pose.angle};
  }
  const {stroke:h,half:d,radius:r,base:b,returnRun,loop,pitch}=layout;
  let u=((travel-carrier*pitch+dx-h-d)%loop+loop)%loop;
  if(u>=returnRun){
    const s=u+h+d-dx-loop;
    return {x:dx+Math.min(s,0)+Math.max(s-h,0), y:Math.max(0,Math.min(h,s)),angle:0};
  }
  const arc=Math.PI*r/2;
  if(u<arc)return {x:d+r*Math.sin(u/r),y:h-r+r*Math.cos(u/r),angle:-u/r};
  u-=arc;
  if(u<h+b-2*r)return {x:d+r,y:h-r-u,angle:-Math.PI/2};
  u-=h+b-2*r;
  return bottomPose(u,d,r,b);
}

// Symmetric ramps at both ends of a reciprocating stroke. Peak velocity
// never exceeds the selected speed. The drive clock freezes on a fault.
export function shuttlePosition(stroke,speed,elapsed){
  const ramp=Math.min(0.42,stroke/speed);
  const duration=stroke/speed+ramp;
  if(elapsed>=duration)return stroke;
  if(elapsed<ramp)return speed*elapsed*elapsed/(2*ramp);
  if(elapsed>duration-ramp)return stroke-speed*(duration-elapsed)**2/(2*ramp);
  return speed*(elapsed-ramp/2);
}
