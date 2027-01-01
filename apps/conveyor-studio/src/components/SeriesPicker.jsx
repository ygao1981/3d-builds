import {createAssetPreview} from "../scene/asset-preview.mjs";
import React, {useState,useEffect,useRef} from "react";
import {seriesById} from "../../shared/series.mjs";
import {getProduct,parameterLimits} from "../../shared/catalog.mjs";
import {portsFor} from "../../shared/project.mjs";
import {chainLayout,liftOptions} from "../../shared/lift.mjs";
import {PARAM_LABELS} from "./CatalogView.jsx";
import {openPorts, placeEquipment, placementDefaults, recipes, liftLines} from "../../shared/layout.mjs";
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

// Keep incomplete numbers in the dialog. A pending edit must never submit a stale preview.
function placementFields(asset,item,params,target,catalog){
  const limits=parameterLimits(getProduct(item.type,catalog),params);
  const fields=[];
  const add=(key,label=PARAM_LABELS[key],options)=>fields.push({key,label,options,...limits[key]});
  add("length",item.type==="curve"?"转弯半径":"设备长度");
  if(!target)add("height",item.type==="lift"?"低位输送面":"入口高度");
  if(item.type==="lift")add("liftHeight");
  if(params.rise!==undefined){add("rise","进出口高差");add("landing");}
  if(params.rollerPitch)add("rollerPitch","辊距",asset==="studio.lrca"?[60,90,120,150]:[60,90,120]);
  if(params.turnAngle)add("turnAngle","转弯角度",[-90,-60,-45,-30,30,45,60,90]);
  if(params.branchAngle)add("branchAngle","支路角度",[-45,-30,30,45]);
  return fields;
}

function MachinePreview({asset,item,params}){
  const canvas=useRef(null),preview=useRef(null);
  const [top,setTop]=useState(false);
  const [fallback,setFallback]=useState(false);
  const [rendered,setRendered]=useState("");
  const signature=params?JSON.stringify([asset,params,top]):"";
  useEffect(()=>{
    const element=canvas.current;
    const lost=()=>setFallback(true);
    element.addEventListener("webglcontextlost",lost);
    return ()=>{
      element.removeEventListener("webglcontextlost",lost);
      preview.current?.dispose();
      preview.current=null;
    };
  },[]);
  useEffect(()=>{
    if(!signature||fallback)return;
    // Avoid rebuilding a full assembly for every intermediate keystroke.
    const timer=setTimeout(()=>{
      try{
        const element=canvas.current;
        if(!preview.current){
          if(!element.getContext("webgl2",{antialias:true,alpha:true,preserveDrawingBuffer:true})){
            setFallback(true);
            return;
          }
          preview.current=createAssetPreview(element,800,400);
        }
        const [id,config,view]=JSON.parse(signature);
        preview.current.render(id,config,view);
        setRendered(signature);
      }catch(error){
        console.warn("选型预览不可用",error);
        setFallback(true);
      }
    },100);
    return ()=>clearTimeout(timer);
  },[signature,fallback]);
  const ready=signature&&signature===rendered&&!fallback;
  const next=top?"立体图":"俯视图";
  return <button className="product-image" type="button" disabled={!ready}
    aria-label={ready?item.name+"，切换到"+next:item.name+"预览"} onClick={()=>setTop(!top)}>
    <canvas ref={canvas} data-testid="series-preview" hidden={!ready}
      style={{width:"100%",height:"100%",objectFit:"contain"}}/>
    {fallback&&<ProductSketch type={item.type} assetId={asset}/>}
    <span className="product-index" style={{color:"#315779",background:"#f8fafce6"}}>{fallback?"默认机型图":!signature?"请先调整参数":ready?"切换到"+next:"正在生成预览"}</span>
  </button>;
}

export default function SeriesPicker({project,catalog,selectedId,initial,onClose,onPlace,onLine}){
  const [asset,setAsset]=useState(initial);
  const [recipe,setRecipe]=useState("");
  const [width,setWidth]=useState("");
  const [edits,setEdits]=useState({});
  const item=choices[asset];
  const ports=project.nodes.flatMap(n=>openPorts(project,n).map(port=>({n,port})));
  const auto=ports.findLastIndex(({n,port})=>port.kind==="output"&&(!selectedId||n.id===selectedId));
  const [index,setIndex]=useState(auto);
  const target=ports[index];
  const option={type:item.type,assetId:asset,anchorId:target?.n.id,portId:target?.port.id};
  const params=!target&&width?{width:Number(width)}:{};
  const defaults=placementDefaults(item.type,asset,target?.port.width??params.width,catalog);
  const fields=placementFields(asset,item,defaults,target,catalog);
  let result,problem;
  try{
    for(const {key,label,min,max} of fields){
      if(edits[key]===undefined)continue;
      const value=Number(edits[key]);
      const metric=key==="rollerPitch"?value/1000:key.endsWith("Angle")?value*Math.PI/180:value;
      if(!edits[key]||!Number.isFinite(metric)||metric<min||metric>max)
        throw new Error(label+"请填写 "+min+" 至 "+max+" 米的数值。");
      params[key]=metric;
    }
    if(item.type==="lift")params.liftMode=Number(edits.liftMode??1);
    option.params=params;
    result=placeEquipment(project,option,catalog);
    problem=result.problems.find(i=>i.severity==="error"&&i.code!=="LOOP_OPEN")?.message;
  }catch(error){problem=error.message;}
  const p=result?.node.params;
  const ends=p?portsFor(result.node):[];
  const chain=p&&asset==="studio.lsl"?chainLayout(p):null;
  const steps=recipes[recipe]?.steps;
  const descent=steps?.findIndex(step=>step[3]?.liftMode<0)??-1;
  const feedIndex=recipe.startsWith("duplex")?(descent+1)%steps.length:0;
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
        {["整线方案","连续式提升机接驳","往复式提升机接驳"].map((group,index)=>
          <optgroup label={group} key={group}>
            {Object.entries(recipes).filter(([key])=>index===0?!liftLines[key]:key.startsWith(index===1?"lsl":"lsw"))
              .map(([key,r])=><option value={key} key={key}>{r.name} · {r.steps.length} 台</option>)}
          </optgroup>)}
      </select>
    </div>
    {steps?<section className="inspector-section">
      <h3>布置顺序</h3>
      {liftLines[recipe]&&<p>入口高 {metres(0.8+liftLines[recipe].feedLevel)} · 出口高 {metres(0.8+(liftLines[recipe].feedLevel?0:steps[1][3].liftHeight))} · 有效宽度 0.8 米</p>}
      {recipe.startsWith("duplex")&&<p>{recipe==="duplexZ"?"从下降机出口送入，绕过下层弯道后上升，经上层弯道返回下降机。":"下层正送，远端上升，上层回送，近端下降接回第 1 台。"}默认循环 8 箱。</p>}
      {steps.map(([code,anchor,port],i)=>{
        const s=choices["studio."+code];
        return <div className="selected-product" key={i}>
          <ProductSketch type={s.type} assetId={"studio."+code} compact/>
          <div><h3>{i+1}. {s.name}</h3><small>{i===feedIndex?"主线进料":anchor===null?"下层独立进料":port==="branch"?
            (steps[anchor][0]==="brca"?"送入第 "+(anchor+1)+" 台的支路入口":"接第 "+(anchor+1)+" 台的分流出口"):
            "接第 "+(anchor===undefined?(i||steps.length):anchor+1)+" 台的主出口"}</small></div>
        </div>;
      })}
      <p className="muted">将整线作为新方案打开。请根据现场复核尺寸、载荷和节拍。</p>
    </section>:<>
      <div className="field">
        <label htmlFor="series">设备机型</label>
        <select id="series" data-testid="series-choice" value={asset} onChange={e=>{setAsset(e.target.value);setEdits({});}}>
          {Object.entries(choices).map(([id,s])=><option key={id} value={id}>{s.name}</option>)}
        </select>
      </div>
      <MachinePreview asset={asset} item={item} params={p}/>
      <p>{item.guide}</p>
      <div className="field">
        <label htmlFor="attachment">接驳位置</label>
        <select id="attachment" data-testid="series-port" value={index} onChange={e=>{setIndex(Number(e.target.value));setEdits(({height,...rest})=>rest);}}>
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
      {item.type==="lift"&&<label className="field">进出料方向
        <select data-testid="place-liftMode" value={edits.liftMode??1}
          onChange={e=>setEdits({...edits,liftMode:e.target.value})}>
          {liftOptions(asset).map(o=><option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </label>}
      <div className="field-grid">
        {fields.map(({key,label,options,min,max,step})=>{
          const unit=key.endsWith("Angle")?"°":key==="rollerPitch"?"mm":"m";
          const value=edits[key]??(options?Math.round(defaults[key]*(unit==="°"?180/Math.PI:1000)):defaults[key]);
          const props={id:"place-"+key,"data-testid":"place-"+key,value,
            onChange:e=>setEdits({...edits,[key]:e.target.value})};
          return <div className="field" key={key}>
            <label htmlFor={props.id}>{label}（{unit}）</label>
            {options?<select {...props}>{options.map(v=><option key={v} value={v}>{v}</option>)}</select>:
              <div className="input-unit"><input {...props} type="number" min={min} max={max} step={step}/></div>}
          </div>;
        })}
      </div>
      {problem?<p role="alert" data-testid="placement-error">{problem}</p>:p&&<p data-testid="placement-summary">
        {target?(target.port.kind==="input"?"从入口反向接入":"从出口顺向延伸"):"新建独立段"} ·
        {item.type==="curve"?" 半径 ":" 长 "}{metres(p.length)} · 宽 {metres(p.width)} ·
        入口高 {metres(ends[0].position.y)} · 出口高 {metres(ends.find(e=>e.id==="out").position.y)}
      </p>}
      {chain&&!problem&&<p className="field-help" data-testid="placement-carriers">
        全链 {chain.count} 块托板 · 节距 {Math.round(chain.pitch*1000)} mm · 含进出料段最多 {chain.capacity} 件
      </p>}
      {result?.problems.filter(i=>i.severity==="warning").map(i=><p className="field-help" key={i.code}>{i.message}</p>)}
      <small className="muted">添加后仍可改参数。尺寸和载荷需工程复核。</small>
    </>}
  </Modal>;
}
