import {useEffect,useRef,useState} from 'react';
import {Icon} from '../ui/icons.jsx';
import {equipmentView,openCargo} from './scene.js';
import {insideFloor} from './floor-operations.js';
import FreightFlows from './FreightFlows.jsx';
import manifest from '../simready-assets.json';
import workerAsset from './worker-asset.json';
import './cargo.css';

const views=[
  ['overview','主站房全景','装卸、分拣与组板','site'],
  ['sorting','自动分拣环线','交叉带与供包台','orbit'],
  ['chutes','滑槽卸载','滚筒滑槽与回流线','shuffle'],
  ['pallet','空托盘系统','拆盘、转向与移载','box'],
  ['dock','装卸交接','调平台与交接辊道','site'],
  ['tables','组板作业','理货、组板与系网','box'],
];
const modes=[['3d','三维演示'],['overlay','图纸叠合'],['paper','工艺原图']];
const layers=[['both','上下层同看'],['upper','上层分拣环线'],['lower','下层空托盘']];
const replayLabels={feed:'斜向供包',unload:'滑槽卸载',stack:'格口人工码盘',release:'底部拆盘',turn:'托盘转向',transfer:'顶升移载',chain:'横向链条输送',meter:'收货扫码称重',distribute:'分流排队',truck:'货车卸货',raise:'交接台升降',handoff:'整板交接',build:'纸箱组板',supply:'叉车送料'};
const capture=new URLSearchParams(location.search).has('capture');

function describe(key,d,selection,station){
  const eq=d.site?.distributionEquipment;
  const workface=key==='overview' && selection && station?.key && station;
  if(workface){
    if(workface.handlingArea){
      const f=d.site.floorOperations,within=at=>insideFloor(workface.outline,...at),metrics=[];
      const bays=d.site.staging.filter(p=>within(p.at)).length,scales=d.site.floorScales.filter(within).length;
      const offices=(f.handling.offices||[]).filter(({bounds:[a,b]})=>within(a.map((v,i)=>(v+b[i])/2))).reduce((n,o)=>n+o.rooms,0);
      if(scales)metrics.push(['整托地磅',scales+' 台']);
      if(bays)metrics.push(['图示货位',bays+' 处']);
      if(offices)metrics.push(['货运操作间',offices+' 间']);
      if(workface.key==='oldTransfer')metrics.push(['平台图示板位',f.existing.positions.length+' 处'],['货载形式','整板、散件']);
      if(workface.key==='bufferLots')metrics.push(['暂存货架',f.agv.stands.length+' 个'],['交接位',f.agv.handover.length+' 处']);
      if(!metrics.length)metrics.push(['区域用途',workface.label]);
      return {sheet:d.site.reference,parts:workface.sheet,note:workface.note,metrics};
    }
    if(workface.planCut)return {sheet:d.site.reference,parts:workface.sheet,note:workface.note,
      metrics:[['展示范围','首层主要墙线'],['功能用途','辅助用房'],['建筑立面','待建筑图核对']]};
    const facts=({canopy:[['主跨 / 外挑','34 / 5.5 m'],['工艺净高','5 m']],
      inWork:[['作业对象','进港快件、物品'],['作业环节','上线、查验、放行交接'],['异常批次','暂扣、超期暂存']],
      inReview:[['作业内容','交接、复核、出件'],['工位配置','查验台、开箱复核台']],
      inHolding:[['批次状态','暂扣、超期'],['周转器具','周转笼车、托盘']],
      floorWeigh:[['电子地磅',d.site.floorScales.length+' 台'],['台面 / 称量','4 × 4 m / ≥7 t'],['配套','称重显示、打印机']],
      manual:[['直行出料','4 处'],['平带 / 坡降滚筒','1.60 / 2.00 m']],
      equipment:[['三层架外廓','3.39 × 2.44 × 3.20 m'],['本期 / 利旧','40 / 48 个']]})[workface.key];
    return {sheet:workface.independent?{sheet:workface.sheet.split(/[、 ·]/)[0]}:d.site.reference,parts:workface.sheet,note:workface.note,
      metrics:facts || [['所属区域',workface.independent?'独立工序示意':'主站房作业区'],['货载与动作','演示设定']]};
  }
  if(key==='overview' && selection==='收货安检')return {sheet:d.site.reference,parts:'PR0020-F1005 至 F1007',
    note:'收货计量后，纸箱沿输送带进入 X 光机，判图在操作台完成，需要开包时转入人工复核台处理。',
    metrics:[['机检设备','货物 X 光机'],['配套工位','判图台、人工复核台'],['作业模式','过机判图、按需复核']]};
  if(key==='sorting' && selection?.startsWith('供包台 ')){
    const s=d.sorter,f=s.feedDeck;
    if(f){
      const [a,b]=s.feeds[Number(selection.split(' ')[1])-1];
      const angle=Math.atan2(Math.abs(b[1]-a[1]),Math.abs(b[0]-a[0]))*180/Math.PI;
      const lengths=f.rows.map(([start,end])=>(end-start).toFixed(2)).join('、');
      return {sheet:s.reference,parts:'PR0020-1001、F1009、F1013',
        note:`排队带向下送料，包裹经五排短带斜向汇入交叉带环线，各排有效带长依次约 ${lengths} 米。`,
        metrics:[['与环线夹角（图测）','约 '+Math.round(angle)+'°'],['短带区总宽（图测）','约 '+f.width.toFixed(2)+' m'],['每排短带',f.strips+' 条，单条约 '+f.stripWidth.toFixed(2)+' m']]};
    }
    return {sheet:s.reference,parts:s.partsSheet,note:'三路五段式供包台斜向汇入交叉带分拣环线。',
      metrics:[['供包支路',s.feeds.length+' 路'],['供包台','五段式']]};
  }
  if(key==='overview' && selection==='空托盘原位剖视')return {...describe('pallet',d),note:'上层环线和滑槽淡化后，可在主站房原位查看拆盘机、旋转台、横向输送链和九条移载支路。'};
  if(key==='sorting' && selection==='收货扫码称重')return {sheet:d.site.reference,parts:eq?.receipts?'PR0020-F1004 至 F1007':d.site.receiptParts||'PR0020-F1004',note:'收货线将散件送过三面读码与体积测量装置，再由称重皮带完成计量。',metrics:[['条码识读','三面'],['称重皮带','1.60 × 0.80 m'],['输送面高度','0.80 m']]};
  if(key==='overview' && d.site?.floorOperations){
    const f=d.site.floorOperations,sheet=d.site.reference;
    if(selection==='整板交接地轨')return {sheet,parts:'PR0020-1001、F1013',note:'两组地轨基础从整板交接辊道末端沿地面延伸至待运区，服务整板水平转运。',metrics:[['地轨基础',f.tracks.length+' 组'],['单组长度','100.5 m'],['轨距','2.50 m']]};
    if(selection==='AGV 暂存工位')return {sheet,parts:'PR0020-F1018',note:'三排主货架与侧边交接位紧邻暂存皮带，潜伏式 AGV 可直接驶入货架底部搬运。',metrics:[['暂存货架',f.agv.stands.length+' 位'],['侧向交接位',f.agv.handover.length+' 位'],['潜伏式 AGV',f.agv.vehicles.length+' 台']]};
    if(selection==='待运区与复重秤')return {sheet,parts:'PR0020-F1022、F1023',note:'涵盖理货与待运场坪，复重秤旁设磅房和业务用房，保留拖车停靠与调车作业空间。',metrics:[['复重秤',d.site.reweigh.length+' 台'],['相邻用房',f.booths.length+' 组'],['集装拖斗',(f.tow.dollies.length+(d.site.freight?.secondTrain.dollies.length||0))+' 节']]};
    if(selection==='利旧作业平台')return {sheet,parts:'PR0020-1001 利旧设备图层',note:'平台一侧为滚珠台面，上有六处图示摆位。台面按平面图定位，高度与滚珠外观用于演示。',metrics:[['作业平台','1 处'],['台面图示板位',f.existing.positions.length+' 处']]};
    return {sheet,parts:d.site.freight?'PR0020-1001 至 1003、S1001、S1002':'PR0020-1001、F1013、F1018、F1022',note:d.site.freight?'点击场内标签查看工位作业，点击地面查询区域功能；左下角可切换出港、进港与中转业务流程。':'两组地轨从整板交接辊道延伸至场坪，点击场内标签可直达各工艺工位。',metrics:[['装卸月台',d.dock.levellers.length+' 处'],['打板台位',d.tables.places.length+' 处'],['空托盘支路',d.pallet.tails.length+' 路']]};
  }
  if(key==='sorting' && eq){
    if(selection==='排队与供包接头')return {sheet:d.sorter.reference,parts:'PR0020-F1009 至 F1011、F1013',note:'包裹从分配主线转入排队皮带，经斜切端部平稳转入五段供包台侧边。',metrics:[['供包支路',d.sorter.feeds.length+' 路'],['排队皮带宽','1.20 m'],['排队带高度','3.55 m']]};
    if(selection==='分配线末端滑板')return {sheet:d.sorter.reference,parts:'PR0020-F1009',note:'分配线末端经 D01-022 过渡滑板衔接下方平行带，完成来件承接与回流。',metrics:[['设备编号','D01-022'],['滑板长 × 宽','0.90 × 1.20 m'],['入口 / 出口','3.55 / 3.08 m']]};
    if(selection==='暂存与汇流')return {sheet:d.sorter.reference,parts:'PR0020-F1016 至 F1018',note:'三道暂存带与一道回送带通过端部移载台交接，旁侧汇流线爬升后侧向汇入分配主线。',metrics:[['暂存 / 回送','3 道 / 1 道'],['双向移载台','10 台'],['暂存带高度','0.80 m']]};
  }
  if(key==='pallet')return {sheet:d.pallet.reference,parts:d.pallet.partsSheet,note:'平面塑料托盘拆垛后转向，经九台横向链条输送机分两组输送，各支路在 0.80 米处顶升滚筒接盘。',metrics:[['拆盘机 / 旋转台','各 2 台'],['横向链条输送机',d.pallet.transfers.length+' 台'],['托盘尺寸','1.20 × 1.00 m']]};
  if(key==='dock')return {sheet:d.dock.reference,parts:d.dock.partsSheet,note:'叉车经调平台卸货；整板交接台升至 0.508 米与固定辊道对平后，按 18 米/分交板。',metrics:[['汽车调平台',d.dock.levellers.length+' 台'],['升降交接台',d.dock.handoffs.length+' 台'],['固定辊道',d.dock.handoffs.reduce((n,s)=>n+s.length-2,0)+' 台']]};
  if(key==='tables')return {sheet:d.tables.reference,parts:d.tables.partsSheet,note:'叉车将托货送至打板台旁，作业员逐箱组板，成板后系网转运。',metrics:[['打板台位',d.tables.places.length+' 处'],['台面尺寸',d.tables.size.join(' × ')+' m'],['台面高度',d.tables.height+' m']]};
  if(key==='overview')return {sheet:d.sorter.reference,parts:d.dock.partsSheet+'、'+d.tables.partsSheet,note:'环线下方设有空托盘供盘网络，点击「下层空托盘」可原位查看拆盘、转向与九条移载支路。',metrics:[['装卸月台',d.dock.levellers.length+' 处'],['打板台位',d.tables.places.length+' 处'],['空托盘支路',d.pallet.tails.length+' 路']]};
  if(key==='chutes')return {sheet:d.sorter.reference,parts:d.sorter.partsSheet,note:'九道滚筒滑槽末端均设缓冲平段，环内第二支路转弯标高 1.50 米，平稳衔接格口码盘作业。',metrics:[['滚筒滑槽',d.sorter.chutes.length+' 道'],['入口高度',d.sorter.chuteTop.toFixed(2)+' m'],['末端高度',d.sorter.chuteBottom.toFixed(2)+' m']]};
  return {sheet:d.sorter.reference,parts:d.sorter.partsSheet,note:'收货线完成扫码、测体积和称重，三路五段供包台斜向交件，环线上配备五面读码器。',metrics:[['环线小车',d.sorter.carts+' 台'],['五段供包台',d.sorter.feeds.length+' 路'],['输送面高度',d.sorter.deck.toFixed(2)+' m']]};
}

export default function CargoApp(){
  const canvas=useRef(null), engine=useRef(null),tap=useRef(null);
  const [data,setData]=useState(null),[status,setStatus]=useState('正在加载工艺场景…'),[error,setError]=useState('');
  const [view,setView]=useState('overview'),[mode,setMode]=useState('3d'),[focus,setFocus]=useState(-1);
  const [layer,setLayer]=useState('both');
  const [paused,setPaused]=useState(false),[speed,setSpeed]=useState(1);
  const [filmAction,setFilmAction]=useState('');
  const [flow,setFlow]=useState('工位速览'),[step,setStep]=useState(''),[showBatch,setShowBatch]=useState(true);
  const [mobileTags,setMobileTags]=useState(false);
  const [freeBrowse,setFreeBrowse]=useState(false);
  const [floorPick,setFloorPick]=useState(null);
  const [factsOpen,setFactsOpen]=useState(false);
  const [activeCue,setActiveCue]=useState('');
  useEffect(()=>{
    let active=true,scene;
    openCargo(canvas.current,s=>active && setStatus(s),v=>active && setFreeBrowse(v)).then(value=>{
      scene=value;if(!active){scene.dispose();return;}
      engine.current=value;window.__cargo=value;document.title=value.data.title+' · 货站三维工艺系统';
      setData(value.data);setFocus(value.initialFocus);setStatus('');
    }).catch(e=>{if(active){console.error(e);setError(e.message.includes('布局') || e.message.includes('尚未配置')?e.message:'设备模型或图纸加载失败，请检查数据服务并确认浏览器已启用图形加速。');}});
    return ()=>{active=false;scene?.dispose();if(window.__cargo===scene)delete window.__cargo;};
  },[]);
  useEffect(()=>{
    if(!factsOpen)return;
    const onKey=e=>{if(e.key==='Escape')setFactsOpen(false);};
    window.addEventListener('keydown',onKey);
    return ()=>window.removeEventListener('keydown',onKey);
  },[factsOpen]);
  const subject=equipmentView(view,layer);
  const panorama=view==='overview' && mode==='3d';
  function show(v=view,m=mode,i,nextLayer=v==='sorting' && v===view?layer:'both'){
    const selected=engine.current?.show(v,m,i,nextLayer) ?? -1;
    setStep('');setFloorPick(null);setActiveCue('');setFactsOpen(false);
    setView(v);setMode(m);setFocus(selected);setLayer(nextLayer);if(capture)setFilmAction('');
  }
  function selectLayer(next){
    if(next!==layer)show(view,mode,equipmentView(view,next)===subject?focus:-1,next);
  }
  const machines=engine.current?.plant;
  const inspection=engine.current?.inspectionCue;
  const replayCues=({pallet:machines?.pallet,sorting:machines?.sorting,chutes:machines?.sorting,dock:machines?.dockOps,tables:machines?.packing})[subject]?.cues;
  function replay(id,cue){
    const scene=engine.current;
    const stayOnLower=view==='sorting' && layer==='lower' && cue.view==='pallet';
    show(stayOnLower?view:cue.view,'3d',cue.focus);scene.seek(cue.time);
    scene.setSpeed(1);scene.setPaused(false);setSpeed(1);setPaused(false);setActiveCue(id);
    if(capture)setFilmAction(replayLabels[id] || id);
  }
  const isMeter=data?.site && subject==='sorting' && focus===data.sorter.feeds.length;
  const active=views.find(([id])=>id===subject),devices=engine.current?.nav[subject]||[];
  const sideRoomView=view==='overview' && !freeBrowse && !!devices[focus]?.planCut;
  const selection=mode==='3d' || sideRoomView?devices[focus]?.label:undefined;
  const separate=panorama && devices[focus]?.independent;
  const guided=!!step && flow!=='工位速览' && mode==='3d';
  const sample=panorama && !freeBrowse && ['inWork','inReview','inHolding'].includes(devices[focus]?.key);
  const detail=data && (freeBrowse?describe('overview',data,'全站房物流范围'):describe(subject,data,selection,devices[focus]));
  const factsLabel=sideRoomView?'建筑资料':'设备资料';
  let reading=detail?.note;
  if(data && view==='sorting' && focus<0 && layer==='both')
    reading=`交叉带输送面高 ${data.sorter.deck.toFixed(2)} 米。环线下方的空托盘线向滑槽末端供盘，切换设备层可查看交接位置。`;
  if(data && view==='sorting' && layer==='lower' && Number.isFinite(data.pallet.chainDeck))
    reading=`拆盘后，托盘经旋转台进入 ${data.pallet.chainDeck.toFixed(2)} 米高的横向链条线，再由 ${data.pallet.deck.toFixed(2)} 米高的滚筒支路送到滑槽卸货侧。`;
  return <div className={'cargo-shell'+(capture?' cargo-film':panorama?' cargo-overview':'')}>
    <header className="cargo-header">
      <span className="cargo-brand"><Icon name="plane" size={22}/></span>
      <div className="cargo-head-title"><h1>{data?.title || '机场货站'}<span>货站工艺系统</span></h1><p>{data?.subtitle || '工艺布局'}</p></div>
      {detail && <button type="button" className="cargo-facts-trigger" aria-expanded={factsOpen} aria-controls="cargo-facts-panel" onClick={()=>setFactsOpen(o=>!o)}>
        <Icon name="tag" size={14}/>{factsLabel}</button>}
      <span className="cargo-head-state"><i/>工艺仿真</span>
    </header>
    <aside className="cargo-side"><h2>工艺区域</h2>
      <nav aria-label="工艺区域">{views.map(([id,name,sub,icon])=><button type="button" key={id} data-area={id} aria-pressed={view===id} onClick={()=>show(id,mode)} disabled={!data}>
        <span className="cargo-nav-icon"><Icon name={icon} size={18}/></span><span className="cargo-nav-text"><strong>{name}</strong><small>{sub}</small></span></button>)}</nav>
      {factsOpen && <div className="cargo-facts-backdrop" onClick={()=>setFactsOpen(false)} aria-hidden="true"/>}
      {detail && <section id="cargo-facts-panel" className={'cargo-facts'+(factsOpen?' is-open':'')}>
        <div className="cargo-facts-head"><h3>{factsLabel}</h3>
          <span className="cargo-facts-live"><i/>工艺仿真</span>
          <button type="button" className="cargo-facts-close" aria-label="关闭资料" onClick={()=>setFactsOpen(false)}>关闭</button>
        </div>
        <dl>{detail.metrics.map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        <small className="cargo-facts-sheet"><span>{sideRoomView?'依据图纸':'设备表'}</span><code>{detail.parts}</code></small>
        <details className="cargo-sources"><summary>模型来源与说明</summary>
          <p>设备资产由 NVIDIA SimReady 提供，CodePawl 转换，按 CC BY 4.0 授权使用。模型在本演示中组合、缩放并编排动作。</p>
          <p><a href={manifest.source.originalUrl} target="_blank" rel="noreferrer">NVIDIA 原始资产</a> · <a href={manifest.source.datasetUrl+'/tree/'+manifest.source.revision} target="_blank" rel="noreferrer">转换资产版本</a> · <a href={manifest.source.licenseUrl} target="_blank" rel="noreferrer">CC BY 4.0</a></p>
          <p>作业员由 {workerAsset.creator} 制作，使用 {workerAsset.license} 授权。人物动作、货物数量、室内家具和部分设备外形用于工艺演示。</p>
          <a href={workerAsset.source} target="_blank" rel="noreferrer">人物模型与授权</a>
        </details>
      </section>}
    </aside>
    <main className="cargo-main"><canvas ref={canvas} tabIndex={data && panorama?0:-1} aria-label={panorama?'主站房全景自由视角':'货站物流设备三维视窗'}
      onPointerDown={e=>{setFloorPick(null);tap.current=panorama && !separate && e.isPrimary && e.button===0?[e.pointerId,e.clientX,e.clientY]:null;}}
      onPointerMove={e=>{const t=tap.current;if(t && Math.hypot(e.clientX-t[1],e.clientY-t[2])>6)tap.current=null;}}
      onPointerCancel={()=>{tap.current=null;}}
      onPointerUp={e=>{const t=tap.current;tap.current=null;if(t?.[0]===e.pointerId && Math.hypot(e.clientX-t[1],e.clientY-t[2])<=6)setFloorPick(engine.current?.inspectFloor(e.clientX,e.clientY));}}
      onWheel={()=>{if(floorPick)setFloorPick(null);}} onKeyDown={()=>{if(floorPick)setFloorPick(null);}}/>
      {detail && <div className="cargo-caption"><span className="cargo-caption-meta">{detail.sheet.sheet}　·　{separate?'独立工序示意':sideRoomView && mode==='3d'?'首层剖视':sample?'作业工位示意':'1∶'+detail.sheet.scale}</span><h2>{freeBrowse?'主站房自由浏览':selection || (view==='overview' && mode==='3d'?'主站房作业联动':active[1])}</h2>
        {freeBrowse && selection && <small className="cargo-caption-last">上次定位　{selection}</small>}
        {data?.site?.floorOperations && panorama && (focus<1 || freeBrowse) &&
          <small className="cargo-floor-key">{data.site.floorOperations.handling?
            <><i className="receipt"/>收货 <i className="dispatch"/>提发货 <i className="transfer"/>周转</>:
            <><i/>理货与待运</>} <b/>作业区界</small>}
        {panorama && data?.site?.freight && !separate && <div className="cargo-toggles">
          <label className="cargo-batch-toggle"><input type="checkbox" checked={showBatch} onChange={e=>{
            engine.current.hall.freight.setBatchVisible(e.target.checked);setShowBatch(e.target.checked);
          }}/>周转作业示例</label>
          <label className="cargo-batch-toggle cargo-mobile-tags">
            <input type="checkbox" checked={mobileTags} onChange={e=>setMobileTags(e.target.checked)}/>显示工位标签</label>
        </div>}
        {panorama && <details className="cargo-camera-help"><summary>自由视角操作</summary>
          <p>左键拖动旋转，右键拖动平移，滚轮朝指针位置缩放。</p>
          {data?.site?.freight && !separate && <p>点击地面可在底栏查看区域功能。</p>}
          <p>点击场景后，可用 W / S 前后移动，A / D 左右移动，Q 降低，E 升高。</p>
          <p>触屏支持单指旋转，双指平移或捏合缩放。</p>
        </details>}
        {view==='sorting' && <div className="cargo-layers" role="group" aria-label="设备分层">{layers.map(([id,label])=>
          <button key={id} type="button" data-layer={id} aria-pressed={layer===id} onClick={()=>selectLayer(id)}>{label}</button>)}</div>}
      </div>}
      <div className="cargo-projections" role="group" aria-label="查看方式">{separate?<button type="button" className="cargo-back-hall" onClick={()=>show('overview','3d',0)}><Icon name="previous" size={14}/>返回主站房</button>:modes.map(([id,name])=><button key={id} type="button" data-projection={id} aria-pressed={mode===id}
        onClick={()=>{if(!(panorama && id===mode))show(view,id,view==='overview' && id==='3d'?undefined:focus);}} disabled={!data}>{view==='overview' && data?.site?.freight && id==='paper'?'物流图层':name}</button>)}</div>
      {data && panorama && !separate && <div className={'cargo-map-tags'+(data.site?.freight && !mobileTags?' cargo-touch-clear':'')}>
        {[...devices.flatMap((n,i)=>n.key==='inWork'?[['inWork','进港快件查验','overview',i]]:[]),
          ['pallet','下层空托盘','overview',1],['dock','装卸交接','dock',-1],['sorting','自动分拣环线','sorting',-1],['tables','组板作业','tables',engine.current.packingLabel],
          ...(data.site?[['meter','收货计量','sorting',data.sorter.feeds.length]]:[]),
          ...(inspection && focus!==inspection.focus?[['inspection','收货安检','overview',inspection.focus]]:[]),
          ...(data.site?.floorOperations?[['tracks','整板交接地轨','overview',2],['agv','AGV 暂存','overview',3],
            ['apron','待运与复重','overview',4],['legacy','利旧平台','overview',5]]:[]),
          ...devices.flatMap((n,i)=>n.planCut || ['manual','inbound','pickup','transfer','crossWait','expressWait','outPacking','floorWeigh','inOnline','inReview','inHolding','outReceipt','inDispatchArea'].includes(n.key)?[[n.key,n.label,'overview',i]]:[])].map(([id,label,area,target])=>
          <button key={id} type="button" data-tag={id} ref={el=>engine.current?.tag(id,el)} onClick={()=>show(area,'3d',target)}>{label}</button>)}</div>}
      {mode==='overlay' && <div className="cargo-legend">
        {subject!=='pallet' && <><i/>{sideRoomView?'辅房主要墙线':subject==='overview' && data?.site?.freight?.sideRooms?'设备轮廓与辅房墙线':'设备中心线及轮廓'}</>}
        {layer!=='upper' && ['sorting','chutes','pallet','overview'].includes(subject) && <><i className="cargo-lower"/>空托盘线</>}
        <b/>工艺图线</div>}
      {data?.site?.freight && (panorama || guided) && <FreightFlows scene={engine.current} flow={flow} setFlow={value=>{
        setFlow(value);setStep('');if(!panorama)show('overview','3d',0);
      }} selection={step} onVariant={()=>show('overview','3d',engine.current.nav.overview.findIndex(n=>n.key==='inWork'))}
        onStep={(name,cue)=>{replay(name,cue);setStep(name);}}/>}
      {data && !data.site?.freight && panorama && <div className="cargo-flow" aria-label="作业流程">
        <div className="cargo-flow-steps" data-kind="parcel" aria-label="散件"><span className="cargo-flow-badge">散件</span>{(data.site?[['收货计量',machines.sorting.cues.meter]]:[]).concat([
          ...(inspection?[['收货安检',inspection]]:[]),
          ['斜向供包',machines.sorting.cues.feed],['滑槽卸载',machines.sorting.cues.unload],['格口码盘',machines.sorting.cues.stack]]).map(([name,cue],i)=>
          <span key={name} className="cargo-flow-step">{i>0 && <i className="cargo-flow-arrow" aria-hidden="true">→</i>}<button type="button" onClick={()=>replay(name,cue)}>{name}</button></span>)}</div>
        <div className="cargo-flow-steps" data-kind="pallet" aria-label="板货"><span className="cargo-flow-badge">板货</span>{[['叉车送料',machines.packing.cues.supply],['组板',machines.packing.cues.build],['整板交接',machines.dockOps.cues.handoff]].map(([name,cue],i)=>
          <span key={name} className="cargo-flow-step">{i>0 && <i className="cargo-flow-arrow" aria-hidden="true">→</i>}<button type="button" onClick={()=>replay(name,cue)}>{name}</button></span>)}</div>
      </div>}
      {mode==='3d' && replayCues && !guided && <div className="cargo-replay" role="group" aria-label="工艺动作回放">
        <span className="cargo-replay-label">动作回放</span>{Object.entries(replayCues).filter(([,cue])=>layer!=='upper' || cue.view==='sorting').map(([id,cue])=>
          <button type="button" key={id} data-cue={id} aria-pressed={activeCue===id} onClick={()=>replay(id,cue)}>{replayLabels[id]}</button>)}</div>}
      {data && (engine.current.missingCartons>0 || engine.current.missingWorker) && <div className="cargo-asset-notice" role="status">
        {engine.current.missingCartons>0 && <>有 {engine.current.missingCartons} 款纸箱模型未载入，已启用默认模型。</>}
        {engine.current.missingWorker && <>作业员已用简化模型显示。补齐人物资源后刷新即可查看完整模型。</>}</div>}
      {data && data.sorter.chuteFlat===undefined && !engine.current.missingCartons && !engine.current.missingWorker && <div className="cargo-asset-notice" role="status">当前载入旧版布局数据，更新配套文件后可查看完整尺寸。</div>}
      {(status && !data || error) && <div className={'cargo-loading'+(error?' is-error':'')} role={error?'alert':'status'}>{error || status}
        {error && <button type="button" onClick={()=>location.reload()}>重新加载</button>}</div>}
    </main>
    <footer className="cargo-bottom"><div className="cargo-reading" data-state={floorPick?'picked':freeBrowse?'browse':'normal'} aria-live="polite"><strong>{floorPick?'所选地面 · '+floorPick[0]:freeBrowse?'主站房作业区':mode==='3d'?(devices[focus]?.key?selection:selection==='收货安检'?'货物过机与人工复核':isMeter?'收货计量工位':active[2]):mode==='paper'?'工艺图纸局部':'图模位置对照'}</strong>
      <span>{floorPick?floorPick[1]:freeBrowse?'点击地面查看区域功能，点击工位标签查看作业详情。':mode==='3d'?reading:mode==='paper' && view==='sorting'?'原图保留全部工艺线条，可用滚轮缩放、拖动平移。':'按工艺原方向俯视，可用滚轮缩放、拖动平移。'}</span></div>
      <div className="cargo-actions">
        {devices.length>0 && (view!=='overview' || mode==='3d') && <select aria-label={view==='overview'?'总览范围':'设备定位'} value={focus} onChange={e=>show(view,mode,Number(e.target.value))}>
          <option value={-1}>{view==='overview'?'重点工位联动':['dock','tables'].includes(view) && mode==='3d'?'作业视角':'区域全貌'}</option>{devices.map((x,i)=><option key={x.label} value={i}>{x.label}</option>)}</select>}
        {mode==='3d' && <><button type="button" className="cargo-play-btn" data-paused={paused || undefined} disabled={!data} onClick={()=>{engine.current?.setPaused(!paused);setPaused(!paused);}}>
          <Icon name={paused?'play':'pause'} size={15}/>{paused?'继续':'暂停'}</button>
          <select aria-label="演示倍速" value={speed} onChange={e=>{const s=Number(e.target.value);setSpeed(s);engine.current?.setSpeed(s);}}>
            {[.5,1,2,4].map(s=><option key={s} value={s}>{s} 倍速</option>)}</select></>}
        <button type="button" className="cargo-reset-btn" aria-label={panorama?'回到全场':'重置视角'} title={panorama?'回到全场':'重置视角'} disabled={!data} onClick={()=>panorama?show('overview','3d',0):show()}><Icon name="home" size={16}/>{panorama && '回到全场'}</button>
      </div>
    </footer>
    {capture && detail && <div className="cargo-slate"><small>{data.title}　/　货站工艺</small><strong>{filmAction || active[1]}</strong><span>{detail.sheet.sheet}　·　{active[2]}</span></div>}
  </div>;
}
