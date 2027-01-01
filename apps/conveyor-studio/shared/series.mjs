// Planning presets, SI units. No supplier SKU, price or release approval.
// Asset identity is separate from the eight transport behaviours.
import {chainLayout,transferApron,hasSectionSpace} from "./lift.mjs";

const fixedPitch={length:2.4,rollerPitch:0.12,rollerDiameter:0.05};
function series(code,type,name,guide,params={},limit=50){
  return {code,type,name:code+" "+name,guide,params,limit};
}
export const seriesById=Object.freeze({
  "studio.lrca":series("LRCA","roller","直线辊道","平底硬箱直送。选 60、90、120 或 150 mm 辊距，箱底至少跨三根辊筒。",fixedPitch),
  "studio.trcb":series("TRCB","curve","锥辊转弯","中心线半径按内侧 0.83 m 加半宽预选。可转 30°、45°、60° 或 90°，负角反向。",{length:1.23,turnAngle:Math.PI/2}),
  "studio.mrca":series("MRCA","roller","居中辊道","双排斜辊对中，适合放在扫码或分拣前。",fixedPitch),
  "studio.srca":series("SRCA","roller","靠边辊道","单排斜辊向侧导轨理齐。后接读码或贴标工位。",fixedPitch),
  "studio.brca":series("BRCA","merge","斜口合流","先接主线，再选本机的支路入口接第二路上料。",{length:2.8,branchAngle:-Math.PI/4}),
  "studio.rssa":series("RSSA","diverter","摆轮分拣","含斜出接驳段。先接直行出口，再接分流出口。适合平底箱。",{length:2.8,branchAngle:Math.PI/4},30),
  "studio.dsyz":series("DSYZ","diverter","顶升移载","含直角接驳段。箱体平移到侧线，出料后长宽方向互换。",{length:1.8,speed:0.5},30),
  "studio.sbcb":series("SBCB","belt","斜坡皮带","两端留水平段，高差为负时降坡。坡度不超过 18°，按满排估算每米载荷。",{length:4.8,landing:0.72,rise:0.9},null),
  "studio.telescopic":series("伸缩","belt","装车皮带","固定端接主线，伸出端朝车厢。长度表示布置时的展开长度。",{length:5.4},null),
  "studio.singulator":series("视觉","belt","单件分离","接在供件线后，建议后接居中与扫码。按单列间距估算，不推算视觉识别率。",{length:2.6,capacity:1},null),
  "studio.lsw":series("LS-W","lift","往复式提升","选升降及出料方向。箱尾离开后空载回程，再接下一件。",{height:0.8,liftHeight:1.8,serviceSeconds:1},null),
  "studio.lsl":series("LS-L","lift","连续式提升","多块托板共用一条链，每板一件。到位进料，出口积满时整链等待。按出料标高续接辊道。",{height:0.8,liftHeight:2.4,serviceSeconds:0},50),
});
export const seriesFor=node=>Object.hasOwn(seriesById,node.assetId) ? seriesById[node.assetId] : null;
export function seriesOptions(type){
  return Object.entries(seriesById).filter(([,s])=>s.type===type);
}

export function seriesProblems(node,load){
  const item=seriesFor(node);
  if(!item)return [];
  const p=node.params, issues=[];
  const warn=(code,message)=>issues.push({code,message});
  const key=node.assetId;
  const maxSpeed={"studio.rssa":1,"studio.dsyz":40/60,"studio.lsl":50/60,
    "studio.lrca":1.5,"studio.trcb":1.5,"studio.mrca":1.5,"studio.srca":1.5,"studio.brca":1.5,"studio.sbcb":1.5}[key];
  if(maxSpeed&&p.speed>maxSpeed+1e-8)
    warn("SERIES_SPEED","超过规划最高速度 "+Math.round(maxSpeed*60)+" m/min，请降低运行速度。");
  if(key==="studio.sbcb" && load.parcelWeight/(load.parcelLength+load.gap)>50+1e-8)
    warn("BELT_LINE_LOAD","满排时每米载荷超过 50 kg，请增大箱间距或降低单件重量。");
  if(key==="studio.trcb" && ![30,45,60,90].some(a=>Math.abs(Math.abs(p.turnAngle)*180/Math.PI-a)<1e-6))
    warn("CURVE_ANGLE","请选择 30°、45°、60° 或 90° 转角，负角表示反向。");
  if(p.rollerPitch && ![0.06,0.09,0.12,...(key==="studio.lrca"?[0.15]:[])].includes(p.rollerPitch))
    warn("SERIES_PITCH",key==="studio.lrca"?"本机辊距可选 0.06、0.09、0.12 或 0.15 m。":"斜辊辊距可选 0.06、0.09 或 0.12 m。");
  if(item.limit&&load.parcelWeight>item.limit)
    warn("SERIES_WEIGHT","单件重量超过该规划系列的 "+item.limit+" kg 限值，请更换设备。");
  if(p.rollerPitch && 3*p.rollerPitch>load.parcelLength+1e-8)
    warn("ROLLER_CONTACT","箱底长度不足三个辊距，请缩小辊距或改用皮带。");
  if(key==="studio.lsw"&&Math.abs(p.liftMode)===2&&p.liftHeight<Math.min(0.45,Math.max(0.16,load.parcelWidth*0.65))+0.21)
    warn("LANDING_CLEARANCE","同侧上下辊道间净空不足，请增加升降行程。");
  if(key==="studio.lsw"&&Math.abs(p.liftMode)>2&&(p.length<p.width+0.75||p.width<load.parcelLength+0.06))
    warn("SIDE_PORT","直角出料需预留侧方通道，请将机长加至有效宽度加 0.75 米，且有效宽度至少比箱长多 0.06 米。");
  if(key==="studio.lsl"){
    if(!hasSectionSpace(p))warn("APRON_CLEARANCE","折返链轮外侧没有足够的交接辊道空间，请增加设备长度。");
    const layout=chainLayout(p);
    const {half,radius,capacity,count,same,lead,turnRadius}=layout;
    if(same&&p.liftHeight<2*half+radius+lead+turnRadius+0.12)
      warn("RETURN_HEIGHT","同侧折返的竖直板帘需要更多净空，请增加提升行程或缩短托板。");
    // Keep positive support on each side of the 12 mm centre band.
    if(same&&load.parcelLength/2<transferApron(p,layout,true).gap+0.012)
      warn("TRAY_GAP","货箱过短，无法稳定跨过同侧折返段。请使用更长的周转箱或复核交接机构。");
    if(load.parcelLength>2*half-0.06+1e-8 || (load.parcelLength/2+half+radius>p.length/2))
      warn("TRAY_LENGTH","箱长超过托板或交接段的有效长度，请增加设备长度或缩短货箱。");
    if(capacity>count || p.liftHeight<0.65)
      warn("TRAY_RETURN","托板折返空间不足，请减小设备长度或增加提升高度。");
    if(p.serviceSeconds!==0)
      warn("CONTINUOUS_DWELL","连续式按托板节距进料，请把单件处理时间设为 0。");
  }
  if(node.assetId==="studio.lsl" && load.parcelWidth>p.width*0.86-0.06)
    warn("CARRIER_CLEARANCE","箱体与托板链导向机构净空不足，请增加有效宽度。");
  if(node.assetId==="studio.rssa" && Math.min(load.parcelWidth,load.parcelLength)<=0.15)
    warn("WHEEL_CONTACT","摆轮分拣要求箱底长宽均大于 150 mm。");
  if(node.assetId==="studio.dsyz"&&load.parcelLength>p.width)
    warn("TRANSFER_CLEARANCE","箱体横移后会超出侧线宽度，请加宽移载段及其出料线。");
  if(node.assetId==="studio.sbcb"&&Math.abs(p.rise)>(p.length-2*p.landing)*Math.tan(Math.PI/10)+1e-8)
    warn("SLOPE_LIMIT","坡度超过 18°，请延长坡段或减小高差。");
  return issues;
}
