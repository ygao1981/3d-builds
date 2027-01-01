import { useEffect, useRef, useState } from "react";
import { hasSectionSpace } from "../shared/lift.mjs";
import { ConveyorScene } from "./scene/engine.mjs";

const hostStyle = {
  position: "absolute",
  inset: 0,
  overflow: "hidden",
  background: "#eef3f7",
};
const overlayStyle = {
  position: "absolute",
  inset: 0,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  padding: 28,
  background: "rgba(239,244,248,.94)",
  color: "#536a7b",
  zIndex: 3,
};

/**
 * Rendering is deliberately independent of project mutation and simulation.
 * The caller owns both; pointer gestures commit exactly once after release.
 */
export default function SceneView({
  project,
  selectedId = null,
  onSelect,
  onNodeTransform,
  viewMode = "3d",
  fitToken = 0,
  simulation = null,
  motionFrame, economy, onEconomy, onSoftware,
  editable = true,
  showConnections = true,
  showLabels = true,
  liftSection=false,
  onLiftSection,
  onLiftView,
  onToggleReceiver,
  sceneTheme = "light",
  cameraPreset = null,
  onReady,
}) {
  const host = useRef(null);
  const engine = useRef(null);
  const latest = useRef(null);
  const [status, setStatus] = useState({ ready: false, loading: true });
  const [focus, setFocus]=useState(null);
  const lifts=project.nodes.filter(n=>n.assetId==="studio.lsl"&&hasSectionSpace(n.params));
  const active=lifts.find(n=>n.id===focus?.id);
  const receiverId=active&&project.connections.find(c=>c.from.nodeId===active.id)?.to.nodeId;
  const receiver=receiverId&&simulation?.nodes.find(n=>n.id===receiverId);
  const state=active&&simulation?.nodes.find(n=>n.id===active.id);
  const [attempt, setAttempt] = useState(0);
  latest.current = {
    project,
    selectedId,
    onSelect,
    onNodeTransform,
    viewMode,
    fitToken,
    simulation, motionFrame, economy,
    editable,
    showConnections,
    showLabels,
    liftSection, focus,
    sceneTheme,
    cameraPreset,
    onReady,
  };

  useEffect(() => {
    let scene;
    setStatus({ ready: false, loading: true });
    try {
      scene = new ConveyorScene(host.current, {
        onSelect: (id) => latest.current.onSelect?.(id),
        onNodeTransform: (id, transform) =>
          latest.current.onNodeTransform?.(id, transform),
        onReady: (diagnostics) => {
          setStatus({ ready: true });
          latest.current.onReady?.(diagnostics);
        },
        onStatus: (next) => {
          setStatus(next);
          latest.current.onReady?.(next);
        },
      });
      engine.current = scene;
      onSoftware?.(scene.software);
      if(latest.current.economy==null)onEconomy?.(scene.software);
      scene.update(latest.current);
    } catch (error) {
      onSoftware?.(true);
      scene?.dispose();
      engine.current = null;
      // Keep the renderer failure isolated; the equipment table, project files,
      // simulation calculation and quotation remain usable in the parent app.
      const message =
        "无法启动三维视图。请启用浏览器硬件加速，或使用支持 WebGL 2 的浏览器后重试。";
      setStatus({ ready: false, error: message });
      latest.current.onReady?.({ ready: false, error: message });
      console.error("Conveyor renderer could not start:", error);
    }
    return () => {
      scene?.dispose();
      engine.current = null;
    };
  }, [attempt]);

  useEffect(() => {
    if (!engine.current) return;
    try {
      engine.current.update(latest.current);
    } catch (error) {
      setStatus({
        ready: false,
        error:
          "当前方案的三维显示出现问题。请撤销最近一次修改，或重新加载视图。",
      });
      latest.current.onReady?.({ ready: false, error: "当前方案无法显示" });
      console.error("Conveyor scene update failed:", error);
    }
  }, [
    project,
    selectedId,
    viewMode,
    fitToken,
    // Live motion is consumed by the renderer without reapplying editor settings.
    motionFrame ? null : simulation, motionFrame, economy,
    editable,
    showConnections,
    showLabels,
    liftSection, focus,
    sceneTheme,
    cameraPreset,
  ]);

  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        minHeight: 240,
      }}
      data-testid="scene-view"
    >
      <div ref={host} style={hostStyle} />
      {status.ready&&lifts.length>0&&onLiftSection&&project.nodes.length<=80&&
        <div className="lift-views" role="group" aria-label="连续式提升机视图">
          <div className="segmented compact">
            {[false,true].map(cut=><button key={String(cut)} type="button"
              data-testid={cut?"lift-section":"lift-exterior"}
              aria-pressed={liftSection===cut} className={liftSection===cut?"active":""}
              onClick={()=>onLiftSection(cut)}>{cut?"透明剖面":"外观"}</button>)}
          </div>
          <select aria-label="提升机近景" data-testid="lift-focus" value=""
            onChange={e=>{
              const {id,landing}=e.target.selectedOptions[0].dataset;
              onLiftView?.();
              setFocus({id,landing});
            }}>
            <option value="" disabled>查看近景</option>
            <option value="all">整线总览</option>
            {lifts.map(n=><optgroup key={n.id} label={(n.params.liftMode<0?"下降":"上升")+" · "+n.label}>
              <option value={n.id} data-id={n.id}>整机与回程</option>
              <option value={"upper:"+n.id} data-id={n.id} data-landing="upper">上层交接</option>
              <option value={"lower:"+n.id} data-id={n.id} data-landing="lower">下层交接</option>
            </optgroup>)}
          </select>
        </div>}
      {status.ready&&onEconomy&&<div className="scene-power">
        {state&&receiver&&onToggleReceiver&&<div className="lift-receiver">
        <span data-testid="drive-status">{active.params.liftMode<0?"下降":"上升"} · {
          state.blocked?"本机停机":state.chainStopped?"整链等待":state.occupancy?"连续输送":"空板循环"
        } · {state.occupancy} 件</span>
        <button type="button" data-testid="receiver-toggle" aria-pressed={receiver.blocked}
          onClick={()=>onToggleReceiver(receiverId)}>{receiver.blocked?"恢复下游":"模拟下游停机"}</button>
        </div>}
        <button type="button" data-testid="power-mode" title="节能模式关闭实时阴影和地面反射，保留设备结构"
          aria-pressed={!!economy} onClick={()=>onEconomy(!economy)}>{economy?"节能中":"节能"}</button>
      </div>}
      {!status.ready && (
        <div
          style={overlayStyle}
          role={status.error ? "alert" : "status"}
          data-testid={status.error ? "scene-fallback" : "scene-loading"}
        >
          <div
            style={{
              textAlign: "center",
              maxWidth: 360,
              fontSize: 13,
              lineHeight: 1.8,
            }}
          >
            <div style={{ fontSize: 22, marginBottom: 10, color: "#6b8798" }}>
              {status.error ? "◇" : "◌"}
            </div>
            <p style={{ margin: 0 }}>
              {status.loading ? "正在准备三维设计视图…" : status.error}
            </p>
            {status.error && (
              <button
                type="button"
                onClick={() => setAttempt((value) => value + 1)}
                style={{
                  marginTop: 16,
                  padding: "8px 16px",
                  color: "#325d78",
                  border: "1px solid #b9cbd8",
                  borderRadius: 7,
                  background: "#fff",
                  cursor: "pointer",
                }}
              >
                重新加载视图
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
