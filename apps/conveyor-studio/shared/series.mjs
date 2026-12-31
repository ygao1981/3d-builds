// Planning presets, SI units. No supplier SKU, price or release approval.
// Asset identity is separate from the eight transport behaviours.
const fixedPitch={length:2.4,rollerPitch:0.12,rollerDiameter:0.05};
function series(code,type,name,guide,params={},limit=50){
  return {code,type,name:code+" "+name,guide,params,limit};
}
export const seriesById=Object.freeze({
  "studio.lrca":series("LRCA","roller","直线辊道","平底硬箱直送，辊距应能让箱底跨过至少三根辊筒。",fixedPitch),
  "studio.trcb":series("TRCB","curve","锥辊转弯","选中心线半径和转角，负角反向转弯。注意箱体外角扫过的范围。",{length:1.23,turnAngle:Math.PI/2}),
  "studio.mrca":series("MRCA","roller","居中辊道","双排斜辊对中，适合放在扫码或分拣前。",fixedPitch),
  "studio.srca":series("SRCA","roller","靠边辊道","单排斜辊向侧导轨理齐。后接读码或贴标工位。",fixedPitch),
  "studio.brca":series("BRCA","merge","斜口合流","先接主线，再选本机的支路入口接第二路上料。",{length:2.8,branchAngle:-Math.PI/4}),
  "studio.rssa":series("RSSA","diverter","摆轮分拣","含斜出接驳段。先接直行出口，再接分流出口。适合平底箱。",{length:2.8,branchAngle:Math.PI/4},30),
  "studio.dsyz":series("DSYZ","diverter","顶升移载","含直角接驳段。箱体平移到侧线，出料后长宽方向互换。",{length:1.8,speed:0.5},30),
  "studio.sbcb":series("SBCB","belt","斜坡皮带","两端留水平段。出口标高等于入口标高加高差，负值用于降坡。",{length:4.8,landing:0.72,rise:0.9}),
  "studio.telescopic":series("伸缩","belt","装车皮带","固定端接主线，伸出端朝车厢。长度表示布置时的展开长度。",{length:5.4},null),
  "studio.singulator":series("视觉","belt","单件分离","接在供件线后，建议后接居中与扫码。按单列间距估算，不推算视觉识别率。",{length:2.6,capacity:1},null),
  "studio.lsw":series("LS-W","lift","往复式提升","低端进、高端出，空载回程完成后再接下一件。上层续接辊道。",{height:0.8,liftHeight:1.8,serviceSeconds:1},null),
  "studio.lsl":series("LS-L","lift","连续式提升","按贯通式托板链布置。单板载荷与节拍需复核。上层续接辊道。",{height:0.8,liftHeight:2.4,serviceSeconds:0},50),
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
  if(item.limit&&load.parcelWeight>item.limit)
    warn("SERIES_WEIGHT","单件重量超过该规划系列的 "+item.limit+" kg 限值，请更换设备。");
  if(p.rollerPitch && 3*p.rollerPitch>load.parcelLength+1e-8)
    warn("ROLLER_CONTACT","箱底长度不足三个辊距，请缩小辊距或改用皮带。");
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
