import {seriesById,seriesFor} from "../../shared/series.mjs";
import {lineMembers} from "../../shared/layout.mjs";
import {chainLayout,liftOptions} from "../../shared/lift.mjs";
import {parameterLimits} from "../../shared/catalog.mjs";
import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Box,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Crosshair,
  Info,
  Layers3,
  Link2,
  Magnet,
  Plus,
  Search,
  Settings2,
  Trash2,
  Unlink2,
  X,
} from "lucide-react";
import { getProduct } from "../../shared/catalog.mjs";
import { portsFor } from "../../shared/project.mjs";
import ProductSketch from "./ProductSketch.jsx";
import { PARAM_LABELS, PARAM_UNITS } from "./CatalogView.jsx";
import {
  Badge,
  EmptyState,
  IconButton,
  NumberField,
  TextField,
} from "./ui.jsx";

export function EquipmentLibrary({
  catalog,
  project,
  selectedId,
  onSelect,
  onAdd,
  onSeries,
  onClose,
}) {
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState("products");
  const series = Object.entries(seriesById).filter(([,s])=>s.name.toLowerCase().includes(query.trim().toLowerCase()));
  const products = catalog.products.filter((p) =>
    `${p.name}${p.sku}`.toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <aside className="equipment-library" data-testid="equipment-library">
      <div className="panel-title">
        <div>
          <Box size={16} />
          <h2>设备库</h2>
        </div>
        <IconButton
          icon={X}
          label="收起设备库"
          onClick={onClose}
          className="mobile-only"
        />
      </div>
      <div className="panel-tabs">
        <button
          className={tab === "products" ? "active" : ""}
          onClick={() => setTab("products")}
        >
          标准设备
        </button>
        <button
          className={tab === "nodes" ? "active" : ""}
          onClick={() => setTab("nodes")}
        >
          方案设备 <span>{project.nodes.length}</span>
        </button>
      </div>
      {tab === "products" ? (
        <>
          <button className="button" data-testid="open-series" onClick={()=>onSeries("studio.lrca")}>机型选型与整线布置</button>
          <label className="search-box compact">
            <Search size={15} />
            <input
              placeholder="搜索设备"
              aria-label="搜索可添加的设备"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <div className="equipment-list">
            {products.map((product) => (
              <button
                key={product.type}
                className="equipment-item"
                onClick={() => onAdd(product.type)}
                data-testid={`add-${product.type}`}
                title={`添加${product.name}`}
              >
                <span className="equipment-thumb">
                  <ProductSketch type={product.type} compact />
                </span>
                <span className="equipment-label">
                  <strong>{product.name}</strong>
                  <small>{product.subtitle}</small>
                </span>
                <Plus size={15} />
              </button>
            ))}
            {series.map(([id,s])=>(
              <button key={id} className="equipment-item" onClick={()=>onSeries(id)} data-testid={"pick-"+id.slice(7)}>
                <span className="equipment-thumb"><ProductSketch type={s.type} assetId={id} compact/></span>
                <span className="equipment-label"><strong>{s.name}</strong><small>{id==="studio.lsl"?"多托板连续输送":id==="studio.lsw"?"单轿厢往复输送":"选型与接驳"}</small></span>
                <Plus size={15}/>
              </button>
            ))}
            {products.length === 0 && !series.length && (
              <p className="muted panel-note">没有找到对应设备。</p>
            )}
          </div>
          <div className="library-hint">
            <div>
              <Magnet size={15} />
              <strong>从一台设备开始</strong>
            </div>
            <p>点击设备加入方案。选中已有设备后，新增模块会优先对接其出口。</p>
          </div>
        </>
      ) : (
        <div className="node-list">
          {project.nodes.length ? (
            project.nodes.map((node, i) => (
              <button
                key={node.id}
                className={`node-list-item ${selectedId === node.id ? "active" : ""}`}
                onClick={() => onSelect(node.id)}
                data-testid={`select-node-${i}`}
              >
                <span>{String(i + 1).padStart(2, "0")}</span>
                <div>
                  <strong>{node.label}</strong>
                  <small>{getProduct(node.type, catalog).name}</small>
                </div>
                <ChevronRight size={14} />
              </button>
            ))
          ) : (
            <EmptyState icon={Box} title="方案中还没有设备">
              切换到标准设备，添加第一个模块。
            </EmptyState>
          )}
        </div>
      )}
      <footer className="panel-footer">
        <span className="status-dot" />
        {catalog.status === "demo" ? "样例产品目录" : "已核准产品目录"}
      </footer>
    </aside>
  );
}

function LineWidth({project,node,onResizeLine}){
  const [value,setValue]=useState(null);
  const count=lineMembers(project,node.id).size;
  if(value===null)return <button className="button compact full" data-testid="edit-line-width"
    onClick={()=>setValue(String(node.params.width))}>统一本线宽度 · {count} 台</button>;
  const width=Number(value);
  return <div className="field">
    <label htmlFor="connected-width">本线有效宽度（米）</label>
    <div className="input-unit">
      <input id="connected-width" data-testid="connected-width" type="number" step="0.01"
        value={value} onChange={e=>setValue(e.target.value)}/>
    </div>
    <p className="field-help">含相连支线共 {count} 台，保留中心线与接驳位置。可一次撤销。</p>
    <div className="inspector-tools">
      <button className="button compact" onClick={()=>setValue(null)}>取消</button>
      <button className="button compact primary" data-testid="apply-line-width"
        disabled={!(width>0)} onClick={()=>{if(onResizeLine(node.id,width))setValue(null);}}>应用到 {count} 台</button>
    </div>
  </div>;
}

export function NodeInspector({
  project,
  node,
  catalog,
  onUpdate,
  onResizeLine,
  onDelete,
  onDuplicate,
  onSnap,
  onDisconnect,
  onConnect,
  onSelect,
  onClose,
}) {
  const [targetId, setTargetId] = useState("");
  const [sourcePort, setSourcePort] = useState("out");
  const [targetPort, setTargetPort] = useState("in");
  useEffect(() => {
    setTargetId("");
    setSourcePort("out");
    setTargetPort("in");
  }, [node?.id]);
  const product = node ? getProduct(node.type, catalog) : null;
  const attached = node
    ? project.connections.filter(
        (edge) => edge.from.nodeId === node.id || edge.to.nodeId === node.id,
      )
    : [];
  const target = project.nodes.find((item) => item.id === targetId);
  const chain=node?.assetId==="studio.lsl"?chainLayout(node.params):null;
  return (
    <aside className="node-inspector" data-testid="node-inspector">
      <div className="panel-title">
        <div>
          <Settings2 size={16} />
          <h2>{node ? "设备属性" : "方案设置"}</h2>
        </div>
        <IconButton
          icon={X}
          label="收起属性面板"
          onClick={onClose}
          className="mobile-only"
        />
      </div>
      {!node ? (
        <div className="inspector-scroll">
          <div className="no-selection">
            <div>
              <Crosshair size={28} strokeWidth={1.4} />
            </div>
            <h3>选择设备，开始精细设计</h3>
            <p>在场景中点击设备，或从左侧方案设备中选择。</p>
          </div>
          <div className="inspector-section">
            <h3>布局概览</h3>
            <dl className="compact-details">
              <div>
                <dt>设备模块</dt>
                <dd>{project.nodes.length} 台</dd>
              </div>
              <div>
                <dt>接口连接</dt>
                <dd>{project.connections.length} 组</dd>
              </div>
              <div>
                <dt>场地范围</dt>
                <dd>
                  {project.floor.width} × {project.floor.depth} m
                </dd>
              </div>
            </dl>
          </div>
          <div className="inspector-section">
            <h3>操作提示</h3>
            <ul className="shortcut-list">
              <li>
                <span>选择 / 移动设备</span>
                <kbd>单击 / 拖动</kbd>
              </li>
              <li>
                <span>旋转选中设备</span>
                <kbd>R</kbd>
              </li>
              <li>
                <span>删除选中设备</span>
                <kbd>Delete</kbd>
              </li>
              <li>
                <span>撤销 / 重做</span>
                <kbd>⌘/Ctrl Z</kbd>
              </li>
            </ul>
            <p className="muted small">
              场景空白处拖动可调整视角，滚轮缩放。俯视模式适合平面布置。
            </p>
          </div>
        </div>
      ) : (
        <>
          <div className="selected-product">
            <ProductSketch type={node.type} assetId={seriesFor(node)?node.assetId:undefined} compact />
            <div>
              <Badge tone="blue">{product.category}</Badge>
              <h3>{seriesFor(node)?.name??product.name}</h3>
              <small>{seriesFor(node)?"规划选型 · 需复核":product.sku}</small>
            </div>
          </div>
          <div className="inspector-scroll">
            <section className="inspector-section">
              <TextField
                required
                label="设备名称"
                value={node.label}
                onChange={(label) => onUpdate(node.id, { label })}
                maxLength={120}
                testId="node-label"
              />
              <div className="inspector-tools">
                <button
                  className="button compact"
                  onClick={() => onDuplicate(node.id)}
                  data-testid="duplicate-node"
                >
                  <Copy size={14} />
                  复制
                </button>
                <button
                  className="button compact danger-quiet"
                  onClick={() => onDelete(node.id)}
                  data-testid="delete-node"
                >
                  <Trash2 size={14} />
                  删除
                </button>
              </div>
            </section>
            <section className="inspector-section">
              <h3>
                设备参数 <span>PARAMETERS</span>
              </h3>
              {["studio.lsl","studio.lsw"].includes(node.assetId)&&
                <label className="field">进出料方向
                  <select data-testid="lift-mode" value={node.params.liftMode??1}
                    onChange={e=>onUpdate(node.id,{params:{...node.params,liftMode:Number(e.target.value)}})}>
                    {liftOptions(node.assetId).map(o=><option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                </label>}
              <div className="field-grid">
                {Object.keys(node.params).filter(k=>k!=="liftMode").map((key) => {
                  const angle=key==="turnAngle"||key==="branchAngle";
                  const bounds=parameterLimits(product,node.params)[key];
                  return (
                  <NumberField
                    key={key}
                    label={
                      node.type==="lift"&&key==="height"?"低位输送面":
                      node.assetId==="studio.lsl" && key==="capacity" ? "单板限件" :
                      key === "length" && node.type === "curve"
                        ? "转弯半径"
                        : PARAM_LABELS[key] || key
                    }
                    value={angle?Math.round(node.params[key]*180/Math.PI):node.params[key]}
                    onChange={(value) =>
                      onUpdate(node.id, {
                        params: { ...node.params, [key]: angle?value*Math.PI/180:value },
                      })
                    }
                    suffix={PARAM_UNITS[key]}
                    min={angle?Math.round(bounds.min*180/Math.PI):bounds?.min}
                    max={angle?Math.round(bounds.max*180/Math.PI):bounds?.max}
                    step={angle?(key==="branchAngle"?15:1):bounds?.step || 0.1}
                    testId={`param-${key}`}
                  />
                );})}
              </div>
              {attached.length>0&&<LineWidth key={node.id} project={project} node={node} onResizeLine={onResizeLine}/>}
              {chain&&<p className="muted panel-note" data-testid="tray-layout">
                全链 {chain.count} 块托板 · 节距 {Math.round(chain.pitch*1000)} mm · 含进出料段可同时容纳 {chain.capacity} 件。
              </p>}
              {seriesFor(node)&&<p className="muted panel-note">
                {seriesFor(node).guide} 调整长度会同步移动相连设备。
                {node.params.rollerPitch?" 总长须为辊距的整数倍。":""}
                {node.params.branchAngle?" 斜接支持正负 30° 或 45°。":""}
              </p>}
            </section>
            <section className="inspector-section">
              <h3>
                位置与朝向 <span>POSITION</span>
              </h3>
              <div className="field-grid">
                <NumberField
                  label="位置 X"
                  value={Number(node.position.x.toFixed(3))}
                  onChange={(x) =>
                    onUpdate(node.id, { position: { ...node.position, x } })
                  }
                  min={-500}
                  max={500}
                  suffix="m"
                  testId="node-x"
                />
                <NumberField
                  label="位置 Z"
                  value={Number(node.position.z.toFixed(3))}
                  onChange={(z) =>
                    onUpdate(node.id, { position: { ...node.position, z } })
                  }
                  min={-500}
                  max={500}
                  suffix="m"
                  testId="node-z"
                />
                <NumberField
                  label="底部标高"
                  value={Number(node.position.y.toFixed(3))}
                  onChange={(y) =>
                    onUpdate(node.id, { position: { ...node.position, y } })
                  }
                  min={0}
                  max={30}
                  suffix="m"
                  testId="node-y"
                />
                <NumberField
                  label="平面旋转"
                  value={Number(((node.rotation * 180) / Math.PI).toFixed(1))}
                  onChange={(degrees) =>
                    onUpdate(node.id, { rotation: (degrees * Math.PI) / 180 })
                  }
                  min={-3600}
                  max={3600}
                  step={15}
                  suffix="°"
                  testId="node-rotation"
                />
              </div>
            </section>
            <section className="inspector-section">
              <h3>
                接口对接 <Badge>{attached.length} 连接</Badge>
              </h3>
              <button
                className="button full snap-button"
                onClick={() => onSnap(node.id)}
                data-testid="snap-node"
              >
                <Magnet size={16} />
                吸附最近接口
              </button>
              <p className="field-help">
                对准邻近设备的可用接口，自动调整位置并建立连接。
              </p>
              {attached.length > 0 && (
                <>
                  <div className="connection-list">
                    {attached.map((edge) => {
                      const otherId =
                        edge.from.nodeId === node.id
                          ? edge.to.nodeId
                          : edge.from.nodeId;
                      const other = project.nodes.find(
                        (item) => item.id === otherId,
                      );
                      return (
                        <button
                          key={edge.id}
                          onClick={() => onSelect(otherId)}
                          title={`选择${other?.label || "连接设备"}`}
                        >
                          <Link2 size={13} />
                          <span>
                            {edge.from.nodeId === node.id ? "输出至" : "接收自"}{" "}
                            {other?.label}
                          </span>
                          <ChevronRight size={12} />
                        </button>
                      );
                    })}
                  </div>
                  <button
                    className="text-button danger-text"
                    onClick={() => onDisconnect(node.id)}
                    data-testid="disconnect-node"
                  >
                    <Unlink2 size={13} />
                    断开本设备连接
                  </button>
                </>
              )}
              <details className="manual-connect">
                <summary>
                  手动指定连接 <ChevronDown size={14} />
                </summary>
                <div className="field">
                  <label htmlFor="source-port">本设备输出口</label>
                  <select
                    id="source-port"
                    value={sourcePort}
                    onChange={(e) => setSourcePort(e.target.value)}
                  >
                    {portsFor(node)
                      .filter((p) => p.kind === "output")
                      .map((port) => (
                        <option key={port.id} value={port.id}>
                          {port.id === "branch" ? "分流出口" : "主出口"}
                        </option>
                      ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="target-node">连接到</label>
                  <select
                    id="target-node"
                    value={targetId}
                    onChange={(e) => {
                      setTargetId(e.target.value);
                      setTargetPort("in");
                    }}
                  >
                    <option value="">选择目标设备</option>
                    {project.nodes
                      .filter((item) => item.id !== node.id)
                      .map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.label}
                        </option>
                      ))}
                  </select>
                </div>
                {target && (
                  <div className="field">
                    <label htmlFor="target-port">目标输入口</label>
                    <select
                      id="target-port"
                      value={targetPort}
                      onChange={(e) => setTargetPort(e.target.value)}
                    >
                      {portsFor(target)
                        .filter((p) => p.kind === "input")
                        .map((port) => (
                          <option key={port.id} value={port.id}>
                            {port.id === "branch" ? "合流入口" : "主入口"}
                          </option>
                        ))}
                    </select>
                  </div>
                )}
                <button
                  className="button compact full"
                  disabled={!targetId}
                  onClick={() =>
                    onConnect(node.id, targetId, sourcePort, targetPort)
                  }
                  data-testid="connect-nodes"
                >
                  <Link2 size={14} />
                  建立连接
                </button>
                <p className="field-help">
                  接口需满足位置、方向、宽度及高度条件。
                </p>
              </details>
            </section>
          </div>
        </>
      )}
    </aside>
  );
}

export function IssuesPanel({ issues, onLocate, onClose }) {
  const errors = issues.filter((item) => item.severity === "error");
  const warnings = issues.filter((item) => item.severity === "warning");
  return (
    <section className="issues-panel" data-testid="issues-panel">
      <header>
        <div>
          <AlertCircle size={17} />
          <h3>工程检查</h3>
          <Badge
            tone={errors.length ? "red" : warnings.length ? "amber" : "green"}
          >
            {errors.length
              ? `${errors.length} 项需要修正`
              : warnings.length
                ? `${warnings.length} 项建议`
                : "检查通过"}
          </Badge>
        </div>
        <IconButton icon={X} label="收起工程检查" onClick={onClose} />
      </header>
      <div className="issues-body">
        {issues.length ? (
          issues.map((issue, index) => (
            <button
              key={`${issue.code}-${index}`}
              className={`issue-row issue-${issue.severity}`}
              onClick={() => onLocate(issue.nodeIds?.[0])}
              disabled={!issue.nodeIds?.length}
              data-testid={`issue-${index}`}
            >
              <span>
                {issue.severity === "error" ? (
                  <AlertCircle size={16} />
                ) : issue.severity === "warning" ? (
                  <AlertTriangle size={16} />
                ) : (
                  <Info size={16} />
                )}
              </span>
              <p>{issue.message}</p>
              {issue.nodeIds?.length > 0 && <Crosshair size={15} />}
            </button>
          ))
        ) : (
          <div className="checks-pass">
            <CheckCircle2 size={24} />
            <div>
              <strong>布局检查通过</strong>
              <p>连接及空间规则已检查，可继续运行仿真。</p>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
