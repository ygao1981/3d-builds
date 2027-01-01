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
  if(Math.abs(liftMode)===2){
    // Parallel guided decks index between two transfer levels. The empty
    // return is on the rear side, separated from the loaded column.
    const half=Math.min(0.38,(length-0.12)/6), radius=half+0.034;
    const dwell=length/2,loop=2*(stroke+dwell+Math.PI*radius);
    const count=Math.max(1,Math.floor(loop/(dwell+Math.PI*radius+0.42)));
    const pitch=loop/count;
    return {same:true,down:liftMode<0,stroke,half,radius,dwell,loop,count,pitch,
      capacity:Math.ceil((stroke+length)/pitch),slats:Math.ceil(2*half/0.068)};
  }
  const radius=0.052, base=0.214;
  const half=Math.min(0.62,length*0.205);
  const returnRun=stroke+2*base+2*half+(2*Math.PI-4)*radius;
  const loop=stroke+2*half+returnRun;
  // Reserve a 450 mm cargo envelope plus clearance between moving mats.
  const count=Math.floor(loop/(2*half+0.55));
  const pitch=loop/count;
  return {stroke,half,radius,base,returnRun,loop,count,pitch,...(liftMode<0?{down:true}:{}),
    capacity:Math.ceil((stroke+length)/pitch),slats:Math.ceil(2*half/0.061)};
}

// C-type parallel carriers stay level on the rear return. During transfer
// the table is held at the landing while its powered rollers move the box.
// The common phase freezes all tables together on downstream inhibition.
export function tablePose(layout,travel,carrier){
  const {dwell,stroke,loop,pitch,radius:r,down}=layout;
  const phase=((travel-carrier*pitch)%loop+loop)%loop;
  const arc=Math.PI*r;
  let x=0,y=0;
  const u=phase-2*dwell-stroke;
  if(u<=0)y=Math.min(stroke,Math.max(0,phase-dwell));
  else if(u<arc){
    x=r*(1-Math.cos(u/r));
    y=stroke+r*Math.sin(u/r);
  }else if(u<arc+stroke){
    x=2*r;
    y=stroke+arc-u;
  }else{
    x=r*(1+Math.cos((u-arc-stroke)/r));
    y=-r*Math.sin((u-arc-stroke)/r);
  }
  const roll=Math.min(phase,dwell)-Math.min(dwell,Math.max(0,phase-dwell-stroke));
  return {x,y:down?stroke-y:y,roll};
}

// A bar's offset in its mat is invariant. All bars on the rising run move
// together. At each bend the individual bars follow the guide in sequence.
export function slatPose(layout,travel,carrier,dx) {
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
