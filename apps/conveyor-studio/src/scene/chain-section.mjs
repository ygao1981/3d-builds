// Reusable inspection assembly. Coordinates are relative to the feed surface.
// Keep detailed link instances out of the normal multi-line overview.
import * as T from "three";
import {sectionDrive,bridgePoint,wheelAngle} from "../../shared/section-drive.mjs";
import {GeometryBatch,disposeGroupGeometry} from "./geometry.mjs";
import {drumGeometry} from "./roller.mjs";

const pi=Math.PI,sides=[-1,1];
const rod=(r,w,n=12)=>new T.CylinderGeometry(r,r,w,n).rotateX(pi/2);
function bore(shape,x,y,r){
  const hole=new T.Path();hole.absarc(x,y,r,0,2*pi,true);shape.holes.push(hole);
}
function mill(shape,thickness,bevel=.00036){
  return new T.ExtrudeGeometry(shape,{depth:thickness-2*bevel,bevelSize:bevel,bevelThickness:bevel,
    bevelSegments:1,curveSegments:5}).translate(0,0,bevel-thickness/2);
}
function strap(len,r,hole,depth){
  const s=new T.Shape();
  s.absarc(len/2,0,r,-pi/2,pi/2,false);
  s.quadraticCurveTo(0,r*.55,-len/2,r);
  s.absarc(-len/2,0,r,pi/2,pi*1.5,false);
  s.quadraticCurveTo(0,-r*.55,len/2,-r);
  for(const side of sides)bore(s,side*len/2,0,hole);
  return mill(s,depth,.00018);
}
// Reuse only bit-identical vertex tuples. Preserve all faces, bore edges,
// normals and texture seams in the original order (including bevels).
function indexedPlate(source){
  const ids=new Map(),order=[],indices=[];
  const fields=Object.entries(source.attributes);
  const bits=fields.map(([,a])=>({data:new Uint32Array(a.array.buffer,a.array.byteOffset,a.array.length),size:a.itemSize}));
  for(let i=0;i<source.attributes.position.count;i++){
    const key=bits.map(({data,size})=>data.subarray(i*size,(i+1)*size).join(",")).join("/");
    if(!ids.has(key)){ids.set(key,order.length);order.push(i);}
    indices.push(ids.get(key));
  }
  const output=new T.BufferGeometry();
  for(const [field,a] of fields){
    const data=new T.Float32BufferAttribute(new Float32Array(order.length*a.itemSize),a.itemSize);
    order.forEach((src,dst)=>data.copyAt(dst,a,src));
    output.setAttribute(field,data);
  }
  output.setIndex(indices);
  source.dispose();
  return output;
}

// These opaque links use one material and no per-instance colours. Pack
// visible instances first. A mirror sees a different frustum and draws the
// full set. Never discard transforms or change the underlying drive.
function linkVisibility(mesh,radius){
  const total=mesh.count,sphere=new T.Sphere(new T.Vector3(),radius);
  let main=null,visible=total;
  mesh.onBeforeRender=(_renderer,_scene,camera)=>{mesh.count=camera===main?visible:total;};
  mesh.onAfterRender=()=>{mesh.count=total;};
  return (camera,frustum)=>{
    main=camera;
    if(!camera)return;
    const data=mesh.instanceMatrix.array;
    let start=0,end=total;
    while(start<end){
      const i=start*16;
      sphere.center.fromArray(data,i+12);
      if(frustum.intersectsSphere(sphere)){start++;continue;}
      const j=--end*16;
      for(let k=0;k<16;k++){
        const x=data[i+k];data[i+k]=data[j+k];data[j+k]=x;
      }
    }
    visible=start;
    if(visible<total)mesh.instanceMatrix.needsUpdate=true;
  };
}
function sprocket({R,teeth}){
  const s=new T.Shape(),step=2*pi/teeth;
  const vertex=(a,r,first=false)=>s[first?"moveTo":"lineTo"](Math.cos(a)*r,Math.sin(a)*r);
  for(let i=0;i<teeth;i++){
    const a=i*step;
    vertex(a-.5*step,R+.0036,!i);
    vertex(a-.436*step,R+.0036);
    for(let j=0;j<=10;j++){
      const u=(j/10-.5)*pi;
      vertex(a+Math.atan2(.0052*Math.sin(u),R-.0052*Math.cos(u)),
        Math.hypot(.0052*Math.sin(u),R-.0052*Math.cos(u)));
    }
    vertex(a+.436*step,R+.0036);
  }
  s.closePath();bore(s,0,0,.0102);
  for(let i=0;i<6;i++)bore(s,R*.578*Math.cos(i*pi/3),R*.578*Math.sin(i*pi/3),R*.123);
  return mill(s,.006,.0003);
}
function shoe(w){
  // Open 90 degree guide under the A rollers. A second solid wheel here
  // would occupy the swept volume of B's slot as it passes through this plane.
  const s=new T.Shape();
  s.absarc(0,0,w.R-.005,pi/2,pi,false);
  s.absarc(0,0,w.R-.010,pi,pi/2,true);s.closePath();
  return mill(s,.0064);
}
// Every point on the crown has to stay below the horizontal tangent
// while a board peels away. The shortest loaded bend governs the radius.
function crownedProfile(a,span,r,strip=false){
  const s=new T.Shape(),top=strip?.010:.009;
  const bottom=strip?.0084:-.006,foot=strip?a:a*.60;
  s.moveTo(-foot,bottom);s.lineTo(foot,bottom);
  for(let i=0;i<=10;i++){
    const x=a*(1-i/5);
    s.lineTo(x,Math.sqrt((r+top)**2-x*x)-r);
  }
  s.closePath();
  if(!strip)bore(s,0,0,.0035);
  return new T.ExtrudeGeometry(s,{depth:span,bevelEnabled:false,curveSegments:6}).translate(0,0,-span/2);
}
export function createChainSection(params,{installed=false}={}){
  const drive=sectionDrive(params),{A,B,inner,outer,reach,p,links,count,half:d,r,q,b,roof,stroke:h,same}=drive;
  const W=params.width/2,n=links*count,L=drive.slats.length;
  const root=new T.Group();root.name="LS-L-section";
  const metal=(color,metalness=.58,roughness=.29)=>new T.MeshStandardMaterial({color,metalness,roughness});
  const m={steel:metal(0xa9bdcb),bright:metal(0xe3edf1,.63),gun:metal(0x3a4957),dark:metal(0x172d40),
    A:metal(0x00bacd,.38),B:metal(0xff7744,.35),gold:metal(0xffb12c,.32),
    glass:new T.MeshPhysicalMaterial({color:0x81c9ec,transparent:true,opacity:.062,depthWrite:false,side:T.DoubleSide}),
    frame:metal(0x70a3bc),tire:metal(0x354452,.12)};
  m.frame.transparent=true;m.frame.opacity=.21;m.frame.depthWrite=false;
  const objects=[];
  // At line scale the holes are covered by the pin heads. Keep each moving
  // plate, but omit the bore and bevel passes until the user zooms in.
  const platesLOD=[],pack=[];
  const view=new T.Matrix4(),datum=new T.Matrix4().makeTranslation(0,-.01,0),frustum=new T.Frustum();
  if(installed){
    const profile=new T.Shape();
    const w=p/2;
    profile.moveTo(-w-.0055,0);
    for(const [x,y] of [[-w,.0059],[w,.0059],[w+.0055,0],[w,-.0059],[-w,-.0059]])profile.lineTo(x,y);
    profile.closePath();
    const simple=new T.ExtrudeGeometry(profile,{depth:.0018,bevelEnabled:false}).translate(0,0,-.0009);
    platesLOD.push({simple});
  }
  function instances(name,geometry,material,amount){
    const part=new T.InstancedMesh(geometry,m[material],amount);
    part.name=name;
    // Individual poses move outside their initial bounds. Cull only if the
    // entire transfer and return envelope is outside the active camera.
    if(installed){
      const low=-b-.16,high=h+roof+.22;
      const halfX=Math.max(params.length/2,drive.rear+2*q+.12);
      part.boundingSphere=new T.Sphere(new T.Vector3(0,(low+high)/2,0),
        Math.hypot(halfX,(high-low)/2,outer+.1));
    }else part.frustumCulled=false;
    part.instanceMatrix.setUsage(T.DynamicDrawUsage);
    root.add(part);objects.push(part);return part;
  }
  const mat=new T.Matrix4(),scale=new T.Vector3();
  function place(mesh,i,x,y,z,angle=0,sx=1){
    mesh.setMatrixAt(i,mat.makeRotationZ(angle).scale(scale.set(sx,1,1)).setPosition(x,y,z));
  }
  function join(mesh,i,a,b,z,len){
    const dx=b.x-a.x,dy=b.y-a.y;
    place(mesh,i,(a.x+b.x)/2,(a.y+b.y)/2,z,Math.atan2(dy,dx),Math.hypot(dx,dy)/len);
  }
  const fixed=new GeometryBatch(),bearings=new GeometryBatch(),wheels=[],rows=[];
  const centres=new Set();
  for(const [key,path,z] of [["A",A,inner],["B",B,outer]]){
    const link=strap(p,.0059,.00295,.0018);
    const plates=instances(key+"-plates",installed?indexedPlate(link):link,key,4*n);
    if(installed)platesLOD.push({plates,full:plates.geometry});
    const rollers=instances(key+"-bushes",rod(.00445,.008), "gun",2*n);
    const studs=instances(key+"-studs",rod(.00265,.018,8),"bright",2*n);
    if(installed)pack.push(linkVisibility(plates,p/2+.009),linkVisibility(rollers,.008),linkVisibility(studs,.011));
    for(const w of path.hardware){
      const guide=same&&key==="A"&&w.name==="nose";
      for(const sign of sides){
        const plane=sign*z;
        if(guide){
          fixed.add("bright",shoe(w),[w.cx,w.cy,plane]);continue;
        }
        // Independent stub bearings. A shared centre has one housing.
        const centre=[w.cx.toFixed(5),w.cy.toFixed(5),sign].join("/");
        const shared=key==="A"&&B.hardware.some(o=>Math.hypot(o.cx-w.cx,o.cy-w.cy)<1e-6);
        const stop=shared?outer-.0105:outer+.051;
        bearings.cylinder("gun",w.cx,w.cy,sign*(z+.0145+stop)/2,.0056,stop-z-.0145,0,16);
        if(!centres.has(centre)){
          centres.add(centre);
          const mount=sign*(outer+.054);
          bearings.cylinder("dark",w.cx,w.cy,mount,.022,.008,0,8);
          bearings.cylinder("steel",w.cx,w.cy,mount+sign*.005,.014,.004,0,24);
          bearings.cylinder("gun",w.cx,w.cy,mount+sign*.008,.008,.004,0,6);
          for(let j=0;j<4;j++){
            const angle=j*pi/2;
            bearings.cylinder("steel",w.cx+.017*Math.cos(angle),w.cy+.017*Math.sin(angle),mount+sign*.005,.0024,.004,0,6);
          }
        }
        const body=new GeometryBatch();
        body.add("steel",sprocket(w));
        body.cylinder("gun",0,0,0,.0096,.021,0,24);
        body.cylinder(key,0,0,sign*.011,.0099,.002,0,24);
        body.cylinder("bright",0,0,sign*.013,.006,.003,0,6);
        body.box(key,0,w.R*.78,sign*.0033,.003,.007,.0005);
        const g=body.finish(m);g.name=key+"-"+w.name;
        g.position.set(w.cx,w.cy,plane);root.add(g);wheels.push({w,g});
      }
    }
    rows.push({path,z,plates,rollers,studs});
  }
  const slatPitch=2*d/L;
  const slats=instances("deck",crownedProfile(slatPitch*.458,2*W-.01,r),"bright",L*count);
  const treads=instances("wear",crownedProfile(.0045,2*W-.016,r,true),"gun",L*count);
  const axles=instances("mat-pins",rod(.003,2*W+.023,10),"steel",L*count);
  const ties=instances("mat-links",strap(slatPitch,.006,.00345,.0025),"gun",2*(L+1)*count);
  const aPins=instances("A-clevis",rod(.004,.067),"A",2*count);
  const bPins=instances("B-clevis",rod(.004,.044),"B",2*count);
  const forks=instances("B-fork-cheeks",strap(reach,.007,.0043,.004),"B",4*count);
  const bridge=instances("B-fork-crosspin",rod(.004,.061),"bright",2*count);
  const caps=instances("B-collar",rod(.004,.032,12),"B",2*count);
  const stub=instances("retainers",rod(.006,.003,6),"bright",4*count);
  const drums=[];
  const head=same?h+roof+r+.09:h+.39,low=-b-.13;
  const boundary=params.length/2+(installed?0:1.62);
  for(const [y,sign,x0] of [[0,-1,drive.rear+drive.run+.043],
      [h,same?-1:1,(same?-drive.front:drive.rear)+.043]]){
    const span=boundary-x0;
    const rows=installed?Math.max(1,1+Math.floor((span-.031)/.069)):0;
    if(installed&&span<.027)throw RangeError("交接辊道长度不足");
    for(let j=0;installed?j<=rows-1:x0+j*.069<boundary;j++){
      const step=installed&&rows>1?(span-.031)/(rows-1):.069;
      drums.push([sign*(x0+j*step),y-.026,y?sign:1]);
    }
    for(const side of sides){
      const z=side*(W+.011),x=sign*(x0+span/2);
      fixed.box("dark",x,y-.059,z,span,.087,.018);
      fixed.box("steel",x,y-.018,z,span,.005,.019);
      for(const [u,v] of drums)if(v===y-.026)fixed.cylinder("steel",u,v,z,.007,.026,0,6);
      for(const foot of installed?[]:[x,sign*(params.length/2+1.46)]){
        fixed.box("frame",foot,(y-.09+low)/2,z,.052,y-.09-low,.052);
        fixed.box("gun",foot,low,z,.092,.025,.084);
      }
      fixed.box("gold",x,y-.093,z+side*.014,.11,.013,.008);
    }
  }
  const rolls=instances("drums",drumGeometry(W-.005,.026),"steel",drums.length);
  const posts=drive.rear+2*q+.088;
  for(const side of sides){
    const z=side*(outer+.066);
    for(const x of [-posts,posts]){
      fixed.box("frame",x,(head+low)/2,z,.044,head-low,.05);
      fixed.box("steel",x,low,z,.092,.032,.1);
    }
    fixed.box("glass",0,(head+low)/2,z,2*posts,head-low,.002);
    for(const y of [head,low,h-.136,-.14]){
      fixed.box("frame",0,y,z,posts*2,.047,.04);
      for(const x of [-posts,posts])fixed.cylinder("steel",x,y,z,.008,.055,0,6);
    }
  }
  const bearingGroup=bearings.finish(m);
  bearingGroup.name="bearing-blocks";
  root.add(fixed.finish(m),bearingGroup);
  const yellow=new T.Color(0xffba35),grey=new T.Color(0x91afc4);
  let last;
  function update(t,tracked){
    for(const {w,g} of wheels)g.rotation.z=wheelAngle(w,t);
    for(const {path,z,plates,rollers,studs} of rows){
      let a=path.at(t);
      for(let i=0;i<n;i++){
        const next=path.at(t+(i+1)*p),gap=i%2?.00755:.0053;
        for(let k=0;k<2;k++){
          const id=2*i+k,plane=sides[k]*z;
          place(rollers,id,a.x,a.y,plane);place(studs,id,a.x,a.y,plane);
          join(plates,2*id,a,next,plane-gap,p);join(plates,2*id+1,a,next,plane+gap,p);
        }
        a=next;
      }
    }
    for(let i=0;i<count;i++){
      const s=t-i*drive.pitch,a=A.at(s),b=B.at(s),j=bridgePoint(b,reach);
      const bars=drive.slats.map(route=>drive.pose(route,s));
      bars.forEach(({x,y,a},l)=>{
        const idx=i*L+l;
        place(slats,idx,x,y-.01,0,a);
        place(axles,idx,x,y-.01,0,a);
        place(treads,idx,x,y-.01,0,a);
        if(last!==tracked)slats.setColorAt(idx,i===tracked?yellow:grey);
      });
      for(let k=0;k<2;k++){
        const sign=sides[k],idx=i*2+k;
        const points=[b,...bars,a];
        for(let l=0;l<=L;l++){
          const u=points[l],v=points[l+1];
          join(ties,idx*(L+1)+l,u,v,sign*(W+.002+(l%2)*.003),slatPitch);
        }
        place(aPins,idx,a.x,a.y,sign*(W+.033));
        place(bPins,idx,b.x,b.y,sign*(W+.021));
        place(caps,idx,b.x,b.y,sign*(outer-.002));
        for(let f=0;f<2;f++)join(forks,idx*2+f,b,j,sign*(inner+(f?.028:-.026)),reach);
        place(bridge,idx,j.x,j.y,sign*(inner+.001));
        place(stub,idx*2,a.x,a.y,sign*(inner+.012));
        place(stub,idx*2+1,b.x,b.y,sign*(outer+.014));
      }
    }
    if(last!==tracked)slats.instanceColor.needsUpdate=true;
    last=tracked;
    drums.forEach(([x,y,dir],i)=>place(rolls,i,x,y,0,-dir*t/.026));
    for(const part of objects)part.instanceMatrix.needsUpdate=true;
  }
  // Local pin centre lies 10 mm below the carrying surface.
  for(const child of root.children)if(![slats,axles,treads,rolls].includes(child))child.position.y-=.01;
  update(0,0);
  const outerLayer=root.children.filter(part=>/^B-(plates|studs|bushes|exit|nose|reverse|lift|feed|base|crown|rear)/.test(part.name));
  function detail(close,camera){
    if(!installed)return;
    for(const {plates,full} of platesLOD.slice(1))plates.geometry=close?full:platesLOD[0].simple;
    if(camera){
      root.updateWorldMatrix(true,false);
      view.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(root.matrixWorld);
      // All three linked rows have the same local pin datum.
      view.multiply(datum);
      frustum.setFromProjectionMatrix(view);
    }
    for(const cull of pack)cull(camera,frustum);
  }
  return {root,drive,update,detail,cut(inside){
    for(const part of outerLayer)part.visible=!inside;
    bearingGroup.visible=!inside;
  },dispose(){
    detail(true);
    platesLOD[0]?.simple.dispose();
    disposeGroupGeometry(root);
    for(const material of Object.values(m))material.dispose();
  }};
}
