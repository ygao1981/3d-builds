import * as T from 'three';
import { amber, batch, conveyor, dark, frame, metal, platform, side, steel } from './hardware.js';

const concrete=metal('#889894',.93,.03),trackSlab=metal('#7b8c88',.94,.03),bed=metal('#53676b',.79,.26),rim=metal('#385b59',.60,.46);
const pale=metal('#d6c9a0',.88,.04),cream=metal('#d6d4bf',.84,.09),glass=metal('#4b717b',.32,.47);
const rubber=metal('#2e393a',.93,.04),wagon=metal('#466c77');
const aprons={inbound:metal('#829791',.96,.02),outbound:metal('#9a9c8b',.96,.02),apron:metal('#889998',.96,.02),transfer:metal('#8da19f',.96,.02)};
const handlingPaint={receipt:metal('#af9e7e',.94,.03),dispatch:metal('#769498',.94,.03),transfer:metal('#889c89',.94,.03)};

function area(parent,points,y,material){
  const shape=new T.Shape(points.map(([x,z])=>new T.Vector2(x,-z)));
  const mesh=new T.Mesh(new T.ShapeGeometry(shape),material);
  mesh.rotation.x=-Math.PI/2;mesh.position.y=y;mesh.receiveShadow=true;parent.add(mesh);
}
function outline(b,points,y,width,material){
  points.forEach(([x,z],i)=>{
    const [xx,zz]=points[(i+1)%points.length];
    b.beam([x,y,z],[xx,y,zz],width,.012,material);
  });
}
function rectangle([[x,z],[xx,zz]]){return [[x,z],[xx,z],[xx,zz],[x,zz]];}

function trackPair(parent,b,{start:[x,z],end:[,zz],gauge}){
  const span=zz-z,mid=(z+zz)/2,lanes=[];
  b.box(x,.004,mid,gauge+.46,.023,span,trackSlab);
  for(const sign of [-1,1]){
    const cx=x+sign*gauge/2;
    b.box(cx,.016,mid,.43,.032,span,concrete);
    const rail=new T.Mesh(new T.BoxGeometry(.115,.055,span),bed);
    rail.position.set(cx,.049,mid);rail.name='交接地轨基础线';rail.receiveShadow=true;parent.add(rail);
    lanes.push(rail);
    for(let at=z+.55;at<zz-.18;at+=1.8)b.box(cx,.032,at,.32,.018,.13,bed);
  }
  return lanes;
}

// Removable stands have a clear space between their four feet for the under-riding vehicle.
function agvBank(b,{stands,handover,vehicles}){
  for(const {at:[x,z],turned} of stands){
    const w=turned?1.03:1.21,d=turned?1.21:1.03,top=.46;
    for(const sign of [-1,1]){
      b.box(x,top,z+sign*(d/2-.05),w,.10,.10,rim);
      b.box(x+sign*(w/2-.05),top,z,.09,.10,d,rim);
      for(const s of [-1,1])b.box(x+s*(w/2-.07),top/2,z+sign*(d/2-.07),.12,top,.12,steel);
    }
    for(const dx of [-.24,.24])b.box(x+dx,.49,z,.087,.055,d,platform);
  }
  for(const [x,z] of handover){
    b.box(x,.39,z,1.4,.12,2,frame);
    for(let i=0;i<10;i++)b.roller([x-.63,.47,z-.9+i*.2],[x+.63,.47,z-.9+i*.2],.045,steel);
    for(const dx of [-.55,.55])for(const dz of [-.82,.82])b.box(x+dx,.185,z+dz,.10,.37,.10,frame);
  }
  for(const {at:[x,z],alongZ} of vehicles){
    const point=(along,h,across)=>alongZ?[x+across,h,z+along]:[x+along,h,z+across];
    b.box(x,.13,z,alongZ?.72:.88,.19,alongZ?.88:.72,amber);
    b.box(x,.252,z,alongZ?.61:.72,.075,alongZ?.72:.61,dark);
    for(const along of [-.29,.29])for(const across of [-.32,.32])
      b.roller(point(along,.10,across-.045),point(along,.10,across+.045),.10,rubber);
    b.box(...point(.445,.16,0),alongZ?.33:.035,.042,alongZ?.035:.33,cream);
  }
}

function existingDeck(b,{deck,ballDeck,positions,straight}){
  const [[x,z],[xx,zz]]=deck,[[edge],[right]]=ballDeck;
  b.box((x+xx)/2,.21,(z+zz)/2,xx-x,.38,zz-z,platform);
  b.box((edge+right)/2,.423,(z+zz)/2,right-edge,.046,zz-z,bed);
  for(let pz=z+.27;pz<zz-.14;pz+=.39)for(let px=edge+.24;px<right-.10;px+=.39)
    b.roller([px,.44,pz],[px,.49,pz],.082,steel);
  for(const r of positions)outline(b,rectangle(r),.504,.072,pale);
  for(let i=0;i<=6;i++)b.box((x+edge)/2,.412,z+(zz-z)*i/6,edge-x,.025,.055,bed);
  b.box(edge-.19,.42,(z+zz)/2,.29,.036,zz-z,rim);
  if(straight)conveyor(b,straight.start,straight.end,.8,.8,straight.width-.055);
}
function booth(b,[[a,c],[v,f]]){
  const x=(a+v)/2,z=(c+f)/2,w=v-a,d=f-c,h=2.72;
  b.box(x,.10,z,w+.15,.20,d+.15,concrete);
  b.box(x,h/2+.17,z,w,h,d,cream);
  for(const sign of [-1,1]){
    b.box(x+sign*(w/2+.015),.46,z,.08,.43,d,rim);
    for(const dz of [-.23,.23]){
      const opening=z+dz*d;
      b.box(x+sign*(w/2+.045),1.76,opening,.096,.91,d*.31,glass);
      b.box(x+sign*(w/2+.07),1.25,opening,.17,.09,d*.32,steel);
      b.box(x+sign*(w/2+.10),1.76,opening,.036,1,.08,cream);
    }
  }
  b.box(x,h+.23,z,w+.34,.16,d+.36,rim);
  b.box(x,h+.328,z,w+.06,.036,d+.08,concrete);
}

// Roof cutaway of the commercial operations cabins. Only the footprint and room divisions are surveyed.
function freightOffice(b,{bounds:[[a,c],[v,f]],rooms}){
  const x=(a+v)/2,z=(c+f)/2,w=v-a,d=f-c,h=2.45;
  b.box(x,.055,z,w,.11,d,concrete);
  for(const end of [c+.075,f-.075]){
    if(end>z){
      for(let i=0;i<rooms;i++){
        const panelWidth=w/rooms-1.0,px=a+i*w/rooms+panelWidth/2;
        b.box(px,.58,end,panelWidth,1.03,.15,cream);
        b.box(px,1.125,end,panelWidth,.06,.16,rim);
      }
      continue;
    }
    b.box(x,.58,end,w,1.03,.15,cream);
    b.box(x,1.56,end,w-.20,.89,.095,glass);
    b.box(x,2.10,end,w,.18,.15,cream);
    b.box(x,h,end,w,.13,.17,rim);
    for(let i=0;i<=rooms*3;i++)b.box(a+.07+(w-.14)*i/(rooms*3),1.68,end,.095,1.43,.155,cream);
  }
  for(let i=0;i<=rooms;i++){
    const px=a+.075+(w-.15)*i/rooms;
    b.box(px,1.24,z,.15,2.30,d,cream);b.box(px,h,z,.17,.13,d,rim);
  }
  for(let i=0;i<rooms;i++){
    const px=a+(i+.5)*w/rooms,pz=c+.82;
    b.box(px,.77,pz,1.55,.08,.69,steel);
    for(const dx of [-.61,.61])b.box(px+dx,.39,pz,.085,.72,.55,frame);
    b.box(px,1.02,pz,.08,.44,.10,frame);b.box(px,1.26,pz,.68,.39,.085,dark);
  }
}
export function apronTrain(b,{tractor:[tx,z],dollies}){
  const wheels=(x,cz,width,length)=>{
    for(const sign of [-1,1])for(const dx of [-length/2,length/2]){
      const side=cz+sign*width/2;
      b.roller([x+dx,.34,side-.115],[x+dx,.34,side+.115],.31,rubber);
      b.roller([x+dx,.34,side+sign*.11],[x+dx,.34,side+sign*.14],.14,steel);
    }
  };
  b.box(tx,.52,z,4.35,.49,2.48,wagon);b.box(tx+.66,.97,z,2.47,.52,2.25,cream);
  b.box(tx-1.38,1.41,z,1.38,1.14,2.23,glass);b.box(tx-1.38,2.02,z,1.54,.15,2.38,cream);
  for(const s of [-1,1])b.box(tx-1.4,1.25,z+s*1.122,1.44,.17,.048,wagon);
  wheels(tx,z,2.2,2.85);
  let tail=tx+2.175;
  for(const [x,cz] of dollies){
    const length=3.45,w=3.22,front=x-length/2;
    for(const s of [-1,1])b.beam([tail,.41,z],[front,.41,cz+s*.65],.087,.085,frame);
    b.box(x,.49,cz,length,.23,w,wagon);
    for(const dz of [-w/2,0,w/2])b.box(x,.67,cz+dz,length,.14,.093,frame);
    for(let i=0;i<13;i++)for(const s of [-1,1]){
      const px=front+.17+i*.26;
      b.roller([px,.68,cz+s*.08],[px,.68,cz+s*(w/2-.10)],.067,steel);
    }
    wheels(x,cz,w-.25,2.45);tail=x+length/2;
  }
}
export function insideFloor(outline,x,z){
  let inside=false;
  for(let i=0,j=outline.length-1;i<outline.length;j=i++){
    const [ax,az]=outline[i],[bx,bz]=outline[j];
    if((az>z)!==(bz>z) && x<(bx-ax)*(z-az)/(bz-az)+ax)inside=!inside;
  }
  return inside;
}

// Interpret surveyed commercial floor markings. Unclassified floor has no inferred use.
export function floorUse(data,x,z){
  const site=data.site,f=site.floorOperations;
  const hit=([cx,cz],w,d)=>Math.abs(x-cx)<=w/2 && Math.abs(z-cz)<=d/2;
  const within=([[a,c],[v,h]])=>a<=x && x<=v && c<=z && z<=h;
  for(const room of site.freight?.sideRooms||[]){
    if(room.floors.some(p=>insideFloor(p,x,z)))return [room.label,room.note];
  }
  if(f.workAreas?.some(poly=>insideFloor(poly,x,z)))
    return ['进港快件作业区','用于进港快件及物品查验、上线交接、暂扣和超期暂存。'];
  if(f.handling?.offices?.some(o=>within(o.bounds)))
    return ['货运设备操作间','定制成品房的平面按图定位，剖视高度、玻璃和室内操作桌用于演示。'];
  if(site.floorScales?.some(p=>hit(p,4,4)))return ['收货电子地磅','整托落放秤面，叉车退出后自动称重。'];
  if(site.reweigh?.some(p=>hit(p,4,8)))return ['整板复重','装载集装板的拖斗在此完成复重后进入待运区。'];
  if(f.tracks.some(t=>Math.abs(x-t.start[0])<=t.gauge/2 && z>=Math.min(t.start[1],t.end[1]) && z<=Math.max(t.start[1],t.end[1])))
    return ['整板交接地轨','地轨从交接辊道延伸至场坪，承接整板水平转运。'];
  const [[left,front],[right,back]]=f.existing.deck;
  if(x>=left && x<=right && z>=front && z<=back)return ['利旧作业平台','平台承接整板货物的移动和周转。'];
  const belt=f.existing.straight;
  if(belt && Math.abs(x-belt.start[0])<=belt.width/2 && z>=belt.start[1] && z<=belt.end[1])
    return ['利旧直线输送段','直线输送段沿平台一侧布置，承接散件连续输送与中转交接。'];
  if(f.agv.stands.some(p=>hit(p.at,p.turned?1.03:1.21,p.turned?1.21:1.03)) || f.agv.handover.some(p=>hit(p,1.4,2)))
    return ['AGV 暂存与交接','潜伏式搬运车将货物送至暂存架与侧向交接位。'];
  if(data.dock.levellers.some(p=>hit(p.at.map((v,i)=>v+data.dockOffset[i]),...data.dock.levelSize)))
    return ['装卸月台','调平台在站房地面与车厢之间衔接装卸作业。'];
  const bay=f.apronBays.find(p=>insideFloor(p.outline,x,z));
  if(bay){
    const node=site.freight.nodes.find(n=>['inbound','transfer','crossWait','expressWait'].includes(n.key) && insideFloor(bay.outline,...n.at));
    if(node)return [node.label,node.note];
    return ['空侧作业棚','棚下保留货物交接和车辆周转空间。'];
  }
  const sorter=data.sorter;
  if(x>=sorter.left-sorter.radius && x<=sorter.right+sorter.radius && Math.abs(z)<=sorter.radius)
    return ['分拣与空托盘','上层为交叉带环线，下层向格口输送空托盘，可在分拣页面切换设备层。'];
  if(data.tables.places.some(p=>hit(p.at.map((v,i)=>v+data.tables.offset[i]),...(p.rotated?[...data.tables.size].reverse():data.tables.size))))
    return ['移动打板台','理货与整板组板作业台位。'];
  if(site.staging.some(p=>hit(p.at,...p.size)))return ['图示货位','货位范围取自工艺平面图，当前货量与摆放批次用于演示。'];
  if(f.handling?.aisles.some(poly=>insideFloor(poly,x,z)))
    return ['货物周转通道','货物周转主通道，保障叉车与笼车顺畅通行。'];
  const handling=f.handling?.areas.find(a=>insideFloor(a.outline,x,z));
  if(handling)return [handling.label,handling.note];
  if(site.packingZones?.some(poly=>insideFloor(poly,x,z)))return ['理货与组板作业面','区域内分布打板台位与整托货位，台间保留转运通道。'];
  const vicinity=f.handling?.surroundings?.find(s=>within(s.bounds));
  if(vicinity)return [vicinity.label,vicinity.note];
  return ['地面用途待对图确认','当前点位尚无可单独识别的用途记录，可切换「图纸叠合」核对平面线位。'];
}

function groundLabel(parent,{text,at:[x,z],width}){
  const c=document.createElement('canvas');c.width=640;c.height=128;
  const ctx=c.getContext('2d');ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.font='600 84px "Microsoft YaHei",sans-serif';ctx.fillStyle='#364e4b';ctx.fillText(text,320,67,600);
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  const g=new T.PlaneGeometry(width,width/5);g.rotateX(-Math.PI/2);
  const label=new T.Mesh(g,new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,toneMapped:false}));
  label.position.set(x,.11,z);label.renderOrder=1;parent.add(label);return label;
}
export function createFloorOperations(parent,b,data,bounds){
  const [[left],[right,back]]=bounds;
  area(parent,rectangle([[left,data.hallEnd],[right,back]]),-.008,concrete);
  for(const bay of data.apronBays){
    area(parent,bay.outline,-.002,aprons[bay.kind]);
    outline(b,bay.outline,.026,.105,pale);
  }
  for(const zone of data.handling?.areas||[])area(parent,zone.outline,-.003,handlingPaint[zone.kind]);
  for(const office of data.handling?.offices||[])freightOffice(b,office);
  // Hatch the general-purpose workface at overview scale; the linework is clipped to its surveyed outline.
  for(const poly of data.workAreas||[]){
    area(parent,poly,-.007,aprons.apron);
    const sums=poly.map(([x,z])=>x+z);
    for(let k=Math.ceil(Math.min(...sums));k<Math.max(...sums);k+=2.0){
      const hits=[];
      poly.forEach(([x,z],i)=>{
        const [xx,zz]=poly[(i+1)%poly.length],a=x+z,c=xx+zz;
        if((a<=k)===(c<=k))return;
        const t=(k-a)/(c-a);hits.push([x+t*(xx-x),.022,z+t*(zz-z)]);
      });
      hits.sort((a,b)=>a[0]-b[0]);
      for(let i=1;i<hits.length;i+=2)b.beam(hits[i-1],hits[i],.07,.008,concrete);
    }
  }
  const tracks=data.tracks.map(lane=>trackPair(parent,b,lane));
  agvBank(b,data.agv);existingDeck(b,data.existing);
  data.booths.forEach(r=>booth(b,r));apronTrain(b,data.tow);
  const lettering=new T.Group();parent.add(lettering);
  const labels=data.names.map(entry=>groundLabel(lettering,entry));
  const eyeSpace=new T.Vector3();
  return {tracks,lettering,orientLabels(camera,yaw,tilt,pixels){
    const pixelAngle=2*Math.tan(T.MathUtils.degToRad(camera.fov/2))/pixels;
    for(const label of labels){
      label.rotation.y=yaw;
      const depth=-eyeSpace.copy(label.position).applyMatrix4(camera.matrixWorldInverse).z;
      const glyph=label.geometry.parameters.height*.65*Math.max(.43,tilt);
      label.scale.setScalar(T.MathUtils.clamp(11*depth*pixelAngle/glyph,1,2.25));
    }
  }};
}
