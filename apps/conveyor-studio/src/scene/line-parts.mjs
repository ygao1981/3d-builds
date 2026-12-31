import * as T from "three";
import {GeometryBatch,arrowGeometry} from "./geometry.mjs";
import {pedestal,column,section,chamfer,drumGeometry} from "./roller.mjs";
import {samplePath,pathLength} from "../../shared/project.mjs";

const sides=[-1,1];
const axial=(r,len,n=16)=>new T.CylinderGeometry(r,r,len,n).rotateX(Math.PI/2);
const atSide=({x,y,z,yaw},d,dy=0)=>[x-Math.sin(yaw)*d,y+dy,z+Math.cos(yaw)*d];
const sidePoint=(pose,d,dy)=>new T.Vector3(...atSide(pose,d,dy));

// A swept steel web, return lips and separate guard extrusion. Never close
// an open junction with a rail. Legs terminate on the installation floor.
export function frame(b,path,width,drop,compact,{open=0,legs=true,guide=true}={}){
  const span=pathLength(path),edge=width/2;
  const stations=Math.max(2,1+Math.ceil((span-0.2)/1.55));
  for(const side of sides){
    if(side===open)continue;
    const z=side*(edge+0.02);
    b.ribbon("enamel",path,z-0.018,z+0.018,-0.006,0.116);
    if(!compact){
      for(const y of [-0.015,-0.097]) b.ribbon("anodized",path,z-0.02,z+0.02,y,0.007);
      b.ribbon("clamp",path,z-0.019,z+0.019,-0.033,0.044);
    }
    if(!guide)continue;
    b.ribbon("anodized",path,z-0.01,z+0.01,0.075,0.047);
    if(!compact)b.ribbon("groove",path,z-0.011,z+0.011,0.056,0.006);
    const clips=1+Math.ceil(span/0.68);
    for(let i=0;i<clips;i++){
      const pos=samplePath(path,span*(0.06+0.88*i/(clips-1)));
      const [x,y,zz]=atSide(pos,z+0.015*side);
      b.box("clamp",x,y+0.016,zz,0.033,0.122,0.013,pos.yaw);
      if(!compact)b.cylinder("steel",x,y+0.051,zz,0.006,0.022,pos.yaw,6);
    }
  }
  if(!legs)return;
  for(let i=0;i<stations;i++){
    const pose=samplePath(path,0.105+(span-0.21)*i/(stations-1));
    const {x,y,z,yaw}=pose;
    const offset=edge+(drop?0.135:0.004);
    b.add("anodized",section(chamfer(0.067,0.035,0.005),offset*2+0.06,"z"),[x,y-0.139,z],[0,-yaw,0]);
    for(const s of sides){
      const [u,,v]=atSide(pose,offset*s);
      const top=y+drop-0.156;
      if(compact){
        b.box("anodized",u,top/2-drop,v,0.047,top,0.047,yaw);
        b.box("rubber",u,0.01-drop,v,0.072,0.02,0.072,yaw);
      }else{
        pedestal(b,u,v,top,drop);
        const plate=[[-0.06,0],[0.06,0],[0.06,-0.026],[0.02,-0.094],[-0.02,-0.094],[-0.06,-0.026]];
        b.add("enamel",section(plate,0.007,"z"),atSide(pose,s*(offset+0.028),-0.122),[0,-yaw,0]);
        for(const dx of sides){
          const pin=sidePoint(pose,s*(offset+0.033),-0.137);
          b.cylinder("steel",pin.x+Math.cos(yaw)*0.04*dx,pin.y,pin.z+Math.sin(yaw)*0.04*dx,0.006,0.009,yaw,6);
        }
      }
    }
  }
}

function cameraBridge(b,w,h,compact){
  const z=w/2+0.078;
  const top=h+0.81;
  for(const s of sides){
    if(compact)b.box("anodized",0,h+0.36,s*z,0.05,0.9,0.05);
    else column(b,0,s*z,h-0.081,top);
    b.add("enamel",section(chamfer(0.132,0.157,0.014),0.08,"z"),[0,h-0.02,s*(z-0.007)]);
    b.add("groove",section(chamfer(0.052,0.06,0.006),0.05,"z"),[0,h+0.13,s*(z-0.052)]);
    b.cylinder("lens",0,h+0.13,s*(z-0.078),0.016,0.009);
  }
  b.add("anodized",section(chamfer(0.085,0.065,0.006),2*z+0.074,"z"),[0,top,0]);
  b.box("groove",0.043,top,0,0.003,0.009,2*z+0.064);
  b.add("servo",section(chamfer(0.168,0.115,0.012),0.215,"z"),[0,top-0.084,0]);
  for(const s of sides){
    b.add("groove",new T.CylinderGeometry(0.044,0.036,0.057,16),[0,top-0.165,s*0.05]);
    b.add("lens",new T.CylinderGeometry(0.032,0.032,0.007,16),[0,top-0.196,s*0.05]);
  }
  b.add("light",new T.CylinderGeometry(0.019,0.019,0.064,12),[0,top+0.06,z]);
}

function drive(b,x,h,z){
  b.add("servo",section(chamfer(0.164,0.167,0.024),0.105,"z"),[x,h-0.088,z+0.075]);
  b.cylinder("groove",x,h-0.088,z+0.13,0.07,0.021,0,24);
  b.cylinder("anodized",x,h-0.088,z+0.146,0.062,0.015,0,24);
  const fins=[];
  for(let i=0;i<18;i++)for(const [a,r] of [[0,0.055],[0.04,0.065],[0.14,0.065],[0.18,0.055]]){
    const t=i*Math.PI/9+a; fins.push([r*Math.cos(t),r*Math.sin(t)]);
  }
  b.add("servo",section(fins,0.17,"z"),[x,h-0.088,z+0.236]);
  b.cylinder("clamp",x,h-0.088,z+0.336,0.06,0.039,0,24);
  for(let i=-3;i<=3;i++) b.box("groove",x,h-0.088+0.012*i,z+0.357,0.092-i*i*0.004,0.006,0.003);
  b.add("enamel",section(chamfer(0.065,0.037,0.005),0.089,"z"),[x,h-0.018,z+0.239]);
}

export function beltDeck(b,node,path,drop,compact,family){
  const {length:l,width:w,height:h}=node.params;
  const telescopic=family==="telescopic", vision=family==="singulator";
  const lanes=vision?Math.max(3,Math.round(w/0.15)):1;
  const bed=family==="sbcb"?"grip":"belt";
  if(telescopic){
    const base=l*0.4;
    const first=[path[0],{...path[0],x:-l/2+base}];
    frame(b,first,w+0.16,drop,compact,{guide:false});
    for(let i=0;i<3;i++){
      const start=-l/2+l*(i?0.4+(i-1)*0.3:0), len=i?l*0.3:base;
      for(const s of sides){
        const edge=s*(w/2+0.08-0.027*i);
        b.add("enamel",section(chamfer(0.048,0.19-i*0.026,0.009),len,"x"),[start+len/2,h-0.102,edge]);
        b.box("anodized",start+len/2,h-0.06,edge+s*0.024,len,0.019,0.003);
        b.box("amber",start+len-0.037,h-0.105,edge+s*0.026,0.066,0.092,0.006);
        b.cylinder("clamp",start+len-0.035,h-0.105,edge+s*0.03,0.019,0.013);
      }
    }
  }else frame(b,path,w,drop,compact);
  if(vision){
    cameraBridge(b,w,h,compact);
    const zones=Math.ceil(l/0.35);
    for(let i=0;i<zones;i++)for(let j=0;j<lanes;j++){
      const x=(i+0.5)*l/zones-l/2,z=(j+0.5)*w/lanes-w/2;
      b.add(i%2?"tread":"belt",section(chamfer(l/zones-0.006,0.047,0.009),w/lanes-0.005,"z"),[x,h-0.0235,z]);
    }
  }else{
    b.ribbon(bed,path,-w/2,w/2,0,0.005);
    b.ribbon("groove",path,-w/2,w/2,-0.008,0.022);
    b.ribbon("rubber",path,-w/2,w/2,-0.092,0.005);
    for(const s of sides)b.ribbon("clamp",path,s*w/2-0.01,s*w/2+0.01,-0.032,0.058);
  }
  for(const s of sides){
    const y=s<0?h:path.at(-1).y;
    b.cylinder("rubber",s*(l/2-0.047),y-0.048,0,0.047,w,0,compact?8:24);
    b.cylinder("steel",s*(l/2-0.047),y-0.048,0,0.014,w+0.086);
  }
  if(!compact)drive(b,-l/2+0.105,h,w/2+(telescopic?0.08:0.013));
  const mid=samplePath(path,pathLength(path)/2);
  if(!vision)b.add("flow",arrowGeometry(mid.x,mid.y+0.008,mid.z,0,Math.min(w/3,0.26),mid.pitch));
}

// Tapered sleeves hold a level top tangent. Each shaft has its own radial
// transform. Herringbone lanes rotate around two opposing skew axes.
export function specialtyRollers(node,path,m,drop,compact,family){
  const b=new GeometryBatch(), {width:w,height:h,length:l}=node.params;
  const curve=node.type==="curve", split=family==="mrca";
  const run=pathLength(path), inner=curve?l-w/2:l;
  const count=curve?Math.max(2,Math.floor(inner*run/l/0.067)):Math.round(l/node.params.rollerPitch);
  const positions=[],hubs=[];
  const tilt=curve?0:7*Math.PI/180;
  const r=curve?0.024:node.params.rollerDiameter/2;
  const span=((split?w/2:w)-0.022)/Math.cos(tilt);
  const inset=curve?0:Math.max(0,r+span*Math.sin(tilt)/2+0.005-l/count/2);
  const sign=Math.sign(node.params.turnAngle??1);
  const taper=curve?sign*Math.min(0.035,r/Math.max(inner,0.1)):0;
  const mean=r+Math.abs(taper)*span/2;
  frame(b,path,w,drop,compact);
  if(split)b.box("clamp",0,h-0.055,0,l,0.096,0.015);
  for(let i=0;i<count;i++){
    const at=samplePath(path,run*(i+0.5)/count+inset*(1-2*i/Math.max(1,count-1)));
    for(const side of split?sides:[1]){
      const yaw=at.yaw+(split?-side:1)*tilt;
      const [x,y,z]=atSide(at,split?side*w/4:0,-mean);
      const matrix=new T.Matrix4().makeRotationY(-yaw).setPosition(x,y,z);
      const shear=new T.Matrix4();shear.elements[9]=taper;
      matrix.multiply(shear);
      positions.push(matrix);
      for(const s of sides)hubs.push(matrix.clone().multiply(new T.Matrix4().makeTranslation(0,0,s*(span/2+0.009))));
    }
  }
  const g=b.finish(m);
  const shape=curve?new T.CylinderGeometry(mean-taper*span/2,mean+taper*span/2,span,compact?10:24).rotateX(Math.PI/2):
    compact?axial(r,span,10):drumGeometry(span/2,r);
  function mount(name,geo,material,matrices){
    const mesh=new T.InstancedMesh(geo,material,matrices.length);
    matrices.forEach((mat,i)=>mesh.setMatrixAt(i,mat));
    mesh.castShadow=mesh.receiveShadow=true;mesh.name=name;g.add(mesh);
  }
  mount("sleeves",shape,curve?m.porcelain:m.sleeve,positions);
  mount("collars",axial(0.015,0.021,10),m.groove,hubs);
  mount("pins",axial(0.006,0.078,6),m.steel,hubs);
  const seam=new T.CylinderGeometry(mean-taper*span/2+0.0003,mean+taper*span/2+0.0003,
    span,1,1,true,0,0.042).rotateX(Math.PI/2);
  mount("seams",seam,m.clamp,positions);
  g.userData.shaftRadius=mean;
  return g;
}
