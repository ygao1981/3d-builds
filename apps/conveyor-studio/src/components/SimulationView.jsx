import React from "react";
import FlowDiagram from "./FlowDiagram.jsx";
import {
  Activity,
  AlertCircle,
  ArrowRight,
  Box,
  CheckCircle2,
  Clock3,
  Gauge,
  Maximize2,
  Expand,
  Shrink,
  PackageCheck,
  Pause,
  Play,
  RotateCcw,
  Settings2,
  ShieldCheck,
  Square,
  Timer,
  Truck,
  Zap,
} from "lucide-react";
import { Badge, IconButton, NumberField, formatNumber } from "./ui.jsx";

const liftLabels={
  engaging:"移载带接货",retracting:"移载带复位",stopped:"本机停机",limit:"转运次数达上限",held:"等待出料",conveying:"连续输送",
  circulating:"空板循环",ready:"低位待料",tail:"等待箱尾离开",returning:"空载回程",
  loading:"低位接货",positioning:"定位中",lifting:"正在提升",unloading:"上层出料",
};

function LiftStatus({project,snapshot,id}){
  const stats=snapshot?.nodes.find(s=>s.id===id);
  if(!stats?.liftPhase)return null;
  const down=project.nodes.find(n=>n.id===id)?.params.liftMode<0;
  const direction=down?{loading:"高位接货",lifting:"正在下降",unloading:"低位出料",ready:"高位待机",returning:"空载上升"}:{};
  const outlet=project.connections.find(e=>e.from.nodeId===id)?.to.nodeId;
  const receiver=snapshot.nodes.find(n=>n.id===outlet);
  const downstream=project.nodes.find(n=>n.id===outlet);
  const reason=receiver?.blocked?"已停机":receiver?.occupancy>=receiver?.capacity?"已满":"尚未腾出接货空间";
  return <p className="field-help" data-testid="lift-status">
    {direction[stats.liftPhase]??liftLabels[stats.liftPhase]} · {stats.occupancy} / {stats.capacity} 件
    {stats.carrierCount?" · 全链 "+stats.carrierCount+" 块托板":" · 轿厢升程 "+formatNumber(stats.liftOffset,2)+" 米"}
    {stats.liftPhase==="held"&&downstream&&<>。下游「{downstream.label}」{reason}，{stats.carrierCount?"整链等待":down?"轿厢保持在下层":"轿厢保持在上层"}。</>}
    {stats.liftPhase==="stopped"&&"。恢复本机后继续原有行程。"}
  </p>;
}

function elapsed(value = 0) {
  const whole = Math.floor(value);
  const minutes = Math.floor(whole / 60);
  const seconds = whole % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function ThroughputChart({ samples, completed, loop }) {
  if (samples.length < 2)
    return (
      <div className="chart-waiting">
        <Activity size={23} />
        <span>
          {completed
            ? "计算完成，运行回放时记录趋势"
            : "运行后展示实时流量趋势"}
        </span>
      </div>
    );
  const max = Math.max(1, ...samples.map((p) => p.value));
  const width = 420;
  const height = 100;
  const start = samples[0].time;
  const span = Math.max(0.001, samples.at(-1).time - start);
  const points = samples.map(
    (p) =>
      `${10 + ((p.time - start) / span) * (width - 20)},${8 + (1 - p.value / max) * (height - 25)}`,
  );
  const line = `M${points.join(" L")}`;
  return (
    <div className="throughput-chart">
      <div className="chart-top-label">
        <span>{formatNumber(max)} {loop?"箱次/h":"件/h"}</span>
        <span>{loop?"平均循环流量":"累计平均吞吐"}</span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`流量趋势，当前 ${formatNumber(samples.at(-1)?.value)} ${loop?"箱次":"件"}每小时`}
      >
        <defs>
          <linearGradient id="chart-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#2476e3" stopOpacity=".18" />
            <stop offset="1" stopColor="#2476e3" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[25, 50, 75].map((y) => (
          <path
            key={y}
            d={`M10 ${y}H410`}
            stroke="#e7edf4"
            strokeDasharray="3 4"
          />
        ))}
        <path d={`${line} L410,95 L10,95 Z`} fill="url(#chart-fill)" />
        <path
          d={line}
          stroke="#2476e3"
          strokeWidth="2.5"
          fill="none"
          strokeLinejoin="round"
        />
      </svg>
      <div className="chart-axis">
        <span>{elapsed(samples[0].time)}</span>
        <span>{elapsed(samples.at(-1).time)} 模拟时间</span>
      </div>
    </div>
  );
}

export default function SimulationView({
  project,
  snapshot,
  running,
  speed,
  setSpeed,
  onPlay,
  onPause,
  onReset,
  onFinish,
  computing,
  blockedIds,
  onToggleBlocked,
  onUpdateSettings,
  selectedId,
  onSelect,
  scene,
  motionFrame,
  software,
  onFit,
  viewMode,
  onViewMode,
  issues,
  onPlan,
  samples,
}) {
  const metrics = snapshot?.metrics;
  const errors = issues.filter((item) => item.severity === "error");
  const progress = snapshot
    ? Math.min(100, (snapshot.time / project.simulation.duration) * 100)
    : 0;
  const loop=!!project.simulation.loopSize;
  const tracked=snapshot?.parcels.find(p=>p.id==="parcel_1");
  const trace=tracked?"蓝箱 1 号 · 第 "+(tracked.laps+1)+" 圈 · "+project.nodes.find(n=>n.id===tracked.nodeId)?.label:"等待首箱入线";
  const [preferDiagram,setDiagram]=React.useState(null);
  const diagram=preferDiagram??software;
  const [expanded,setExpanded]=React.useState(false);
  React.useEffect(()=>{
    if(!expanded)return;
    const close=e=>{if(e.key==="Escape")setExpanded(false);};
    window.addEventListener("keydown",close);
    return ()=>window.removeEventListener("keydown",close);
  },[expanded]);
  const KPIs = [
    {
      label: loop?"累计回圈":"累计完成",
      value: metrics?.laps??metrics?.completed,
      unit: loop?"箱次":"件",
      icon: PackageCheck,
      accent: "blue",
    },
    {
      label: loop?"循环流量":"实际吞吐",
      value: metrics?.throughputPerHour,
      unit: loop?"箱次/h":"件/h",
      icon: Gauge,
      digits: 1,
      accent: "green",
    },
    {
      label: "线内在制",
      value: metrics?.wip,
      unit: "件",
      icon: Box,
      accent: "purple",
    },
    {
      label: "入口等待",
      value: metrics?.waiting,
      unit: "件",
      icon: Clock3,
      accent: "amber",
    },
    {
      label: loop?"平均圈时":"平均停留",
      value: metrics?.meanLapSeconds??metrics?.meanResidenceSeconds,
      unit: "s",
      icon: Timer,
      digits: 1,
      accent: "cyan",
    },
    {
      label: "进入系统",
      value: metrics?.entered,
      unit: "件",
      icon: Truck,
      accent: "slate",
    },
  ];
  return (
    <div className="simulation-page" data-testid="simulation-page">
      <div className="page-heading sim-heading">
        <div>
          <div className="eyebrow">FLOW SIMULATION</div>
          <h1>在运行之前，验证每一次流转。</h1>
          <p>观察输送过程、发现拥堵，比较不同工艺参数下的表现。</p>
        </div>
        <Badge
          tone={running ? "green" : snapshot?.finished ? "blue" : "neutral"}
          dot
        >
          {running
            ? "仿真运行中"
            : snapshot?.finished
              ? "本轮已完成"
              : snapshot
                ? "已暂停"
                : "准备就绪"}
        </Badge>
      </div>
      <div className="kpi-grid">
        {KPIs.map(({ label, value, unit, icon: Icon, digits, accent }) => (
          <div className={`kpi-card kpi-${accent}`} key={label}>
            <div>
              <span>{label}</span>
              <Icon size={17} strokeWidth={1.7} />
            </div>
            <strong
              data-testid={
                label === "累计完成" || label === "累计回圈"
                  ? "metric-completed"
                  : label === "实际吞吐" || label === "循环流量"
                    ? "metric-throughput"
                    : undefined
              }
            >
              {formatNumber(value, digits || 0)}
              <small>{unit}</small>
            </strong>
          </div>
        ))}
      </div>
      <div className="simulation-content">
        <section className="simulation-main">
          <div className={expanded?"sim-scene is-expanded":"sim-scene"}>
            <div className="scene-toolbar">
              <div className="toolbar-title">
                <span className={`status-dot ${running ? "is-running" : ""}`} />
                物流运行视图
                {loop&&expanded&&<span className="lift-trace">{trace}</span>}
              </div>
              <div className="toolbar-actions">
                <div className="segmented compact">
                  <button
                    data-testid="simulation-3d"
                    className={!diagram&&viewMode === "3d" ? "active" : ""}
                    onClick={() => {setDiagram(false);onViewMode("3d");}}
                  >
                    三维
                  </button>
                  <button
                    className={!diagram&&viewMode === "2d" ? "active" : ""}
                    onClick={() => {setDiagram(false);onViewMode("2d");}}
                  >
                    俯视
                  </button>
                  <button type="button" data-testid="flow-view" title="无需三维加速，适合低配置电脑"
                    className={diagram?"active":""} onClick={()=>setDiagram(true)}>运行图</button>
                </div>
                {!diagram&&<IconButton
                  icon={Maximize2}
                  label="适应整个方案"
                  onClick={onFit}
                />}
                <IconButton icon={expanded?Shrink:Expand} data-testid="expand-simulation"
                  label={expanded?"收起运行视图":"展开运行视图"} aria-expanded={expanded}
                  onClick={()=>setExpanded(value=>!value)} />
              </div>
            </div>
            <div className="scene-viewport simulation-viewport">
              {diagram?<FlowDiagram project={project} snapshot={snapshot} running={running}
                motionFrame={motionFrame}/>:scene}
              <div className="scene-corner-label">
                <i />
                {project.name}
                <span>{diagram?"轻量运行图 · 橙红表示停机或等待":"运行观察"}</span>
              </div>
            </div>
            <div className="simulation-controls">
              <div className="play-controls">
                <button
                  className={`button ${running ? "" : "primary"}`}
                  onClick={running ? onPause : onPlay}
                  disabled={
                    computing ||
                    project.nodes.length === 0 ||
                    (!snapshot && errors.length > 0)
                  }
                  data-testid="simulation-play"
                >
                  {running ? (
                    <Pause size={17} />
                  ) : (
                    <Play size={17} fill="currentColor" />
                  )}
                  {running
                    ? "暂停"
                    : snapshot?.finished
                      ? "重新运行"
                      : snapshot
                        ? "继续运行"
                        : "开始仿真"}
                </button>
                <IconButton
                  icon={RotateCcw}
                  label="复位仿真"
                  onClick={onReset}
                  disabled={computing}
                  data-testid="simulation-reset"
                />
                <div className="speed-select">
                  <label htmlFor="sim-speed">倍速</label>
                  <select
                    id="sim-speed"
                    value={speed}
                    onChange={(e) => setSpeed(Number(e.target.value))}
                    data-testid="simulation-speed"
                  >
                    {[1, 2, 5, 10, 30, 60].map((value) => (
                      <option key={value} value={value}>
                        {value}×
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="time-progress">
                <div>
                  <strong>{elapsed(snapshot?.time)}</strong>
                  <span>/ {elapsed(project.simulation.duration)}</span>
                </div>
                <div className="progress-track">
                  <span style={{ width: `${progress}%` }} />
                </div>
              </div>
              <button
                className="button compact"
                onClick={onFinish}
                disabled={
                  running ||
                  computing ||
                  !project.nodes.length ||
                  errors.length > 0
                }
                data-testid="simulation-finish"
                title="从零计算当前工况，并清除临时停机设置"
              >
                <Zap size={15} />
                {computing ? "计算中…" : "从头计算工况"}
              </button>
            </div>
          </div>
          {errors.length > 0 && (
            <div className="inline-alert error">
              <AlertCircle size={18} />
              <div>
                <strong>运行前需要修正 {errors.length} 项工程问题</strong>
                <p>{errors[0].message}</p>
              </div>
              <button className="text-button" onClick={onPlan}>
                定位问题
                <ArrowRight size={15} />
              </button>
            </div>
          )}
          <div className="sim-bottom-grid">
            <section className="surface sim-utilization">
              <div className="surface-heading">
                <h2>设备负载</h2>
                <span>有限容量 · 实时占用</span>
              </div>
              <div className="utilization-list">
                {project.nodes.map((node) => {
                  const stats = snapshot?.nodes.find((s) => s.id === node.id);
                  const blocked = blockedIds.includes(node.id);
                  const occupancy = stats?.occupancy || 0;
                  const capacity = stats?.capacity || 1;
                  return (
                    <button
                      key={node.id}
                      className={`utilization-row ${selectedId === node.id ? "active" : ""}`}
                      onClick={() => onSelect(node.id)}
                    >
                      <span className="utilization-name">
                        {node.label}
                        {blocked ? <Badge tone="red">停机</Badge> :
                          stats?.liftPhase==="held"&&<Badge tone="amber">等出料</Badge>}
                      </span>
                      <span className="load-track">
                        <i
                          style={{
                            width: `${Math.min(100, (occupancy / capacity) * 100)}%`,
                          }}
                          className={blocked ? "blocked" : ""}
                        />
                      </span>
                      <span className="load-value">
                        {occupancy}
                        <small> / {stats?.capacity ?? "—"}</small>
                      </span>
                    </button>
                  );
                })}
              </div>
              {project.nodes.length === 0 && (
                <p className="muted panel-note">添加设备后可观察实时占用。</p>
              )}
            </section>
            <section className="surface">
              <div className="surface-heading">
                <h2>{loop?"循环流量趋势":"吞吐趋势"}</h2>
                <span>{loop?"箱次/h":"单位：件/h"}</span>
              </div>
              <ThroughputChart
                loop={loop}
                samples={samples}
                completed={snapshot?.finished}
              />
              <div className="conservation">
                <ShieldCheck size={15} />
                <span>
                  {metrics
                    ? `货物守恒：${metrics.entered} 进入 = ${metrics.completed} 完成 + ${metrics.wip} 在制`
                    : "货物守恒将在运行时持续核对"}
                </span>
              </div>
            </section>
          </div>
        </section>
        <aside className="simulation-settings">
          <div className="panel-title">
            <div>
              <Settings2 size={16} />
              <h2>工况设置</h2>
            </div>
            <Badge>方案假设</Badge>
          </div>
          <div className="settings-scroll">
            <section className="inspector-section">
              <h3>运行条件</h3>
              <NumberField
                label="循环箱数（0 为普通输送）"
                min={0} max={200} step={1} suffix="件" testId="sim-loop-size"
                value={project.simulation.loopSize??0} onChange={loopSize=>onUpdateSettings({loopSize})}
              />
              {!loop&&project.nodes.some(n=>n.assetId==="studio.lrca")&&<label className="field-help">
                <input type="checkbox" checked={!!project.simulation.loadOnRollers}
                  onChange={e=>onUpdateSettings({loadOnRollers:Number(e.target.checked)})}/> 首尾直线辊道整箱装卸
              </label>}
              {loop&&<p className="field-help" data-testid="loop-trace">
                回圈不计出库。{trace}
              </p>}
              <NumberField
                label={loop?"初始装载速率":"需求到达率"}
                value={project.simulation.arrivalPerHour}
                min={0}
                max={50000}
                step={100}
                suffix="件/h"
                onChange={(value) =>
                  onUpdateSettings({ arrivalPerHour: value })
                }
                testId="sim-arrival"
              />
              <div className="field-grid">
                <NumberField
                  label="仿真时长"
                  value={project.simulation.duration}
                  min={1}
                  max={3600}
                  step={60}
                  suffix="s"
                  onChange={(value) => onUpdateSettings({ duration: value })}
                  testId="sim-duration"
                />
                <NumberField
                  label="工况种子"
                  value={project.simulation.seed}
                  min={0}
                  max={4294967295}
                  step={1}
                  onChange={(value) => onUpdateSettings({ seed: value })}
                  testId="sim-seed"
                />
              </div>
              <p className="field-help">
                相同种子与参数可复现同一组分流过程。修改参数会重置本轮结果。
              </p>
            </section>
            <section className="inspector-section">
              <h3>货物与间距</h3>
              <div className="field-grid">
                <NumberField
                  label="货物长度"
                  value={project.simulation.parcelLength}
                  min={0.05}
                  max={5}
                  suffix="m"
                  onChange={(value) =>
                    onUpdateSettings({ parcelLength: value })
                  }
                  testId="sim-parcel-length"
                />
                <NumberField
                  label="货物宽度"
                  value={project.simulation.parcelWidth}
                  min={0.05}
                  max={3}
                  suffix="m"
                  onChange={(value) => onUpdateSettings({ parcelWidth: value })}
                />
                <NumberField
                  label="单件重量"
                  value={project.simulation.parcelWeight}
                  min={0.01}
                  max={10000}
                  suffix="kg"
                  onChange={(value) =>
                    onUpdateSettings({ parcelWeight: value })
                  }
                />
                <NumberField
                  label="安全间距"
                  value={project.simulation.gap}
                  min={0.01}
                  max={5}
                  suffix="m"
                  onChange={(value) => onUpdateSettings({ gap: value })}
                />
              </div>
            </section>
            <section className="inspector-section">
              <h3>故障与拥堵实验</h3>
              <div className="field">
                <label htmlFor="blocked-device">选择实验设备</label>
                <select
                  id="blocked-device"
                  value={selectedId || ""}
                  onChange={(e) => onSelect(e.target.value || null)}
                >
                  <option value="">选择设备</option>
                  {project.nodes.map((node) => (
                    <option key={node.id} value={node.id}>
                      {node.label}
                    </option>
                  ))}
                </select>
              </div>
              <button
                className={`button full ${blockedIds.includes(selectedId) ? "primary" : "danger-quiet"}`}
                onClick={() => onToggleBlocked(selectedId)}
                disabled={!selectedId || !snapshot || snapshot.finished}
                data-testid="simulation-block"
              >
                <Square size={14} />
                {blockedIds.includes(selectedId)
                  ? "恢复设备运行"
                  : "模拟本设备停机"}
              </button>
              <p className="field-help">
                启动后可手动停机。选择提升机可查看接货、提升或等待原因。
              </p>
              <LiftStatus project={project} snapshot={snapshot} id={selectedId}/>
            </section>
            <div className="simulation-note">
              <Activity size={17} />
              <p>
                结果基于当前参数、有限缓冲与货物间距。机械性能、控制逻辑及现场损耗需另行校准。
              </p>
            </div>
            {snapshot?.warnings?.length > 0 && (
              <div className="simulation-warnings">
                <h4>本轮提示</h4>
                {snapshot.warnings.map((warning, i) => (
                  <p key={i}>
                    {typeof warning === "string"
                      ? warning
                      : warning.message || String(warning)}
                  </p>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
