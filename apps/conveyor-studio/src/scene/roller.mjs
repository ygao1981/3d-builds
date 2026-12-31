import * as THREE from "three";
import { GeometryBatch, arrowGeometry } from "./geometry.mjs";
import { rollerLayout } from "../../shared/assets.mjs";

// Planning dimensions in metres. The roller motor and planetary reduction
// sit inside the driven tube. Only the stationary cable end is exposed.
const halfPi = Math.PI / 2;
const sides = [-1,1];

export function rollerMaterials() {
  const finish = (color, metalness, roughness) =>
    new THREE.MeshStandardMaterial({color, metalness, roughness});
  const sleeve = finish("#adb6bf",0.84,0.3);
  // Angular seam and cross-grain on the manufactured tube. Identical texture
  // for all shafts, distinct phase per shaft, no external image requests.
  const w=128, h=512;
  const data=new Uint8Array(w*h*4);
  for (let j=0;j<h;j++) for(let i=0;i<w;i++) {
    const edge=Math.min(j,h-1-j);
    const grain=0.026*Math.sin(132.157*j+Math.cos(i*2*Math.PI/w))+0.014*Math.sin(13*i+25*j);
    const luminance=0.9+grain-0.33*Math.exp(-edge/24)-(i===6?0.14:0);
    const k=(j*w+i)*4;
    data[k]=data[k+1]=data[k+2]=Math.round(255*luminance);
    data[k+3]=255;
  }
  sleeve.map=new THREE.DataTexture(data,w,h);
  sleeve.map.magFilter=THREE.LinearFilter;
  sleeve.map.minFilter=THREE.LinearMipmapLinearFilter;
  sleeve.map.generateMipmaps=true;
  sleeve.map.needsUpdate=true;
  return {
    sleeve,
    porcelain: finish("#e5ebef",0.19,0.32),
    servo: finish("#0a82ad",0.4,0.27),
    anodized: finish("#b2beca",0.65,0.31),
    enamel: finish("#205a88",0.29,0.3),
    groove: finish("#263644",0.38,0.53),
    clamp: finish("#536371",0.52,0.37),
    amber: finish("#ff8b21",0.12,0.34),
    lens: new THREE.MeshStandardMaterial({color:"#126181",emissive:"#065d80"}),
  };
}

// Sweep the actual outline. Unlike a textured block the section remains
// readable on cut ends, in grazing light and when looking underneath.
export function section(points, length, axis) {
  const shape = new THREE.Shape(points.map(([x,y])=>new THREE.Vector2(x,y)));
  const geo = new THREE.ExtrudeGeometry(shape, {depth:length,bevelEnabled:false});
  geo.translate(0,0,-length/2);
  if (axis==="x") geo.rotateY(halfPi);
  if (axis==="y") geo.rotateX(-halfPi);
  return geo;
}

export function chamfer(w,h,r) {
  const x=w/2,y=h/2;
  return [[-x+r,-y],[x-r,-y],[x,-y+r],[x,y-r],[x-r,y],[-x+r,y],[-x,y-r],[-x,-y+r]];
}

export function column(batch,x,z,low,high) {
  // Four extruded T-slots with recessed dark webs.
  const profile=[];
  for(let i=0;i<4;i++) {
    for(const [a,b] of [[-23,25],[-5,25],[-5,21],[-9,21],[-9,17],[9,17],[9,21],[5,21],[5,25],[23,25]]) {
      const pair=[[a,b],[-b,a],[-a,-b],[b,-a]][i];
      profile.push(pair.map(v=>v*0.001));
    }
  }
  const y=(low+high)/2;
  batch.add("anodized", section(profile,high-low,"y"),[x,y,z]);
  for(const s of sides) {
    batch.box("groove",x,y,z+s*0.017,0.016,high-low,0.001);
    batch.box("groove",x+s*0.017,y,z,0.001,high-low,0.016);
  }
}

export function pedestal(batch,x,z,top,drop=0) {
  const stack=[[0,0.035],[0.006,0.04],[0.017,0.04],[0.021,0.035],[0.021,0]];
  const pad=new THREE.LatheGeometry(stack.map(([y,r])=>new THREE.Vector2(r,y)),20);
  batch.add("rubber",pad,[x,-drop,z]);
  batch.add("steel",new THREE.CylinderGeometry(0.009,0.009,0.05,12),[x,0.045-drop,z]);
  for(const y of [0.028,0.061])
    batch.add("clamp",new THREE.CylinderGeometry(0.017,0.017,0.012,6),[x,y-drop,z]);
  batch.add("groove",section(chamfer(0.055,0.055,0.005),0.009,"y"),[x,0.071-drop,z]);
  column(batch,x,z,0.075-drop,top-drop);
}

export function instances(group,geo,material,name,poses) {
  const mesh=new THREE.InstancedMesh(geo,material,poses.length);
  mesh.name=name;
  poses.forEach(([x,y,z],i)=>mesh.setMatrixAt(i,new THREE.Matrix4().makeTranslation(x,y,z)));
  mesh.castShadow=mesh.receiveShadow=true;
  mesh.computeBoundingBox();
  mesh.computeBoundingSphere();
  group.add(mesh);
  return mesh;
}

export function drumGeometry(span,r) {
  const profile=[[0,-span],[r*0.91,-span],[r,-span+0.002],[r,span-0.002],[r*0.91,span],[0,span]];
  const drum=new THREE.LatheGeometry(profile.map(p=>new THREE.Vector2(...p)),32);
  const uv=drum.attributes.uv;
  for(let i=0;i<uv.count;i++)
    uv.setY(i,0.5+drum.attributes.position.getY(i)/(2*span));
  drum.rotateX(halfPi);
  return drum;
}

// Short poly-V loops on alternating tracks connect successive pulleys.
function transmission(pitch,radius) {
  const r=radius*0.72;
  const path=new THREE.Shape();
  path.moveTo(0,-r);
  path.lineTo(pitch,-r);
  path.absarc(pitch,0,r,-halfPi,halfPi,false);
  path.lineTo(0,r);
  path.absarc(0,0,r,halfPi,3*halfPi,false);
  const hole=new THREE.Path();
  hole.moveTo(0,r-0.002);
  hole.lineTo(pitch,r-0.002);
  hole.absarc(pitch,0,r-0.002,halfPi,-halfPi,true);
  hole.lineTo(0,-r+0.002);
  hole.absarc(0,0,r-0.002,-halfPi,halfPi,true);
  path.holes.push(hole);
  return new THREE.ExtrudeGeometry(path,{depth:0.006,bevelEnabled:false,curveSegments:6});
}

function controls(batch,params,axle) {
  const {length,width,height:h}=params;
  const edge=width/2;
  const x=length/2-Math.min(0.31,length*0.26);
  const z=edge+0.047;
  for(const s of sides) {
    batch.add("clamp",section(chamfer(0.039,0.009,0.003),0.183,"y"),[x,h+0.031,s*(edge+0.039)]);
    batch.add("groove",section(chamfer(0.051,0.045,0.006),0.043,"z"),[x,h+0.108,s*(edge+0.026)]);
    batch.cylinder("lens",x,h+0.108,s*(edge+0.004),0.012,0.005,0,16);
    batch.cylinder("steel",x,h-0.04,s*(edge+0.045),0.006,0.005,0,6);
    batch.box("light",x,h+0.131,s*(edge+0.026),0.017,0.003,0.008);
  }
  // Sealed controller with ribs, status strip, cable glands and strain relief.
  const cx=-Math.min(0.28,length*0.12);
  batch.add("groove",section(chamfer(0.18,0.077,0.009),0.038,"z"),[cx,h-0.074,z+0.005]);
  batch.add("enamel",section(chamfer(0.158,0.059,0.005),0.006,"z"),[cx,h-0.074,z+0.026]);
  for(let i=0;i<8;i++) batch.box("clamp",cx-0.065+i*0.008,h-0.074,z+0.031,0.004,0.047,0.006);
  for(let i=0;i<4;i++) batch.box(i===3?"amber":"light",cx+0.025+0.012*i,h-0.062,z+0.03,0.006,0.004,0.002);
  const wire=(pts,key)=>{
    const curve=new THREE.CatmullRomCurve3(pts.map(p=>new THREE.Vector3(...p)));
    batch.add(key,new THREE.TubeGeometry(curve,24,0.0038,6,false));
  };
  for (const side of sides) for (const up of sides)
    batch.cylinder("steel",cx+0.083*side,h-0.074+up*0.029,z+0.025,0.0035,0.004,0,6);
  batch.box("groove",cx+0.044,h-0.082,z+0.03,0.052,0.014,0.002);
  for(const s of sides) batch.cylinder("clamp",cx+s*0.092,h-0.09,z,0.011,0.02,halfPi,8);
  wire([[cx+0.1,h-0.09,z],[cx+0.14,h-0.104,z+0.014],[x-0.042,h-0.075,z+0.015],[x,h-0.022,z+0.015],[x,h+0.089,z]],"rubber");
  wire([[cx-0.1,h-0.09,z],[cx-0.14,h-0.121,z+0.02],[axle,h-0.109,z+0.032],[axle,h-rollerLayout(params).radius,z+0.015],[axle,h-rollerLayout(params).radius,edge+0.034]],"amber");
}

// Distance LOD shares the roller schedule, frame, guide and foot stations.
// The dark motor terminal and receiver remain on the same side as full detail.
function compactAssembly(params,materials,supports,drop) {
  const {length,width,height:h}=params;
  const {count,pitch,radius}=rollerLayout(params);
  const b=new GeometryBatch();
  for (let i=0;i<count;i++)
    b.cylinder("steel",(i-(count-1)/2)*pitch,h-radius,0,radius,width,0,8);
  for(const side of sides){
    const z=side*(width/2+0.0175);
    b.box("enamel",0,h-0.064,z,length,0.122,0.035);
    b.box("anodized",0,h+0.052,z,length-0.012,0.043,0.019);
    for (const x of sides) b.box("clamp",x*(length/2-0.09),h+0.026,z,0.038,0.075,0.01);
    b.box("groove",length/2-Math.min(0.31,length*0.26),h+0.063,z,0.05,0.139,0.04);
  }
  for(let i=0;i<supports;i++){
    const x=(length-0.24)*(i/(supports-1)-0.5);
    b.box("anodized",x,h-0.143,0,0.068,0.036,width+(drop ? 0.354 : 0.058));
    for(const side of sides){
      const z=side*(width/2+(drop ? 0.145 : -0.001));
      b.box("anodized",x,(h-0.136-drop)/2,z,0.05,h-0.186+drop,0.05);
      b.box("rubber",x,0.0125-drop,z,0.074,0.025,0.074);
    }
  }
  b.box("groove",-Math.min(0.28,length*0.12),h-0.074,width/2+0.052,0.18,0.077,0.038);
  b.add("flow",arrowGeometry(0,h+0.012,0,0,Math.min(0.25,width*0.35)));
  return b.finish(materials);
}

export function createRollerAssembly(params,materials,compact=false,drop=0) {
  const {length,width,height:h}=params;
  const {count,pitch,radius}=rollerLayout(params);
  const b=new GeometryBatch();
  const ends=length/2,edge=width/2;
  const shaftY=h-radius;
  const span=edge-0.025;
  const supports=Math.max(2,1+Math.ceil((length-0.24)/1.6));
  if (compact) return compactAssembly(params,materials,supports,drop);
  const bolts=[];
  for(const s of sides) {
    // Folded channel with return lips. Section points are offsets from BF.
    const flange=[[0,0],[0,-119],[4,-123],[33,-123],[35,-121],[35,-108],
      [32,-108],[32,-120],[3,-120],[3,-3],[32,-3],[32,-15],[35,-15],[35,-2],[33,0]];
    b.add("enamel",section(flange.map(([u,v])=>[-s*u/1000,v/1000]),length,"x"),[0,h-0.002,s*edge]);
    b.add("clamp",section(chamfer(0.003,0.087,0.001),length-0.004,"x"),[0,h-0.063,s*(edge+0.031)]);
    for(const y of [-0.024,-0.1]) b.box("anodized",0,h+y,s*(edge+0.033),length-0.008,0.003,0.002);
    // Guide extrusion and sliding angle clamps.
    b.add("anodized",section(chamfer(0.019,0.043,0.003),length-0.012,"x"),[0,h+0.052,s*(edge+0.013)]);
    b.box("groove",0,h+0.052,s*(edge+0.023),length-0.016,0.007,0.002);
    b.box("groove",0,h+0.052,s*(edge+0.003),length-0.016,0.033,0.002);
    const clamps=1+Math.ceil((length-0.18)/0.72);
    for(let i=0;i<clamps;i++) {
      const x=(length-0.18)*(i/(clamps-1)-0.5);
      b.add("enamel",section([[0,-0.046],[0,0.076],[0.015,0.076],[0.015,0.067],[0.008,0.067],[0.008,-0.046]].map(([u,v])=>[s*u,v]),0.038,"x"),[x,h,s*(edge+0.035)]);
      bolts.push([x,h-0.031,s*(edge+0.039)],[x,h+0.052,s*(edge+0.039)]);
    }
  }
  // Outboard portal columns keep the entire lower lane clear, including
  // its photoeyes and controller. No transverse tie through the cargo path.
  const legEdge = edge + (drop ? 0.145 : -0.001);
  for(let i=0;i<supports;i++) {
    const x=(length-0.24)*(i/(supports-1)-0.5);
    const top=h+drop-0.125;
    b.add("anodized",section(chamfer(0.068,0.036,0.004),2*legEdge+0.06,"z"),[x,top-0.018-drop,0]);
    for(const s of sides) {
      const z=s*legEdge;
      pedestal(b,x,z,top-0.036,drop);
      // Brace the outside faces of raised portals. Never cross the box lane.
      if(drop && top>1.35 && i){
        const bay=(length-0.24)/(supports-1);
        const levels=Math.ceil(top/1.6);
        const stride=(top-0.42)/levels;
        const mid=x-bay/2, outer=z+s*0.042;
        for(let k=0;k<levels;k++){
          const y=0.165-drop+k*stride;
          b.add("anodized",section(chamfer(0.041,0.046,0.004),bay-0.05,"x"),[mid,y,z]);
          const sign=(i+k)%2?1:-1;
          const span=Math.hypot(bay,stride);
          b.add("clamp",section(chamfer(0.037,0.025,0.003),span,"x"),
            [mid,y+stride/2,outer],[0,0,sign*Math.atan2(stride,bay)]);
          for(const t of sides){
            const anchor=[mid+t*bay/2,y+(1+t*sign)*stride/2,outer];
            b.add("enamel",section(chamfer(0.08,0.093,0.01),0.008,"z"),anchor);
            for(const dy of [-0.027,0.027])bolts.push([anchor[0],anchor[1]+dy,outer+s*0.016]);
          }
        }
      }
      const depth=Math.min(0.12,top-0.078);
      const outline=[[-0.064,0],[0.064,0],[0.064,-0.03],[0.022,-depth],[-0.022,-depth],[-0.064,-0.03]];
      b.add("enamel",section(outline,0.006,"z"),[x,top-drop,s*(legEdge+0.029)]);
      const face=s*(legEdge+0.033);
      bolts.push([x-0.045,top-drop-0.017,face],[x+0.045,top-drop-0.017,face],[x,top-drop-depth+0.014,face]);
    }
    if(!drop && top>0.29) {
      const y=0.075+(top-0.075)*0.32;
      b.add("anodized",section(chamfer(0.04,0.04,0.003),width-0.052,"z"),[x,y,0]);
      for(const s of sides) b.box("groove",x+s*0.02,y,0,0.001,0.006,width-0.052);
    }
  }
  const axes=Array.from({length:count},(_,i)=>-ends+pitch*(i+0.5));
  const drive=axes[Math.max(0,Math.floor((ends-Math.min(0.28,length*0.12)-0.16)/pitch))];
  controls(b,params,drive);
  b.add("flow",arrowGeometry(0,h+0.012,0,0,Math.min(0.25,width*0.35)));
  const group=b.finish(materials);
  group.getObjectByName("steel").name="fasteners";
  const centers=axes.map(x=>[x,shaftY,0]);
  instances(group,drumGeometry(span,radius),materials.sleeve,"steel",centers);
  const axial=(r,len,n)=>new THREE.CylinderGeometry(r,r,len,n).rotateX(halfPi);
  const collars=axes.flatMap(x=>sides.map(s=>[x,shaftY,s*(span+0.011)]));
  instances(group,axial(radius*0.66,0.023,16),materials.groove,"pulley",collars);
  instances(group,axial(0.0055,0.036,8),materials.clamp,"axle",axes.flatMap(x=>sides.map(s=>[x,shaftY,s*(edge+0.015)])));
  instances(group,axial(0.010,0.003,16),materials.groove,"socket",axes.flatMap(x=>sides.map(s=>[x,shaftY,s*(edge+0.033)])));
  instances(group,axial(0.007,0.009,6),materials.steel,"pin",axes.flatMap(x=>sides.map(s=>[x,shaftY,s*(edge+0.034)])));
  instances(group,axial(0.006,0.008,6),materials.steel,"bolt",bolts);
  instances(group,transmission(pitch,radius),materials.rubber,"poly-v",
    axes.slice(1).map((_,i)=>[axes[i],shaftY,span+0.003+0.009*(i%2)]));
  // A small bonded balancing mark on the end face makes axle rotation legible.
  instances(group,axial(radius*0.085,0.001,8).translate(0,radius*0.81,-span),
    materials.amber,"phase",centers);
  group.userData.assembly={pitch,count,radius,span,supports,drive,shaftY};
  return group;
}
