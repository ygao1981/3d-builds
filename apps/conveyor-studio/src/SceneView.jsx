import { useEffect, useRef, useState } from "react";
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
  editable = true,
  showConnections = true,
  showLabels = true,
  sceneTheme = "light",
  cameraPreset = null,
  onReady,
}) {
  const host = useRef(null);
  const engine = useRef(null);
  const latest = useRef(null);
  const [status, setStatus] = useState({ ready: false, loading: true });
  const [attempt, setAttempt] = useState(0);
  latest.current = {
    project,
    selectedId,
    onSelect,
    onNodeTransform,
    viewMode,
    fitToken,
    simulation,
    editable,
    showConnections,
    showLabels,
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
      scene.update(latest.current);
    } catch (error) {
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
    simulation,
    editable,
    showConnections,
    showLabels,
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
