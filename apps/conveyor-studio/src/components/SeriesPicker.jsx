import React, {useState} from "react";
import {seriesById} from "../../shared/series.mjs";
import {openPorts, placeEquipment, recipes} from "../../shared/layout.mjs";
import {Modal} from "./ui.jsx";
import ProductSketch from "./ProductSketch.jsx";

export function linkedSeries(){
  const params=new URLSearchParams(window.location.search);
  if(params.get("view")!=="planner")return null;
  const code=new Map([["roller","lrca"],["belt","belt"],["diverter","dsyz"],["lift","lsw"]]).get(params.get("add"));
  return code?"studio."+code:null;
}

const choices={
  "studio.belt":{type:"belt",name:"水平皮带输送机",guide:"适合软包和箱件连续输送。需要高差时选斜坡皮带。"},
  ...seriesById,
  "studio.scanner":{type:"scanner",name:"扫码工位",guide:"上游先拉开间距，再靠边或居中。"},
  "studio.buffer":{type:"buffer",name:"积放缓存段",guide:"用于工位前排队，实际容量受箱长与间距限制。"},
};
const metres=value=>Number(value.toFixed(3))+" m";
function portName(port){
  if(port.kind==="input")return port.id==="branch"?"支路入口":"主入口";
  return port.id==="branch"?"分流出口":"主出口";
}

export default function SeriesPicker({project,catalog,selectedId,initial,onClose,onPlace,onLine}){
  const [asset,setAsset]=useState(initial);
  const [recipe,setRecipe]=useState("");
  const [width,setWidth]=useState("");
  const item=choices[asset];
  const ports=project.nodes.flatMap(n=>openPorts(project,n).map(port=>({n,port})));
  const auto=ports.findLastIndex(({n,port})=>port.kind==="output"&&(!selectedId||n.id===selectedId));
  const [index,setIndex]=useState(auto);
  const target=ports[index];
  const option={type:item.type,assetId:asset,anchorId:target?.n.id,portId:target?.port.id};
  if(!target&&width)option.params={width:Number(width)};
  let result,problem;
  try{
    result=placeEquipment(project,option,catalog);
    problem=result.problems.find(i=>i.severity==="error")?.message;
  }catch(error){problem=error.message;}
  const p=result?.node.params;
  const steps=recipes[recipe]?.steps;
  return <Modal title="设备选型与接驳" subtitle="先选工艺样线，或为当前方案加一台设备。" onClose={onClose}
    footer={<>
      <button className="button" onClick={onClose}>取消</button>
      {recipe?<button className="button primary" data-testid="apply-line" onClick={()=>onLine(recipe)}>打开整线方案</button>:
        <button className="button primary" data-testid="place-series" disabled={!!problem||!result}
          onClick={()=>onPlace(option)}>{target?"添加并接驳":"独立放置"}</button>}
    </>}>
    <div className="field">
      <label htmlFor="recipe">布置方式</label>
      <select id="recipe" data-testid="recipe-select" value={recipe} onChange={e=>setRecipe(e.target.value)}>
        <option value="">在当前方案添加单台设备</option>
        {Object.entries(recipes).map(([key,r])=><option value={key} key={key}>{r.name} · {r.steps.length} 台</option>)}
      </select>
    </div>
    {steps?<section className="inspector-section">
      <h3>布置顺序</h3>
      {steps.map(([code,anchor,port],i)=>{
        const s=choices["studio."+code];
        return <div className="selected-product" key={i}>
          <ProductSketch type={s.type} assetId={"studio."+code} compact/>
          <div><h3>{i+1}. {s.name}</h3><small>{i===0?"主线进料":anchor===null?"下层独立进料":port==="branch"?
            (steps[anchor][0]==="brca"?"送入第 "+(anchor+1)+" 台的支路入口":"接第 "+(anchor+1)+" 台的分流出口"):
            "接第 "+(anchor===undefined?i:anchor+1)+" 台的主出口"}</small></div>
        </div>;
      })}
      <p className="muted">将整线作为新方案打开。请根据现场复核尺寸、载荷和节拍。</p>
    </section>:<>
      <div className="field">
        <label htmlFor="series">设备机型</label>
        <select id="series" data-testid="series-choice" value={asset} onChange={e=>setAsset(e.target.value)}>
          {Object.entries(choices).map(([id,s])=><option key={id} value={id}>{s.name}</option>)}
        </select>
      </div>
      <div className="product-image"><ProductSketch type={item.type} assetId={asset}/></div>
      <p>{item.guide}</p>
      <div className="field">
        <label htmlFor="attachment">接驳位置</label>
        <select id="attachment" data-testid="series-port" value={index} onChange={e=>setIndex(Number(e.target.value))}>
          <option value={-1}>独立放置，另起一条线</option>
          {ports.map(({n,port},i)=><option key={i} value={i}>{n.label} · {portName(port)} · 高 {metres(port.position.y)}</option>)}
        </select>
      </div>
      {!target&&<div className="field">
        <label htmlFor="line-width">起始段有效宽度</label>
        <select id="line-width" data-testid="line-width" value={width} onChange={e=>setWidth(e.target.value)}>
          <option value="">按机型默认宽度</option>
          {[0.4,0.45,0.5,0.54,0.6,0.63,0.7,0.72,0.8].map(w=><option key={w} value={w}>{w} m</option>)}
        </select>
      </div>}
      {problem?<p role="alert">{problem}</p>:p&&<p data-testid="placement-summary">
        {target?(target.port.kind==="input"?"从入口反向接入":"从出口顺向延伸"):"新建独立段"} ·
        {item.type==="curve"?" 半径 ":" 长 "}{metres(p.length)} · 宽 {metres(p.width)} ·
        入口高 {metres(result.node.position.y+p.height)} · 出口高 {metres(result.node.position.y+p.height+(p.rise??p.liftHeight??0))}
      </p>}
      <small className="muted">添加后在设备参数中调整。规划模型需复核，价格以核价结果为准。</small>
    </>}
  </Modal>;
}
