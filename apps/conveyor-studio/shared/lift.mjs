// SI planning geometry. One pitch separates consecutive trays on one drive.
// A flexible mat unfolds from below, rises flat, folds over the discharge
// sprocket and returns vertically. Travel is measured along the guide.
export function chainLayout({length, liftHeight:stroke}) {
  const radius=0.052, base=0.214;
  const half=Math.min(0.62,length*0.205);
  const returnRun=stroke+2*base+2*half+(2*Math.PI-4)*radius;
  const loop=stroke+2*half+returnRun;
  // Reserve a 450 mm cargo envelope plus clearance between moving mats.
  const count=Math.floor(loop/(2*half+0.55));
  const pitch=loop/count;
  return {stroke,half,radius,base,returnRun,loop,count,pitch,
    capacity:Math.ceil((stroke+length)/pitch),slats:Math.ceil(2*half/0.061)};
}

// A bar's offset in its mat is invariant. All bars on the rising run move
// together. At each bend the individual bars follow the guide in sequence.
export function slatPose(layout,travel,carrier,dx) {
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
